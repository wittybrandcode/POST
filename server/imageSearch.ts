import type { EditorialImageCandidate } from '../src/types/editorial.ts';
import { fetchPublicUrlSafe } from './security.ts';
import { BoundedTtlCache } from './ttlCache.ts';

const imageSearchCache = new BoundedTtlCache<EditorialImageCandidate[]>(80, 15 * 60 * 1000);

const AR_TOPIC_TO_EN_QUERIES: Array<[RegExp, string]> = [
  [/الغاز|غاز|المسال/i, 'natural gas pipeline LNG'],
  [/النفط|نفط|بترول/i, 'oil refinery pipeline'],
  [/الطاقة|طاقوية|كهرباء/i, 'energy power infrastructure'],
  [/هيدروجين/i, 'green hydrogen pipeline'],
  [/المتوسط/i, 'Mediterranean Sea map'],
  [/الجزائر/i, 'Algeria map Algiers'],
  [/الساحل/i, 'Sahel Africa map'],
  [/شمال\s*[أاإ]فريقيا/i, 'North Africa map'],
  [/أفريقيا|إفريقيا|أفريقي|إفريقي/i, 'Africa geography map'],
  [/موانئ|ميناء|بحري|شحن/i, 'container port shipping'],
  [/معادن|ليثيوم|يورانيوم|ذهب/i, 'mining mineral resources'],
  [/ممرات|ممر|تجارة|طرق/i, 'trade corridor logistics'],
  [/فلسطين|غزة/i, 'Palestine Gaza map'],
  [/الصحراء\s*الغربية/i, 'Western Sahara map'],
  [/أوروبا|الأوروبي|الأوروبية/i, 'European Union Brussels'],
  [/الصين|بكين/i, 'China Belt and Road'],
  [/روسيا|موسكو/i, 'Russia Moscow Kremlin'],
  [/الولايات المتحدة|واشنطن|أمريكا/i, 'Washington DC geopolitics'],
  [/الأمن|عسكري|دفاع|حدود/i, 'border security geopolitics'],
  [/انتخابات|برلمان|حكومة/i, 'parliament election'],
  [/ذكاء اصطناعي|رقائق|تكنولوجيا/i, 'semiconductor technology'],
  [/مناخ|جفاف|مياه|أنهار/i, 'climate water river'],
];

const AR_STOP_WORDS = new Set([
  'اكتب',
  'مقال',
  'مقالا',
  'مقالاً',
  'تحليلي',
  'تحليليا',
  'تحليلياً',
  'معمق',
  'معمقا',
  'معمقاً',
  'جاهز',
  'جاهزا',
  'جاهزاً',
  'للنشر',
  'حول',
  'عن',
  'في',
  'من',
  'على',
  'إلى',
  'الى',
  'مع',
  'وفق',
  'قالب',
  'منصة',
  'التحريري',
  'الدستور',
  'روابط',
  'الاستدلال',
  'التدقيق',
  'هذا',
  'هذه',
  'تلك',
  'ذلك',
  'التي',
  'الذي',
  'بين',
  'بإبراز',
  'إبراز',
  'السيناريوهات',
  'المحتملة',
  'تحولات',
  'مدعوم',
  'مدعوماً',
  'بصور',
  'صور',
  'خرائط',
  'توضيحية',
  'اريد',
  'أريد',
  'اجراء',
  'إجراء',
  'مقابلة',
  'صحفية',
  'فكك',
  'فكّك',
  'السردية',
  'مقابل',
  'الواقع',
  'قيم',
  'قيّم',
]);

export function isCleanEditorialImage(title: string, url: string): boolean {
  if (!/^https:\/\//i.test(url)) return false;
  const combined = `${title} ${url}`.toLowerCase();
  if (/\.(svg|pdf|djvu|tif|tiff|ogg|ogv|webm|gif)(\?|$)/i.test(combined)) {
    return false;
  }
  if (/\.svg\.png/i.test(combined)) {
    return false;
  }
  if (
    /(logo|wordmark|flag_of|coat_of_arms|emblem|seal_of|icon|signature|placeholder|textlogo)/i.test(
      combined,
    )
  ) {
    return false;
  }
  return true;
}

export function buildImageSearchQueries(promptText: string): {
  englishQueries: string[];
  arabicQuery: string;
} {
  const englishQueries: string[] = [];
  for (const [regex, enQuery] of AR_TOPIC_TO_EN_QUERIES) {
    if (regex.test(promptText)) {
      englishQueries.push(enQuery);
    }
    if (englishQueries.length >= 3) break;
  }

  const latinTokens = (promptText.match(/[A-Za-z0-9-]{3,}/g) ?? []).filter(
    (w) => !/^(https?|editorial|5w|3)$/i.test(w),
  );
  if (latinTokens.length > 0) {
    englishQueries.unshift(latinTokens.slice(0, 3).join(' '));
  }

  const arabicWords = promptText
    .replace(/[^\p{L}\p{N}\s-]/gu, ' ')
    .split(/\s+/)
    .filter((w) => w.length > 2 && !AR_STOP_WORDS.has(w) && !/^[A-Za-z0-9-]+$/.test(w));

  const arabicQuery = arabicWords.slice(-5).join(' ').trim();

  return {
    englishQueries: Array.from(new Set(englishQueries)).slice(0, 3),
    arabicQuery,
  };
}

interface WikimediaPage {
  title?: string;
  fullurl?: string;
  thumbnail?: { source?: string; width?: number; height?: number };
  langlinks?: Array<{ '*'?: string }>;
  imageinfo?: Array<{
    url?: string;
    thumburl?: string;
    mime?: string;
    width?: number;
    height?: number;
  }>;
}

interface WikimediaResponse {
  query?: {
    pages?: Record<string, WikimediaPage>;
  };
}

async function fetchJsonSafe<T>(url: string, timeoutMs = 2400): Promise<T | null> {
  try {
    const res = await fetchPublicUrlSafe(url, {
      timeoutMs,
      maxRedirects: 2,
      headers: {
        'User-Agent': 'PostNewsroom/1.0 (https://post.news)',
      },
    });
    if (!res || !res.ok) return null;
    return (await res.json()) as T;
  } catch {
    return null;
  }
}

async function searchCommonsByQuery(query: string): Promise<EditorialImageCandidate[]> {
  if (!query.trim()) return [];
  const url = `https://commons.wikimedia.org/w/api.php?action=query&generator=search&gsrnamespace=6&gsrlimit=6&gsrsearch=${encodeURIComponent(`filetype:bitmap ${query}`)}&prop=imageinfo&iiprop=url|mime|size&iiurlwidth=1200&format=json`;
  const data = await fetchJsonSafe<WikimediaResponse>(url);
  const pages = Object.values(data?.query?.pages ?? {});
  const results: EditorialImageCandidate[] = [];

  for (const page of pages) {
    const info = page.imageinfo?.[0];
    const imageUrl = info?.thumburl || info?.url;
    const title = (page.title ?? '').replace(/^File:/i, '').replace(/\.[a-z0-9]+$/i, '');
    if (
      imageUrl &&
      info &&
      /^image\/(jpeg|png|webp)$/i.test(info.mime ?? '') &&
      (info.width ?? 0) >= 500 &&
      isCleanEditorialImage(title, imageUrl)
    ) {
      results.push({
        title: title || query,
        url: imageUrl,
        source: 'Wikimedia Commons',
      });
    }
  }
  return results;
}

async function searchWikipediaImages(
  lang: 'en' | 'ar',
  query: string,
): Promise<{ images: EditorialImageCandidate[]; enTitles: string[] }> {
  if (!query.trim()) return { images: [], enTitles: [] };
  const langParam = lang === 'ar' ? '&lllang=en' : '';
  const url = `https://${lang}.wikipedia.org/w/api.php?action=query&generator=search&gsrsearch=${encodeURIComponent(query)}&gsrlimit=5&prop=pageimages${lang === 'ar' ? '|langlinks' : ''}|info&piprop=thumbnail&pithumbsize=1200${langParam}&inprop=url&format=json`;
  const data = await fetchJsonSafe<WikimediaResponse>(url);
  const pages = Object.values(data?.query?.pages ?? {});
  const images: EditorialImageCandidate[] = [];
  const enTitles: string[] = [];

  for (const page of pages) {
    const title = page.title ?? query;
    const enTitle = page.langlinks?.[0]?.['*'];
    if (enTitle) enTitles.push(enTitle);

    const src = page.thumbnail?.source;
    if (src && isCleanEditorialImage(title, src)) {
      images.push({
        title,
        url: src,
        source: lang === 'ar' ? 'ويكيبيديا العربية' : 'Wikipedia',
        pageUrl: page.fullurl,
      });
    }
  }
  return { images, enTitles };
}

export function getImageSearchCacheSize(): number {
  return imageSearchCache.size();
}

export async function searchInternetEditorialImages(
  promptText: string,
  limit = 4,
): Promise<EditorialImageCandidate[]> {
  const { englishQueries, arabicQuery } = buildImageSearchQueries(promptText);
  const cacheKey = `${limit}::${englishQueries.join('|')}::${arabicQuery}`;
  const cached = imageSearchCache.get(cacheKey);
  if (cached) {
    return cached;
  }

  const candidates: EditorialImageCandidate[] = [];

  const tasks: Promise<void>[] = [];

  for (const enQ of englishQueries) {
    tasks.push(
      searchCommonsByQuery(enQ).then((items) => {
        candidates.push(...items.slice(0, 2));
      }),
    );
  }

  if (englishQueries.length > 0) {
    tasks.push(
      searchWikipediaImages('en', englishQueries[0]).then(({ images }) => {
        candidates.push(...images.slice(0, 2));
      }),
    );
  }

  if (arabicQuery) {
    tasks.push(
      searchWikipediaImages('ar', arabicQuery).then(async ({ images, enTitles }) => {
        candidates.push(...images.slice(0, 2));
        if (englishQueries.length === 0 && enTitles.length > 0) {
          const extra = await searchCommonsByQuery(enTitles[0]);
          candidates.push(...extra.slice(0, 2));
        }
      }),
    );
  }

  await Promise.all(tasks);

  // Deduplicate by URL
  const seen = new Set<string>();
  const unique: EditorialImageCandidate[] = [];
  for (const item of candidates) {
    const key = item.url.split('?')[0];
    if (!seen.has(key)) {
      seen.add(key);
      unique.push(item);
    }
    if (unique.length >= limit) break;
  }

  if (unique.length > 0) {
    imageSearchCache.set(cacheKey, unique);
  }

  return unique;
}
