import type {
  CorroboratedFigure,
  SourceContradiction,
  SourceFreshnessLevel,
  SourceLang,
  WebGroundingSource,
  WebSourceTier,
} from '../../src/types/editorial.ts';
import { fetchPublicUrlSafe, isSafePublicHttpUrl } from '../security.ts';
import { isRetractedOrCorrectedHeadline } from './tierAFeeds.ts';

export type FreshnessLevel = SourceFreshnessLevel;

export interface ResearchItemLike {
  title: string;
  url: string;
  source: string;
  pubDate: string;
  snippet: string;
  bodyExcerpt?: string;
  tier?: WebSourceTier;
  engine?: string;
  lang?: SourceLang;
  retractedOrCorrected?: boolean;
}

const DEFAULT_HEADERS = {
  'User-Agent':
    'Mozilla/5.0 (compatible; POST-Editorial-Research/1.0; +https://github.com)',
  Accept: 'application/json, text/plain, */*',
};

export function classifyFreshnessLevel(
  pubDate: string,
  nowMs = Date.now(),
): FreshnessLevel {
  if (!pubDate?.trim()) return 'undated';
  const parsed = Date.parse(pubDate);
  if (Number.isNaN(parsed)) {
    const yearMatch = pubDate.match(/\b(20\d{2}|19\d{2})\b/);
    if (!yearMatch) return 'undated';
    const year = Number.parseInt(yearMatch[1], 10);
    const currentYear = new Date(nowMs).getUTCFullYear();
    if (year >= currentYear) return 'recent';
    return 'archive';
  }
  const ageDays = (nowMs - parsed) / (1000 * 60 * 60 * 24);
  if (ageDays <= 3) return 'breaking';
  if (ageDays <= 90) return 'recent';
  if (ageDays <= 180) return 'aging';
  return 'archive';
}

export function getFreshnessLabelAr(level: FreshnessLevel): string {
  switch (level) {
    case 'breaking':
      return 'عاجل (≤72 ساعة)';
    case 'recent':
      return 'حديث (≤90 يوماً)';
    case 'aging':
      return 'متقادم جزئياً (91–180 يوماً)';
    case 'archive':
      return 'أرشيفي (>180 يوماً)';
    default:
      return 'غير مؤرخ';
  }
}

function getHostnameSafe(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./i, '').toLowerCase();
  } catch {
    return '';
  }
}

export type CorroboratedNumber = CorroboratedFigure;

const ARABIC_DIGIT_MAP: Record<string, string> = {
  '٠': '0', '١': '1', '٢': '2', '٣': '3', '٤': '4',
  '٥': '5', '٦': '6', '٧': '7', '٨': '8', '٩': '9',
  '۰': '0', '۱': '1', '۲': '2', '۳': '3', '۴': '4',
  '۵': '5', '۶': '6', '۷': '7', '۸': '8', '۹': '9',
};

function normalizeResearchDigits(input: string): string {
  return input
    .replace(/[٠-٩۰-۹]/g, (ch) => ARABIC_DIGIT_MAP[ch] ?? ch)
    .replace(/٪/g, '%')
    .replace(/٫/g, '.')
    .replace(/٬/g, ',');
}

interface ParsedResearchClaim {
  token: string;
  canonicalKey: string;
  numericValue: number;
  unitKind: 'percent' | 'currency_scale' | 'number';
  excerpt: string;
  year?: string;
}

const SCALE_MULT_RE: Array<[RegExp, number]> = [
  [/تريليون|trillion/i, 1_000_000_000_000],
  [/مليار|milliards?|billions?|\bbn\b/i, 1_000_000_000],
  [/ملايين|مليون|millions?|\bmn\b/i, 1_000_000],
  [/آلاف|ألف|mille|thousands?/i, 1_000],
];

const CANONICAL_TOPIC_MAP: Array<{ id: string; labelAr: string; re: RegExp }> = [
  { id: 'inflation', labelAr: 'التضخم', re: /تضخم|inflation/i },
  { id: 'growth', labelAr: 'النمو / الناتج المحلي', re: /نمو|الناتج\s+المحلي|croissance|growth|\bgdp\b|\bpib\b/i },
  { id: 'gas', labelAr: 'الغاز', re: /غاز|\bgaz\b|\bgas\b|\blng\b|\bgnl\b/i },
  { id: 'oil', labelAr: 'النفط', re: /نفط|بترول|pétrole|\boil\b|hydrocarbures/i },
  { id: 'exports', labelAr: 'الصادرات', re: /صادرات|تصدير|exportations|exports/i },
  { id: 'imports', labelAr: 'الواردات', re: /واردات|استيراد|importations|imports/i },
  { id: 'budget', labelAr: 'الميزانية', re: /ميزانية|budget/i },
  { id: 'deficit', labelAr: 'العجز', re: /عجز|déficit|deficit/i },
  { id: 'debt', labelAr: 'الديون', re: /ديون|مديونية|dette|\bdebt\b/i },
  { id: 'production', labelAr: 'الإنتاج', re: /إنتاج|production/i },
  { id: 'investment', labelAr: 'الاستثمار', re: /استثمار|investissement|investment/i },
  { id: 'rate', labelAr: 'سعر الفائدة', re: /فائدة|taux\s+directeur|interest\s+rate/i },
  { id: 'unemployment', labelAr: 'البطالة', re: /بطالة|chômage|unemployment/i },
];

function extractCanonicalTopics(text: string): Map<string, string> {
  const matched = new Map<string, string>();
  for (const entry of CANONICAL_TOPIC_MAP) {
    if (entry.re.test(text)) {
      matched.set(entry.id, entry.labelAr);
    }
  }
  return matched;
}

function extractNormalizedClaims(text: string): ParsedResearchClaim[] {
  const normalized = normalizeResearchDigits(text);
  const claims: ParsedResearchClaim[] = [];
  const tokenRe =
    /(\d+(?:[.,]\d+)?)\s*(%|مليار(?:ات)?|مليون|ملايين|ألف|آلاف|تريليون|milliards?|millions?|billions?|thousands?|mille|bn|mn|USD|EUR|دولار|يورو|دينار)?/gi;

  const yearMatch = normalized.match(/\b(19|20)\d{2}\b/);
  const defaultYear = yearMatch?.[0];

  for (const match of normalized.matchAll(tokenRe)) {
    const rawNum = match[1];
    const unitRaw = (match[2] ?? '').trim();
    const fullToken = `${rawNum}${unitRaw ? (unitRaw === '%' ? '%' : ` ${unitRaw}`) : ''}`.trim();
    if (/^\d$/.test(fullToken)) continue;
    if (/^(19|20)\d{2}$/.test(rawNum) && !unitRaw) continue;

    // Handle French/Arabic decimal comma (e.g., 4,2%) vs thousands comma (e.g., 1,200)
    const numericStr =
      /,\d{1,2}$/.test(rawNum) && !rawNum.includes('.')
        ? rawNum.replace(',', '.')
        : rawNum.replace(/,/g, '');
    const baseValue = Number(numericStr);
    if (!Number.isFinite(baseValue) || baseValue <= 0) continue;

    let unitKind: 'percent' | 'currency_scale' | 'number' = 'number';
    let multiplier = 1;
    if (unitRaw === '%') {
      unitKind = 'percent';
    } else if (unitRaw) {
      for (const [re, mult] of SCALE_MULT_RE) {
        if (re.test(unitRaw)) {
          multiplier = mult;
          unitKind = 'currency_scale';
          break;
        }
      }
      if (unitKind === 'number' && /^(USD|EUR|دولار|يورو|دينار)$/i.test(unitRaw)) {
        unitKind = 'currency_scale';
      }
    }

    const scaled = baseValue * multiplier;
    const rounded = Math.round(scaled * 100) / 100;
    const canonicalKey = `${unitKind}:${rounded}`;
    const idx = match.index ?? 0;
    const start = Math.max(0, idx - 36);
    const end = Math.min(normalized.length, idx + match[0].length + 56);
    const excerpt = normalized.slice(start, end).replace(/\s+/g, ' ').trim();

    claims.push({
      token: fullToken,
      canonicalKey,
      numericValue: scaled,
      unitKind,
      excerpt,
      year: defaultYear,
    });
  }

  return claims;
}

/**
 * Finds numeric figures/percentages appearing across at least 2 independent domains
 * (normalized across Arabic, French, and English digits and scale words)
 * so the writer model and editor can distinguish corroborated facts from single-source claims.
 */
export function findCorroboratedNumbers(
  items: ResearchItemLike[],
  maxResults = 10,
): CorroboratedFigure[] {
  const groups = new Map<
    string,
    { token: string; numericValue: number; unitKind: 'percent' | 'currency_scale' | 'number'; domains: Set<string> }
  >();

  for (const item of items) {
    const domain = getHostnameSafe(item.url);
    if (!domain) continue;
    const text = `${item.title} ${item.snippet} ${item.bodyExcerpt ?? ''}`;
    const claims = extractNormalizedClaims(text);
    const seenKeys = new Set<string>();
    for (const claim of claims) {
      if (seenKeys.has(claim.canonicalKey)) continue;
      seenKeys.add(claim.canonicalKey);
      const existing = groups.get(claim.canonicalKey);
      if (existing) {
        existing.domains.add(domain);
      } else {
        groups.set(claim.canonicalKey, {
          token: claim.token,
          numericValue: claim.numericValue,
          unitKind: claim.unitKind,
          domains: new Set([domain]),
        });
      }
    }
  }

  return Array.from(groups.values())
    .filter((g) => g.domains.size >= 2)
    .map((g) => ({
      token: g.token,
      domainCount: g.domains.size,
      domains: Array.from(g.domains).slice(0, 4),
      numericValue: g.numericValue,
      unitKind: g.unitKind,
    }))
    .sort((a, b) => b.domainCount - a.domainCount)
    .slice(0, maxResults);
}

/**
 * Detects potential numeric contradictions between two independent domains
 * sharing the same topic keyword (e.g., inflation or gas exports) and unit kind
 * with a non-trivial divergence (> 2% and <= 65% relative delta).
 */
export function detectSourceContradictions(
  items: ResearchItemLike[],
  maxResults = 5,
): SourceContradiction[] {
  const indexed = items
    .map((item) => {
      const domain = getHostnameSafe(item.url);
      if (!domain || item.tier === 'BG') return null;
      const text = `${item.title} ${item.snippet} ${item.bodyExcerpt ?? ''}`;
      const topicMatches = extractCanonicalTopics(text);
      if (topicMatches.size === 0) return null;
      const claims = extractNormalizedClaims(text).filter(
        (c) => c.unitKind === 'percent' || c.unitKind === 'currency_scale',
      );
      if (claims.length === 0) return null;
      return { item, domain, topics: topicMatches, claims };
    })
    .filter((x): x is NonNullable<typeof x> => x !== null);

  const contradictions: SourceContradiction[] = [];
  const seenPairs = new Set<string>();

  for (let i = 0; i < indexed.length; i += 1) {
    for (let j = i + 1; j < indexed.length; j += 1) {
      const a = indexed[i];
      const b = indexed[j];
      if (a.domain === b.domain) continue;

      const sharedTopicId = Array.from(a.topics.keys()).find((id) =>
        b.topics.has(id),
      );
      if (!sharedTopicId) continue;
      const sharedTopic = a.topics.get(sharedTopicId) ?? sharedTopicId;

      for (const ca of a.claims) {
        for (const cb of b.claims) {
          if (ca.unitKind !== cb.unitKind) continue;
          if (ca.unitKind === 'number') continue;
          if (ca.year && cb.year && ca.year !== cb.year) continue;
          const unitKind: 'percent' | 'currency_scale' = ca.unitKind;
          const maxVal = Math.max(ca.numericValue, cb.numericValue);
          const diff = Math.abs(ca.numericValue - cb.numericValue);
          if (maxVal === 0 || diff === 0) continue;
          const relDiff = diff / maxVal;
          if (relDiff <= 0.02 || relDiff > 0.65) continue;

          const pairKey = [
            sharedTopic,
            unitKind,
            [a.domain, b.domain].sort().join('|'),
          ].join('::');
          if (seenPairs.has(pairKey)) continue;
          seenPairs.add(pairKey);

          contradictions.push({
            id: `contra-${contradictions.length + 1}`,
            topicHint: sharedTopic,
            unitKind,
            year: ca.year ?? cb.year,
            claimA: {
              token: ca.token,
              numericValue: ca.numericValue,
              domain: a.domain,
              url: a.item.url,
              excerpt: ca.excerpt,
            },
            claimB: {
              token: cb.token,
              numericValue: cb.numericValue,
              domain: b.domain,
              url: b.item.url,
              excerpt: cb.excerpt,
            },
          });

          if (contradictions.length >= maxResults) {
            return contradictions;
          }
        }
      }
    }
  }

  return contradictions;
}

/**
 * Free, zero-API-key GDELT DOC 2.0 real-time global news search.
 * Updated every 15 minutes across Arabic, French, and English media.
 */
export async function fetchGdeltDocResults(
  query: string,
  maxItems = 6,
  fetchImpl: typeof fetchPublicUrlSafe = fetchPublicUrlSafe,
): Promise<ResearchItemLike[]> {
  if (process.env.ENABLE_GDELT_RESEARCH?.trim().toLowerCase() === 'false') {
    return [];
  }
  const trimmed = query.trim();
  if (!trimmed || trimmed.length < 3) return [];

  const url = `https://api.gdeltproject.org/api/v2/doc/doc?query=${encodeURIComponent(
    trimmed,
  )}&mode=artlist&format=json&maxrecords=${Math.min(
    12,
    Math.max(2, maxItems),
  )}&sort=datedesc`;

  try {
    const resp = await fetchImpl(url, {
      timeoutMs: 2800,
      headers: DEFAULT_HEADERS,
    });
    if (!resp || !resp.ok) return [];
    const data = (await resp.json()) as {
      articles?: Array<{
        url?: string;
        title?: string;
        seendate?: string;
        domain?: string;
        language?: string;
      }>;
    };
    if (!Array.isArray(data?.articles)) return [];

    return data.articles
      .filter((a) => a?.url && a?.title && isSafePublicHttpUrl(a.url))
      .slice(0, maxItems)
      .map((a) => {
        const rawDate = a.seendate ?? '';
        const formattedDate = /^\d{8}T\d{6}Z$/.test(rawDate)
          ? `${rawDate.slice(0, 4)}-${rawDate.slice(4, 6)}-${rawDate.slice(6, 8)}`
          : rawDate;
        return {
          title: (a.title ?? '').trim(),
          url: (a.url ?? '').trim(),
          source: (a.domain ?? getHostnameSafe(a.url ?? '')).trim(),
          pubDate: formattedDate,
          snippet: '',
          engine: 'GDELT',
        };
      });
  } catch {
    return [];
  }
}

/**
 * Optional self-hosted or configured SearXNG metasearch client (JSON output).
 * Works 100% free and private with zero API keys via `SEARXNG_BASE_URL`.
 */
export async function fetchSearxngResults(
  query: string,
  baseUrl = process.env.SEARXNG_BASE_URL?.trim() ?? '',
  maxItems = 8,
): Promise<ResearchItemLike[]> {
  if (!baseUrl) return [];
  const normalizedBase = baseUrl.replace(/\/+$/, '');
  const trimmed = query.trim();
  if (!trimmed) return [];

  let parsedBase: URL;
  try {
    parsedBase = new URL(normalizedBase);
  } catch {
    return [];
  }
  if (parsedBase.protocol !== 'http:' && parsedBase.protocol !== 'https:') {
    return [];
  }

  const endpoint = `${normalizedBase}/search?q=${encodeURIComponent(
    trimmed,
  )}&format=json&categories=news,general&safesearch=1`;

  const isLocalService =
    parsedBase.hostname === 'searxng' ||
    parsedBase.hostname === 'localhost' ||
    parsedBase.hostname === '127.0.0.1';

  try {
    const resp = isLocalService
      ? await fetch(endpoint, {
          headers: DEFAULT_HEADERS,
          signal: AbortSignal.timeout(2800),
        })
      : await fetchPublicUrlSafe(endpoint, {
          timeoutMs: 2800,
          headers: DEFAULT_HEADERS,
        });

    if (!resp || !resp.ok) return [];
    const data = (await resp.json()) as {
      results?: Array<{
        title?: string;
        url?: string;
        content?: string;
        publishedDate?: string;
        engine?: string;
      }>;
    };
    if (!Array.isArray(data?.results)) return [];

    return data.results
      .filter((r) => r?.url && r?.title && isSafePublicHttpUrl(r.url))
      .slice(0, maxItems)
      .map((r) => ({
        title: (r.title ?? '').trim(),
        url: (r.url ?? '').trim(),
        source: getHostnameSafe(r.url ?? '') || (r.engine ?? 'SearXNG'),
        pubDate: (r.publishedDate ?? '').trim(),
        snippet: (r.content ?? '').replace(/\s+/g, ' ').trim().slice(0, 380),
        engine: 'SearXNG',
      }));
  } catch {
    return [];
  }
}

export function buildStructuredEvidenceDossier(params: {
  items: ResearchItemLike[];
  sources: WebGroundingSource[];
  activeEngines: string[];
  nowMs?: number;
}): string {
  const { items, sources, activeEngines, nowMs = Date.now() } = params;
  if (items.length === 0) return '';

  const tierACount = items.filter((i) => i.tier === 'A').length;
  const breakingCount = items.filter(
    (i) => classifyFreshnessLevel(i.pubDate, nowMs) === 'breaking',
  ).length;
  const corroborated = findCorroboratedNumbers(items);
  const contradictions = detectSourceContradictions(items);
  const retractedItems = items.filter(
    (i) =>
      i.retractedOrCorrected ??
      isRetractedOrCorrectedHeadline(`${i.title} ${i.snippet}`),
  );

  const engineLine =
    activeEngines.length > 0
      ? `**محركات البحث الحي المفعّلة:** ${activeEngines.join(' · ')}`
      : '';

  const summaryLine = `**ملخص التوثيق:** ${sources.length} مصدراً (${tierACount} أولي رسمي/دولي ` +
    `Tier-A · ${breakingCount} عاجل خلال 72 ساعة` +
    `${contradictions.length > 0 ? ` · ${contradictions.length} تعارض رقمي محتمل` : ''}` +
    `${retractedItems.length > 0 ? ` · ${retractedItems.length} تنبيه تصحيح/سحب` : ''}).`;

  const corroborationBlock =
    corroborated.length > 0
      ? [
          '',
          '### أرقام ومؤشرات متقاطعة (ظهرت في مصدرين مستقلين أو أكثر)',
          ...corroborated.map(
            (c) =>
              `- **${c.token}** — مؤكّد عبر ${c.domainCount} نطاقات مستقلة (${c.domains.join('، ')})`,
          ),
        ].join('\n')
      : '';

  const contradictionBlock =
    contradictions.length > 0
      ? [
          '',
          '### تعارضات رقمية محتملة بين مصادر مستقلة (اذكر الرقمين منسوبَين مع تاريخ كل منهما)',
          ...contradictions.map(
            (c) =>
              `- **[${c.topicHint}]** ${c.claimA.token} (${c.claimA.domain}) مقابل ${c.claimB.token} (${c.claimB.domain})`,
          ),
        ].join('\n')
      : '';

  const retractionBlock =
    retractedItems.length > 0
      ? [
          '',
          '### تنبيهات تصحيح أو سحب لاحق (يجب إبرازها بوضوح قبل الاعتماد)',
          ...retractedItems.map((i) => `- **${i.title}** (${i.source || i.url})`),
        ].join('\n')
      : '';

  const rows = items.slice(0, 10).map((item, index) => {
    const tierTag =
      item.tier === 'A'
        ? 'Tier-A أولي رسمي/دولي'
        : item.tier === 'BG'
          ? 'BG مرجع خلفي'
          : 'Tier-B إعلامي';
    const freshness = getFreshnessLabelAr(
      classifyFreshnessLevel(item.pubDate, nowMs),
    );
    const meta = [
      `[${tierTag}]`,
      item.lang ? item.lang.toUpperCase() : undefined,
      item.source || undefined,
      item.pubDate || 'بلا تاريخ نشر',
      freshness,
      item.engine ? `عبر ${item.engine}` : undefined,
    ]
      .filter(Boolean)
      .join(' · ');

    const lines = [
      `**[S${index + 1}] ${item.title}**`,
      `- المصدر والتصنيف: ${meta}`,
      `- الرابط المباشر: ${item.url}`,
    ];
    if (item.snippet) {
      lines.push(`- مقتطف خبري: ${item.snippet}`);
    }
    if (item.bodyExcerpt) {
      lines.push(`- مقتطف نص المقال: ${item.bodyExcerpt}`);
    }
    return lines.join('\n');
  });

  return [
    '## مصفوفة الأدلة الحية المحكومة بالدستور (Evidence Dossier)',
    engineLine,
    summaryLine,
    corroborationBlock,
    contradictionBlock,
    retractionBlock,
    '',
    '### المصادر المرقّمة [S1]..[S10]',
    ...rows,
    '',
    '### قواعد الاستخدام التحريري الملزمة لهذا الملف',
    '- **المصدر الوحيد للوقائع الآنية:** اعتمد الأرقام والتواريخ والنسب والمواقف الراهنة من مصفوفة الأدلة [S1]..[S10] حصراً، وامتنع عن اختلاق أي رقم غير مذكور فيها.',
    '- **أولوية Tier-A:** قدّم المصادر الأولية الرسمية/الدولية (`Tier-A`) للأرقام والقرارات، ولا تجعل `BG` (موسوعة) مصدراً وحيداً لخبر عاجل.',
    '- **التأريخ والنسبة:** اربط كل رقم بسنة/تاريخ النشرة واسم الجهة المصدرية داخل الجملة أو المجاورة لها.',
    '- **التحقق والتعارض:** صُغ الأخبار أحادية المصدر غير الرسمية بصيغة نسبة تحفظية، وعند تعارض رقمين أورد كليهما منسوبَين مع تاريخ كل منهما، ولا تعتمد أي خبر مسحوب أو مصحّح دون توضيح التصحيح.',
  ]
    .filter(Boolean)
    .join('\n');
}
