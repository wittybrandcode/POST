import type { ChatSession } from '../types/editorial';
import { stripAuditScaffoldingToCleanArticle } from './editorialRules';

export interface HighlightRange {
  start: number;
  end: number;
}

export interface SessionBodySnippet {
  before: string;
  match: string;
  after: string;
  role: 'user' | 'model';
}

export interface SessionSearchResult {
  session: ChatSession;
  titleRanges: HighlightRange[];
  bodyMatchCount: number;
  snippet: SessionBodySnippet | null;
}

const ARABIC_DIACRITIC_OR_TATWEEL_RE = /[\u064B-\u065F\u0670\u0640]/;
const ARABIC_TRAILING_DIACRITIC_RE = /[\u064B-\u065F\u0670]/;

function normalizeChar(ch: string): string {
  switch (ch) {
    case 'أ':
    case 'إ':
    case 'آ':
    case 'ٱ':
      return 'ا';
    case 'ى':
      return 'ي';
    case 'ة':
      return 'ه';
    default:
      return ch.toLowerCase();
  }
}

export function normalizeArabicWithMap(text: string): {
  normalized: string;
  origIndices: number[];
} {
  let normalized = '';
  const origIndices: number[] = [];
  let prevWasSpace = false;

  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (ARABIC_DIACRITIC_OR_TATWEEL_RE.test(ch)) {
      continue;
    }

    if (/\s/.test(ch)) {
      if (normalized.length > 0 && !prevWasSpace) {
        normalized += ' ';
        origIndices.push(i);
        prevWasSpace = true;
      }
      continue;
    }

    prevWasSpace = false;
    normalized += normalizeChar(ch);
    origIndices.push(i);
  }

  return { normalized: normalized.trimEnd(), origIndices };
}

export function normalizeSearchQuery(query: string): string {
  return normalizeArabicWithMap(query.trim()).normalized.trim();
}

export function findHighlightRanges(
  text: string,
  query: string,
  maxMatches = 500,
): HighlightRange[] {
  if (!text || !query) return [];
  const normQuery = normalizeSearchQuery(query);
  if (!normQuery) return [];

  const { normalized, origIndices } = normalizeArabicWithMap(text);
  if (!normalized || normalized.length < normQuery.length) {
    return [];
  }

  const ranges: HighlightRange[] = [];
  let searchFrom = 0;

  while (ranges.length < maxMatches) {
    const matchIdx = normalized.indexOf(normQuery, searchFrom);
    if (matchIdx === -1) break;

    const startOrig = origIndices[matchIdx];
    let endOrig = origIndices[matchIdx + normQuery.length - 1] + 1;

    while (
      endOrig < text.length &&
      ARABIC_TRAILING_DIACRITIC_RE.test(text[endOrig])
    ) {
      endOrig += 1;
    }

    ranges.push({ start: startOrig, end: endOrig });
    searchFrom = matchIdx + normQuery.length;
  }

  return ranges;
}

export function markdownToSearchablePlainText(markdown: string): string {
  if (!markdown) return '';
  return markdown
    .replace(/!\[([^\]]*)\]\([^)]+\)/g, '$1')
    .replace(/`\[([^\]]+)\]\([^)]+\)`/g, '$1')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/^\s{0,3}#{1,6}\s+/gm, '')
    .replace(/^\s*[-*_]{3,}\s*$/gm, ' ')
    .replace(/^\s*>\s?/gm, '')
    .replace(/\|/g, ' ')
    .replace(/[*_`~]+/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function buildSnippet(
  plainText: string,
  range: HighlightRange,
  role: 'user' | 'model',
  contextBefore = 36,
  contextAfter = 58,
): SessionBodySnippet {
  const beforeStart = Math.max(0, range.start - contextBefore);
  const afterEnd = Math.min(plainText.length, range.end + contextAfter);

  const rawBefore = plainText.slice(beforeStart, range.start);
  const rawAfter = plainText.slice(range.end, afterEnd);

  const cleanBefore =
    beforeStart > 0 && rawBefore.includes(' ')
      ? `…${rawBefore.slice(rawBefore.indexOf(' ') + 1)}`
      : beforeStart > 0
        ? `…${rawBefore}`
        : rawBefore;

  const cleanAfter =
    afterEnd < plainText.length && rawAfter.includes(' ')
      ? `${rawAfter.slice(0, rawAfter.lastIndexOf(' '))}…`
      : afterEnd < plainText.length
        ? `${rawAfter}…`
        : rawAfter;

  return {
    before: cleanBefore,
    match: plainText.slice(range.start, range.end),
    after: cleanAfter,
    role,
  };
}

export function searchEditorialSessions(
  sessions: ChatSession[],
  query: string,
): SessionSearchResult[] {
  const normQuery = normalizeSearchQuery(query);
  if (!normQuery) {
    return sessions.map((session) => ({
      session,
      titleRanges: [],
      bodyMatchCount: 0,
      snippet: null,
    }));
  }

  const results: SessionSearchResult[] = [];

  for (const session of sessions) {
    const titleRanges = findHighlightRanges(session.title, query);
    let bodyMatchCount = 0;
    let firstSnippet: SessionBodySnippet | null = null;

    for (const msg of session.messages) {
      if (msg.error || !msg.text.trim()) continue;

      const cleanCandidate =
        msg.role === 'model'
          ? stripAuditScaffoldingToCleanArticle(msg.text) || msg.text
          : msg.text;

      const cleanPlain = markdownToSearchablePlainText(cleanCandidate);
      let ranges = findHighlightRanges(cleanPlain, query);
      let plainForSnippet = cleanPlain;

      if (ranges.length === 0 && msg.role === 'model') {
        const fullPlain = markdownToSearchablePlainText(msg.text);
        const fullRanges = findHighlightRanges(fullPlain, query);
        if (fullRanges.length > 0) {
          ranges = fullRanges;
          plainForSnippet = fullPlain;
        }
      }

      if (ranges.length > 0) {
        bodyMatchCount += ranges.length;
        if (!firstSnippet) {
          firstSnippet = buildSnippet(plainForSnippet, ranges[0], msg.role);
        }
      }
    }

    if (titleRanges.length > 0 || bodyMatchCount > 0) {
      results.push({
        session,
        titleRanges,
        bodyMatchCount,
        snippet: firstSnippet,
      });
    }
  }

  // Prioritize title matches first while preserving updatedAt recency within each group
  results.sort((a, b) => {
    const aTitle = a.titleRanges.length > 0 ? 1 : 0;
    const bTitle = b.titleRanges.length > 0 ? 1 : 0;
    if (aTitle !== bTitle) return bTitle - aTitle;
    return b.session.updatedAt - a.session.updatedAt;
  });

  return results;
}
