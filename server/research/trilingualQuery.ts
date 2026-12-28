import type { EditorialAngle, SourceLang } from '../../src/types/editorial.ts';
import { buildImageSearchQueries } from '../imageSearch.ts';

export interface TrilingualResearchQueries {
  arabicPrimary: string;
  arabicContext: string;
  tierAArabicQuery: string;
  frenchQuery: string;
  tierAFrenchQuery: string;
  englishQuery: string;
  retractionCheckQuery: string;
}

const DOMAIN_TERM_MAP: Array<{ ar: RegExp; fr: string; en: string }> = [
  { ar: /الجزائر|الجزائري|الجزائرية/, fr: 'Algérie', en: 'Algeria' },
  { ar: /سوناطراك/, fr: 'Sonatrach', en: 'Sonatrach' },
  { ar: /سونلغاز/, fr: 'Sonelgaz', en: 'Sonelgaz' },
  { ar: /بنك\s+الجزائر/, fr: "Banque d'Algérie", en: 'Bank of Algeria' },
  { ar: /الديوان\s+الوطني\s+للإحصائيات/, fr: 'ONS Algérie', en: 'ONS Algeria' },
  { ar: /الغاز(\s+الطبيعي)?|المسال/, fr: 'gaz naturel GNL', en: 'natural gas LNG' },
  { ar: /النفط|البترول|المحروقات/, fr: 'pétrole hydrocarbures', en: 'oil hydrocarbons' },
  { ar: /الهيدروجين/, fr: 'hydrogène vert', en: 'green hydrogen' },
  { ar: /الطاقة\s+المتجددة|الطاقة\s+الشمسية/, fr: 'énergies renouvelables solaire', en: 'renewable energy solar' },
  { ar: /الطاقة/, fr: 'énergie', en: 'energy' },
  { ar: /التضخم/, fr: 'inflation', en: 'inflation' },
  { ar: /النمو\s+الاقتصادي|الناتج\s+المحلي/, fr: 'croissance PIB', en: 'GDP growth' },
  { ar: /الميزانية|قانون\s+المالية/, fr: 'budget loi de finances', en: 'budget finance law' },
  { ar: /الصادرات|التصدير/, fr: 'exportations', en: 'exports' },
  { ar: /الواردات|الاستيراد/, fr: 'importations', en: 'imports' },
  { ar: /الجمارك/, fr: 'douanes', en: 'customs' },
  { ar: /الديون|المديونية/, fr: 'dette', en: 'debt' },
  { ar: /صندوق\s+النقد/, fr: 'FMI', en: 'IMF' },
  { ar: /البنك\s+الدولي/, fr: 'Banque mondiale', en: 'World Bank' },
  { ar: /أوبك/, fr: 'OPEP', en: 'OPEC' },
  { ar: /الأمم\s+المتحدة|مجلس\s+الأمن/, fr: 'ONU Conseil de sécurité', en: 'UN Security Council' },
  { ar: /الاتحاد\s+الإفريقي/, fr: 'Union africaine', en: 'African Union' },
  { ar: /الاتحاد\s+الأوروبي/, fr: 'Union européenne', en: 'European Union' },
  { ar: /الصحراء\s+الغربية/, fr: 'Sahara occidental', en: 'Western Sahara' },
  { ar: /الساحل/, fr: 'Sahel', en: 'Sahel' },
  { ar: /الدبلوماسية|الخارجية|العلاقات/, fr: 'diplomatie affaires étrangères', en: 'diplomacy foreign affairs' },
  { ar: /الاستثمار/, fr: 'investissement', en: 'investment' },
  { ar: /الصناعة|المناجم|الحديد/, fr: 'industrie mines', en: 'industry mining' },
  { ar: /القمح|الزراعة|الأمن\s+الغذائي/, fr: 'blé agriculture sécurité alimentaire', en: 'wheat agriculture food security' },
  { ar: /الماء|تحلية/, fr: 'dessalement eau', en: 'water desalination' },
  { ar: /النقل|السكك|الموانئ/, fr: 'transport ferroviaire ports', en: 'rail transport ports' },
  { ar: /الصحة|الدواء|اللقاح/, fr: 'santé médicament', en: 'health medicine' },
  { ar: /الرقمنة|الاتصالات|التكنولوجيا/, fr: 'numérique télécoms', en: 'digital telecom' },
  { ar: /الاقتصاد|تجارة/, fr: 'économie commerce', en: 'economy trade' },
];

const ARABIC_STOPWORDS = new Set([
  'من', 'في', 'على', 'إلى', 'عن', 'مع', 'هذا', 'هذه', 'ذلك', 'تلك',
  'التي', 'الذي', 'الذين', 'ما', 'لا', 'لم', 'لن', 'أن', 'إن', 'قد',
  'هو', 'هي', 'هم', 'كما', 'بين', 'بعد', 'قبل', 'خلال', 'حول', 'ضد',
  'فيما', 'عبر', 'عند', 'منذ', 'حتي', 'حتى', 'أو', 'ثم', 'بل', 'لكن',
  'اكتب', 'أكتب', 'صغ', 'حلل', 'حلّل', 'تقرير', 'مقال', 'خبر', 'لي',
]);

const REQUEST_VERB_RE =
  /(?:اكتب|أكتب|صغ|صياغة|جهز|جهّز|أعد|اعد|اعداد|إعداد|حلل|حلّل|فكك|فكّك|قيّم|قيم|استشرف|لخص|لخّص|أنشئ|انشئ|قدم|قدّم)\s+(?:لي\s+)?(?:مقالاً|مقالا|مقال|تقريراً|تقريرا|تقرير|سكريبت|فيديو|قصير|كاروسيل|بوست|منشور|مقابلة|فحصاً|فحصا|فحص|تحليلاً|تحليلا|تحليل|خطة|مذكرة|استنتاجاً|استنتاجا)?/gi;

const URL_RE = /https?:\/\/[^\s<>"')]+/gi;

function extractCoreArabicTerms(promptText: string): string[] {
  const cleaned = promptText
    .replace(URL_RE, ' ')
    .replace(REQUEST_VERB_RE, ' ')
    .replace(/[«»""''()\[\]{}:؛،.؟!]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  return cleaned
    .split(' ')
    .map((w) => w.trim())
    .filter((w) => w.length >= 2 && !ARABIC_STOPWORDS.has(w))
    .slice(0, 8);
}

function extractYears(text: string): string[] {
  const matches = text.match(/\b(19|20)\d{2}\b/g) ?? [];
  return Array.from(new Set(matches)).slice(0, 2);
}

function buildMappedQuery(
  promptText: string,
  lang: 'fr' | 'en',
  maxTerms = 6,
): string {
  const terms: string[] = [];
  for (const entry of DOMAIN_TERM_MAP) {
    if (entry.ar.test(promptText)) {
      const value = lang === 'fr' ? entry.fr : entry.en;
      if (!terms.includes(value)) {
        terms.push(value);
      }
      if (terms.length >= maxTerms) break;
    }
  }
  const years = extractYears(promptText);
  for (const y of years) {
    if (!terms.includes(y)) terms.push(y);
  }
  // Preserve already-Latin proper nouns/acronyms from the prompt
  const latinTokens = promptText
    .replace(URL_RE, ' ')
    .match(/\b[A-Za-z][A-Za-z0-9-]{2,}\b/g) ?? [];
  for (const tok of latinTokens.slice(0, 3)) {
    if (!terms.some((t) => t.toLowerCase().includes(tok.toLowerCase()))) {
      terms.push(tok);
    }
  }
  return terms.join(' ').trim();
}

export function buildTrilingualResearchQueries(
  promptText: string,
  angle: EditorialAngle = 'auto',
  customAngle = '',
): TrilingualResearchQueries {
  const words = extractCoreArabicTerms(promptText);
  const arabicPrimary = words.slice(0, 6).join(' ').trim() || promptText.trim().slice(0, 80);

  let angleSuffix = '';
  if (angle === 'money' || angle === 'gz_economic') angleSuffix = ' اقتصاد أرقام';
  else if (angle === 'geo' || angle === 'gz_geographic') angleSuffix = ' جغرافيا حدود';
  else if (angle === 'timing' || angle === 'debunk_timing') angleSuffix = ' تطورات تصحيح';
  else if (angle === 'custom' && customAngle.trim()) {
    angleSuffix = ` ${customAngle.trim().split(/\s+/).slice(0, 2).join(' ')}`;
  }

  const coreKeywords = words.slice(0, 4).join(' ').trim();
  const arabicContext = `${words.slice(0, 5).join(' ')}${angleSuffix}`.trim();

  const tierAArabicQuery = coreKeywords
    ? `${coreKeywords} (site:aps.dz OR site:gov.dz OR "وكالة الأنباء الجزائرية" OR سوناطراك OR "بنك الجزائر")`
    : '';

  const mappedFrench = buildMappedQuery(promptText, 'fr');
  const frenchQuery = mappedFrench;
  const tierAFrenchQuery = mappedFrench
    ? `${mappedFrench} (site:aps.dz OR site:gov.dz OR site:elmoudjahid.com OR "Banque d'Algérie" OR Sonatrach)`
    : '';

  const mappedEnglish = buildMappedQuery(promptText, 'en');
  const { englishQueries } = buildImageSearchQueries(promptText);
  const fallbackEnglish = englishQueries.slice(0, 2).join(' ').trim();
  const englishQuery = mappedEnglish || fallbackEnglish;

  const retractionBase = coreKeywords || arabicPrimary;
  const retractionCheckQuery = retractionBase
    ? `${retractionBase} (تصحيح OR نفي OR استدراك OR démenti OR rectificatif OR correction OR retracted)`
    : '';

  return {
    arabicPrimary,
    arabicContext,
    tierAArabicQuery,
    frenchQuery,
    tierAFrenchQuery,
    englishQuery,
    retractionCheckQuery,
  };
}

export function detectSourceLanguage(text: string, url = ''): SourceLang {
  const sample = `${text ?? ''}`;
  const arabicChars = (sample.match(/[\u0600-\u06FF]/g) ?? []).length;
  if (arabicChars >= 6) return 'ar';

  const loweredUrl = url.toLowerCase();
  const lowered = sample.toLowerCase();
  if (
    /\/fr\/|[-_./]fr[-_./]|elmoudjahid|tsa-algerie|aps\.dz\/fr|lemonde\.fr|rfi\.fr|onu\.org|news\.un\.org\/fr|france24\.com\/fr/i.test(
      loweredUrl,
    ) ||
    /\b(le|la|les|des|une|pour|dans|sur|avec|algérie|économie|énergie|ministère|selon|communiqué)\b/.test(
      lowered,
    )
  ) {
    return 'fr';
  }
  return 'en';
}

export function shouldRunSecondHop(
  items: Array<{ tier?: string; pubDate?: string }>,
): boolean {
  if (items.length === 0) return true;
  const tierACount = items.filter((i) => i.tier === 'A').length;
  const datedCount = items.filter((i) => Boolean(i.pubDate && i.pubDate.trim())).length;
  return tierACount < 2 || datedCount < 3;
}
