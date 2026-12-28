import type { BackdropItem } from '../src/utils/studioBackdrop.ts';
import { getSafeExternalHttpsUrl } from '../src/utils/studioBackdrop.ts';
import { isCleanEditorialImage } from './imageSearch.ts';
import { fetchPublicUrlSafe } from './security.ts';
import { BoundedTtlCache } from './ttlCache.ts';

export interface DailyBackdropsPayload {
  items: BackdropItem[];
  cachedAt: string;
  sources: {
    bing: number;
    wikimedia: number;
  };
}

const DAILY_BACKDROPS_CACHE_TTL_MS = 2 * 60 * 60 * 1000;
const dailyBackdropsCache = new BoundedTtlCache<DailyBackdropsPayload>(
  4,
  DAILY_BACKDROPS_CACHE_TTL_MS,
);

const BING_FEED_URL =
  'https://www.bing.com/HPImageArchive.aspx?format=js&idx=0&n=6&mkt=en-US';
const WIKIMEDIA_FEED_URL =
  'https://commons.wikimedia.org/w/api.php?action=query&generator=categorymembers&gcmtitle=Category:Featured_pictures_of_landscapes&gcmtype=file&gcmlimit=24&gcmsort=timestamp&gcmdir=desc&prop=imageinfo&iiprop=url|size|mime|extmetadata&iiurlwidth=1920&format=json';

const ALLOWED_IMAGE_HOSTS = new Set([
  'www.bing.com',
  'bing.com',
  'upload.wikimedia.org',
  'thumb.wikimedia.org',
  'commons.wikimedia.org',
]);

const ALLOWED_PAGE_HOSTS = new Set([
  'www.bing.com',
  'bing.com',
  'commons.wikimedia.org',
]);

const ENTITY_MAP: Record<string, string> = {
  '&amp;': '&',
  '&lt;': '<',
  '&gt;': '>',
  '&quot;': '"',
  '&#39;': "'",
  '&apos;': "'",
  '&nbsp;': ' ',
  '&copy;': '©',
};

export function stripHtmlTags(raw: string): string {
  if (!raw) return '';
  return raw
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&(amp|lt|gt|quot|#39|apos|nbsp|copy);/g, (m) => ENTITY_MAP[m] ?? m)
    .replace(/&#(\d+);/g, (_m, num) => {
      const code = Number(num);
      return Number.isFinite(code) && code >= 32 && code <= 126
        ? String.fromCharCode(code)
        : ' ';
    })
    .replace(/\s+/g, ' ')
    .trim();
}

export function isAllowedHostHttpsUrl(
  rawUrl: string | undefined,
  allowedHosts: ReadonlySet<string>,
): string | null {
  const safe = getSafeExternalHttpsUrl(rawUrl);
  if (!safe) return null;
  try {
    const parsed = new URL(safe);
    if (!allowedHosts.has(parsed.hostname.toLowerCase())) return null;
    return parsed.toString();
  } catch {
    return null;
  }
}

export function parseBingCopyright(raw: string): {
  caption: string;
  credit: string;
} {
  const cleaned = raw.trim();
  const match = cleaned.match(/^(.*?)\s*\(\s*(?:©|\(c\))?\s*(.*?)\s*\)\s*$/i);
  if (!match) {
    return { caption: cleaned, credit: '' };
  }
  return {
    caption: match[1].trim(),
    credit: match[2].trim(),
  };
}

interface BingFeedImage {
  startdate?: unknown;
  url?: unknown;
  title?: unknown;
  copyright?: unknown;
  copyrightlink?: unknown;
}

export function parseBingFeed(payload: unknown, limit = 6): BackdropItem[] {
  if (!payload || typeof payload !== 'object') return [];
  const images = (payload as { images?: unknown }).images;
  if (!Array.isArray(images)) return [];

  const results: BackdropItem[] = [];
  for (const entry of images) {
    if (!entry || typeof entry !== 'object') continue;
    const item = entry as BingFeedImage;
    const rawDate = typeof item.startdate === 'string' ? item.startdate : '';
    const dateKey = rawDate.replace(/[^0-9]/g, '').slice(0, 12);
    if (dateKey.length < 8) continue;

    const rawUrl = typeof item.url === 'string' ? item.url.trim() : '';
    if (!rawUrl) continue;
    const fullImageUrl = rawUrl.startsWith('/')
      ? `https://www.bing.com${rawUrl}`
      : rawUrl;
    const imageUrl = isAllowedHostHttpsUrl(fullImageUrl, ALLOWED_IMAGE_HOSTS);
    if (!imageUrl) continue;

    const rawPageUrl =
      typeof item.copyrightlink === 'string' ? item.copyrightlink.trim() : '';
    const pageUrl =
      isAllowedHostHttpsUrl(rawPageUrl, ALLOWED_PAGE_HOSTS) ??
      'https://www.bing.com';

    const rawCopyright =
      typeof item.copyright === 'string' ? item.copyright : '';
    const { caption, credit } = parseBingCopyright(stripHtmlTags(rawCopyright));
    const title =
      (typeof item.title === 'string' && stripHtmlTags(item.title)) ||
      caption ||
      'Bing Daily Photo';

    results.push({
      id: `bing_${dateKey}`,
      titleAr: title.slice(0, 80),
      kind: 'photo',
      imageUrl,
      pageUrl,
      photographer: (credit || 'Microsoft Bing').slice(0, 90),
      sourceLabel: 'Bing',
      sourceType: 'bing',
    });

    if (results.length >= limit) break;
  }

  return results;
}

interface WikimediaExtMetaField {
  value?: unknown;
}

interface WikimediaBackdropPage {
  pageid?: unknown;
  title?: unknown;
  imageinfo?: Array<{
    url?: unknown;
    thumburl?: unknown;
    descriptionurl?: unknown;
    mime?: unknown;
    width?: unknown;
    height?: unknown;
    extmetadata?: {
      Artist?: WikimediaExtMetaField;
      ImageDescription?: WikimediaExtMetaField;
      LicenseShortName?: WikimediaExtMetaField;
      ObjectName?: WikimediaExtMetaField;
    };
  }>;
}

export function parseWikimediaFeed(payload: unknown, limit = 6): BackdropItem[] {
  if (!payload || typeof payload !== 'object') return [];
  const pagesObj = (payload as { query?: { pages?: unknown } }).query?.pages;
  if (!pagesObj || typeof pagesObj !== 'object') return [];

  const results: BackdropItem[] = [];
  for (const rawPage of Object.values(pagesObj)) {
    if (!rawPage || typeof rawPage !== 'object') continue;
    const page = rawPage as WikimediaBackdropPage;
    const pageId =
      typeof page.pageid === 'number' && Number.isFinite(page.pageid)
        ? String(Math.floor(page.pageid))
        : '';
    if (!pageId) continue;

    const info = Array.isArray(page.imageinfo) ? page.imageinfo[0] : undefined;
    if (!info) continue;

    const mime = typeof info.mime === 'string' ? info.mime : '';
    if (!/^image\/(jpeg|png|webp)$/i.test(mime)) continue;

    const width = typeof info.width === 'number' ? info.width : 0;
    const height = typeof info.height === 'number' ? info.height : 0;
    // Prefer widescreen landscape photography only
    if (width < 1000 || height <= 0 || width < height * 1.15) continue;

    const rawImg =
      (typeof info.thumburl === 'string' && info.thumburl) ||
      (typeof info.url === 'string' ? info.url : '');
    const imageUrl = isAllowedHostHttpsUrl(rawImg, ALLOWED_IMAGE_HOSTS);
    if (!imageUrl) continue;

    const fallbackTitle =
      typeof page.title === 'string'
        ? page.title
            .replace(/^File:/i, '')
            .replace(/\.[a-z0-9]+$/i, '')
            .replace(/_/g, ' ')
            .trim()
        : '';
    if (!isCleanEditorialImage(fallbackTitle, imageUrl)) continue;

    const rawPageUrl =
      typeof info.descriptionurl === 'string' ? info.descriptionurl : '';
    const pageUrl =
      isAllowedHostHttpsUrl(rawPageUrl, ALLOWED_PAGE_HOSTS) ??
      `https://commons.wikimedia.org/?curid=${pageId}`;

    const meta = info.extmetadata ?? {};
    const artist = stripHtmlTags(
      typeof meta.Artist?.value === 'string' ? meta.Artist.value : '',
    );
    const objectName = stripHtmlTags(
      typeof meta.ObjectName?.value === 'string' ? meta.ObjectName.value : '',
    );
    const description = stripHtmlTags(
      typeof meta.ImageDescription?.value === 'string'
        ? meta.ImageDescription.value
        : '',
    );
    const license = stripHtmlTags(
      typeof meta.LicenseShortName?.value === 'string'
        ? meta.LicenseShortName.value
        : '',
    );

    const displayTitle = (objectName || fallbackTitle || description || 'Wikimedia Commons')
      .slice(0, 72)
      .trim();

    results.push({
      id: `wiki_${pageId}`,
      titleAr: displayTitle,
      kind: 'photo',
      imageUrl,
      pageUrl,
      photographer: (artist || 'Wikimedia Commons').slice(0, 80),
      license: license ? license.slice(0, 40) : undefined,
      sourceLabel: 'Wikimedia',
      sourceType: 'wikimedia',
    });

    if (results.length >= limit) break;
  }

  return results;
}

async function fetchJsonWithGuard(
  url: string,
  timeoutMs = 3800,
): Promise<unknown> {
  try {
    const res = await fetchPublicUrlSafe(url, {
      timeoutMs,
      maxRedirects: 2,
      headers: {
        'User-Agent': 'PostNewsroom/1.0 (https://post.news)',
        Accept: 'application/json',
      },
    });
    if (!res || !res.ok) return null;
    return await res.json();
  } catch {
    return null;
  }
}

export async function fetchDailyStudioBackdrops(
  forceRefresh = false,
): Promise<DailyBackdropsPayload> {
  const cacheKey = 'daily_v1';
  if (!forceRefresh) {
    const cached = dailyBackdropsCache.get(cacheKey);
    if (cached) return cached;
  }

  const [bingRaw, wikiRaw] = await Promise.all([
    fetchJsonWithGuard(BING_FEED_URL),
    fetchJsonWithGuard(WIKIMEDIA_FEED_URL),
  ]);

  const bingItems = parseBingFeed(bingRaw, 6);
  const wikiItems = parseWikimediaFeed(wikiRaw, 6);

  // Interleave Bing and Wikimedia for immediate variety
  const items: BackdropItem[] = [];
  const maxLen = Math.max(bingItems.length, wikiItems.length);
  for (let i = 0; i < maxLen; i += 1) {
    if (bingItems[i]) items.push(bingItems[i]);
    if (wikiItems[i]) items.push(wikiItems[i]);
  }

  const payload: DailyBackdropsPayload = {
    items,
    cachedAt: new Date().toISOString(),
    sources: {
      bing: bingItems.length,
      wikimedia: wikiItems.length,
    },
  };

  if (items.length > 0) {
    dailyBackdropsCache.set(cacheKey, payload);
  }

  return payload;
}

export function clearDailyBackdropsCache(): void {
  dailyBackdropsCache.clear();
}
