import type { EditorialMode, EditorialRuleFile } from "../../types/editorial";
import { splitArticleAndPublishPackage } from "../publishToolkit";
import type {
  ArticleQaScorecard,
  QaCriterionBreakdown,
  QaVerdictCode,
} from "./types";
import {
  findUnanchoredQuantitativeParagraphs,
  normalizeArabicIndicDigits,
  OFFICIAL_OR_DATED_ANCHOR_RE,
  stripTailSectionsForFactCheck,
} from "./quantitative";
import { runDeterministicPolicyGuardrails } from "./checks";
import {
  computeEmpiricalFactDensity,
  computeNGramRepetitionPenalty,
  evaluateFiveWThreeBalance,
} from "./qa/proseMetrics";

export { autoFixGuardrailBreaches } from "./qa/autoFix";
export {
  computeEmpiricalFactDensity,
  computeNGramRepetitionPenalty,
  evaluateFiveWThreeBalance,
} from "./qa/proseMetrics";

const ROBOTIC_META_LABEL_RE =
  /(?:\(\s*(?:5W\+3|5W|Lead|Context|Hidden\s+Layer|Projections?)\s*\)|^(?:#{1,4}\s*)?(?:أولاً|ثانياً|ثالثاً|رابعاً)\s*:\s*(?:تشريح\s+الحدث|عصب\s+الجغرافيا|ما\s+وراء\s+الستار|مآلات\s+الحدث))/im;

const ANALYTICAL_DEPTH_SIGNALS_RE =
  /(?:السيناريو|المآل|الاحتمال|تداعيات|ارتدادات|الجغرافيا|الممر|العقود|سلاسل الإمداد|التكلفة|التمويل|الميزان التجاري|التوازن)/;

export function computeArticleQaScore(
  text: string,
  options: {
    mode?: EditorialMode;
    isCleanView?: boolean;
    rules?: EditorialRuleFile[];
    webSourcesCount?: number;
  } = {},
): ArticleQaScorecard {
  const guardrailAudit = runDeterministicPolicyGuardrails(text, options);
  const { articleMarkdown, publishPackage } = splitArticleAndPublishPackage(text);
  const body = stripTailSectionsForFactCheck(text);

  const lines = body.split('\n');
  const h1Text = publishPackage.headline ?? '';
  const h1Words = h1Text ? h1Text.split(/\s+/).filter(Boolean).length : 0;
  const h2Count = lines.filter((l) => /^##\s+/.test(l.trim())).length;
  const hasQuoteLead = lines.some((l) => /^>\s+\S+/.test(l.trim()));
  const proseParagraphs = body
    .split(/\n{2,}/)
    .map((p) => p.trim())
    .filter(
      (p) =>
        p.length >= 40 &&
        !/^#{1,6}\s/.test(p) &&
        !/^!\[/.test(p) &&
        !/^(?:-{3,}|\*{3,})$/.test(p),
    );

  const factDensity = computeEmpiricalFactDensity(body);
  const nGramRepetition = computeNGramRepetitionPenalty(body);
  const fiveWThree = evaluateFiveWThreeBalance(body, h1Text);
  const conflictFindings = guardrailAudit.findings.filter(
    (f) => f.id === 'COI-001',
  );

  // 1. QA-001 (35%): Facts, dated anchors, sentence-level attribution, Tier-A / web grounding
  const { totalQuantitativeBlocks, unanchoredBlocks } =
    findUnanchoredQuantitativeParagraphs(text);
  const hasAnyOfficialOrDatedAnchor = OFFICIAL_OR_DATED_ANCHOR_RE.test(
    normalizeArabicIndicDigits(body),
  );
  const hasAnonymousSourceError = guardrailAudit.findings.some(
    (f) => f.id === 'LEX-003',
  );

  let qa001OutOf10 = 7.2;
  if (totalQuantitativeBlocks > 0) {
    const anchoredRatio =
      (totalQuantitativeBlocks - unanchoredBlocks.length) /
      totalQuantitativeBlocks;
    qa001OutOf10 = 5.5 + anchoredRatio * 3.5;
  } else if (hasAnyOfficialOrDatedAnchor) {
    qa001OutOf10 = 7.8;
  } else {
    qa001OutOf10 = 6.0;
  }
  if ((options.webSourcesCount ?? 0) >= 2) {
    qa001OutOf10 += 1.0;
  } else if (hasAnyOfficialOrDatedAnchor) {
    qa001OutOf10 += 0.5;
  }
  if (hasAnonymousSourceError) {
    qa001OutOf10 -= 3.5;
  }
  qa001OutOf10 = Math.max(0, Math.min(10, Number(qa001OutOf10.toFixed(1))));

  // 2. QA-002 (15%): Structure & editorial format maturity (5W+3 balance)
  const targetMinWords =
    options.mode === 'quick_post'
      ? 140
      : options.mode === 'short_video'
        ? 150
        : options.mode === 'infographic' || options.mode === 'social_thread'
          ? 240
          : options.mode === 'daily_briefing' || options.mode === 'executive_memo'
            ? 320
            : options.mode === 'podcast_script' || options.mode === 'data_investigation'
              ? 850
              : 550;
  let qa002OutOf10 = 3.2;
  if (h1Words >= 4 && h1Words <= 14) qa002OutOf10 += 1.5;
  else if (h1Words > 0) qa002OutOf10 += 0.8;
  if (hasQuoteLead) qa002OutOf10 += 1.1;
  if (h2Count >= 2 || proseParagraphs.length >= 4) qa002OutOf10 += 1.2;
  if (publishPackage.wordCount >= targetMinWords) qa002OutOf10 += 1.2;
  else if (publishPackage.wordCount >= targetMinWords * 0.5) qa002OutOf10 += 0.6;
  qa002OutOf10 += (fiveWThree.satisfiedCount / fiveWThree.totalDimensions) * 1.8;
  if (ROBOTIC_META_LABEL_RE.test(body)) qa002OutOf10 -= 2.0;
  qa002OutOf10 = Math.max(0, Math.min(10, Number(qa002OutOf10.toFixed(1))));

  // 3. QA-003 (30%): Analytical depth, empirical fact density /100 words, minus N-gram penalty
  let qa003OutOf10 = 3.5;
  if (proseParagraphs.length >= 5) qa003OutOf10 += 1.6;
  else if (proseParagraphs.length >= 3) qa003OutOf10 += 1.0;

  if (factDensity.densityPer100Words >= 2.2) qa003OutOf10 += 2.2;
  else if (factDensity.densityPer100Words >= 1.2) qa003OutOf10 += 1.5;
  else if (factDensity.densityPer100Words >= 0.4) qa003OutOf10 += 0.8;

  if (ANALYTICAL_DEPTH_SIGNALS_RE.test(body)) qa003OutOf10 += 1.2;
  if (/(?:سيناريو|المآل|المرحلة المقبلة|التوقعات|التداعيات)/i.test(body)) {
    qa003OutOf10 += 0.8;
  }
  if (fiveWThree.satisfiedCount >= 7) qa003OutOf10 += 0.7;
  else if (fiveWThree.satisfiedCount >= 5) qa003OutOf10 += 0.4;

  qa003OutOf10 -= nGramRepetition.penaltyOutOf10;
  qa003OutOf10 = Math.max(0, Math.min(10, Number(qa003OutOf10.toFixed(1))));

  // 4. QA-004 (10%): Sovereign Lexicon & non-sensational prose (2.3 / 2.3A) - Gate cap at < 7
  const errorFindings = guardrailAudit.findings.filter(
    (f) => f.severity === 'error',
  );
  const warnLexiconFindings = guardrailAudit.findings.filter(
    (f) => f.severity === 'warn' && f.id.startsWith('LEX-'),
  );
  let qa004OutOf10 = 10.0;
  qa004OutOf10 -= errorFindings.length * 3.5;
  qa004OutOf10 -= warnLexiconFindings.length * 1.5;
  qa004OutOf10 = Math.max(0, Math.min(10, Number(qa004OutOf10.toFixed(1))));

  // 5. QA-005 (10%): Cleanliness, editorial independence (5.4), publish readiness
  let qa005OutOf10 = 8.0;
  if (guardrailAudit.findings.some((f) => f.id === 'CLEAN-001')) {
    qa005OutOf10 -= 3.5;
  }
  if (conflictFindings.length > 0) {
    qa005OutOf10 -= Math.min(3.5, conflictFindings.length * 2.0);
  }
  if (ROBOTIC_META_LABEL_RE.test(body)) {
    qa005OutOf10 -= 2.0;
  }
  if (publishPackage.hasPackageBlock) {
    qa005OutOf10 += 1.5;
  }
  if (!guardrailAudit.findings.some((f) => f.id === 'LEX-017' || f.id === 'LEX-018')) {
    qa005OutOf10 += 0.5;
  }
  qa005OutOf10 = Math.max(0, Math.min(10, Number(qa005OutOf10.toFixed(1))));

  const qa003Details: string[] = [
    `كثافة الأدلة: ${factDensity.densityPer100Words}/100 كلمة`,
    `توازن 5W+3: ${fiveWThree.satisfiedCount}/${fiveWThree.totalDimensions}`,
  ];
  if (nGramRepetition.penaltyOutOf10 > 0) {
    qa003Details.push(
      `حسم تكرار إنشائي (-${nGramRepetition.penaltyOutOf10})`,
    );
  }

  const criteria: QaCriterionBreakdown[] = [
    {
      id: 'QA-001',
      label: 'دقة الوقائع والإسناد الكمي',
      weight: 35,
      score: Math.round((qa001OutOf10 / 10) * 35),
      outOf10: qa001OutOf10,
      note:
        unanchoredBlocks.length > 0
          ? `${unanchoredBlocks.length} فقرة تتضمن جملة رقمية بلا تاريخ أو مصدر مجاور`
          : 'الوقائع مسندة زمنياً ومؤسسياً على مستوى الجملة',
    },
    {
      id: 'QA-002',
      label: 'البناء الصحفي وتدفق 5W+3',
      weight: 15,
      score: Math.round((qa002OutOf10 / 10) * 15),
      outOf10: qa002OutOf10,
      note:
        fiveWThree.missingDimensions.length > 0
          ? `${publishPackage.wordCount} كلمة · 5W+3 (${fiveWThree.satisfiedCount}/${fiveWThree.totalDimensions}) · ينقص: ${fiveWThree.missingDimensions.slice(0, 2).join('، ')}`
          : `${publishPackage.wordCount} كلمة · بنية 5W+3 مكتملة (${h2Count} عناوين فرعية)`,
    },
    {
      id: 'QA-003',
      label: 'العمق التحليلي والرصانة التفسيرية',
      weight: 30,
      score: Math.round((qa003OutOf10 / 10) * 30),
      outOf10: qa003OutOf10,
      note: qa003Details.join(' · '),
    },
    {
      id: 'QA-004',
      label: 'المعجم السيادي وسلامة اللغة (2.3)',
      weight: 10,
      score: Math.round((qa004OutOf10 / 10) * 10),
      outOf10: qa004OutOf10,
      note:
        qa004OutOf10 < 7
          ? 'دون عتبة 7/10 — يفعّل سقف التعليق'
          : 'متوافق مع المعجم الدبلوماسي',
    },
    {
      id: 'QA-005',
      label: 'جاهزية النشر واستقلالية التحرير (5.4)',
      weight: 10,
      score: Math.round((qa005OutOf10 / 10) * 10),
      outOf10: qa005OutOf10,
      note:
        conflictFindings.length > 0
          ? 'يتضمن صياغة ترويجية أو رعاية بلا إفصاح تحريري (5.4)'
          : publishPackage.hasPackageBlock
            ? 'متكامل مع حزمة النشر ومحصّن من الدعاية المقنعة'
            : 'يمكن توليد حزمة النشر وSEO',
    },
  ];

  const totalScore = Math.min(
    100,
    criteria.reduce((sum, item) => sum + item.score, 0),
  );
  const gate0Passed = errorFindings.length === 0;
  const qa004Capped = qa004OutOf10 < 7;

  let verdict: QaVerdictCode;
  let verdictLabelAr: string;
  if (!gate0Passed || qa004Capped) {
    verdict = 'blocked_gate0';
    verdictLabelAr = !gate0Passed
      ? 'معلّق — مخالفة سيادية/معجمية (Gate-0)'
      : 'معلّق للتحسين — عتبة المعجم QA-004 < 7/10';
  } else if (totalScore >= 85) {
    verdict = 'publish_ready';
    verdictLabelAr = 'إجازة نشر أولية (85–100)';
  } else if (totalScore >= 70) {
    verdict = 'quick_review';
    verdictLabelAr = 'مراجعة تحسين سريعة (70–84)';
  } else {
    verdict = 'rebuild';
    verdictLabelAr = 'يحتاج إعادة بناء وتعميق (< 70)';
  }

  const topImprovements: string[] = [];
  for (const finding of guardrailAudit.findings.slice(0, 2)) {
    topImprovements.push(`[${finding.ref}] ${finding.message}`);
  }
  if (nGramRepetition.penaltyOutOf10 >= 0.8 && topImprovements.length < 3) {
    topImprovements.push(
      `تقليص التكرار الإنشائي (${nGramRepetition.topRepeatedPhrases.join('، ') || 'تراكيب مكررة'}).`,
    );
  }
  if (fiveWThree.missingDimensions.length > 0 && topImprovements.length < 3) {
    topImprovements.push(
      `استكمال عناصر 5W+3 الناقصة: ${fiveWThree.missingDimensions.slice(0, 2).join('، ')}.`,
    );
  }
  if (!h1Text && topImprovements.length < 3) {
    topImprovements.push('إضافة عنوان رئيسي (#) بصيغ 2.2 التساؤلية أو الرقمية.');
  }
  if (ROBOTIC_META_LABEL_RE.test(articleMarkdown) && topImprovements.length < 3) {
    topImprovements.push(
      'استبدال العناوين أو الوسوم المنهجية (مثل 5W أو أولاً: تشريح الحدث) بعناوين صحفية نابعة من الحدث.',
    );
  }
  if (publishPackage.wordCount < targetMinWords && topImprovements.length < 3) {
    topImprovements.push(
      `تعميق المتن ليبلغ ${targetMinWords} كلمة على الأقل بالوقائع والأرقام المؤرخة.`,
    );
  }
  if (!publishPackage.hasPackageBlock && topImprovements.length < 3) {
    topImprovements.push('إرفاق حزمة النشر (3 عناوين بديلة، SEO، وميتا).');
  }

  return {
    totalScore,
    gate0Passed,
    qa004Capped,
    verdict,
    verdictLabelAr,
    criteria,
    topImprovements: topImprovements.slice(0, 3),
    guardrailAudit,
    metrics: {
      wordCount: factDensity.wordCount,
      anchoredFactCount: factDensity.anchoredFactCount,
      factDensityPer100Words: factDensity.densityPer100Words,
      fiveWThreeSatisfied: fiveWThree.satisfiedCount,
      fiveWThreeTotal: fiveWThree.totalDimensions,
      missingFiveWThree: fiveWThree.missingDimensions,
      repeatedPhrases: nGramRepetition.topRepeatedPhrases,
      repetitionPenalty: nGramRepetition.penaltyOutOf10,
      conflictOfInterestCount: conflictFindings.length,
    },
  };
}
