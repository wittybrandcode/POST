import type { EditorialMode } from "../../types/editorial";
import { partitionMarkdownAuditLines } from "../editorial-rules/auditPartition";
import { splitArticleAndPublishPackage } from "../publishToolkit";

const ARABIC_INDIC_DIGIT_MAP: Record<string, string> = {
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
  '٫': '.',
  '٬': ',',
};

export function normalizeArabicIndicDigits(text: string): string {
  return text.replace(/[٠-٩۰-۹٫٬]/g, (ch) => ARABIC_INDIC_DIGIT_MAP[ch] ?? ch);
}

export function isQuantitativeCheckEnabledForMode(mode?: EditorialMode): boolean {
  return mode !== 'qa_audit' && mode !== 'crisis_response';
}

const QUANTITATIVE_CORE_PATTERN =
  '\\d+(?:[.,]\\d+)?\\s*(?:%|٪|مليار(?:ات)?|مليون(?:ات)?|ملايين|ألف\\s+مليون|بليون|آلاف\\s+(?:الدولارات|الأطنان|البراميل|المنازل|العائلات)|طن(?:اً)?|أطنان|برميل(?:\\s+يومياً)?|متر\\s+مكعب|كيلومتر(?:ات)?|كم(?=$|[\\s.,،؛:!?()«»"])|دولار(?:اً|ات)?|يورو|دينار(?:اً)?|درهم(?:اً)?|جنيه|ريال|ميغاواط|غيغاواط|كيلوواط|تيراواط|واط|هكتار(?:اً)?|نسمة)';

export const QUANTITATIVE_CLAIM_RE = new RegExp(QUANTITATIVE_CORE_PATTERN, 'i');

export const OFFICIAL_OR_DATED_ANCHOR_RE =
  /(?:20[12]\d|ONS|APS|بنك الجزائر|الديوان الوطني|سوناطراك|سونلغاز|الجمارك|وزارة|رئاسة الجمهورية|الأمم المتحدة|الاتحاد الإفريقي|وكالة الأنباء|وكالة الطاقة|صندوق النقد|البنك الدولي|البرلمان|المجلس الشعبي|الحكومة|البيان الرسمي|النشرية الرسمية|Source ID|Tier-A|Tier-B|الفصل|الربع|السداسي|النصف الأول|النصف الثاني|يناير|فبراير|مارس|أبريل|أفريل|ماي|مايو|يونيو|جوان|يوليو|جويلية|أغسطس|أوت|سبتمبر|أكتوبر|نوفمبر|ديسمبر)/i;

export function extractQuantitativeMatches(rawText: string): string[] {
  const normalized = normalizeArabicIndicDigits(rawText);
  const rx = new RegExp(QUANTITATIVE_CORE_PATTERN, 'gi');
  const matches = normalized.match(rx);
  return matches ? matches.map((m) => m.trim()) : [];
}

export function splitParagraphIntoSentences(paragraph: string): string[] {
  const protectedDecimals: string[] = [];
  const masked = paragraph.replace(
    /https?:\/\/[^\s)]+|editorial-doc:\/\/[^\s)]+|[\d٠-٩۰-۹][.٫][\d٠-٩۰-۹]/gi,
    (match) => {
      const idx = protectedDecimals.length;
      protectedDecimals.push(match);
      return `__DEC_TOKEN_${idx}__`;
    },
  );

  const rawParts = masked
    .split(/(?<=[.؟!؛\n])\s+/)
    .map((part) =>
      part
        .replace(/__DEC_TOKEN_(\d+)__/g, (_, idxStr: string) => {
          const idx = Number.parseInt(idxStr, 10);
          return protectedDecimals[idx] ?? '';
        })
        .trim(),
    )
    .filter(Boolean);

  return rawParts.length > 0 ? rawParts : [paragraph.trim()].filter(Boolean);
}

export interface BlockQuantitativeAnalysis {
  hasQuantitativeClaim: boolean;
  anchored: boolean;
  matchedNumbers: string[];
  unanchoredNumbers: string[];
  unanchoredExcerpt: string | null;
  unanchoredMatchedText: string | null;
}

export function analyzeBlockQuantitativeAttribution(
  blockText: string,
): BlockQuantitativeAnalysis {
  const trimmed = blockText.trim();
  if (!trimmed) {
    return {
      hasQuantitativeClaim: false,
      anchored: true,
      matchedNumbers: [],
      unanchoredNumbers: [],
      unanchoredExcerpt: null,
      unanchoredMatchedText: null,
    };
  }

  const sentences = splitParagraphIntoSentences(trimmed);
  const normSentences = sentences.map((s) => normalizeArabicIndicDigits(s));
  const allMatches = extractQuantitativeMatches(trimmed);

  if (allMatches.length === 0) {
    return {
      hasQuantitativeClaim: false,
      anchored: true,
      matchedNumbers: [],
      unanchoredNumbers: [],
      unanchoredExcerpt: null,
      unanchoredMatchedText: null,
    };
  }

  const unanchoredNumbers: string[] = [];
  let unanchoredSentenceOrig: string | null = null;

  for (let i = 0; i < normSentences.length; i += 1) {
    const sentNorm = normSentences[i];
    const sentMatches = extractQuantitativeMatches(sentNorm);
    if (sentMatches.length === 0) continue;

    // Sentence or immediately adjacent sentence (i - 1, i, i + 1) within same paragraph
    const prevNorm = i > 0 ? normSentences[i - 1] : '';
    const nextNorm = i < normSentences.length - 1 ? normSentences[i + 1] : '';
    const hasWindowAnchor =
      OFFICIAL_OR_DATED_ANCHOR_RE.test(sentNorm) ||
      OFFICIAL_OR_DATED_ANCHOR_RE.test(prevNorm) ||
      OFFICIAL_OR_DATED_ANCHOR_RE.test(nextNorm);

    if (!hasWindowAnchor) {
      unanchoredNumbers.push(...sentMatches);
      if (!unanchoredSentenceOrig) {
        unanchoredSentenceOrig = sentences[i];
      }
    }
  }

  if (!unanchoredSentenceOrig) {
    return {
      hasQuantitativeClaim: true,
      anchored: true,
      matchedNumbers: Array.from(new Set(allMatches)),
      unanchoredNumbers: [],
      unanchoredExcerpt: null,
      unanchoredMatchedText: null,
    };
  }

  const snippet = cleanSnippetForDisplay(unanchoredSentenceOrig);
  return {
    hasQuantitativeClaim: true,
    anchored: false,
    matchedNumbers: Array.from(new Set(allMatches)),
    unanchoredNumbers: Array.from(new Set(unanchoredNumbers)),
    unanchoredExcerpt: snippet,
    unanchoredMatchedText: unanchoredSentenceOrig.slice(0, 90).trim(),
  };
}

const AUDIT_TAIL_HEADING_RE =
  /^#{1,4}\s*(?:بطاقة التوجيه التحريري|Known\s*\/\s*Unknown|تصنيف المعرفة|مصفوفة تتبع الأدلة|Evidence Trace|نقاط تحتاج تحققاً بشرياً|روابط الاستدلال|حزمة النشر الجاهزة)/i;

export function stripTailSectionsForFactCheck(markdown: string): string {
  const { articleMarkdown } = splitArticleAndPublishPackage(markdown);
  const lines = articleMarkdown.replace(/\r\n/g, '\n').split('\n');
  const bodyLines: string[] = [];
  let inAuditSection = false;

  for (const line of lines) {
    const trimmed = line.trim();
    if (AUDIT_TAIL_HEADING_RE.test(trimmed)) {
      inAuditSection = true;
      continue;
    }
    if (inAuditSection && /^#\s+/.test(trimmed)) {
      inAuditSection = false;
    }
    if (!inAuditSection) {
      bodyLines.push(line);
    }
  }
  return bodyLines.join('\n').trim();
}

export interface UnanchoredQuantitativeBlock {
  snippet: string;
  matchedText: string;
}

function cleanSnippetForDisplay(rawBlock: string): string {
  return rawBlock
    .replace(/\[([^\]]+)\]\((?:editorial-doc:\/\/|https?:\/\/)[^)]+\)/gi, '$1')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/\*([^*]+)\*/g, '$1')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/^>\s*/gm, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 90);
}

export function findUnanchoredQuantitativeParagraphs(markdown: string): {
  totalQuantitativeBlocks: number;
  unanchoredBlocks: string[];
  unanchoredDetails: UnanchoredQuantitativeBlock[];
} {
  const body = stripTailSectionsForFactCheck(markdown);
  if (!body) {
    return {
      totalQuantitativeBlocks: 0,
      unanchoredBlocks: [],
      unanchoredDetails: [],
    };
  }

  const rawBlocks = body
    .split(/\n{2,}/)
    .map((b) => b.trim())
    .filter(Boolean);

  let totalQuantitativeBlocks = 0;
  const unanchoredBlocks: string[] = [];
  const unanchoredDetails: UnanchoredQuantitativeBlock[] = [];

  for (const block of rawBlocks) {
    // Ignore headings, horizontal rules, standalone images, and pure markdown tables
    if (
      /^#{1,6}\s+/.test(block) ||
      /^(?:-{3,}|\*{3,}|_{3,})$/.test(block) ||
      /^!\[[^\]]*\]\([^)]+\)(?:\s*\n\s*\*[^*]+\*)?$/.test(block) ||
      /^\|[^\n]+\|\s*\n\s*\|[\s:|-]+\|/m.test(block)
    ) {
      continue;
    }

    const analysis = analyzeBlockQuantitativeAttribution(block);
    if (analysis.hasQuantitativeClaim) {
      totalQuantitativeBlocks += 1;
      if (!analysis.anchored && analysis.unanchoredExcerpt && analysis.unanchoredMatchedText) {
        unanchoredBlocks.push(analysis.unanchoredExcerpt);
        unanchoredDetails.push({
          snippet: analysis.unanchoredExcerpt,
          matchedText: analysis.unanchoredMatchedText,
        });
      }
    }
  }

  return { totalQuantitativeBlocks, unanchoredBlocks, unanchoredDetails };
}

export interface StatisticalPitfallFinding {
  id: 'STAT-001' | 'STAT-002' | 'STAT-003' | 'STAT-004' | 'STAT-005' | 'STAT-006' | 'STAT-007';
  advRef: 'ADV-025' | 'ADV-026' | 'ADV-027' | 'ADV-028' | 'ADV-029' | 'ADV-030' | 'ADV-031';
  label: string;
  matchedText: string;
  guidance: string;
}

interface StatisticalPitfallRule {
  id: StatisticalPitfallFinding['id'];
  advRef: StatisticalPitfallFinding['advRef'];
  label: string;
  triggerRe: RegExp;
  mitigationRe: RegExp;
  guidance: string;
}

const STATISTICAL_PITFALL_RULES: StatisticalPitfallRule[] = [
  {
    id: 'STAT-001',
    advRef: 'ADV-025',
    label: 'القيمة الاسمية مقابل الحقيقية',
    triggerRe: /(?:قيمة\s+اسمية|بالأسعار\s+الجارية|نمو\s+اسمي|بالدينار\s+الجاري|بالدولار\s+الجاري)/i,
    mitigationRe: /(?:حقيقي(?:ة)?|معدّل(?:ة)?\s+بالتضخم|معدّل\s+التضخم|تضخم\s+قدره|الأسعار\s+الثابتة)/i,
    guidance: 'اذكر النمو الحقيقي المعدّل بالتضخم أو أثر التضخم إلى جانب القيمة الاسمية (5.2 §7).',
  },
  {
    id: 'STAT-002',
    advRef: 'ADV-026',
    label: 'المتوسط الحسابي مقابل الوسيط',
    triggerRe: /(?:متوسط\s+الدخل|متوسط\s+الأجور|المتوسط\s+الحسابي|متوسط\s+الثروة)/i,
    mitigationRe: /(?:الوسيط|وسيط\s+الأجور|وسيط\s+الدخل|قيم\s+متطرفة|شريحة\s+عليا)/i,
    guidance: 'أدرج الوسيط الإحصائي أو نوّه بتأثير القيم المتطرفة عند عرض الأجور أو الثروات (5.2 §7).',
  },
  {
    id: 'STAT-003',
    advRef: 'ADV-027',
    label: 'سنة الأساس وتماثل الفصول',
    triggerRe: /(?:سنة\s+أساس|قفزة\s+فصلية|نمو\s+فصلي|نسبة\s+نمو\s+قياسية)/i,
    mitigationRe: /(?:YoY|على\s+أساس\s+سنوي|مقابل\s+الربع\s+(?:الأول|الثاني|الثالث|الرابع).*20[12]\d|20[12]\d\s*=\s*100|نفس\s+سنة\s+الأساس)/i,
    guidance: 'ثبّت تماثل الفصول المقارنة أو سنة الأساس الموحّدة لتجنب تشويه الموسمية (5.2 §7).',
  },
  {
    id: 'STAT-004',
    advRef: 'ADV-028',
    label: 'محور الرسم البياني المقتطع',
    triggerRe: /(?:رسم\s+بياني|محور\s+عمودي|مخطط\s+أعمدة|منحنى\s+بياني)/i,
    mitigationRe: /(?:يبدأ\s+من\s+الصفر|من\s+0\b|المحور\s+العمودي\s+من|فاصل\s+المحور|النسبة\s+الفعلية)/i,
    guidance: 'تأكد من بدء محور Y من الصفر في الرسوم العمودية أو التصريح بفاصل المحور والنسبة الفعلية (5.2 §7).',
  },
  {
    id: 'STAT-005',
    advRef: 'ADV-029',
    label: 'المرصود مقابل المنفّذ فعلياً',
    triggerRe: /(?:ميزانية\s+مرصودة|غلاف\s+مالي\s+معلن|اعتمادات\s+مالية|احتياطي\s+معلن)/i,
    mitigationRe: /(?:نُفّذ\s+فعلياً|منفّذ\s+فعلياً|إنفاق\s+فعلي|صرف\s+فعلي|نسبة\s+استهلاك)/i,
    guidance: 'ميّز بين الاعتماد المعلن/المرصود وبين الصرف والإنفاق المنفّذ فعلياً (5.2 §7).',
  },
  {
    id: 'STAT-006',
    advRef: 'ADV-030',
    label: 'سعر الصرف وتاريخ التحويل',
    triggerRe: /(?:ما\s+يعادل\s+بالدولار|ما\s+يعادل\s+باليورو|بسعر\s+الصرف\s+الحالي|تحويل\s+العملة|سعر\s+صرف\s+تقديري)/i,
    mitigationRe: /(?:سعر\s+الصرف\s+المرجعي|بنك\s+الجزائر.*20[12]\d|\d+\s*(?:دج|دينار)\s*\/\s*(?:دولار|يورو))/i,
    guidance: 'أرفق سعر الصرف المرجعي الرسمي وتاريخ التحويل والجهة المصدرة (5.2 §7).',
  },
  {
    id: 'STAT-007',
    advRef: 'ADV-031',
    label: 'النمو التراكمي مقابل المركّب',
    triggerRe: /(?:نمو\s+تراكمي|معدل\s+سنوي\s+مركب|نمو\s+متراكم|إجمالي\s+النمو\s+خلال|CAGR)/i,
    mitigationRe: /(?:تراكمي(?:اً)?.*(?:سنوي\s+مركّ?ب|CAGR)|(?:سنوي\s+مركّ?ب|CAGR).*تراكمي(?:اً)?)/i,
    guidance: 'افصل صراحةً بين النسبة التراكمية الإجمالية والمعدل السنوي المركّب (CAGR) (5.2 §7).',
  },
];

export function detectStatisticalComparisonPitfalls(text: string): StatisticalPitfallFinding[] {
  const normalized = normalizeArabicIndicDigits(text).trim();
  if (!normalized) return [];

  const blocks = normalized.split(/\n{2,}/).map((b) => b.trim()).filter(Boolean);
  const findings: StatisticalPitfallFinding[] = [];
  const seen = new Set<string>();

  for (const block of blocks) {
    for (const rule of STATISTICAL_PITFALL_RULES) {
      if (seen.has(rule.id)) continue;
      const match = block.match(rule.triggerRe);
      if (!match) continue;
      if (rule.mitigationRe.test(block)) continue;
      seen.add(rule.id);
      findings.push({
        id: rule.id,
        advRef: rule.advRef,
        label: rule.label,
        matchedText: match[0],
        guidance: rule.guidance,
      });
    }
  }

  return findings;
}

