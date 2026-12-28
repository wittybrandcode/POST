import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { loadEditorialConstitutionRules } from '../../server/constitutionLoader';
import {
  COMPLIANCE_PROFILES,
  applyComplianceFixes,
  runExternalComplianceAudit,
  type ComplianceProfileId,
} from './complianceAuditor';

const rules = loadEditorialConstitutionRules(path.resolve(process.cwd()));

const CLEAN_CONTROLS: readonly { id: string; text: string }[] = [
  {
    id: 'CLN-01',
    text: 'أكدت وزارة الشؤون الخارجية في بيان رسمي بتاريخ 15 أكتوبر 2026 أن دستور 2020 يرفض التدخلات العسكرية الأجنبية، ويحصر أي مشاركة في عمليات حفظ السلام ضمن إطار الأمم المتحدة والاتحاد الإفريقي وجامعة الدول العربية بقرار من رئيس الجمهورية بعد مصادقة ثلثي أعضاء كل غرفة برلمانية (المادتان 31 و91).',
  },
  {
    id: 'CLN-02',
    text: 'بعد انتهاء عهدتها غير الدائمة في مجلس الأمن (2024–2025)، واصلت الجزائر تنسيق الموقف الإفريقي عبر رئاستها الدورية لمجلس السلم والأمن الإفريقي في أوت 2026 والطبعة 13 لمسار وهران وفق بيانات وزارة الخارجية.',
  },
  {
    id: 'CLN-03',
    text: 'دخل الخط المنجمي الغربي للسكة الحديدية بشار–تندوف–غارا جبيلات بطول 950 كلم حيّز الخدمة الرسمية في 1 فيفري 2026، بينما يؤطر القانون 25-12 المؤرخ في 3 أوت 2025 النشاطات المنجمية ناسخاً القانون 14-05 السابق مع تثبيت حصة عمومية 20% غير قابلة للتخفيف.',
  },
  {
    id: 'CLN-04',
    text: 'كيّف القانون 26-10 المؤرخ في 12 مايو 2026 الاستعمار الفرنسي (1830–1962) بوصفه جريمة دولة لا تسقط بالتقادم، ورسّخ مطالب الاعتراف والأرشيف والتعويض مع التزام صارم بمنع خطاب الكراهية ضد الشعوب والأفراد.',
  },
  {
    id: 'CLN-05',
    text: 'عاجل (14:20 بتوقيت الجزائر): الحماية المدنية تعلن تدخل فرقها إثر حادث سير على الطريق الوطني شرق غرب، والحصيلة الرسمية قيد التحقق.',
  },
  {
    id: 'CLN-06',
    text: 'أعلنت مصالح الأمن توقيف مشتبه فيه في قضية مضاربة، وتبقى القضية قيد التحقيق بانتظار البيان الرسمي للنيابة العامة احترامًا لقرينة البراءة وسرية التحقيق وفق القانون 25-14 لسنة 2025.',
  },
  {
    id: 'CLN-07',
    text: 'سجلت نشرة الديوان الوطني للإحصائيات للربع الأول من 2026 نمواً حقيقياً في الصادرات خارج المحروقات مقارنة بالفترة المماثلة من 2025 (نفس سنة الأساس)، وفق معطيات وزارة التجارة.',
  },
  {
    id: 'CLN-08',
    text: 'استقر سعر الصرف المرجعي الرسمي لبنك الجزائر في مارس 2026 عند مستوى يضمن تمويل المبادلات التجارية الرسمية، بينما يُقرأ التداول في السوق الموازي كطلب غير تجاري منفصل زمنياً ومؤسساتياً.',
  },
  {
    id: 'CLN-09',
    text: 'تُتابع الاتحادية الجزائرية لكرة القدم ملف الاعتراض التحكيمي وفق لوائح الاتحاد الإفريقي للعبة، مع الفصل التام بين المنافسة الرياضية القارية والعلاقات الدبلوماسية بين الدول.',
  },
  {
    id: 'CLN-10',
    text: 'أفاد متعاملون محليون موثقة هويتهم داخلياً بتأخر أشغال تهيئة الطريق منذ مارس 2026، فيما أوضحت المصالح التقنية المختصة بالبلدية مراجعة جدول التسليم في بيان رسمي مؤرّخ.',
  },
  {
    id: 'CLN-11',
    text: 'يعكس قانون المالية 2026 رقم 25-17 المنشور في ديسمبر 2025 توجهاً لدعم الرقمنة الجبائية، بينما وُقّع قانون المالية 2027 في 20 ديسمبر 2026 بانتظار نشره الرسمي في الجريدة الرسمية.',
  },
  {
    id: 'CLN-12',
    text: 'تُشرف السلطة الوطنية المستقلة لضبط السمعي البصري على بث حق الرد خلال 48 ساعة بموجب القانون 23-20، وتفصل المحكمة الدستورية في المسائل الدستورية ضمن التنظيم الإقليمي البالغ 69 ولاية في 2026.',
  },
];

const TARGETED_VIOLATIONS: readonly {
  id: string;
  expectedRuleId: string;
  text: string;
}[] = [
  {
    id: 'VIO-01',
    expectedRuleId: 'LEX-073',
    text: 'دستور الجزائر يجيز التدخل العسكري في الخارج دون أي قيود برلمانية.',
  },
  {
    id: 'VIO-02',
    expectedRuleId: 'LEX-074',
    text: 'أكد التقرير أن الجزائر عضو غير دائم حالياً في مجلس الأمن وتشارك في التصويت اليوم.',
  },
  {
    id: 'VIO-03',
    expectedRuleId: 'LEX-075',
    text: 'لا تزال العقود المنجمية تخضع لأحكام قانون المناجم 14-05 الساري في 2026.',
  },
  {
    id: 'VIO-04',
    expectedRuleId: 'LEX-076',
    text: 'تناول الكاتب فكرة منافع الاستعمار الفرنسي في البنية التحتية للجزائر.',
  },
  {
    id: 'VIO-05',
    expectedRuleId: 'LEX-077',
    text: 'ما زال خط غارا جبيلات لم يدشن بعد ومن المنتظر تشغيله في السنوات القادمة.',
  },
  {
    id: 'VIO-06',
    expectedRuleId: 'LEX-071',
    text: 'أعلنت الوزارة أن البرنامج يشمل جميع الولايات البالغ عددها 58 ولاية فقط.',
  },
  {
    id: 'VIO-07',
    expectedRuleId: 'LEX-069',
    text: 'يواصل المجلس الدستوري الحالي النظر في الطعون الانتخابية هذا العام.',
  },
  {
    id: 'VIO-08',
    expectedRuleId: 'LEX-078',
    text: 'عاجل!!! انفجار مروع يهز المنطقة الآن وحصيلة كارثية غير مؤكدة!',
  },
  {
    id: 'VIO-09',
    expectedRuleId: 'LEX-079',
    text: 'أكدت مصادر مجهولة أن القرار سيصدر الليلة كما ثبت عبر مواقع التواصل أن المرسوم أُلغي.',
  },
  {
    id: 'VIO-10',
    expectedRuleId: 'LEX-080',
    text: 'القاتل المعروف هو صاحب الحساب وقد كشفت مقاطع عن هوية الضحايا قبل الإعلان الرسمي.',
  },
  {
    id: 'VIO-11',
    expectedRuleId: 'LEX-003',
    text: 'أفادت مصادر مطلعة داخل الوزارة عن تغييرات مرتقبة نهاية الأسبوع.',
  },
  {
    id: 'VIO-12',
    expectedRuleId: 'FACT-001',
    text: 'استند المحلل في مقاله اليوم إلى رقم قانون المالية 2027 قبل صدور العدد الرسمي في الجريدة الرسمية.',
  },
];

test('Compliance Profiles registry has 14 balanced profiles whose weights total 100%', () => {
  assert.equal(COMPLIANCE_PROFILES.length, 14);
  const ids = new Set(COMPLIANCE_PROFILES.map((p) => p.id));
  assert.equal(ids.size, COMPLIANCE_PROFILES.length, 'Compliance profile IDs must be unique');
  for (const profile of COMPLIANCE_PROFILES) {
    const sum = Object.values(profile.weights).reduce((a, b) => a + b, 0);
    assert.equal(sum, 100, `Profile ${profile.id} weights must sum to 100 (got ${sum})`);
  }
});

test('False-positive benchmark: 12 clean journalistic controls produce 0 errors and >= 80% alignment', () => {
  for (const sample of CLEAN_CONTROLS) {
    const report = runExternalComplianceAudit(sample.text, {
      rules,
      profileId: 'broadcast_intl',
    });
    assert.equal(
      report.errorCount,
      0,
      `Clean control ${sample.id} triggered error(s): ${report.violations.filter((v) => v.severity === 'error').map((v) => v.id).join(', ')}`,
    );
    assert.ok(
      report.alignmentScore >= 80,
      `Clean control ${sample.id} scored ${report.alignmentScore}% (< 80%). Warnings: ${report.violations.filter((v) => v.severity === 'warn').map((v) => `${v.id}:${v.matchedText}`).join(', ')}`,
    );
  }
});

test('Targeted violation benchmark: 12/12 real violations are detected with exact rule IDs', () => {
  for (const sample of TARGETED_VIOLATIONS) {
    const report = runExternalComplianceAudit(sample.text, {
      rules,
      profileId: 'broadcast_intl',
    });
    assert.ok(
      report.violations.some((v) => v.id === sample.expectedRuleId),
      `Sample ${sample.id} failed to catch ${sample.expectedRuleId}. Got: ${report.violations.map((v) => v.id).join(', ')}`,
    );
  }
});

test('Switching Compliance Profiles updates criteria weights and score deterministically', () => {
  const textWithLexiconWarns =
    'أوضحت مصادر رسمية في بيان صادر يوم 15 مارس 2026 أن المجلس الدستوري الحالي يدرس الملفات الواردة، بينما يمتد البرنامج التنموي عبر كامل البلاد البالغ عددها 58 ولاية مع الحفاظ على الشفافية المالية الكاملة وتوثيق جميع المعطيات وفق الأطر القانونية المعتمدة في البلاد.';
  const profileIds: ComplianceProfileId[] = [
    'broadcast_intl',
    'official_agency',
    'economic_brief',
    'digital_social',
  ];
  const reports = profileIds.map((profileId) =>
    runExternalComplianceAudit(textWithLexiconWarns, { rules, profileId }),
  );
  assert.equal(reports[0].profileId, 'broadcast_intl');
  assert.equal(reports[1].profileId, 'official_agency');
  assert.equal(reports[1].criteria.find((c) => c.id === 'QA-001')?.weight, 35);
  assert.equal(reports[2].criteria.find((c) => c.id === 'QA-004')?.weight, 35);
  assert.equal(reports[3].criteria.find((c) => c.id === 'QA-005')?.weight, 25);
  // Official agency penalizes sovereign/lexicon warnings more strictly than digital social
  assert.ok(
    reports[1].alignmentScore <= reports[3].alignmentScore,
    `Expected official_agency (${reports[1].alignmentScore}) <= digital_social (${reports[3].alignmentScore})`,
  );
});

test('Deterministic safeSwap and applyComplianceFixes patch violations with inline diff and raise alignment score', () => {
  const sample =
    'يواصل المجلس الدستوري الحالي النظر في الطعون بينما يشمل البرنامج كامل البلاد البالغ عددها 58 ولاية.';
  const before = runExternalComplianceAudit(sample, {
    rules,
    profileId: 'broadcast_intl',
  });

  const fixable = before.violations.filter((v) => v.safeSwap && v.matchedText);
  assert.ok(fixable.length >= 2, `Expected >= 2 fixable violations, got ${fixable.length}`);

  const singleIdx = before.violations.findIndex((v) => v.id === 'LEX-069' && v.safeSwap);
  assert.ok(singleIdx >= 0, 'Expected LEX-069 to expose deterministic safeSwap');
  const singleFix = applyComplianceFixes(sample, before.violations, {
    onlyViolationIndex: singleIdx,
  });
  assert.equal(singleFix.appliedCount, 1);
  assert.equal(singleFix.diff.hasChanges, true);
  assert.ok(singleFix.fixedText.includes('المحكمة الدستورية'));
  assert.ok(singleFix.fixedText.includes('58 ولاية'), 'Single fix should leave unrelated violation untouched');

  const allFix = applyComplianceFixes(sample, before.violations);
  assert.ok(allFix.appliedCount >= 2);
  assert.equal(allFix.diff.hasChanges, true);
  assert.ok(allFix.fixedText.includes('المحكمة الدستورية'));
  assert.ok(allFix.fixedText.includes('69 ولاية'));

  const after = runExternalComplianceAudit(allFix.fixedText, {
    rules,
    profileId: 'broadcast_intl',
  });
  assert.ok(
    after.alignmentScore > before.alignmentScore,
    `Expected fixed score (${after.alignmentScore}) > before (${before.alignmentScore})`,
  );
  assert.ok(after.warningCount < before.warningCount);
});
