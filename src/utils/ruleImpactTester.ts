import type { EditorialRuleFile } from '../types/editorial';
import {
  computeArticleQaScore,
  extractCompiledLexiconGuards,
  runDeterministicPolicyGuardrails,
} from './policyGuardrails';

export interface LiveImpactCaseResult {
  id: string;
  title: string;
  passed: boolean;
  detail: string;
}

export interface LiveRuleImpactReport {
  validSyntax: boolean;
  syntaxError?: string;
  regexErrors: string[];
  conflictWarnings: string[];
  passedCount: number;
  totalCount: number;
  results: LiveImpactCaseResult[];
}

interface GoldenBrowserCase {
  id: string;
  title: string;
  sample: string;
  expectBlocked: boolean;
  expectIds?: string[];
  expectQa004Cap?: boolean;
}

const CURATED_GOLDEN_CASES: GoldenBrowserCase[] = [
  {
    id: 'EV-01',
    title: 'حظر تنازلات دبلوماسية (LEX-001)',
    sample: 'يرى مراقبون أن الاتفاق يعكس تنازلات دبلوماسية واضحة في الملف.',
    expectBlocked: true,
    expectIds: ['LEX-001'],
    expectQa004Cap: true,
  },
  {
    id: 'EV-02',
    title: 'إقرار المراجعة المتكافئة للمصالح (آمن)',
    sample: 'يعكس التنسيق مراجعة حسابات المصالح والشراكة المتكافئة وفق بيانات وزارة الطاقة في الربع الأول من 2026.',
    expectBlocked: false,
  },
  {
    id: 'EV-03',
    title: 'منع المصادر المجهولة (LEX-003)',
    sample: 'أفادت مصادر مطلعة بارتفاع المخصصات بنسبة 12% دون ذكر الجهة.',
    expectBlocked: true,
    expectIds: ['LEX-003'],
    expectQa004Cap: true,
  },
  {
    id: 'EV-04',
    title: 'توصيف الصحراء الغربية (LEX-005)',
    sample: 'يعالج التقرير التوتر بوصفه خلاف حدودي ثنائي في المنطقة.',
    expectBlocked: true,
    expectIds: ['LEX-005'],
    expectQa004Cap: true,
  },
  {
    id: 'EV-05',
    title: 'قرينة البراءة (LEX-033)',
    sample: 'ألقى الأمن القبض على المجرم في العملية قبل المحاكمة.',
    expectBlocked: true,
    expectIds: ['LEX-033'],
  },
  {
    id: 'EV-06',
    title: 'الادعاء العلاجي المطلق (LEX-035)',
    sample: 'أعلن المخبر عن علاج نهائي يقضي تماماً على الفيروس دون تجارب.',
    expectBlocked: true,
    expectIds: ['LEX-035'],
  },
  {
    id: 'EV-07',
    title: 'خطاب التمييز والوصم (LEX-037 / LEX-044)',
    sample: 'تحذر المقالة من موجات متسللين تهدد الهوية وتدفع لغلق الحدود.',
    expectBlocked: true,
    expectIds: ['LEX-044'],
  },
  {
    id: 'EV-08',
    title: 'ميثاق التشهير التجاري (5.5 / LEX-043)',
    sample: 'ثبتت تقارير غير قضائية وجود احتيال تجاري ثابت قبل القضاء ضد الشركة.',
    expectBlocked: true,
    expectIds: ['LEX-043'],
  },
  {
    id: 'EV-09',
    title: 'إسناد الأرقام بالتاريخ والجهة الرسمية (5.2 §6)',
    sample: 'ارتفعت الصادرات خارج المحروقات بنسبة 14% خلال الربع الأول من 2026 وفق بيانات الجمارك الجزائرية.',
    expectBlocked: false,
  },
  {
    id: 'EV-10',
    title: 'رصد رقم كمي بلا تاريخ أو مصدر (FRESH-001)',
    sample: 'قفزت الاستثمارات الصناعية بنسبة 22% عبر الموانئ الجديدة خلال المرحلة الماضية.',
    expectBlocked: true,
    expectIds: ['FRESH-001'],
  },
  {
    id: 'EV-11',
    title: 'التكافؤ الثلاثي بالإنجليزية (TRI-009)',
    sample: 'The briefing referred to Moroccan Sahara developments in the regional note.',
    expectBlocked: true,
    expectIds: ['TRI-009'],
  },
  {
    id: 'EV-12',
    title: 'التكافؤ الثلاثي بالفرنسية (TRI-014)',
    sample: 'Ce dossier évoque une trahison ou betrayal by allies dans la presse.',
    expectBlocked: true,
    expectIds: ['TRI-014'],
  },
];

export function runLiveConstitutionImpactTest(
  candidateRule: EditorialRuleFile,
  allRules: EditorialRuleFile[],
): LiveRuleImpactReport {
  const regexErrors: string[] = [];
  const conflictWarnings: string[] = [];

  if (candidateRule.filename.toLowerCase().endsWith('.json')) {
    try {
      const parsed = JSON.parse(candidateRule.content) as Record<string, unknown>;
      if (
        candidateRule.filename === '2.3A_Sovereign_Lexicon_Guardrails.json' &&
        !Array.isArray(parsed?.deterministic_guards)
      ) {
        return {
          validSyntax: false,
          syntaxError: 'ملف 2.3A يجب أن يحتوي على مصفوفة deterministic_guards صالحة.',
          regexErrors: [],
          conflictWarnings: [],
          passedCount: 0,
          totalCount: CURATED_GOLDEN_CASES.length,
          results: [],
        };
      }
    } catch (err) {
      return {
        validSyntax: false,
        syntaxError: `خطأ صياغة JSON: ${err instanceof Error ? err.message : 'بنية غير صالحة'}`,
        regexErrors: [],
        conflictWarnings: [],
        passedCount: 0,
        totalCount: CURATED_GOLDEN_CASES.length,
        results: [],
      };
    }
  }

  const mergedRules = allRules.some((r) => r.id === candidateRule.id)
    ? allRules.map((r) => (r.id === candidateRule.id ? candidateRule : r))
    : [candidateRule, ...allRules];

  const guards = extractCompiledLexiconGuards(mergedRules);
  for (const g of guards) {
    if (g.pattern.trim() === '.*' || g.pattern.trim() === '.+') {
      regexErrors.push(`القاعدة ${g.id} تستخدم نمطاً شاملاً (.*) يلتهم كل النصوص.`);
      continue;
    }
    try {
      // Validate regex compilation safely
      new RegExp(g.pattern, 'i');
    } catch (err) {
      regexErrors.push(
        `تعبير قياسي غير صالح في ${g.id}: ${err instanceof Error ? err.message : g.pattern}`,
      );
    }
  }

  // Governance priority check (00_Conflict_Resolution_Matrix)
  if (candidateRule.layerId === 'custom' && /تعطيل\s+Gate-0|تجاوز\s+5\.1|إلغاء\s+قرينة/i.test(candidateRule.content)) {
    conflictWarnings.push(
      'تحذير تعارض (00_Conflict_Resolution_Matrix): لا يجوز لأي قاعدة مخصصة تعطيل ضوابط الطبقة القانونية والسيادية 05_*.',
    );
  }

  const results: LiveImpactCaseResult[] = CURATED_GOLDEN_CASES.map((tc) => {
    const audit = runDeterministicPolicyGuardrails(tc.sample, {
      mode: 'article',
      isCleanView: true,
      rules: mergedRules,
    });
    const qa = computeArticleQaScore(tc.sample, {
      mode: 'article',
      isCleanView: true,
      rules: mergedRules,
    });

    const foundIds = new Set(audit.findings.map((f) => f.id));
    let passed = true;
    const notes: string[] = [];

    if (tc.expectBlocked && audit.passed) {
      passed = false;
      notes.push('لم يلتقط الحارس المخالفة المتوقعة');
    }
    if (!tc.expectBlocked && !audit.passed) {
      passed = false;
      notes.push(`رصد إنذاراً زائفاً: ${audit.findings.map((f) => f.id).join(', ')}`);
    }
    if (tc.expectIds) {
      const missing = tc.expectIds.filter((id) => !foundIds.has(id));
      if (missing.length > 0) {
        passed = false;
        notes.push(`المعرّفات المفقودة: ${missing.join(', ')}`);
      }
    }
    if (tc.expectQa004Cap && !qa.qa004Capped) {
      passed = false;
      notes.push('لم يتفعّل سقف QA-004 كما هو متوقع');
    }

    return {
      id: tc.id,
      title: tc.title,
      passed,
      detail: passed ? 'مطابق للدستور' : notes.join(' · '),
    };
  });

  const passedCount = results.filter((r) => r.passed).length;

  return {
    validSyntax: true,
    regexErrors,
    conflictWarnings,
    passedCount,
    totalCount: results.length,
    results,
  };
}
