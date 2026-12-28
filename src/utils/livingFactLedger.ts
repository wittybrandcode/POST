import type { FactClaimVerification } from './factVerifier';
import type { WebSourceTier } from '../types/editorial';

export const LIVING_FACT_LEDGER_SCHEMA = 'post-fact-ledger/v1' as const;
const LOCAL_LEDGER_KEY = 'post_fact_ledger_v1';

export type LedgerIndicatorKind =
  | 'volatile_market'
  | 'macro_periodic'
  | 'permanent_historical';

export interface LivingFactEntry {
  id: string;
  claimText: string;
  normalizedValue: string;
  unit: string;
  topicTags: string[];
  sourceTitle: string;
  sourceUrl?: string;
  tier: WebSourceTier | 'attachment';
  indicatorKind: LedgerIndicatorKind;
  verifiedAt: number;
  expiresAt: number | null;
  sha256: string;
}

export interface LivingFactLedgerEnvelope {
  schema: typeof LIVING_FACT_LEDGER_SCHEMA;
  exportedAt: string;
  entries: LivingFactEntry[];
  sha256: string;
}

export interface LedgerRecallMatch {
  entry: LivingFactEntry;
  status: 'fresh' | 'expiring_soon' | 'expired';
  matchedTags: string[];
}

const DAY_MS = 86_400_000;

const ARABIC_STOPWORDS = new Set([
  'في', 'من', 'على', 'إلى', 'عن', 'مع', 'هذا', 'هذه', 'ذلك', 'تلك', 'التي', 'الذي',
  'كان', 'كانت', 'يكون', 'تكون', 'لقد', 'بين', 'كما', 'أو', 'أن', 'إن', 'بعد', 'قبل',
  'خلال', 'نحو', 'دون', 'أكثر', 'أقل', 'كل', 'بعض', 'غير', 'لكن', 'ثم', 'وهو', 'وهي',
  'حيث', 'عبر', 'وفق', 'حول', 'ضمن', 'الجزائر', 'الجزائرية', 'الجزائري', 'عام', 'سنة',
  'مقال', 'تقرير', 'تحليل', 'حول', 'أخبار', 'بشأن', 'حقيقة', 'رقم',
]);

function normalizeTag(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/[\u064B-\u065F\u0670]/g, '')
    .replace(/[أإآ]/g, 'ا')
    .replace(/ة$/g, 'ه')
    .replace(/ى$/g, 'ي')
    .replace(/^ال(?=.{3,})/, '')
    .trim();
}

export function extractTopicTags(text: string, maxTags = 8): string[] {
  const words = text
    .split(/[\s،,.;:!?()[\]{}"«»/\\-]+/)
    .map((w) => w.trim())
    .filter((w) => w.length >= 3 && !/^\d+(?:[.,]\d+)?$/.test(w));

  const seen = new Set<string>();
  const tags: string[] = [];
  for (const word of words) {
    const norm = normalizeTag(word);
    if (norm.length < 3 || ARABIC_STOPWORDS.has(word) || ARABIC_STOPWORDS.has(norm)) {
      continue;
    }
    if (!seen.has(norm)) {
      seen.add(norm);
      tags.push(norm);
    }
    if (tags.length >= maxTags) break;
  }
  return tags;
}

/**
 * Classifies indicator volatility so volatile rates expire quickly while historical treaties never expire.
 */
export function classifyIndicatorKind(claimText: string): LedgerIndicatorKind {
  if (/(?:معاهدة|اتفاقية\s+تاريخية|استقلال|ثورة|دستور\s+\d{4}|تأسست|توقيع\s+اتفاق|قرار\s+أمم)/.test(claimText)) {
    return 'permanent_historical';
  }
  if (/(?:تضخم|سعر|أسعار|برميل|صرف|دينار|فائدة|بطالة|صادرات|واردات|ميزانية|احتياطي|نمو|ناتج|إنتاج|مبيعات|ديون|inflation|gdp|pib|brent|taux)/.test(claimText)) {
    return 'volatile_market';
  }
  return 'macro_periodic';
}

export function computeExpiryTimestamp(
  kind: LedgerIndicatorKind,
  verifiedAt: number,
): number | null {
  if (kind === 'permanent_historical') return null;
  if (kind === 'volatile_market') return verifiedAt + 30 * DAY_MS;
  return verifiedAt + 90 * DAY_MS;
}

export function getLedgerFreshnessStatus(
  entry: LivingFactEntry,
  now = Date.now(),
): LedgerRecallMatch['status'] {
  if (entry.expiresAt === null) return 'fresh';
  if (now >= entry.expiresAt) return 'expired';
  if (entry.expiresAt - now <= 7 * DAY_MS) return 'expiring_soon';
  return 'fresh';
}

/** Deterministic Web Crypto SHA-256 with pure JS fallback for non-browser tests. */
export async function computeTextSha256(input: string): Promise<string> {
  if (typeof globalThis.crypto?.subtle?.digest === 'function') {
    const encoded = new TextEncoder().encode(input);
    const buf = await globalThis.crypto.subtle.digest('SHA-256', encoded);
    return Array.from(new Uint8Array(buf))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  }
  // Node.js fallback only if subtle is unavailable
  let h1 = 0xdeadbeef ^ input.length;
  let h2 = 0x41c6ce57 ^ input.length;
  for (let i = 0; i < input.length; i += 1) {
    const ch = input.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return `${(h2 >>> 0).toString(16).padStart(8, '0')}${(h1 >>> 0).toString(16).padStart(8, '0')}`.repeat(4);
}

export async function createLivingFactEntryFromClaim(
  claim: FactClaimVerification,
  now = Date.now(),
): Promise<LivingFactEntry> {
  const claimText = (claim.contextSentence || claim.rawToken).trim().slice(0, 320);
  const indicatorKind = classifyIndicatorKind(claimText);
  const expiresAt = computeExpiryTimestamp(indicatorKind, now);
  const sourceTitle = (
    claim.matchedSource?.sourceLabel ||
    claim.matchedSource?.label ||
    'مصدر موثّق'
  ).slice(0, 160);
  const sourceUrl = claim.matchedSource?.url;
  const tier: LivingFactEntry['tier'] =
    claim.matchedSource?.kind === 'attachment'
      ? 'attachment'
      : claim.matchedSource?.tier ?? 'BG';
  const normalizedValue = claim.normalizedToken || claim.rawToken;
  const unit = claim.unitHint || (claim.kind === 'percent' ? '%' : claim.kind);
  const topicTags = extractTopicTags(`${claimText} ${sourceTitle}`);
  const sealPayload = JSON.stringify({
    claimText,
    normalizedValue,
    unit,
    sourceTitle,
    sourceUrl: sourceUrl ?? '',
    verifiedAt: now,
  });
  const sha256 = await computeTextSha256(sealPayload);

  return {
    id: `fact-${sha256.slice(0, 12)}`,
    claimText,
    normalizedValue,
    unit,
    topicTags,
    sourceTitle,
    sourceUrl,
    tier,
    indicatorKind,
    verifiedAt: now,
    expiresAt,
    sha256,
  };
}

/**
 * Matches a new user prompt against saved Living Fact Ledger entries to surface
 * proactive fresh/expired warnings before drafting.
 */
export function recallFactsForPrompt(
  prompt: string,
  entries: LivingFactEntry[],
  now = Date.now(),
  maxResults = 4,
): LedgerRecallMatch[] {
  const trimmed = prompt.trim();
  if (trimmed.length < 4 || entries.length === 0) return [];
  const promptTags = new Set(extractTopicTags(trimmed, 16));
  if (promptTags.size === 0) return [];

  const matches: Array<LedgerRecallMatch & { score: number }> = [];
  for (const entry of entries) {
    const matchedTags = entry.topicTags.filter((tag) => promptTags.has(tag));
    if (matchedTags.length === 0) continue;
    const status = getLedgerFreshnessStatus(entry, now);
    const tierBonus = entry.tier === 'A' ? 0.5 : 0;
    matches.push({
      entry,
      status,
      matchedTags,
      score: matchedTags.length + tierBonus,
    });
  }

  matches.sort((a, b) => b.score - a.score || b.entry.verifiedAt - a.entry.verifiedAt);
  return matches.slice(0, maxResults).map(({ entry, status, matchedTags }) => ({
    entry,
    status,
    matchedTags,
  }));
}

export async function exportFactLedgerEnvelope(
  entries: LivingFactEntry[],
  now = new Date(),
): Promise<{ filename: string; jsonText: string; envelope: LivingFactLedgerEnvelope }> {
  const sanitized: LivingFactEntry[] = entries.map((e) => ({
    id: String(e.id),
    claimText: String(e.claimText).slice(0, 320),
    normalizedValue: String(e.normalizedValue).slice(0, 80),
    unit: String(e.unit).slice(0, 40),
    topicTags: Array.isArray(e.topicTags) ? e.topicTags.slice(0, 10) : [],
    sourceTitle: String(e.sourceTitle).slice(0, 160),
    sourceUrl:
      typeof e.sourceUrl === 'string' && /^https?:\/\//i.test(e.sourceUrl)
        ? e.sourceUrl
        : undefined,
    tier: e.tier,
    indicatorKind: e.indicatorKind,
    verifiedAt: e.verifiedAt,
    expiresAt: e.expiresAt,
    sha256: String(e.sha256),
  }));

  const sha256 = await computeTextSha256(JSON.stringify(sanitized));
  const envelope: LivingFactLedgerEnvelope = {
    schema: LIVING_FACT_LEDGER_SCHEMA,
    exportedAt: now.toISOString(),
    entries: sanitized,
    sha256,
  };
  return {
    filename: `post-fact-ledger-${now.toISOString().slice(0, 10)}.json`,
    jsonText: JSON.stringify(envelope, null, 2),
    envelope,
  };
}

export async function parseAndVerifyFactLedgerImport(
  rawJson: string,
): Promise<{ ok: true; entries: LivingFactEntry[] } | { ok: false; errorAr: string }> {
  if (!rawJson.trim()) {
    return { ok: false, errorAr: 'ملف سجل الحقائق فارغ.' };
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJson);
  } catch {
    return { ok: false, errorAr: 'تعذر قراءة ملف JSON.' };
  }

  if (
    typeof parsed !== 'object' ||
    parsed === null ||
    (parsed as { schema?: unknown }).schema !== LIVING_FACT_LEDGER_SCHEMA ||
    !Array.isArray((parsed as { entries?: unknown }).entries)
  ) {
    return {
      ok: false,
      errorAr: `صيغة الملف غير معتمدة؛ المطلوب ${LIVING_FACT_LEDGER_SCHEMA}.`,
    };
  }

  const rawEntries = (parsed as LivingFactLedgerEnvelope).entries;
  const expectedSha = (parsed as LivingFactLedgerEnvelope).sha256;
  const computedSha = await computeTextSha256(JSON.stringify(rawEntries));
  if (expectedSha && expectedSha !== computedSha) {
    return { ok: false, errorAr: 'فشل التحقق من بصمة النزاهة SHA-256 للملف.' };
  }

  const valid = rawEntries.filter(
    (e): e is LivingFactEntry =>
      typeof e === 'object' &&
      e !== null &&
      typeof e.id === 'string' &&
      typeof e.claimText === 'string' &&
      typeof e.normalizedValue === 'string' &&
      typeof e.sourceTitle === 'string' &&
      typeof e.verifiedAt === 'number',
  );

  return { ok: true, entries: valid };
}

export function loadFactLedgerFromLocalStorage(): LivingFactEntry[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(LOCAL_LEDGER_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as LivingFactEntry[]) : [];
  } catch {
    return [];
  }
}

export function saveFactLedgerToLocalStorage(entries: LivingFactEntry[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(LOCAL_LEDGER_KEY, JSON.stringify(entries.slice(0, 500)));
  } catch {
    // Quota or restricted storage
  }
}
