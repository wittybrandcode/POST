import {
  parseMarkdownBlocksWithSpans,
  type MarkdownBlockWithSpan,
} from './markdownParser';
import {
  hasAuditAnnotations,
  partitionMarkdownAuditLines,
  stripAuditScaffoldingToCleanArticle,
} from './editorialRules';
import { splitArticleAndPublishPackage } from './publishToolkit';
import { findHighlightRanges } from './search';

export interface EditableArticleSegment {
  blockIndex: number;
  type: 'paragraph' | 'blockquote' | 'ul' | 'ol';
  start: number;
  end: number;
  raw: string;
}

const EDITABLE_BLOCK_TYPES = new Set(['paragraph', 'blockquote', 'ul', 'ol']);

export function isEditableBlockType(
  type: MarkdownBlockWithSpan['block']['type'],
): type is EditableArticleSegment['type'] {
  return EDITABLE_BLOCK_TYPES.has(type);
}

export function extractEditableSegments(
  articleMarkdown: string,
): EditableArticleSegment[] {
  const spans = parseMarkdownBlocksWithSpans(articleMarkdown);
  const segments: EditableArticleSegment[] = [];

  spans.forEach((item, blockIndex) => {
    if (isEditableBlockType(item.block.type) && item.raw.trim().length > 0) {
      segments.push({
        blockIndex,
        type: item.block.type,
        start: item.start,
        end: item.end,
        raw: item.raw,
      });
    }
  });

  return segments;
}

export function findSegmentContainingMatch(
  articleMarkdown: string,
  needle: string,
): EditableArticleSegment | null {
  const cleaned = needle.trim();
  if (!cleaned) return null;

  const segments = extractEditableSegments(articleMarkdown);
  for (const seg of segments) {
    if (seg.raw.includes(cleaned)) {
      return seg;
    }
  }

  for (const seg of segments) {
    if (findHighlightRanges(seg.raw, cleaned).length > 0) {
      return seg;
    }
  }

  return null;
}

export function getSurroundingSegmentsContext(
  articleMarkdown: string,
  targetStart: number,
  targetEnd: number,
): { before: string; after: string } {
  const normalized = articleMarkdown.replace(/\r\n/g, '\n');
  const before = normalized
    .slice(Math.max(0, targetStart - 700), targetStart)
    .trim();
  const after = normalized
    .slice(targetEnd, Math.min(normalized.length, targetEnd + 700))
    .trim();
  return { before, after };
}

export function normalizeRewrittenSegment(rawOutput: string): string {
  let cleaned = rawOutput.replace(/\r\n/g, '\n').trim();

  // Strip accidental fenced markdown wrappers
  const fencedMatch = cleaned.match(/^```(?:markdown|md)?\s*\n([\s\S]*?)\n```$/i);
  if (fencedMatch?.[1]) {
    cleaned = fencedMatch[1].trim();
  }

  // Strip accidental single enclosing quotes added by model
  if (
    (cleaned.startsWith('«') && cleaned.endsWith('»')) ||
    (cleaned.startsWith('"') && cleaned.endsWith('"'))
  ) {
    cleaned = cleaned.slice(1, -1).trim();
  }

  return cleaned;
}

export function applySegmentReplacement(
  fullMarkdown: string,
  segmentStart: number,
  segmentEnd: number,
  replacementRaw: string,
  expectedSegmentRaw?: string,
): string {
  const cleanReplacement = normalizeRewrittenSegment(replacementRaw);
  if (!cleanReplacement) return fullMarkdown;

  const normalizedFull = fullMarkdown.replace(/\r\n/g, '\n');
  const { articleMarkdown } = splitArticleAndPublishPackage(normalizedFull);
  const normalizedBody = articleMarkdown.replace(/\r\n/g, '\n');

  if (
    segmentStart >= 0 &&
    segmentEnd <= normalizedBody.length &&
    segmentStart < segmentEnd
  ) {
    const bodyOffset = normalizedFull.indexOf(normalizedBody);
    if (bodyOffset >= 0) {
      const fullStart = bodyOffset + segmentStart;
      const fullEnd = bodyOffset + segmentEnd;
      if (
        !expectedSegmentRaw ||
        normalizedFull.slice(fullStart, fullEnd) === expectedSegmentRaw
      ) {
        return (
          normalizedFull.slice(0, fullStart) +
          cleanReplacement +
          normalizedFull.slice(fullEnd)
        );
      }
    }
  }

  if (expectedSegmentRaw) {
    const exactIdx = normalizedFull.indexOf(expectedSegmentRaw);
    if (exactIdx >= 0) {
      return (
        normalizedFull.slice(0, exactIdx) +
        cleanReplacement +
        normalizedFull.slice(exactIdx + expectedSegmentRaw.length)
      );
    }
  }

  return fullMarkdown;
}

export function extractAuditWrapperSections(rawFullText: string): {
  topCard: string;
  appendixSections: string;
} {
  const { lines, zones } = partitionMarkdownAuditLines(rawFullText);
  const topCardLines: string[] = [];
  const appendixLines: string[] = [];

  for (let i = 0; i < lines.length; i += 1) {
    if (zones[i] === 'top_card') {
      topCardLines.push(lines[i]);
    } else if (zones[i] === 'appendix') {
      appendixLines.push(lines[i]);
    }
  }

  return {
    topCard: topCardLines.join('\n').trim(),
    appendixSections: appendixLines.join('\n').trim(),
  };
}

export function mergeCleanedEditIntoRawMessage(
  rawFullText: string,
  editedText: string,
): string {
  const normalizedRaw = rawFullText.replace(/\r\n/g, '\n');
  const normalizedEdited = editedText.replace(/\r\n/g, '\n');

  if (
    !hasAuditAnnotations(normalizedRaw) ||
    hasAuditAnnotations(normalizedEdited)
  ) {
    return normalizedEdited;
  }

  const { topCard, appendixSections } = extractAuditWrapperSections(normalizedRaw);
  if (!topCard && !appendixSections) {
    return normalizedEdited;
  }

  const publishHeadingMatch = normalizedEdited.match(
    /(?:^|\n)(?:\s*(?:-{3,}|\*{3,}|_{3,})\s*\n+)?(\s*(?:#{1,4}\s*)?(?:\*\*)?حزمة\s+النشر\s+الجاهزة(?:\*\*)?\s*(?:\n|$)[\s\S]*)$/u,
  );

  let editedBody = normalizedEdited.trim();
  let editedPackage = '';
  if (publishHeadingMatch && publishHeadingMatch.index !== undefined) {
    editedBody = normalizedEdited.slice(0, publishHeadingMatch.index).trim();
    editedPackage = normalizedEdited.slice(publishHeadingMatch.index).trim();
  }

  return [topCard, editedBody, appendixSections, editedPackage]
    .filter((part) => part.trim().length > 0)
    .join('\n\n')
    .trim();
}

export function applySegmentReplacementPreservingAudit(params: {
  rawFullText: string;
  displayBaseText: string;
  segmentStart: number;
  segmentEnd: number;
  replacementRaw: string;
  expectedSegmentRaw?: string;
}): string {
  const {
    rawFullText,
    displayBaseText,
    segmentStart,
    segmentEnd,
    replacementRaw,
    expectedSegmentRaw,
  } = params;
  const cleanReplacement = normalizeRewrittenSegment(replacementRaw);
  if (!cleanReplacement) return rawFullText;

  const normalizedFull = rawFullText.replace(/\r\n/g, '\n');
  const normalizedDisplay = displayBaseText.replace(/\r\n/g, '\n');

  if (normalizedFull === normalizedDisplay) {
    return applySegmentReplacement(
      normalizedFull,
      segmentStart,
      segmentEnd,
      cleanReplacement,
      expectedSegmentRaw,
    );
  }

  // Locate matching editable segment inside the article-only spans of rawFullText
  // Keep leading characters un-trimmed so span.start / span.end stay 1:1 with normalizedFull
  const { lines, zones } = partitionMarkdownAuditLines(normalizedFull);
  const bodyLines = lines.map((line, idx) =>
    zones[idx] === 'article' ? line : ' '.repeat(line.length),
  );
  const maskedBodyForOffsets = bodyLines.join('\n');
  const pkgMatch = maskedBodyForOffsets.match(
    /(?:^|\n)(?:\s*(?:-{3,}|\*{3,}|_{3,})\s*\n+)?\s*(?:#{1,4}\s*)?(?:\*\*)?حزمة\s+النشر\s+الجاهزة(?:\*\*)?\s*(?:\n|$)/u,
  );
  const rawArticleOnly =
    pkgMatch && pkgMatch.index !== undefined
      ? maskedBodyForOffsets.slice(0, pkgMatch.index)
      : maskedBodyForOffsets;

  const normalizedExpected = expectedSegmentRaw
    ? expectedSegmentRaw.replace(/\s+/g, ' ').trim()
    : '';
  const rawSpans = parseMarkdownBlocksWithSpans(rawArticleOnly);

  if (normalizedExpected) {
    for (const span of rawSpans) {
      if (!isEditableBlockType(span.block.type)) continue;
      if (span.raw === expectedSegmentRaw) {
        return (
          normalizedFull.slice(0, span.start) +
          cleanReplacement +
          normalizedFull.slice(span.end)
        );
      }
      const cleanBlock = stripAuditScaffoldingToCleanArticle(span.raw)
        .replace(/\s+/g, ' ')
        .trim();
      if (cleanBlock && cleanBlock === normalizedExpected) {
        return (
          normalizedFull.slice(0, span.start) +
          cleanReplacement +
          normalizedFull.slice(span.end)
        );
      }
    }
  }

  // Fallback: replace within displayed clean view, then preserve audit top card & appendix sections
  const updatedDisplay = applySegmentReplacement(
    normalizedDisplay,
    segmentStart,
    segmentEnd,
    cleanReplacement,
    expectedSegmentRaw,
  );
  if (updatedDisplay === normalizedDisplay) {
    return rawFullText;
  }
  return mergeCleanedEditIntoRawMessage(normalizedFull, updatedDisplay);
}

export function replaceMatchedTextInArticleBody(
  rawFullText: string,
  matchedText: string,
  replacement: string,
): string {
  if (!matchedText || !replacement) return rawFullText;
  const { lines, zones } = partitionMarkdownAuditLines(rawFullText);
  let replaced = false;
  const nextLines = lines.map((line, idx) => {
    if (!replaced && zones[idx] === 'article' && line.includes(matchedText)) {
      replaced = true;
      return line.replace(matchedText, replacement);
    }
    return line;
  });
  return replaced ? nextLines.join('\n') : rawFullText;
}
