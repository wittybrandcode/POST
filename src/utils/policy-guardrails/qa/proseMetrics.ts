import {
  extractQuantitativeMatches,
  normalizeArabicIndicDigits,
  OFFICIAL_OR_DATED_ANCHOR_RE,
  splitParagraphIntoSentences,
} from "../quantitative";

const ALLOWED_ENTITY_NGRAMS_RE =
  /(?:الديوان الوطني للإحصائيات|وزارة الطاقة والمناجم|الجمهورية الجزائرية الديمقراطية|تقرير المصير وفق|قرارات الأمم المتحدة|خاضع لتصفية الاستعمار)/;

export function computeEmpiricalFactDensity(bodyMarkdown: string): {
  wordCount: number;
  anchoredFactCount: number;
  densityPer100Words: number;
} {
  const plain = normalizeArabicIndicDigits(
    bodyMarkdown
      .replace(/\[([^\]]+)\]\((?:editorial-doc:\/\/|https?:\/\/)[^)]+\)/gi, '$1')
      .replace(/[#>*_`~|-]+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim(),
  );
  if (!plain) {
    return { wordCount: 0, anchoredFactCount: 0, densityPer100Words: 0 };
  }

  const words = plain.split(/\s+/).filter(Boolean);
  const wordCount = words.length;

  const sentences = splitParagraphIntoSentences(bodyMarkdown);
  let anchoredFactCount = 0;

  for (let i = 0; i < sentences.length; i += 1) {
    const sentNorm = normalizeArabicIndicDigits(sentences[i]);
    const prevNorm = i > 0 ? normalizeArabicIndicDigits(sentences[i - 1]) : '';
    const nextNorm =
      i < sentences.length - 1 ? normalizeArabicIndicDigits(sentences[i + 1]) : '';

    const quantMatches = extractQuantitativeMatches(sentNorm);
    const hasAnchor = OFFICIAL_OR_DATED_ANCHOR_RE.test(sentNorm);
    const hasNeighborAnchor =
      hasAnchor ||
      OFFICIAL_OR_DATED_ANCHOR_RE.test(prevNorm) ||
      OFFICIAL_OR_DATED_ANCHOR_RE.test(nextNorm);

    if (quantMatches.length > 0 && hasNeighborAnchor) {
      anchoredFactCount += quantMatches.length;
    } else if (hasAnchor && /\b20[12]\d\b/.test(sentNorm)) {
      anchoredFactCount += 1;
    }
  }

  const densityPer100Words =
    wordCount > 0 ? Number(((anchoredFactCount / wordCount) * 100).toFixed(2)) : 0;

  return { wordCount, anchoredFactCount, densityPer100Words };
}

export function computeNGramRepetitionPenalty(bodyMarkdown: string): {
  repeatedTrigramCount: number;
  topRepeatedPhrases: string[];
  uniqueRatio: number;
  penaltyOutOf10: number;
} {
  const proseOnly = bodyMarkdown
    .replace(/^#{1,6}\s+.*$/gm, ' ')
    .replace(/\[([^\]]+)\]\((?:editorial-doc:\/\/|https?:\/\/)[^)]+\)/gi, '$1')
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/[\u064B-\u065F\u0670]/g, '')
    .replace(/\s+/g, ' ')
    .trim();

  const words = proseOnly.split(/\s+/).filter((w) => w.length >= 2);
  if (words.length < 24) {
    return {
      repeatedTrigramCount: 0,
      topRepeatedPhrases: [],
      uniqueRatio: 1,
      penaltyOutOf10: 0,
    };
  }

  const trigramCounts = new Map<string, number>();
  for (let i = 0; i <= words.length - 3; i += 1) {
    const gram = `${words[i]} ${words[i + 1]} ${words[i + 2]}`;
    trigramCounts.set(gram, (trigramCounts.get(gram) ?? 0) + 1);
  }

  const totalTrigrams = Math.max(1, words.length - 2);
  const uniqueRatio = Number((trigramCounts.size / totalTrigrams).toFixed(2));

  const fourGramCounts = new Map<string, number>();
  for (let i = 0; i <= words.length - 4; i += 1) {
    const gram = `${words[i]} ${words[i + 1]} ${words[i + 2]} ${words[i + 3]}`;
    if (ALLOWED_ENTITY_NGRAMS_RE.test(gram)) continue;
    fourGramCounts.set(gram, (fourGramCounts.get(gram) ?? 0) + 1);
  }

  const repeatedFourGrams = Array.from(fourGramCounts.entries())
    .filter(([, count]) => count >= 2)
    .sort((a, b) => b[1] - a[1]);

  const highTrigrams = Array.from(trigramCounts.entries())
    .filter(([gram, count]) => count >= 3 && !ALLOWED_ENTITY_NGRAMS_RE.test(gram))
    .sort((a, b) => b[1] - a[1]);

  let penalty = 0;
  const heavyFourGrams = repeatedFourGrams.filter(([, count]) => count >= 3);
  if (heavyFourGrams.length > 0) {
    penalty += Math.min(2.2, heavyFourGrams.length * 0.9);
  } else if (repeatedFourGrams.length >= 2) {
    penalty += Math.min(1.6, repeatedFourGrams.length * 0.45);
  }

  if (highTrigrams.length >= 2) {
    penalty += Math.min(1.2, (highTrigrams.length - 1) * 0.4);
  }

  if (totalTrigrams >= 40 && uniqueRatio < 0.72) {
    penalty += Math.min(1.8, (0.72 - uniqueRatio) * 6);
  }

  const candidatePhrases = (
    repeatedFourGrams.length > 0 ? repeatedFourGrams : highTrigrams
  ).map(([gram]) => gram);
  const topRepeatedPhrases: string[] = [];
  for (const phrase of candidatePhrases) {
    const wordsOfPhrase = phrase.split(' ');
    const overlapsExisting = topRepeatedPhrases.some((existing) => {
      const existingWords = existing.split(' ');
      const overlapCount = wordsOfPhrase.filter((w) =>
        existingWords.includes(w),
      ).length;
      return overlapCount >= Math.min(3, wordsOfPhrase.length - 1);
    });
    if (!overlapsExisting) {
      topRepeatedPhrases.push(phrase);
      if (topRepeatedPhrases.length >= 2) break;
    }
  }

  return {
    repeatedTrigramCount: highTrigrams.length + repeatedFourGrams.length,
    topRepeatedPhrases,
    uniqueRatio,
    penaltyOutOf10: Number(Math.min(3.5, penalty).toFixed(1)),
  };
}

export function evaluateFiveWThreeBalance(
  bodyMarkdown: string,
  headline = '',
): {
  satisfiedCount: number;
  totalDimensions: number;
  coveredDimensions: string[];
  missingDimensions: string[];
  balanceScoreOutOf10: number;
} {
  const combined = normalizeArabicIndicDigits(`${headline}\n${bodyMarkdown}`);
  const checks: Array<{ label: string; matched: boolean }> = [
    {
      label: 'الفاعل (Who)',
      matched:
        /(?:الجزائر|سوناطراك|سونلغاز|وزارة|الحكومة|الاتحاد|مجلس|شركة|السلطات|بنك|رئاسة|الديوان|المؤسسة|الأمم المتحدة)/.test(
          combined,
        ),
    },
    {
      label: 'الحدث والقرار (What)',
      matched:
        /(?:أعلن|أظهرت|وقّع|وقع|سجّل|ارتفع|تراجع|أطلق|أقر|كشف|تجاوز|دخل|نفّذ|بدأ|قرر|تثبيت|تحول|ارتفاع|نمو)/.test(
          combined,
        ),
    },
    {
      label: 'الإطار الزمني (When)',
      matched:
        /(?:20[12]\d|يناير|فبراير|مارس|أبريل|أفريل|ماي|مايو|يونيو|جوان|يوليو|جويلية|أغسطس|أوت|سبتمبر|أكتوبر|نوفمبر|ديسمبر|الربع|الفصل|السداسي|النصف)/.test(
          combined,
        ),
    },
    {
      label: 'الجغرافيا والممر (Where)',
      matched:
        /(?:الجزائر|المتوسط|إفريقيا|الساحل|أوروبا|الأوروبية|الميناء|الموانئ|الحدود|الممر|القاري|الصحراء|مالي|النيجر|ليبيا|تونس|موريتانيا|إسبانيا|إيطاليا|ألمانيا|المنطقة)/.test(
          combined,
        ),
    },
    {
      label: 'الدوافع والمصالح (Why)',
      matched:
        /(?:بسبب|نتيجة|بهدف|لتحقيق|تفرض|يعكس|المصالح|الجدوى|العائد|التكلفة|كلفة|التمويل|الميزان|سلاسل الإمداد|التوازن|الطلب)/.test(
          combined,
        ),
    },
    {
      label: 'السياق (+1)',
      matched:
        /(?:منذ|مقارنة|تاريخياً|في سياق|امتداداً|مقابل|طويلة الأمد|التحول الهيكلي|خلفية|العقود|سابقاً|استقرار)/.test(
          combined,
        ),
    },
    {
      label: 'آلية التأثير (+2)',
      matched:
        /(?:معادلة|آلية|تداعيات|ارتدادات|تشابك|إعادة تموضع|مرونة|البدائل|السيادة|المناورة|تفاوض|الممرات|أداة)/.test(
          combined,
        ),
    },
    {
      label: 'المآلات والسيناريوهات (+3)',
      matched:
        /(?:سيناريو|المآل|المرحلة المقبلة|التوقعات|الآفاق|المستقبلية|خيارات|احتمال|مسار|تتجه)/.test(
          combined,
        ),
    },
  ];

  const coveredDimensions = checks.filter((c) => c.matched).map((c) => c.label);
  const missingDimensions = checks.filter((c) => !c.matched).map((c) => c.label);
  const satisfiedCount = coveredDimensions.length;
  const totalDimensions = checks.length;
  const balanceScoreOutOf10 = Number(
    Math.min(10, (satisfiedCount / totalDimensions) * 10).toFixed(1),
  );

  return {
    satisfiedCount,
    totalDimensions,
    coveredDimensions,
    missingDimensions,
    balanceScoreOutOf10,
  };
}
