import { splitArticleAndPublishPackage } from './publishToolkit';

export interface ClicheMatch {
  phrase: string;
  count: number;
  suggestionAr: string;
}

export interface ArabicCraftReport {
  craftScore: number;
  verdictLabelAr: 'صياغة غرفة أخبار رفيعة' | 'صياغة جيدة قابلة للتلميع' | 'مؤشرات إنشائية آلية واضحة';
  wordCount: number;
  sentenceCount: number;
  paragraphCount: number;
  cliches: ClicheMatch[];
  totalClicheHits: number;
  leadSharpness: {
    score: number;
    hasConcreteAnchor: boolean;
    hasTimeOrNumber: boolean;
    first45Words: string;
    noteAr: string;
  };
  cadence: {
    avgSentenceWords: number;
    stdDevWords: number;
    burstinessScore: number;
    longSentencesCount: number;
    noteAr: string;
  };
  passiveRatioPercent: number;
  repetitionPercent: number;
  repeatedTerms: string[];
  topSuggestionsAr: string[];
}

const ARABIC_CLICHE_RULES: Array<{
  phrase: string;
  re: RegExp;
  suggestionAr: string;
}> = [
  {
    phrase: 'يُعدّ / يعد',
    re: /(?:^|[\s،.])(?:يُعدّ|يُعد|تُعدّ|تُعد|يعدّ|تعدّ)(?=[\s،.])/g,
    suggestionAr: 'استبدلها بفعل مباشر أو خبر صريح.',
  },
  {
    phrase: 'في ظل',
    re: /في\s+ظل\s+/g,
    suggestionAr: 'اذكر السياق الزمني أو السببي مباشرةً.',
  },
  {
    phrase: 'مما لا شك فيه',
    re: /مما\s+لا\s+شك\s+فيه/g,
    suggestionAr: 'احذف التوكيد الإنشائي وقدّم الدليل.',
  },
  {
    phrase: 'تُشكّل خطوة هامة / مهمة',
    re: /(?:تُشكّل|تشكل|يمثل|تمثل)\s+خطوة\s+(?:هامة|مهمة|كبيرة|مفصلية)/g,
    suggestionAr: 'بيّن الأثر العملي للخطوة بدلاً من وصفها.',
  },
  {
    phrase: 'لا يزال / ما زال',
    re: /(?:لا\s+يزال|لا\s+تزال|ما\s+زال|ما\s+زالت)/g,
    suggestionAr: 'استخدم فعلاً مضارعاً محدداً بزمنه.',
  },
  {
    phrase: 'تجدر الإشارة / يجدر الذكر',
    re: /(?:تجدر\s+الإشارة|يجدر\s+الذكر|الجدير\s+بالذكر)/g,
    suggestionAr: 'ادخل في المعلومة فوراً دون تمهيد.',
  },
  {
    phrase: 'على صعيد متصل / في سياق متصل',
    re: /(?:على\s+صعيد\s+متصل|في\s+سياق\s+متصل|على\s+نحو\s+متصل)/g,
    suggestionAr: 'اربط الفقرتين بعنصر مشترك حقيقي.',
  },
  {
    phrase: 'من جهة أخرى / من ناحية أخرى',
    re: /(?:من\s+جهة\s+أخرى|من\s+ناحية\s+أخرى)/g,
    suggestionAr: 'خفف الروابط المعلّبة واستخدم انتقالاً موضوعياً.',
  },
  {
    phrase: 'يسلط الضوء على',
    re: /(?:يسلط|تسلط)\s+الضوء\s+على/g,
    suggestionAr: 'استعمل: يكشف، يبرز، يوثّق.',
  },
  {
    phrase: 'في نهاية المطاف / ختاماً',
    re: /(?:في\s+نهاية\s+المطاف|ختاماً|وختاماً|صفوة\s+القول)/g,
    suggestionAr: 'اختم بمعطى عملي أو سؤال مفتوح بدل الخاتمة الإنشائية.',
  },
  {
    phrase: 'بشكل كبير / بشكل ملحوظ',
    re: /بشكل\s+(?:كبير|ملحوظ|لافت|جذري)/g,
    suggestionAr: 'حوّل الصفة الغامضة إلى نسبة أو رقم.',
  },
  {
    phrase: 'يعكس ذلك / يبرهن ذلك',
    re: /(?:يعكس|تعكس|يبرهن|تبرهن)\s+(?:هذا|ذلك)/g,
    suggestionAr: 'اربط الدلالة بفاعل ومؤشر محدد.',
  },
];

const PASSIVE_MARKERS_RE =
  /(?:^|[\s،.])(?:يُذكر|تُذكر|يُشار|تُشار|يُقال|يُتوقَّع|يُتوقع|تُتوقع|يُلاحظ|يُعتقد|يُفترض|يُرجَّح|يُرجح|يُنتظر|يُعلن|يُقرَّر|تمّ\s+|تم\s+(?:تسجيل|اعتماد|إطلاق|توقيع|إبرام|إنجاز|اتخاذ|الكشف|الإعلان))/g;

const ARABIC_STOPWORDS = new Set([
  'في', 'من', 'على', 'إلى', 'عن', 'مع', 'هذا', 'هذه', 'ذلك', 'تلك', 'التي', 'الذي',
  'التى', 'الذين', 'كان', 'كانت', 'يكون', 'تكون', 'لقد', 'قد', 'بين', 'كما', 'أو',
  'أن', 'إن', 'إذ', 'إذا', 'عند', 'حتى', 'بعد', 'قبل', 'خلال', 'نحو', 'ضد', 'دون',
  'أكثر', 'أقل', 'كل', 'بعض', 'غير', 'لكن', 'بل', 'ثم', 'وهو', 'وهي', 'وهم', 'حيث',
  'ما', 'لا', 'لم', 'لن', 'له', 'لها', 'لهم', 'فيه', 'فيها', 'عليه', 'عليها', 'منه',
  'منها', 'إليه', 'إليها', 'نفس', 'ذات', 'عبر', 'وفق', 'حول', 'ضمن', 'تجاه',
]);

function stripForCraft(markdown: string): string {
  const withoutAudit = markdown
    .replace(/<!--\s*EDITORIAL_AUDIT_START\s*-->[\s\S]*?<!--\s*EDITORIAL_AUDIT_END\s*-->/gi, '')
    .replace(/\[([^\]]+)\]\(editorial-doc:\/\/[^)]+\)/gi, '$1')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/`[^`]+`/g, ' ');
  const { articleMarkdown } = splitArticleAndPublishPackage(withoutAudit);
  return articleMarkdown
    .replace(/^#{1,6}\s+.*$/gm, '') // strip headlines when scoring body craft
    .replace(/[*_~>]/g, '')
    .trim();
}

function tokenizeWords(text: string): string[] {
  return text
    .split(/[\s،,.;:!?()[\]{}"«»]+/)
    .map((w) => w.trim())
    .filter((w) => w.length >= 2);
}

function normalizeArabicWord(word: string): string {
  return word
    .replace(/[\u064B-\u065F\u0670]/g, '')
    .replace(/[أإآ]/g, 'ا')
    .replace(/ة$/g, 'ه')
    .replace(/ى$/g, 'ي')
    .replace(/^ال(?=.{3,})/, '');
}

/**
 * Pure zero-API Arabic Newsroom Craft Analyzer measuring AI cliché density,
 * lead sharpness, sentence cadence/burstiness, passive voice ratio, and adjacent repetition.
 */
export function analyzeArabicNewsroomCraft(markdown: string): ArabicCraftReport {
  const body = stripForCraft(markdown);
  const words = tokenizeWords(body);
  const wordCount = words.length;

  const paragraphs = body
    .split(/\n\s*\n+/)
    .map((p) => p.trim())
    .filter((p) => tokenizeWords(p).length >= 5);

  const sentences = body
    .split(/(?<=[.!?؟])\s+|\n+/)
    .map((s) => s.trim())
    .filter((s) => tokenizeWords(s).length >= 3);

  // 1) AI cliché detection
  const cliches: ClicheMatch[] = [];
  let totalClicheHits = 0;
  for (const rule of ARABIC_CLICHE_RULES) {
    const matches = body.match(rule.re);
    if (matches && matches.length > 0) {
      totalClicheHits += matches.length;
      cliches.push({
        phrase: rule.phrase,
        count: matches.length,
        suggestionAr: rule.suggestionAr,
      });
    }
  }
  cliches.sort((a, b) => b.count - a.count);

  // 2) Lead sharpness (first 45 words)
  const first45Words = words.slice(0, 45).join(' ');
  const hasTimeOrNumber =
    /(?:\d|[٠-٩]|%|٪|مليار|مليون|ألف|يناير|فبراير|مارس|أبريل|مايو|يونيو|يوليو|أغسطس|سبتمبر|أكتوبر|نوفمبر|ديسمبر|جانفي|فيفري|أفريل|ماي|جوان|جويلية|أوت|أمس|اليوم|الاثنين|الثلاثاء|الأربعاء|الخميس|الجمعة|السبت|الأحد)/.test(
      first45Words,
    );
  const hasConcreteAnchor =
    /(?:أعلن|أعلنت|كشف|كشفت|وقع|وقعت|أقر|أقرت|أصدر|أصدرت|ارتفع|ارتفعت|انخفض|انخفضت|تراجع|تراجعت|بلغ|بلغت|دعا|دعت|بحث|بحثت|سجل|سجلت|أكد|أكدت|رفض|رفضت|أطلق|أطلقت|استقبل|التقى|أنهى|بدأ|بدأت|تحقق)/.test(
      first45Words,
    );
  const leadStartsWithCliche = /^(?:يُعدّ|يعد|في\s+ظل|تجدر\s+الإشارة|مما\s+لا\s+شك)/.test(
    first45Words.trim(),
  );

  let leadScore = 50;
  if (hasConcreteAnchor) leadScore += 28;
  if (hasTimeOrNumber) leadScore += 22;
  if (leadStartsWithCliche) leadScore -= 25;
  leadScore = Math.max(0, Math.min(100, leadScore));

  const leadNoteAr =
    leadScore >= 85
      ? 'مقدمة حادة تدخل في الحدث مباشرةً برقم أو زمن.'
      : leadStartsWithCliche
        ? 'المقدمة تبدأ بكليشيه إنشائي — ادخل بالواقعة والفاعل فوراً.'
        : !hasTimeOrNumber
          ? 'ينقص المقدمة مؤشر رقمي أو زمني يثبّت الخبر.'
          : 'أضف فعلاً خبرياً مباشراً في أول سطرين لرفع حدة المقدمة.';

  // 3) Sentence cadence / burstiness
  const sentenceLengths = sentences.map((s) => tokenizeWords(s).length);
  const avgSentenceWords =
    sentenceLengths.length > 0
      ? sentenceLengths.reduce((acc, n) => acc + n, 0) / sentenceLengths.length
      : 0;
  const variance =
    sentenceLengths.length > 1
      ? sentenceLengths.reduce((acc, n) => acc + (n - avgSentenceWords) ** 2, 0) /
        sentenceLengths.length
      : 0;
  const stdDevWords = Math.sqrt(variance);
  const longSentencesCount = sentenceLengths.filter((n) => n >= 34).length;

  // Ideal newsroom burstiness: stdDev >= 6, avg between 11 and 24
  let burstinessScore = 60;
  if (sentenceLengths.length >= 3) {
    if (stdDevWords >= 7) burstinessScore += 25;
    else if (stdDevWords >= 4) burstinessScore += 12;
    else burstinessScore -= 15;

    if (avgSentenceWords >= 10 && avgSentenceWords <= 24) burstinessScore += 15;
    else if (avgSentenceWords > 30) burstinessScore -= 20;

    burstinessScore -= Math.min(25, longSentencesCount * 8);
  }
  burstinessScore = Math.max(0, Math.min(100, burstinessScore));

  const cadenceNoteAr =
    longSentencesCount > 0
      ? `توجد ${longSentencesCount} جمل طويلة (≥34 كلمة) يُنصح بتقطيعها لإيقاع أسرع.`
      : stdDevWords < 4 && sentenceLengths.length >= 3
        ? 'أطوال الجمل متقاربة برتابة آلية — نوّع بين جملة قصيرة قاطعة وأخرى تحليلية.'
        : 'إيقاع الجمل متوازن وقريب من النبرة الصحفية الطبيعية.';

  // 4) Passive voice ratio
  const passiveMatches = body.match(PASSIVE_MARKERS_RE);
  const passiveCount = passiveMatches ? passiveMatches.length : 0;
  const passiveRatioPercent =
    sentences.length > 0
      ? Math.min(100, Math.round((passiveCount / sentences.length) * 100))
      : 0;

  // 5) Adjacent paragraph lexical repetition
  const termCounts = new Map<string, number>();
  let overlapSum = 0;
  let pairCount = 0;
  const repeatedTermSet = new Set<string>();

  const paraSets = paragraphs.map((p) => {
    const tokens = tokenizeWords(p)
      .map(normalizeArabicWord)
      .filter((w) => w.length >= 4 && !ARABIC_STOPWORDS.has(w) && !/^\d+$/.test(w));
    return new Set(tokens);
  });

  for (let i = 0; i < paraSets.length - 1; i += 1) {
    const a = paraSets[i];
    const b = paraSets[i + 1];
    if (a.size === 0 || b.size === 0) continue;
    let shared = 0;
    for (const term of a) {
      if (b.has(term)) {
        shared += 1;
        termCounts.set(term, (termCounts.get(term) ?? 0) + 1);
      }
    }
    const ratio = shared / Math.min(a.size, b.size);
    overlapSum += ratio;
    pairCount += 1;
  }

  for (const [term, count] of termCounts.entries()) {
    if (count >= 2) repeatedTermSet.add(term);
  }
  const repeatedTerms = Array.from(repeatedTermSet).slice(0, 6);
  const repetitionPercent =
    pairCount > 0 ? Math.min(100, Math.round((overlapSum / pairCount) * 100)) : 0;

  // Aggregate human newsroom craft score (0–100)
  const clicheDensity = wordCount > 0 ? (totalClicheHits / wordCount) * 100 : 0;
  const clichePenalty = Math.min(40, Math.round(clicheDensity * 14 + totalClicheHits * 2.5));
  const passivePenalty = Math.max(0, Math.round((passiveRatioPercent - 20) * 0.5));
  const repPenalty = Math.max(0, Math.round((repetitionPercent - 28) * 0.45));

  const rawScore = Math.round(
    leadScore * 0.28 +
      burstinessScore * 0.27 +
      100 * 0.45 -
      clichePenalty -
      passivePenalty -
      repPenalty,
  );
  const craftScore = wordCount < 15 ? 70 : Math.max(0, Math.min(100, rawScore));

  const verdictLabelAr: ArabicCraftReport['verdictLabelAr'] =
    craftScore >= 80
      ? 'صياغة غرفة أخبار رفيعة'
      : craftScore >= 60
        ? 'صياغة جيدة قابلة للتلميع'
        : 'مؤشرات إنشائية آلية واضحة';

  const topSuggestionsAr: string[] = [];
  if (cliches.length > 0) {
    topSuggestionsAr.push(
      `احذف أو بدّل الكليشيهات المتكررة: ${cliches.slice(0, 3).map((c) => `«${c.phrase}» (${c.count})`).join('، ')}.`,
    );
  }
  if (leadScore < 80) {
    topSuggestionsAr.push(leadNoteAr);
  }
  if (longSentencesCount > 0 || (stdDevWords < 4 && sentenceLengths.length >= 3)) {
    topSuggestionsAr.push(cadenceNoteAr);
  }
  if (passiveRatioPercent > 30) {
    topSuggestionsAr.push(
      `نسبة المبني للمجهول مرتفعة (${passiveRatioPercent}%) — انسب الأفعال لجهاتها الصريحة.`,
    );
  }
  if (repetitionPercent > 35 && repeatedTerms.length > 0) {
    topSuggestionsAr.push(
      `خفّف تكرار المفردات بين الفقرات المتجاورة: ${repeatedTerms.slice(0, 4).join('، ')}.`,
    );
  }

  return {
    craftScore,
    verdictLabelAr,
    wordCount,
    sentenceCount: sentences.length,
    paragraphCount: paragraphs.length,
    cliches,
    totalClicheHits,
    leadSharpness: {
      score: leadScore,
      hasConcreteAnchor,
      hasTimeOrNumber,
      first45Words,
      noteAr: leadNoteAr,
    },
    cadence: {
      avgSentenceWords: Math.round(avgSentenceWords * 10) / 10,
      stdDevWords: Math.round(stdDevWords * 10) / 10,
      burstinessScore,
      longSentencesCount,
      noteAr: cadenceNoteAr,
    },
    passiveRatioPercent,
    repetitionPercent,
    repeatedTerms,
    topSuggestionsAr,
  };
}
