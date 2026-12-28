import type {
  CorroboratedFigure,
  EditorialAngle,
  SourceContradiction,
  SourceLang,
  WebGroundingSource,
  WebSourceTier,
} from '../src/types/editorial.ts';
import { buildImageSearchQueries } from './imageSearch.ts';
import { fetchPublicUrlSafe, isSafePublicHttpUrl } from './security.ts';
import { BoundedTtlCache } from './ttlCache.ts';
import {
  buildStructuredEvidenceDossier,
  classifyFreshnessLevel,
  detectSourceContradictions,
  fetchGdeltDocResults,
  fetchSearxngResults,
  findCorroboratedNumbers,
} from './research/freeSearchEngines.ts';
import {
  isRetractedOrCorrectedHeadline,
  selectRelevantTierAFeeds,
} from './research/tierAFeeds.ts';
import {
  buildTrilingualResearchQueries,
  detectSourceLanguage,
  shouldRunSecondHop,
} from './research/trilingualQuery.ts';
import { extractMainArticleText } from './research/articleExtractor.ts';

export interface WebNewsItem {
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

const TIER_A_HOST_RE =
  /(?:^|\.)(?:aps\.dz|gov\.dz|bank-of-algeria\.dz|ons\.dz|sonatrach\.com|sonelgaz\.dz|energy\.gov\.dz|douane\.gov\.dz|mae\.gov\.dz|mdn\.dz|el-mouradia\.dz|un\.org|au\.int|opec\.org|iea\.org|imf\.org|worldbank\.org)$/i;

const TIER_A_SOURCE_LABEL_RE =
  /(?:وكالة\s+الأنباء\s+الجزائرية|\bAPS\b|بنك\s+الجزائر|الديوان\s+الوطني\s+للإحصائيات|\bONS\b|سوناطراك|سونلغاز|وزارة\s+(?:الطاقة|الشؤون\s+الخارجية|المالية|الدفاع|التجارة)|رئاسة\s+الجمهورية|الأمم\s+المتحدة|الاتحاد\s+الإفريقي)/i;

export function classifySourceTier(
  url: string,
  sourceLabel = '',
): WebSourceTier {
  try {
    const hostname = new URL(url).hostname.replace(/^www\./i, '');
    if (hostname.includes('wikipedia.org')) {
      return 'BG';
    }
    if (TIER_A_HOST_RE.test(hostname)) {
      return 'A';
    }
  } catch {
    // Ignore malformed URL and check label
  }
  if (TIER_A_SOURCE_LABEL_RE.test(sourceLabel)) {
    return 'A';
  }
  return 'B';
}

export interface WebResearchResult {
  dossierMarkdown: string;
  sources: WebGroundingSource[];
  itemsCount: number;
  cacheHit?: boolean;
  corroborated?: CorroboratedFigure[];
  contradictions?: SourceContradiction[];
  activeEngines?: string[];
  researchDurationMs?: number;
  retractedCount?: number;
  secondHopTriggered?: boolean;
  languagesUsed?: SourceLang[];
}

const webResearchCache = new BoundedTtlCache<WebResearchResult>(100, 15 * 60 * 1000);

export function getWebResearchCacheSize(): number {
  return webResearchCache.size();
}

const REQUEST_STOP_PHRASES_RE =
  /(?:اكتب|أكتب|صغ|صياغة|جهز|جهّز|أعد|اعد|اعداد|إعداد|حلل|حلّل|فكك|فكّك|قيّم|قيم|استشرف|لخص|لخّص|أنشئ|انشئ|قدم|قدّم)\s+(?:لي\s+)?(?:مقالاً|مقالا|مقال|تقريراً|تقريرا|تقرير|سكريبت|فيديو|قصير|كاروسيل|بوست|منشور|مقابلة|فحصاً|فحصا|فحص|تحليلاً|تحليلا|تحليل|خطة|مذكرة|استنتاجاً|استنتاجا)?/gi;

const URL_IN_TEXT_RE = /https?:\/\/[^\s<>"')]+/gi;

export function decodeHtmlEntities(input: string): string {
  return input
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&nbsp;/g, ' ')
    .replace(/&#(\d+);/g, (_m, dec) => {
      const code = Number.parseInt(dec, 10);
      return Number.isFinite(code) ? String.fromCodePoint(code) : '';
    })
    .replace(/&#x([0-9a-f]+);/gi, (_m, hex) => {
      const code = Number.parseInt(hex, 16);
      return Number.isFinite(code) ? String.fromCodePoint(code) : '';
    });
}

export function stripHtmlToText(html: string): string {
  return decodeHtmlEntities(
    html
      .replace(/<(script|style|noscript|svg|nav|header|footer|aside)[\s\S]*?<\/\1>/gi, ' ')
      .replace(/<\/(p|div|li|h[1-6]|tr|br|article|section)>/gi, '\n')
      .replace(/<[^>]+>/g, ' '),
  )
    .replace(/[ \t\r]+/g, ' ')
    .replace(/\n\s*\n+/g, '\n')
    .trim();
}

export function extractDirectPublisherUrl(rawLink: string): string {
  const decoded = decodeHtmlEntities(rawLink).trim();
  if (!decoded) return '';
  try {
    const parsed = new URL(decoded);
    if (
      parsed.hostname.includes('bing.com') &&
      parsed.searchParams.has('url')
    ) {
      const inner = parsed.searchParams.get('url') ?? '';
      if (/^https?:\/\//i.test(inner)) {
        return inner;
      }
    }
    return parsed.toString();
  } catch {
    return /^https?:\/\//i.test(decoded) ? decoded : '';
  }
}

export function parseRssItems(xml: string, maxItems = 8): WebNewsItem[] {
  const results: WebNewsItem[] = [];
  const itemMatches = xml.matchAll(/<item>([\s\S]*?)<\/item>/g);

  for (const match of itemMatches) {
    const block = match[1];
    const rawTitle = block.match(/<title>([\s\S]*?)<\/title>/)?.[1] ?? '';
    const rawLink = block.match(/<link>([\s\S]*?)<\/link>/)?.[1] ?? '';
    const rawPubDate = block.match(/<pubDate>([\s\S]*?)<\/pubDate>/)?.[1] ?? '';
    const rawDesc =
      block.match(/<description>([\s\S]*?)<\/description>/)?.[1] ?? '';
    const rawSource =
      block.match(/<(?:News:Source|source)[^>]*>([\s\S]*?)<\/(?:News:Source|source)>/)?.[1] ??
      '';

    const title = stripHtmlToText(rawTitle).replace(/\s+-\s+[^-]+$/, '').trim() || stripHtmlToText(rawTitle);
    const url = extractDirectPublisherUrl(rawLink);
    if (!title || !url || !/^https?:\/\//i.test(url)) continue;

    let source = stripHtmlToText(rawSource);
    if (!source) {
      const tailMatch = stripHtmlToText(rawTitle).match(/\s+-\s+([^-]+)$/);
      if (tailMatch?.[1]) {
        source = tailMatch[1].trim();
      } else {
        try {
          source = new URL(url).hostname.replace(/^www\./i, '');
        } catch {
          source = 'مصدر ويب';
        }
      }
    }

    const snippet = stripHtmlToText(rawDesc).slice(0, 380);
    const pubDate = decodeHtmlEntities(rawPubDate).trim();

    results.push({
      title: stripHtmlToText(rawTitle),
      url,
      source,
      pubDate,
      snippet,
    });

    if (results.length >= maxItems) break;
  }

  return results;
}

export function extractUrlsFromText(text: string): string[] {
  const found = text.match(URL_IN_TEXT_RE) ?? [];
  const clean = found
    .map((u) => u.replace(/[.,;:!?)\]}>]+$/, ''))
    .filter((u) => isSafePublicHttpUrl(u));
  return Array.from(new Set(clean)).slice(0, 3);
}

export function buildWebSearchQueries(
  promptText: string,
  angle: EditorialAngle = 'auto',
  customAngle = '',
): {
  arabicPrimary: string;
  arabicContext: string;
  tierAQuery: string;
  englishQuery: string;
} {
  const withoutUrls = promptText.replace(URL_IN_TEXT_RE, ' ');
  const cleanedTopic = withoutUrls
    .replace(REQUEST_STOP_PHRASES_RE, ' ')
    .replace(/(?:بأسلوب|وفق|ضمن|تحت|مع مراعاة|منظومة الخط التحريري|الدستور التحريري|بمواضع التدقيق|نسخة صافية|للنشر)/gi, ' ')
    .replace(/[^\p{L}\p{N}\s-]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  const words = cleanedTopic.split(' ').filter((w) => w.length > 1);
  const arabicPrimary = words.slice(0, 8).join(' ').trim() || promptText.slice(0, 80).trim();

  let angleSuffix = '';
  if (angle === 'money' || angle === 'gz_economic') {
    angleSuffix = ' أرقام عقود استثمار';
  } else if (angle === 'geo' || angle === 'gz_geographic') {
    angleSuffix = ' جغرافيا ممرات حدود';
  } else if (angle === 'timing' || angle === 'debunk_timing') {
    angleSuffix = ' تطورات تصريحات';
  } else if (angle === 'custom' && customAngle.trim()) {
    const cleanCustomWords = customAngle
      .replace(/[^\p{L}\p{N}\s-]/gu, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .split(' ')
      .filter((w) => w.length > 1)
      .slice(0, 4);
    if (cleanCustomWords.length > 0) {
      angleSuffix = ` ${cleanCustomWords.join(' ')}`;
    }
  }

  const coreKeywords = words.slice(0, 4).join(' ').trim();
  const arabicContext = `${words.slice(0, 5).join(' ')}${angleSuffix}`.trim();
  const tierAQuery = coreKeywords
    ? `${coreKeywords} (site:aps.dz OR site:gov.dz OR "وكالة الأنباء الجزائرية" OR سوناطراك OR "بنك الجزائر")`
    : '';
  const { englishQueries } = buildImageSearchQueries(promptText);
  const englishQuery = englishQueries.slice(0, 2).join(' ').trim();

  return { arabicPrimary, arabicContext, tierAQuery, englishQuery };
}

async function fetchTextSafe(
  url: string,
  timeoutMs = 2400,
): Promise<string | null> {
  try {
    const res = await fetchPublicUrlSafe(url, {
      timeoutMs,
      maxRedirects: 3,
      headers: {
        'User-Agent':
          'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
        Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
      },
    });
    if (!res || !res.ok) return null;
    const contentType = res.headers.get('content-type') ?? '';
    if (
      contentType &&
      !/text|xml|json|xhtml|rss|atom/i.test(contentType)
    ) {
      return null;
    }
    const text = await res.text();
    return text.length > 450_000 ? text.slice(0, 450_000) : text;
  } catch {
    return null;
  }
}

async function fetchBingNewsRss(query: string, maxItems = 6): Promise<WebNewsItem[]> {
  if (!query.trim()) return [];
  const url = `https://www.bing.com/news/search?q=${encodeURIComponent(query)}&format=rss`;
  const xml = await fetchTextSafe(url, 2400);
  if (!xml) return [];
  return parseRssItems(xml, maxItems);
}

async function fetchGoogleNewsRss(
  query: string,
  lang: 'ar' | 'fr' | 'en',
  maxItems = 5,
): Promise<WebNewsItem[]> {
  if (!query.trim()) return [];
  const locale =
    lang === 'ar'
      ? 'hl=ar&gl=DZ&ceid=DZ:ar'
      : lang === 'fr'
        ? 'hl=fr&gl=DZ&ceid=DZ:fr'
        : 'hl=en-US&gl=US&ceid=US:en';
  const url = `https://news.google.com/rss/search?q=${encodeURIComponent(query)}&${locale}`;
  const xml = await fetchTextSafe(url, 2400);
  if (!xml) return [];
  return parseRssItems(xml, maxItems);
}

interface WikiExtractItem {
  title: string;
  url: string;
  extract: string;
  lang: 'ar' | 'en';
}

async function fetchWikipediaBackground(
  query: string,
  lang: 'ar' | 'en',
): Promise<WikiExtractItem[]> {
  if (!query.trim()) return [];
  const url = `https://${lang}.wikipedia.org/w/api.php?action=query&prop=extracts|info&exintro=1&explaintext=1&inprop=url&generator=search&gsrsearch=${encodeURIComponent(query)}&gsrlimit=2&format=json`;
  const raw = await fetchTextSafe(url, 2200);
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw) as {
      query?: {
        pages?: Record<
          string,
          { title?: string; fullurl?: string; extract?: string }
        >;
      };
    };
    const pages = Object.values(parsed.query?.pages ?? {});
    return pages
      .filter((p) => p.title && p.extract && p.extract.trim().length > 80)
      .map((p) => ({
        title: p.title!.trim(),
        url:
          p.fullurl ||
          `https://${lang}.wikipedia.org/wiki/${encodeURIComponent(p.title!)}`,
        extract: p.extract!.replace(/\s+/g, ' ').trim().slice(0, 700),
        lang,
      }));
  } catch {
    return [];
  }
}

async function fetchArticleReadableExcerpt(
  url: string,
): Promise<{ title: string; excerpt: string } | null> {
  const html = await fetchTextSafe(url, 2000);
  if (!html) return null;

  const extracted = extractMainArticleText(html, 1800);
  if (extracted.text.length < 100) return null;
  return { title: extracted.title || url, excerpt: extracted.text };
}

export async function researchWebForPrompt(
  promptText: string,
  angle: EditorialAngle = 'auto',
  currentDate = new Date().toISOString().slice(0, 10),
  customAngle = '',
): Promise<WebResearchResult> {
  const startedAt = Date.now();
  const trilingual = buildTrilingualResearchQueries(promptText, angle, customAngle);
  const {
    arabicPrimary,
    arabicContext,
    tierAArabicQuery: tierAQuery,
    frenchQuery,
    tierAFrenchQuery,
    englishQuery,
    retractionCheckQuery,
  } = trilingual;
  const directUserUrls = extractUrlsFromText(promptText);
  const cacheAnglePart =
    angle === 'custom' && customAngle.trim() ? `custom:${customAngle.trim()}` : angle;
  const cacheKey = `${currentDate}::${cacheAnglePart}::${arabicPrimary}::${directUserUrls.join(',')}`;
  const cached = webResearchCache.get(cacheKey);
  if (cached) {
    return { ...cached, cacheHit: true, researchDurationMs: Date.now() - startedAt };
  }

  const relevantTierAFeeds = selectRelevantTierAFeeds(
    `${promptText} ${arabicPrimary} ${frenchQuery} ${englishQuery}`,
    4,
  );
  const searxngBase = process.env.SEARXNG_BASE_URL?.trim() ?? '';

  const [
    searxngAr,
    gdeltAr,
    gdeltFr,
    gdeltEn,
    tierARssItems,
    tierABing,
    tierAFrenchBing,
    bingAr,
    googleAr,
    bingFr,
    googleFr,
    bingEn,
    googleEn,
    wikiAr,
    wikiEn,
    userPageExtracts,
  ] = await Promise.all([
    searxngBase ? fetchSearxngResults(arabicPrimary, searxngBase, 6) : Promise.resolve([]),
    fetchGdeltDocResults(arabicPrimary, 5),
    frenchQuery ? fetchGdeltDocResults(frenchQuery, 4) : Promise.resolve([]),
    englishQuery ? fetchGdeltDocResults(englishQuery, 5) : Promise.resolve([]),
    Promise.all(
      relevantTierAFeeds.map(async (feed) => {
        const xml = await fetchTextSafe(feed.url, 2200);
        if (!xml) return [];
        return parseRssItems(xml, 3).map((item) => ({
          ...item,
          source: item.source || feed.label,
          tier: 'A' as WebSourceTier,
          engine: 'Tier-A RSS',
          lang: feed.lang,
        }));
      }),
    ).then((groups) => groups.flat()),
    tierAQuery ? fetchBingNewsRss(tierAQuery, 4) : Promise.resolve([]),
    tierAFrenchQuery ? fetchBingNewsRss(tierAFrenchQuery, 3) : Promise.resolve([]),
    fetchBingNewsRss(arabicPrimary, 6),
    fetchGoogleNewsRss(
      arabicContext && arabicContext !== arabicPrimary
        ? arabicContext
        : arabicPrimary,
      'ar',
      5,
    ),
    frenchQuery ? fetchBingNewsRss(frenchQuery, 4) : Promise.resolve([]),
    frenchQuery ? fetchGoogleNewsRss(frenchQuery, 'fr', 3) : Promise.resolve([]),
    englishQuery ? fetchBingNewsRss(englishQuery, 4) : Promise.resolve([]),
    englishQuery ? fetchGoogleNewsRss(englishQuery, 'en', 3) : Promise.resolve([]),
    fetchWikipediaBackground(arabicPrimary, 'ar'),
    englishQuery
      ? fetchWikipediaBackground(englishQuery, 'en')
      : Promise.resolve([]),
    Promise.all(
      directUserUrls.map(async (u) => ({
        url: u,
        data: await fetchArticleReadableExcerpt(u),
      })),
    ),
  ]);

  const candidatePool: WebNewsItem[] = [
    ...tierARssItems.map((i) => ({ ...i })),
    ...tierABing.map((i) => ({ ...i, engine: 'Bing News', lang: 'ar' as SourceLang })),
    ...tierAFrenchBing.map((i) => ({ ...i, engine: 'Bing News FR', lang: 'fr' as SourceLang })),
    ...searxngAr.map((i) => ({ ...i })),
    ...gdeltAr.map((i) => ({ ...i, lang: 'ar' as SourceLang })),
    ...gdeltFr.map((i) => ({ ...i, lang: 'fr' as SourceLang })),
    ...gdeltEn.map((i) => ({ ...i, lang: 'en' as SourceLang })),
    ...bingAr.map((i) => ({ ...i, engine: 'Bing News', lang: 'ar' as SourceLang })),
    ...bingFr.map((i) => ({ ...i, engine: 'Bing News FR', lang: 'fr' as SourceLang })),
    ...bingEn.map((i) => ({ ...i, engine: 'Bing News', lang: 'en' as SourceLang })),
    ...googleAr.map((i) => ({ ...i, engine: 'Google News', lang: 'ar' as SourceLang })),
    ...googleFr.map((i) => ({ ...i, engine: 'Google News FR', lang: 'fr' as SourceLang })),
    ...googleEn.map((i) => ({ ...i, engine: 'Google News', lang: 'en' as SourceLang })),
  ];

  // Deduplicate news items and sort Tier-A official sources first
  const dedupedNews: WebNewsItem[] = [];
  const seenUrls = new Set<string>();
  const seenTitles = new Set<string>();

  const pushUniqueCandidates = (list: WebNewsItem[], cap = 20) => {
    for (const item of list) {
      const normUrl = item.url.split('#')[0];
      const normTitle = item.title.slice(0, 48).toLowerCase();
      if (seenUrls.has(normUrl) || seenTitles.has(normTitle)) continue;
      seenUrls.add(normUrl);
      seenTitles.add(normTitle);
      const tier =
        item.tier ?? classifySourceTier(item.url, `${item.source} ${item.title}`);
      const lang = item.lang ?? detectSourceLanguage(`${item.title} ${item.snippet}`, item.url);
      const retractedOrCorrected = isRetractedOrCorrectedHeadline(
        `${item.title} ${item.snippet}`,
      );
      dedupedNews.push({ ...item, tier, lang, retractedOrCorrected });
      if (dedupedNews.length >= cap) break;
    }
  };

  pushUniqueCandidates(candidatePool, 18);

  // Bounded Second-Hop: if Tier-A/dated coverage is thin, query primary & retraction signals
  let secondHopTriggered = false;
  if (shouldRunSecondHop(dedupedNews) && Date.now() - startedAt < 2800) {
    secondHopTriggered = true;
    const [retractionHits, extraTierAHits] = await Promise.all([
      retractionCheckQuery ? fetchBingNewsRss(retractionCheckQuery, 3) : Promise.resolve([]),
      frenchQuery ? fetchGoogleNewsRss(`${frenchQuery} officiel`, 'fr', 3) : Promise.resolve([]),
    ]);
    pushUniqueCandidates(
      [
        ...extraTierAHits.map((i) => ({ ...i, engine: 'Second-Hop FR', lang: 'fr' as SourceLang })),
        ...retractionHits.map((i) => ({ ...i, engine: 'Retraction Check' })),
      ],
      22,
    );
  }

  const tierRank = (t?: WebSourceTier) => (t === 'A' ? 0 : t === 'B' ? 1 : 2);
  const mergedNews = dedupedNews
    .sort((a, b) => tierRank(a.tier) - tierRank(b.tier))
    .slice(0, 10);

  // Enrich top 3 direct non-Google-wrapper news articles with actual body excerpts in parallel
  const directFetchTargets = mergedNews
    .filter((item) => !item.url.includes('news.google.com/rss/articles'))
    .slice(0, 3);

  await Promise.all(
    directFetchTargets.map(async (item) => {
      const extracted = await fetchArticleReadableExcerpt(item.url);
      if (extracted?.excerpt) {
        item.bodyExcerpt = extracted.excerpt;
      }
    }),
  );

  const nowMs = Date.now();
  const sourcesMap = new Map<string, WebGroundingSource>();
  for (const uItem of userPageExtracts) {
    if (uItem.data) {
      sourcesMap.set(uItem.url, {
        title: uItem.data.title,
        url: uItem.url,
        tier: classifySourceTier(uItem.url, uItem.data.title),
        snippet: uItem.data.excerpt.slice(0, 380),
        pubDate: currentDate,
        sourceLabel: 'رابط مرفق من المستخدم',
        freshness: 'recent',
        lang: detectSourceLanguage(uItem.data.excerpt, uItem.url),
      });
    }
  }
  for (const item of mergedNews) {
    if (!sourcesMap.has(item.url) && sourcesMap.size < 10) {
      const bestSnippet = (item.bodyExcerpt || item.snippet || '').trim().slice(0, 380);
      sourcesMap.set(item.url, {
        title: item.title,
        url: item.url,
        tier: item.tier ?? 'B',
        snippet: bestSnippet || undefined,
        pubDate: item.pubDate || undefined,
        sourceLabel: item.source || undefined,
        freshness: classifyFreshnessLevel(item.pubDate, nowMs),
        retractedOrCorrected: Boolean(item.retractedOrCorrected),
        lang: item.lang ?? detectSourceLanguage(`${item.title} ${bestSnippet}`, item.url),
      });
    }
  }
  for (const w of [...wikiAr, ...wikiEn]) {
    if (!sourcesMap.has(w.url) && sourcesMap.size < 12) {
      sourcesMap.set(w.url, {
        title: `${w.title} (Wikipedia)`,
        url: w.url,
        tier: 'BG',
        snippet: w.extract.slice(0, 320),
        sourceLabel: 'Wikipedia',
        freshness: 'undated',
        lang: w.lang,
      });
    }
  }

  const lines: string[] = [
    `## ملف الاستقصاء الحي الملتقط من الإنترنت (${currentDate})`,
    '- **تنبيه منهجي (5.2):** أعطِ الأولوية المطلقة لمصادر `[Tier-A]` الرسمية والوطنية في الأرقام والسياسات، وقاطِع تقارير `[Tier-B]` الدولية عند الشأن الوطني، واستثمر `[BG]` للخلفية الجغرافية والتاريخية فقط.',
  ];

  const validUserExtracts = userPageExtracts.filter((x) => x.data !== null);
  if (validUserExtracts.length > 0) {
    lines.push('\n### روابط مرفقة من المستخدم (مقتطفات مقروءة مباشرة):');
    validUserExtracts.forEach((u, i) => {
      const tier = classifySourceTier(u.url, u.data!.title);
      lines.push(
        `- **[U-${String(i + 1).padStart(2, '0')} | ${tier === 'A' ? 'Tier-A رسمي' : 'رابط مرجعي'}] ${u.data!.title}**\n  الرابط: ${u.url}\n  المضمون: ${u.data!.excerpt}`,
      );
    });
  }

  const tierANews = mergedNews.filter((item) => item.tier === 'A');
  const tierBNews = mergedNews.filter((item) => item.tier !== 'A');

  if (tierANews.length > 0) {
    lines.push('\n### [Tier-A] المصادر السيادية والرسمية والوزارية (مرجعية أولى):');
    tierANews.forEach((item, i) => {
      const code = `A-${String(i + 1).padStart(2, '0')}`;
      lines.push(
        `- **[${code} | Tier-A رسمي سيادي] ${item.title}** | المصدر: ${item.source}${item.pubDate ? ` | التاريخ: ${item.pubDate}` : ''}\n  الرابط: ${item.url}${item.snippet ? `\n  ملخص رسمي: ${item.snippet}` : ''}${item.bodyExcerpt ? `\n  مقتطف تفصيلي: ${item.bodyExcerpt}` : ''}`,
      );
    });
  }

  if (tierBNews.length > 0) {
    lines.push('\n### [Tier-B] التقارير والأخبار الإقليمية والدولية (تُقاطع عند الشأن الوطني):');
    tierBNews.forEach((item, i) => {
      const code = `W-${String(i + 1).padStart(2, '0')}`;
      lines.push(
        `- **[${code} | Tier-B] ${item.title}** | المصدر: ${item.source}${item.pubDate ? ` | التاريخ: ${item.pubDate}` : ''}\n  الرابط: ${item.url}${item.snippet ? `\n  ملخص منشور: ${item.snippet}` : ''}${item.bodyExcerpt ? `\n  مقتطف تفصيلي من المقال: ${item.bodyExcerpt}` : ''}`,
      );
    });
  }

  const wikiItems = [...wikiAr, ...wikiEn].slice(0, 2);
  if (wikiItems.length > 0) {
    lines.push('\n### [BG] معطيات مرجعية وتاريخية/جغرافية (خلفية استئناسية فقط — Wikipedia):');
    wikiItems.forEach((w, i) => {
      lines.push(
        `- **[BG-${String(i + 1).padStart(2, '0')}] ${w.title}** (${w.url}): ${w.extract}`,
      );
    });
  }

  if (
    validUserExtracts.length === 0 &&
    mergedNews.length === 0 &&
    wikiItems.length === 0
  ) {
    return {
      dossierMarkdown: '',
      sources: [],
      itemsCount: 0,
    };
  }

  const activeEngines = Array.from(
    new Set(
      [
        searxngBase && searxngAr.length > 0 ? 'SearXNG' : '',
        gdeltAr.length > 0 || gdeltFr.length > 0 || gdeltEn.length > 0
          ? 'GDELT DOC 2.0'
          : '',
        tierARssItems.length > 0 ? 'Tier-A RSS' : '',
        bingAr.length > 0 ||
        bingFr.length > 0 ||
        bingEn.length > 0 ||
        tierABing.length > 0 ||
        tierAFrenchBing.length > 0
          ? 'Bing News RSS'
          : '',
        googleAr.length > 0 || googleFr.length > 0 || googleEn.length > 0
          ? 'Google News RSS'
          : '',
        wikiItems.length > 0 ? 'Wikipedia BG' : '',
        secondHopTriggered ? 'Second-Hop Verification' : '',
      ].filter(Boolean),
    ),
  );

  const structuredItems = [
    ...validUserExtracts.map((u) => ({
      title: u.data!.title,
      url: u.url,
      source: 'رابط مرفق من المستخدم',
      pubDate: currentDate,
      snippet: u.data!.excerpt,
      tier: classifySourceTier(u.url, u.data!.title),
      engine: 'User Link',
      lang: detectSourceLanguage(u.data!.excerpt, u.url),
    })),
    ...mergedNews,
    ...wikiItems.map((w) => ({
      title: `${w.title} (Wikipedia)`,
      url: w.url,
      source: 'Wikipedia',
      pubDate: '',
      snippet: w.extract,
      tier: 'BG' as WebSourceTier,
      engine: 'Wikipedia',
      lang: w.lang as SourceLang,
    })),
  ];

  const corroborated = findCorroboratedNumbers(structuredItems);
  const contradictions = detectSourceContradictions(structuredItems);
  const retractedCount = structuredItems.filter(
    (i) => 'retractedOrCorrected' in i && Boolean(i.retractedOrCorrected),
  ).length;
  const languagesUsed = Array.from(
    new Set(
      Array.from(sourcesMap.values())
        .map((s) => s.lang)
        .filter((l): l is SourceLang => Boolean(l)),
    ),
  );

  const evidenceMatrix = buildStructuredEvidenceDossier({
    items: structuredItems,
    sources: Array.from(sourcesMap.values()),
    activeEngines,
    nowMs,
  });

  const result: WebResearchResult = {
    dossierMarkdown: evidenceMatrix || lines.join('\n'),
    sources: Array.from(sourcesMap.values()),
    itemsCount: mergedNews.length + wikiItems.length + validUserExtracts.length,
    cacheHit: false,
    corroborated,
    contradictions,
    activeEngines,
    researchDurationMs: Date.now() - startedAt,
    retractedCount,
    secondHopTriggered,
    languagesUsed,
  };

  if (result.itemsCount > 0) {
    webResearchCache.set(cacheKey, result);
  }

  return result;
}
