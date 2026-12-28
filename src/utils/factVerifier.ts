import type {
  AttachedEditorialDocument,
  SourceLang,
  WebGroundingSource,
  WebSourceTier,
} from '../types/editorial';
import { splitArticleAndPublishPackage } from './publishToolkit';

export type FactClaimKind = 'year' | 'percent' | 'currency_unit' | 'number';

export type FactMatchStatus = 'matched' | 'approximate' | 'unverified';

export interface ExtractedFactClaim {
  id: string;
  rawToken: string;
  normalizedToken: string;
  numericValue: number;
  kind: FactClaimKind;
  unitScale: number;
  unitHint?: string;
  contextSentence: string;
}

export interface FactVerificationMatchSource {
  kind: 'web_source' | 'attachment';
  label: string;
  url?: string;
  snippet: string;
  pubDate?: string;
  sourceLabel?: string;
  lang?: SourceLang;
  tier?: WebSourceTier;
  retractedOrCorrected?: boolean;
}

export interface FactClaimVerification extends ExtractedFactClaim {
  status: FactMatchStatus;
  statusLabelAr: string;
  matchedSource?: FactVerificationMatchSource;
}

export interface CrossSourceVerificationReport {
  hasReferenceSources: boolean;
  webSourcesSearchedCount: number;
  attachmentsSearchedCount: number;
  totalClaims: number;
  matchedCount: number;
  approximateCount: number;
  unverifiedCount: number;
  coveragePercent: number;
  items: FactClaimVerification[];
}

const ARABIC_INDIC_MAP: Record<string, string> = {
  '٠': '0',
  '١': '1',
  '٢': '2',
  '٣': '3',
  '٤': '4',
  '٥': '5',
  '٦': '6',
  '٧': '7',
  '٨': '8',
  '٩': '9',
  '۰': '0',
  '۱': '1',
  '۲': '2',
  '۳': '3',
  '۴': '4',
  '۵': '5',
  '۶': '6',
  '۷': '7',
  '۸': '8',
  '۹': '9',
};

const UNIT_KEYWORDS_RE =
  /^(?:مليار(?:ات)?|ملايين|مليون|ألف|آلاف|تريليون|دولار(?:اً|ا)?|يورو|دينار(?:اً|ا)?|ريال(?:اً|ا)?|درهم(?:اً|ا)?|جنيه(?:اً|ا)?|طن(?:اً|ا)?|أطنان|برميل(?:اً|ا)?|براميل|ميغاواط|غيغاواط|كيلوواط|كيلومتر(?:اً|ا)?|كم|متر(?:اً|ا)?|هكتار(?:اً|ا)?|نقطة|مقعد(?:اً|ا)?|حصة|سهم(?:اً|ا)?|شركة|موظف(?:اً|ا)?|عاماً|سنة|سنوات|شهراً|أشهر|يوماً|أيام)/;

const MULTIPLIER_BY_UNIT: Array<[RegExp, number]> = [
  [/تريليون/, 1_000_000_000_000],
  [/مليار/, 1_000_000_000],
  [/ملايين|مليون/, 1_000_000],
  [/آلاف|ألف/, 1_000],
];

export function normalizeDigitsAndPunctuation(text: string): string {
  return text
    .replace(/[٠-٩۰-۹]/g, (ch) => ARABIC_INDIC_MAP[ch] ?? ch)
    .replace(/٪/g, '%')
    .replace(/٬/g, ',')
    .replace(/٫/g, '.');
}

function stripAuditAndMeta(markdown: string): string {
  const withoutAudit = markdown
    .replace(/<!--\s*EDITORIAL_AUDIT_START\s*-->[\s\S]*?<!--\s*EDITORIAL_AUDIT_END\s*-->/gi, '')
    .replace(/\[([^\]]+)\]\(editorial-doc:\/\/[^)]+\)/gi, '$1')
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/[*_`~]/g, '');
  const { articleMarkdown } = splitArticleAndPublishPackage(withoutAudit);
  return articleMarkdown.trim();
}

function parseLocalizedNumber(numStr: string): number | null {
  const cleaned = numStr.replace(/[\s,]+/g, '').trim();
  if (!cleaned) return null;
  const val = Number(cleaned);
  return Number.isFinite(val) ? val : null;
}

function resolveUnitScale(unitText: string): number {
  for (const [re, mult] of MULTIPLIER_BY_UNIT) {
    if (re.test(unitText)) return mult;
  }
  return 1;
}

interface ParsedTokenCandidate {
  rawToken: string;
  normalizedToken: string;
  numericValue: number;
  kind: FactClaimKind;
  unitScale: number;
  unitHint?: string;
}

function parseNumberTokensFromSegment(
  segmentText: string,
): ParsedTokenCandidate[] {
  const normalized = normalizeDigitsAndPunctuation(segmentText);
  const results: ParsedTokenCandidate[] = [];

  const tokenRe =
    /(?:^|[^\w.])(\d+(?:,\d{3})*(?:\.\d+)?)(?:\s*(%)|\s+([أ-ي]+(?:\s+[أ-ي]+)?))?/g;
  let match: RegExpExecArray | null;

  while ((match = tokenRe.exec(normalized)) !== null) {
    const numPart = match[1];
    const pctMark = match[2];
    const trailingWords = (match[3] ?? '').trim();

    const parsedNum = parseLocalizedNumber(numPart);
    if (parsedNum === null) continue;

    // Skip section / policy code markers like "5.2" or "2.3"
    const beforeIndex = Math.max(0, match.index - 12);
    const contextBefore = normalized.slice(beforeIndex, match.index + 1);
    if (
      /\d\.\d/.test(numPart) &&
      /(?:المادة|البند|معيار|قانون|§|Gate-)/.test(contextBefore)
    ) {
      continue;
    }

    const firstWord = trailingWords.split(/\s+/)[0] ?? '';
    const secondWord = trailingWords.split(/\s+/)[1] ?? '';
    const unitMatch = UNIT_KEYWORDS_RE.test(firstWord)
      ? secondWord && UNIT_KEYWORDS_RE.test(secondWord)
        ? `${firstWord} ${secondWord}`
        : firstWord
      : '';

    let kind: FactClaimKind = 'number';
    if (pctMark) {
      kind = 'percent';
    } else if (
      Number.isInteger(parsedNum) &&
      parsedNum >= 1950 &&
      parsedNum <= 2040 &&
      !unitMatch
    ) {
      kind = 'year';
    } else if (unitMatch) {
      kind = 'currency_unit';
    }

    // Ignore trivial small integers (1..9) unless percent or explicit unit/currency
    if (
      kind === 'number' &&
      Number.isInteger(parsedNum) &&
      parsedNum >= 0 &&
      parsedNum < 10
    ) {
      continue;
    }

    // Ignore standalone decimal list prefixes or policy numbers (< 10 with 1 decimal without unit/percent)
    if (
      kind === 'number' &&
      parsedNum < 15 &&
      !pctMark &&
      !unitMatch &&
      /^\d+\.\d$/.test(numPart)
    ) {
      continue;
    }

    const unitScale = unitMatch ? resolveUnitScale(unitMatch) : 1;
    const rawToken = pctMark
      ? `${numPart}%`
      : unitMatch
        ? `${numPart} ${unitMatch}`
        : numPart;

    results.push({
      rawToken,
      normalizedToken: rawToken,
      numericValue: parsedNum,
      kind,
      unitScale,
      unitHint: unitMatch || undefined,
    });
  }

  return results;
}

function splitSentencesPreservingDecimals(text: string): string[] {
  const sentences: string[] = [];
  let start = 0;
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (ch === '\n' || ch === '!' || ch === '؟') {
      const part = text.slice(start, i).trim();
      if (part.length >= 6) sentences.push(part);
      start = i + 1;
    } else if (ch === '.') {
      const prev = i > 0 ? text[i - 1] : '';
      const next = i + 1 < text.length ? text[i + 1] : '';
      const isDecimalDot = /[0-9٠-٩۰-۹]/.test(prev) && /[0-9٠-٩۰-۹]/.test(next);
      if (!isDecimalDot) {
        const part = text.slice(start, i).trim();
        if (part.length >= 6) sentences.push(part);
        start = i + 1;
      }
    }
  }
  const tail = text.slice(start).trim();
  if (tail.length >= 6) sentences.push(tail);
  return sentences;
}

export function extractVerifiableArticleClaims(
  articleMarkdown: string,
): ExtractedFactClaim[] {
  const body = stripAuditAndMeta(articleMarkdown);
  if (!body) return [];

  const sentences = splitSentencesPreservingDecimals(body);

  const claims: ExtractedFactClaim[] = [];
  const seenKeys = new Set<string>();

  for (const sentence of sentences) {
    // Skip pure markdown ordered list bullets if line begins with "1."
    const cleanedSentence = sentence.replace(/^\d+[.)]\s+/, '').trim();
    if (!cleanedSentence) continue;

    const candidates = parseNumberTokensFromSegment(cleanedSentence);
    for (const candidate of candidates) {
      const dedupeKey = `${candidate.kind}::${candidate.numericValue * candidate.unitScale}::${candidate.unitHint ?? ''}`;
      if (seenKeys.has(dedupeKey)) continue;
      seenKeys.add(dedupeKey);

      claims.push({
        id: `claim-${claims.length + 1}`,
        rawToken: candidate.rawToken,
        normalizedToken: candidate.normalizedToken,
        numericValue: candidate.numericValue,
        kind: candidate.kind,
        unitScale: candidate.unitScale,
        unitHint: candidate.unitHint,
        contextSentence: cleanedSentence.slice(0, 220),
      });
    }
  }

  return claims.slice(0, 40);
}

interface SearchableCorpusEntry {
  kind: 'web_source' | 'attachment';
  label: string;
  url?: string;
  rawText: string;
  normalizedText: string;
  tokens: ParsedTokenCandidate[];
  pubDate?: string;
  sourceLabel?: string;
  lang?: SourceLang;
  tier?: WebSourceTier;
  retractedOrCorrected?: boolean;
}

function extractExcerptAroundToken(text: string, token: string): string {
  const normalized = normalizeDigitsAndPunctuation(text);
  const idx = normalized.indexOf(token);
  if (idx === -1) {
    return text.slice(0, 140).trim();
  }
  const start = Math.max(0, idx - 48);
  const end = Math.min(normalized.length, idx + token.length + 72);
  const prefix = start > 0 ? '…' : '';
  const suffix = end < normalized.length ? '…' : '';
  return `${prefix}${normalized.slice(start, end).replace(/\s+/g, ' ').trim()}${suffix}`;
}

function matchClaimInCorpus(
  claim: ExtractedFactClaim,
  corpus: SearchableCorpusEntry[],
): { status: FactMatchStatus; matchedSource?: FactVerificationMatchSource } {
  const claimScaled = claim.numericValue * claim.unitScale;
  let approximateCandidate: FactVerificationMatchSource | undefined;

  const buildMatchSource = (
    entry: SearchableCorpusEntry,
    tokenStr: string,
  ): FactVerificationMatchSource => ({
    kind: entry.kind,
    label: entry.label,
    url: entry.url,
    snippet: extractExcerptAroundToken(entry.rawText, tokenStr),
    pubDate: entry.pubDate,
    sourceLabel: entry.sourceLabel,
    lang: entry.lang,
    tier: entry.tier,
    retractedOrCorrected: entry.retractedOrCorrected,
  });

  for (const entry of corpus) {
    for (const cand of entry.tokens) {
      const candScaled = cand.numericValue * cand.unitScale;

      if (claim.kind === 'year') {
        if (cand.numericValue === claim.numericValue) {
          return {
            status: 'matched',
            matchedSource: buildMatchSource(entry, String(cand.numericValue)),
          };
        }
        continue;
      }

      if (claim.kind === 'percent') {
        if (
          cand.kind === 'percent' ||
          Math.abs(cand.numericValue - claim.numericValue) < 0.001
        ) {
          if (Math.abs(cand.numericValue - claim.numericValue) <= 0.01) {
            return {
              status: 'matched',
              matchedSource: buildMatchSource(entry, cand.rawToken),
            };
          }
          if (
            cand.kind === 'percent' &&
            claim.numericValue > 0 &&
            Math.abs(cand.numericValue - claim.numericValue) /
              claim.numericValue <=
              0.05 &&
            !approximateCandidate
          ) {
            approximateCandidate = buildMatchSource(entry, cand.rawToken);
          }
        }
        continue;
      }

      // General numeric / currency / unit match (supports unit scaling, e.g., 1.5 مليار == 1500 مليون)
      if (Math.abs(candScaled - claimScaled) <= Math.max(0.001, claimScaled * 1e-6)) {
        return {
          status: 'matched',
          matchedSource: buildMatchSource(entry, cand.rawToken),
        };
      }

      // Check approximate tolerance (<= 5% diff and compatible scale or >= 10)
      if (
        claimScaled >= 10 &&
        cand.kind !== 'year' &&
        Math.abs(candScaled - claimScaled) / claimScaled <= 0.05 &&
        !approximateCandidate
      ) {
        approximateCandidate = buildMatchSource(entry, cand.rawToken);
      }
    }
  }

  if (approximateCandidate) {
    return { status: 'approximate', matchedSource: approximateCandidate };
  }

  return { status: 'unverified' };
}

export function verifyArticleClaimsAgainstSources(params: {
  articleMarkdown: string;
  webSources?: WebGroundingSource[];
  attachments?: AttachedEditorialDocument[];
}): CrossSourceVerificationReport {
  const { articleMarkdown, webSources = [], attachments = [] } = params;
  const claims = extractVerifiableArticleClaims(articleMarkdown);

  const corpus: SearchableCorpusEntry[] = [];

  for (const src of webSources) {
    const rawText = `${src.title ?? ''} ${src.snippet ?? ''}`.trim() || (src.url ?? '').trim();
    if (!rawText) continue;
    corpus.push({
      kind: 'web_source',
      label: src.title || src.url,
      url: src.url,
      rawText,
      normalizedText: normalizeDigitsAndPunctuation(rawText),
      tokens: parseNumberTokensFromSegment(rawText),
      pubDate: src.pubDate,
      sourceLabel: src.sourceLabel,
      lang: src.lang,
      tier: src.tier,
      retractedOrCorrected: src.retractedOrCorrected,
    });
  }

  let searchableAttachmentsCount = 0;
  for (const doc of attachments) {
    const rawText = (doc.text ?? '').trim();
    if (!rawText) continue;
    searchableAttachmentsCount += 1;
    corpus.push({
      kind: 'attachment',
      label: doc.name,
      rawText,
      normalizedText: normalizeDigitsAndPunctuation(rawText),
      tokens: parseNumberTokensFromSegment(rawText),
    });
  }

  const hasReferenceSources = corpus.length > 0;

  let matchedCount = 0;
  let approximateCount = 0;
  let unverifiedCount = 0;

  const items: FactClaimVerification[] = claims.map((claim) => {
    const res = hasReferenceSources
      ? matchClaimInCorpus(claim, corpus)
      : { status: 'unverified' as FactMatchStatus };

    if (res.status === 'matched') {
      matchedCount += 1;
    } else if (res.status === 'approximate') {
      approximateCount += 1;
    } else {
      unverifiedCount += 1;
    }

    const statusLabelAr =
      res.status === 'matched'
        ? 'مطابق للمصدر'
        : res.status === 'approximate'
          ? 'تطابق تقريبي (تحقق من التقريب)'
          : hasReferenceSources
            ? 'غير وارد في المصادر المرفقة (5.2)'
            : 'يتطلب إرفاق مصدر أو بحث حي (5.2)';

    return {
      ...claim,
      status: res.status,
      statusLabelAr,
      matchedSource: res.matchedSource,
    };
  });

  const totalClaims = claims.length;
  const coveragePercent =
    totalClaims > 0
      ? Math.round(((matchedCount + approximateCount) / totalClaims) * 100)
      : 100;

  return {
    hasReferenceSources,
    webSourcesSearchedCount: webSources.length,
    attachmentsSearchedCount: searchableAttachmentsCount,
    totalClaims,
    matchedCount,
    approximateCount,
    unverifiedCount,
    coveragePercent,
    items,
  };
}
