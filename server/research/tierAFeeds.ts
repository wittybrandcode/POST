export interface TierAFeedEntry {
  id: string;
  label: string;
  url: string;
  lang: 'ar' | 'en' | 'fr';
  keywords: RegExp;
}

/**
 * Free, zero-API-key official / international primary newsroom feeds (Tier-A).
 * Fetched safely in parallel and matched conservatively to relevant queries.
 */
export const TIER_A_RSS_REGISTRY: TierAFeedEntry[] = [
  {
    id: 'un-news-ar',
    label: 'الأمم المتحدة (أخبار عربية)',
    url: 'https://news.un.org/feed/subscribe/ar/news/all/rss.xml',
    lang: 'ar',
    keywords: /الأمم المتحدة|مجلس الأمن|UN|دولي|صراع|لاجئ|مناخ|تنمية|إنساني|غزة|السودان|ليبيا|الصحراء|أمن|سلام/i,
  },
  {
    id: 'un-news-en',
    label: 'UN News',
    url: 'https://news.un.org/feed/subscribe/en/news/all/rss.xml',
    lang: 'en',
    keywords: /\bun\b|united nations|security council|humanitarian|climate|summit|treaty|sanctions|africa|middle east/i,
  },
  {
    id: 'world-bank',
    label: 'World Bank News',
    url: 'https://www.worldbank.org/en/news/rss.xml',
    lang: 'en',
    keywords: /اقتصاد|تضخم|نمو|بنك|تمويل|قرض|تجارة|طاقة|ديون|world bank|economy|inflation|gdp|debt|trade|energy|growth/i,
  },
  {
    id: 'imf-news',
    label: 'IMF News',
    url: 'https://www.imf.org/en/News/RSS?language=eng',
    lang: 'en',
    keywords: /صندوق النقد|اقتصاد|عملة|فائدة|تضخم|ميزانية|ديون|imf|inflation|fiscal|currency|interest rate|growth|budget/i,
  },
  {
    id: 'iea-news',
    label: 'IEA Energy News',
    url: 'https://www.iea.org/rss/news.xml',
    lang: 'en',
    keywords: /طاقة|نفط|غاز|هيدروجين|شمس|كهرباء|متجدد|energy|oil|gas|lng|hydrogen|solar|renewable|electricity|opec/i,
  },
  {
    id: 'un-news-fr',
    label: 'ONU Info (Français)',
    url: 'https://news.un.org/feed/subscribe/fr/news/all/rss.xml',
    lang: 'fr',
    keywords: /onu|nations unies|climat|paix|sécurité|afrique|humanitaire|développement|réfugié/i,
  },
  {
    id: 'who-news',
    label: 'WHO Health News',
    url: 'https://www.who.int/rss-feeds/news-english.xml',
    lang: 'en',
    keywords: /صحة|وباء|لقاح|مستشفى|دواء|منظمة الصحة|who|health|vaccine|outbreak|disease|hospital|medical/i,
  },
  {
    id: 'ecb-press',
    label: 'European Central Bank',
    url: 'https://www.ecb.europa.eu/rss/press.html',
    lang: 'en',
    keywords: /يورو|فائدة|بنك مركزي|تضخم|أوروبا|ecb|euro|interest rate|central bank|inflation|monetary/i,
  },
  {
    id: 'wto-news',
    label: 'WTO Trade News',
    url: 'https://www.wto.org/library/rss/latest_news_e.xml',
    lang: 'en',
    keywords: /تجارة|جمارك|رسوم|تصدير|استيراد|منظمة التجارة|wto|trade|tariff|export|import|customs/i,
  },
];

const RETRACTION_OR_CORRECTION_PATTERN =
  /(\bretracted\b|\bretraction\b|\bcorrection\b|\bcorrected\b|\berrata\b|\bwithdrawn\b|\brectificatif\b|\bdémenti\b|تصحيح|استدراك|سحب الخبر|خبر مسحوب|توضيح رسمي|نفي رسمي|اعتذار وتصحيح)/i;

/** Detects whether a source headline or note signals a later correction or retraction. */
export function isRetractedOrCorrectedHeadline(titleOrSnippet: string): boolean {
  const cleaned = titleOrSnippet.trim();
  if (!cleaned) return false;
  return RETRACTION_OR_CORRECTION_PATTERN.test(cleaned);
}

export function selectRelevantTierAFeeds(
  query: string,
  maxFeeds = 3,
): TierAFeedEntry[] {
  if (process.env.ENABLE_TIER_A_FEEDS?.trim().toLowerCase() === 'false') {
    return [];
  }
  const normalized = query.trim();
  if (!normalized) return [];
  const matched = TIER_A_RSS_REGISTRY.filter((feed) =>
    feed.keywords.test(normalized),
  );
  return matched.slice(0, maxFeeds);
}
