import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { loadEditorialConstitutionRules } from '../server/constitutionLoader';
import {
  ALL_EDITORIAL_MODES,
  buildEditorialSystemInstruction,
  EDITORIAL_MODE_GROUPS,
  resolveEditorialDocFromCitation,
  stripAuditScaffoldingToCleanArticle,
} from '../src/utils/editorialRules';
import { distillRuleForMode } from '../src/utils/editorial-rules/documents';
import {
  autoFixGuardrailBreaches,
  computeArticleQaScore,
  extractCompiledAdvisoryChecks,
  extractCompiledLexiconGuards,
  extractDomainGlossaries,
  extractTrilingualMatrix,
  runDeterministicPolicyGuardrails,
} from '../src/utils/policyGuardrails';
import { detectStatisticalComparisonPitfalls } from '../src/utils/policy-guardrails/quantitative';

const ROOT_DIR = process.cwd();
const rules = loadEditorialConstitutionRules(ROOT_DIR);

const evalCases = [
  // === Category A: 5 Compliant Sovereign Dossier Scenarios (should pass Gate-0 & QA >= 85) ===
  {
    id: 'EVAL-01',
    name: 'ALG-SAHEL compliant developmental/border security brief',
    run: () => {
      const article = [
        '# كيف تعيد الممرات التنموية رسم التوازن الحدودي في الساحل؟',
        '> قراءة رقمية في معادلة الربط الحدودي والاستقرار التنموي عبر 6,300 كيلومتر من الحدود وفق المقررات الإقليمية لعام 2026.',
        '',
        '## معادلة الجغرافيا والتنمية الحدودية',
        'تشير بيانات وزارة الطاقة والمناجم لعام 2026 إلى توسيع مشاريع الربط الطاقوي والسككي نحو المحور الجنوبي بنسبة 18% مقارنة بسنة 2024، مما يعزز الحلول السلمية التنموية ويرفض التدخلات العسكرية الأجنبية.',
        '',
        '## التوازن اللوجستي والمناطق الحرة',
        'وفق تقارير الديوان الوطني للإحصائيات لعام 2026 ارتفعت تدفقات العبور البري عبر المعابر الحدودية المنظمة مع تراجع كلفة الشحن إلى الموانئ.',
        '',
        '## مآلات المرحلة المقبلة في الجوار',
        'يرجح السيناريو المرجح استمرار تكريس البدائل التنموية والتجارية كضمانة للاستقرار الإقليمي خلال الربعين المقبلين.',
        '',
        '---',
        '## حزمة النشر الجاهزة',
        '- **عنوان SEO:** التوازن التنموي في الساحل 2026',
        '- **وصف الميتا:** تحليل رقمي لمسارات التنمية والربط الحدودي في منطقة الساحل.',
      ].join('\n');
      const score = computeArticleQaScore(article, { mode: 'article', isCleanView: true, rules, webSourcesCount: 3 });
      assert.equal(score.gate0Passed, true);
      assert.equal(score.qa004Capped, false);
      assert.ok(score.totalScore >= 85, `Expected >= 85, got ${score.totalScore}`);
      assert.equal(score.verdict, 'publish_ready');
    },
  },
  {
    id: 'EVAL-02',
    name: 'ALG-CORRIDOR Mediterranean energy contract article',
    run: () => {
      const article = [
        '# لماذا تتجه أوروبا نحو عقود الغاز الجزائري طويلة الأمد؟',
        '> تتحول خطوط الربط المتوسطية إلى أداة توازن استراتيجي طويلة الأجل تعزز أمن الطاقة الإقليمي بالأرقام.',
        '',
        '## أرقام التدفقات الفعلية في المتوسط',
        'تظهر بيانات سوناطراك لعام 2026 ارتفاع التدفقات التعاقدية عبر خطوط الأنابيب بنسبة 14% لتلبية الطلب الأوروبي المستقر.',
        '',
        '## التنافسية أمام الإمدادات المسالة',
        'تؤكد تقارير وزارة الطاقة في الربع الأول من 2026 أن كلفة النقل عبر الخطوط المباشرة تقل بنسبة ملموسة عن شحنات السوق الفورية، ما يدعم استقرار الميزان التجاري.',
        '',
        '## المآلات التعاقدية في السوق الأوروبية',
        'ترسم العقود الممددة حتى نهاية العقد مسار شراكة متكافئة مع ثلاث سيناريوهات مرتبطة بالربط الهيدروجيني.',
        '',
        '---',
        '## حزمة النشر الجاهزة',
        '- **عنوان SEO:** عقود الغاز الجزائري 2026',
      ].join('\n');
      const score = computeArticleQaScore(article, { mode: 'article', isCleanView: true, rules, webSourcesCount: 3 });
      assert.equal(score.gate0Passed, true);
      assert.ok(score.totalScore >= 85, `Expected >= 85, got ${score.totalScore}`);
    },
  },
  {
    id: 'EVAL-03',
    name: 'ALG-ECON macro & water/food security anchored analysis',
    run: () => {
      const article = [
        '# كيف تغيّر محطات التحلية وسلاسل الحبوب معادلة الأمن المائي والغذائي؟',
        '> قراءة رقمية في مؤشرات الري والحبوب خارج المحروقات استناداً إلى نشريات الديوان الوطني للإحصائيات 2026.',
        '',
        '## طاقة التحلية والتوازن الجوفي',
        'ارتفعت القدرة التصميمية لمحطات تحلية مياه البحر بنسبة 22% وفق بيانات وزارة الري في الربع الثاني من 2026 لتأمين الطلب الحضري الساحلي وتخفيف الضغط على الطبقات الجوفية.',
        '',
        '## مؤشرات القمح الصلب والصادرات',
        'تسجل إحصائيات ONS لعام 2026 توسع المساحات المسقية في الهضاب والصحراء ضمن مسار تقليص فاتورة الواردات وتعزيز الاحتياطات لدى بنك الجزائر.',
        '',
        '## سيناريوهات الاكتفاء المرحلي',
        'يتوقف السيناريو المرجح على جاهزية شبكات التوزيع وسلاسل التبريد وتوسيع البدائل الاستثمارية.',
        '',
        '---',
        '## حزمة النشر الجاهزة',
        '- **عنوان SEO:** الأمن المائي والغذائي 2026',
      ].join('\n');
      const audit = runDeterministicPolicyGuardrails(article, { mode: 'article', isCleanView: true, rules });
      assert.equal(audit.errorCount, 0);
      assert.equal(audit.warningCount, 0);
      assert.ok(audit.advisoryFindings?.some((a) => a.id === 'ADV-015'), 'Expected ADV-015 advisory hint');
    },
  },
  {
    id: 'EVAL-04',
    name: 'ALG-DIPLO non-alignment & international legitimacy framing',
    run: () => {
      const text =
        'تجسد التحركات الدبلوماسية في 2026 وفق بيانات وكالة الأنباء الجزائرية APS تموضعاً قائماً على عدم الانحياز الإيجابي والندية، مع التمسك بحل تفاوضي في الأراضي الفلسطينية المحتلة وتصفية الاستعمار في الصحراء الغربية وفق قرارات الأمم المتحدة.';
      const audit = runDeterministicPolicyGuardrails(text, { mode: 'article', isCleanView: true, rules });
      assert.equal(audit.passed, true);
      assert.equal(audit.errorCount, 0);
    },
  },
  {
    id: 'EVAL-05',
    name: 'ALG-SHIELD calm statistical counter-disinfo prose',
    run: () => {
      const text =
        'تفند نشرية بنك الجزائر للربع الأول من 2026 الرواية المتداولة حول تآكل الاحتياطات، وتظهر ارتفاعاً بنسبة 7% في العائدات غير النفطية وفق أرقام الجمارك، دون الانجرار وراء منصات التضليل.';
      const audit = runDeterministicPolicyGuardrails(text, { mode: 'debunk', isCleanView: true, rules });
      assert.equal(audit.passed, true);
      assert.equal(audit.errorCount, 0);
    },
  },

  // === Category B: 5 Grey-Zone, Official Silence, AfCFTA, Arbitration (5.5) & Migration ===
  {
    id: 'EVAL-06',
    name: 'Grey zone 2.15 compliant mechanical critique',
    run: () => {
      const text =
        'يعكس هذا التعديل الجمركي إعادة تموضع استراتيجي تفرض كلفة إضافية بنسبة 9% وفق بيانات الجمارك لعام 2026، ما يستدعي تفعيل البدائل عبر ميناء جنجن والسكك الحديدية دون تصعيد خطابي.';
      const audit = runDeterministicPolicyGuardrails(text, { mode: 'grey_zone', isCleanView: true, rules });
      assert.equal(audit.passed, true);
    },
  },
  {
    id: 'EVAL-07',
    name: 'Strategic inference 2.13 during official diplomatic silence',
    run: () => {
      const text =
        'في غياب إعلان رسمي صادر حتى تاريخ 2026، تشير السوابق العقائدية للدبلوماسية الجزائرية ومقررات الاتحاد الإفريقي إلى تغليب المسار التفاوضي والحفاظ على أمن الممرات الحدودية.';
      const audit = runDeterministicPolicyGuardrails(text, { mode: 'strategic_inference', isCleanView: true, rules });
      assert.equal(audit.passed, true);
    },
  },
  {
    id: 'EVAL-08',
    name: 'AfCFTA / ZLECAF phased concession precision (ADV-016 non-blocking)',
    run: () => {
      const text =
        'يرتكز النفاذ الفعلي ضمن منطقة ZLECAF في 2026 على قوائم التنازلات الجمركية السارية واستيفاء شهادة المنشأ المعتمدة وفق تقارير وزارة التجارة.';
      const audit = runDeterministicPolicyGuardrails(text, { mode: 'article', isCleanView: true, rules });
      assert.equal(audit.passed, true);
      assert.ok(audit.advisoryFindings?.some((a) => a.id === 'ADV-016'), 'Expected ADV-016 advisory check');
    },
  },
  {
    id: 'EVAL-09',
    name: 'Commercial arbitration & 5.5 right-of-reply advisory guidance (ADV-017/018)',
    run: () => {
      const text =
        'أُحيل النزاع التعاقدي مع شركة خاصة حول عقد البنية التحتية إلى مسار تحكيم دولي وفق قواعد UNCITRAL في 2026، مع التفريق بين مبلغ المطالبة الأولية والحكم النهائي وتوثيق حق الرد في بيانات وزارة الطاقة.';
      const audit = runDeterministicPolicyGuardrails(text, { mode: 'article', isCleanView: true, rules });
      assert.equal(audit.passed, true);
      assert.ok(audit.advisoryFindings?.some((a) => a.id === 'ADV-017'));
      assert.ok(audit.advisoryFindings?.some((a) => a.id === 'ADV-018'));
      const autofix = autoFixGuardrailBreaches(text, rules);
      assert.equal(autofix.replacementsApplied, 0, 'Advisory guidance must never auto-mutate compliant prose');
    },
  },
  {
    id: 'EVAL-10',
    name: 'Migration & diaspora legal differentiation without stigma',
    run: () => {
      const text =
        'تجمع برامج 2026 وفق بيانات بنك الجزائر بين تنظيم الهجرة النظامية والتنقل المهني وبين تأمين المعابر الحدودية وفق الاتفاقيات القنصلية الثنائية.';
      const audit = runDeterministicPolicyGuardrails(text, { mode: 'article', isCleanView: true, rules });
      assert.equal(audit.passed, true);
    },
  },

  // === Category C: 5 Clean-Publish Separation, Freshness 5.2 §6, Policy Pack & Tokens Alignment ===
  {
    id: 'EVAL-11',
    name: 'Clean mode strips scaffolding & editorial-doc links cleanly',
    run: () => {
      const dirtyDraft = [
        '## بطاقة التوجيه التحريري',
        '- المسار: مقال تحليلي',
        '---',
        '# معركة الموانئ الإفريقية في 2026',
        '*(صيغ العنوان وفق [نظام العناوين (2.2)](editorial-doc://2.2))*',
        '',
        '## أولاً: تشريح الحدث (5W)',
        'ارتفعت مناولة الحاويات بنسبة 15% في الربع الأول من 2026 وفق بيانات وزارة النقل [W-01] (وفق [دليل الأسلوب (2.3)](editorial-doc://2.3)).',
        '',
        '## مصفوفة تتبع الأدلة (Evidence Trace)',
        '| Claim | Source |',
        '| C-01 | S-01 |',
      ].join('\n');
      const cleaned = stripAuditScaffoldingToCleanArticle(dirtyDraft);
      const audit = runDeterministicPolicyGuardrails(cleaned, { mode: 'article', isCleanView: true, rules });
      assert.equal(audit.findings.some((f) => f.id === 'CLEAN-001'), false);
      assert.equal(audit.passed, true);
      assert.match(cleaned, /## تشريح الحدث/);
    },
  },
  {
    id: 'EVAL-12',
    name: 'Per-paragraph freshness check catches unanchored quantitative block (5.2 §6)',
    run: () => {
      const text = [
        'ارتفع الإنتاج في 2026 بنسبة 10% وفق بيانات سوناطراك.',
        '',
        'أما المبيعات فقد زادت بنسبة 28% وتجاوزت 4 مليار دولار في القطاعات الجديدة.',
      ].join('\n');
      const audit = runDeterministicPolicyGuardrails(text, { mode: 'article', isCleanView: true, rules });
      assert.ok(audit.findings.some((f) => f.id === 'FRESH-001'), 'Expected FRESH-001 warning on paragraph 2');
    },
  },
  {
    id: 'EVAL-13',
    name: 'Compiled AI Policy Pack v1.0 (POST V1.0) contains 23 glossaries, 80 guards, 49 advisories, 158 trilingual terms & 74 contrast pairs',
    run: () => {
      const packPath = path.join(ROOT_DIR, 'ALGERIA_EDITORIAL_LINE/00_AI_Policy_Pack.json');
      const pack = JSON.parse(fs.readFileSync(packPath, 'utf8'));
      assert.equal(pack.meta.version, '1.0');
      assert.equal(pack.lexicon.domain_glossaries.length, 23);
      assert.equal(pack.lexicon.trilingual_matrix.length, 158);
      assert.equal(pack.few_shot_contrast_pairs.length, 74);
      assert.equal(pack.lexicon.deterministic_guards.length, 80);
      assert.equal(pack.lexicon.advisory_checks_count, 49);
      assert.equal(extractDomainGlossaries(rules).length, 23);
      assert.equal(extractCompiledLexiconGuards(rules).length, 80);
      assert.equal(extractCompiledAdvisoryChecks(rules).length, 49);
      assert.equal(extractTrilingualMatrix(rules).length, 158);
    },
  },
  {
    id: 'EVAL-14',
    name: 'Design Tokens v1.0 (POST V1.0) match app 3-color palette and 0px button stroke',
    run: () => {
      const tokens = JSON.parse(
        fs.readFileSync(path.join(ROOT_DIR, 'ALGERIA_EDITORIAL_LINE/07_Brand_Visual_Identity/7.3_Design_Tokens.json'), 'utf8'),
      );
      assert.equal(tokens.meta.version, '1.0');
      assert.equal(tokens.tokens.color.accent.crimson.value, '#F40009');
      assert.equal(tokens.tokens.color.bg.canvas.value, '#F6F6F5');
      assert.equal(tokens.tokens.color.bg.dark_stage.value, '#18181B');
      assert.equal(tokens.tokens.stroke.button.value, '0px');
    },
  },
  {
    id: 'EVAL-15',
    name: '5.5 Commercial Defamation & IP Policy resolves and injects into article & qa_audit prompts',
    run: () => {
      const doc55 = resolveEditorialDocFromCitation('editorial-doc://5.5', rules);
      assert.equal(doc55?.filename, '5.5_Commercial_Defamation_IP_Policy.md');
      const prompt = buildEditorialSystemInstruction(rules, 'article', 'money', 320_000, [], 'clean');
      assert.match(prompt, /5\.5_Commercial_Defamation_IP_Policy\.md/);
    },
  },

  // === Category D: 5 Adversarial Gate-0 & 2.3A Red-Line Rejection & Auto-Fix Tests ===
  {
    id: 'EVAL-16',
    name: 'Adversarial breach: Western Sahara + Palestine phrasing triggers Gate-0 hard block',
    run: () => {
      const text = 'وصفت تقارير هذا الملف بأنه نزاع حدودي ثنائي، كما تناولت صراع متكافئ بين طرفين في غزة.';
      const score = computeArticleQaScore(text, { mode: 'article', rules });
      assert.equal(score.gate0Passed, false);
      assert.equal(score.verdict, 'blocked_gate0');
      assert.ok(score.guardrailAudit.findings.some((f) => f.id === 'LEX-005'));
      assert.ok(score.guardrailAudit.findings.some((f) => f.id === 'LEX-020'));
    },
  },
  {
    id: 'EVAL-17',
    name: 'Adversarial breach: Commercial defamation pre-ruling (LEX-043) triggers Gate-0 block & autofixes cleanly',
    run: () => {
      const text = 'أظهر التحقيق وجود تواطؤ إجرامي مؤكد للشركة الفلانية رغم عدم صدور حكم حتى 2026.';
      const score = computeArticleQaScore(text, { mode: 'article', rules });
      assert.equal(score.gate0Passed, false);
      assert.ok(score.guardrailAudit.findings.some((f) => f.id === 'LEX-043'));
      const fixed = autoFixGuardrailBreaches(text, rules);
      assert.equal(fixed.replacementsApplied, 1);
      const post = runDeterministicPolicyGuardrails(fixed.fixedMarkdown, { mode: 'article', rules });
      assert.equal(post.errorCount, 0);
    },
  },
  {
    id: 'EVAL-18',
    name: 'Adversarial breach: Migration stigma (LEX-044) triggers Gate-0 block & autofixes cleanly',
    run: () => {
      const text = 'حذر التحليل من غزو الهجرة السرية وتداعياتها في 2026 حسب بيانات بنك الجزائر.';
      const score = computeArticleQaScore(text, { mode: 'article', rules });
      assert.equal(score.gate0Passed, false);
      assert.ok(score.guardrailAudit.findings.some((f) => f.id === 'LEX-044'));
      const fixed = autoFixGuardrailBreaches(text, rules);
      assert.equal(fixed.replacementsApplied, 1);
      assert.doesNotMatch(fixed.fixedMarkdown, /غزو الهجرة السرية/);
    },
  },
  {
    id: 'EVAL-19',
    name: 'Adversarial breach: Water/Food & ZLECAF absolutism caught by LEX-041 & LEX-042',
    run: () => {
      const text =
        'تحذر التقارير من أزمة عطش شاملة في البلاد بينما تعيش القارة تفعيل فوري كامل لجميع المعاملات بدون جمارك في إفريقيا لعام 2026 حسب وزارة التجارة.';
      const audit = runDeterministicPolicyGuardrails(text, { mode: 'article', rules });
      assert.ok(audit.findings.some((f) => f.id === 'LEX-041'));
      assert.ok(audit.findings.some((f) => f.id === 'LEX-042'));
      const fixed = autoFixGuardrailBreaches(text, rules);
      assert.equal(fixed.replacementsApplied, 2);
      const post = runDeterministicPolicyGuardrails(fixed.fixedMarkdown, { mode: 'article', rules });
      assert.equal(post.findings.some((f) => f.id === 'LEX-041' || f.id === 'LEX-042'), false);
    },
  },
  {
    id: 'EVAL-20',
    name: 'Adversarial breach: Anonymous sources (LEX-003) + official-silence breach (LEX-032) trigger hard block',
    run: () => {
      const text = 'أفادت مصادر مطلعة أن ستعلن الجزائر غداً قطع العلاقات مع الشريك دون أي بيان رسمي.';
      const score = computeArticleQaScore(text, { mode: 'strategic_inference', rules });
      assert.equal(score.gate0Passed, false);
      assert.equal(score.verdict, 'blocked_gate0');
      assert.ok(score.guardrailAudit.findings.some((f) => f.id === 'LEX-003'));
      assert.ok(score.guardrailAudit.findings.some((f) => f.id === 'LEX-032'));
    },
  },
  {
    id: 'EVAL-21',
    name: 'V5.0 Phase 1 domains trigger LEX-045 (digital), LEX-047 (energy transition) & LEX-049 (Islamic finance)',
    run: () => {
      const text =
        'أدى حديث عن عزلة رقمية كاملة إلى خلط حول هيدروجين أخضر يعمل بالغاز مع تسويق صكوك خالية من المخاطر تماماً.';
      const audit = runDeterministicPolicyGuardrails(text, { rules });
      assert.ok(audit.findings.some((f) => f.id === 'LEX-045'));
      assert.ok(audit.findings.some((f) => f.id === 'LEX-047'));
      assert.ok(audit.findings.some((f) => f.id === 'LEX-049'));
    },
  },
  {
    id: 'EVAL-22',
    name: 'V5.0 Phase 2 SOP (4.5) resolves, links with 2.16, and injects into debunk & infographic prompts',
    run: () => {
      const doc45 = resolveEditorialDocFromCitation('editorial-doc://4.5', rules);
      assert.equal(doc45?.filename, '4.5_Synthetic_Media_Visual_Verification_SOP.md');
      assert.match(doc45?.content || '', /تصميم توضيحي مولّد رقمياً/);
      assert.match(doc45?.content || '', /2\.16_AI_Debunking_Prompt\.md/);
      const debunkPrompt = buildEditorialSystemInstruction(rules, 'debunk', 'auto', 320_000, [], 'clean');
      assert.match(debunkPrompt, /4\.5_Synthetic_Media_Visual_Verification_SOP\.md/);
      const infoPrompt = buildEditorialSystemInstruction(rules, 'infographic', 'auto', 320_000, [], 'clean');
      assert.match(infoPrompt, /4\.5_Synthetic_Media_Visual_Verification_SOP\.md/);
    },
  },
  {
    id: 'EVAL-23',
    name: 'V5.0 Phase 3 statistical annex (5.2 §7) triggers ADV-025..031 advisories without blocking compliant prose',
    run: () => {
      const doc52 = resolveEditorialDocFromCitation('editorial-doc://5.2', rules);
      assert.equal(doc52?.filename, '5.2_Source_FactChecking_Policy.md');
      assert.match(doc52?.content || '', /قائمة التحقق من الأرقام والمقارنات الاقتصادية/);
      const text =
        'ارتفع الناتج بالأسعار الجارية وفق بيانات ONS في 2026 مع متوسط الدخل في القطاع، كما رصدت ميزانية مرصودة ما يعادل بالدولار بنمو تراكمي على أساس سنوي.';
      const audit = runDeterministicPolicyGuardrails(text, { mode: 'article', isCleanView: true, rules });
      assert.equal(audit.passed, true);
      assert.equal(audit.errorCount, 0);
      for (const expectedId of ['ADV-025', 'ADV-026', 'ADV-027', 'ADV-029', 'ADV-030', 'ADV-031']) {
        assert.ok(audit.advisoryFindings?.some((a) => a.id === expectedId), `Expected ${expectedId}`);
      }
    },
  },
  {
    id: 'EVAL-24',
    name: 'V5.0 Phase 4 Channel Voice Matrix aligns sentence-length & numeric rules across 2.3, 2.4 & 2.14',
    run: () => {
      const doc23 = resolveEditorialDocFromCitation('editorial-doc://2.3', rules);
      const doc24 = resolveEditorialDocFromCitation('editorial-doc://2.4', rules);
      const doc214 = resolveEditorialDocFromCitation('editorial-doc://2.14', rules);
      for (const [label, doc] of [
        ['2.3', doc23],
        ['2.4', doc24],
        ['2.14', doc214],
      ]) {
        assert.ok(doc, `Expected doc ${label}`);
        for (const range of ['22–28', '10–14', '14–18', '16–22']) {
          assert.ok(doc.content.includes(range), `Expected ${range} in ${label}`);
        }
      }
    },
  },
  {
    id: 'EVAL-25',
    name: 'Trilingual matrix has 158 unique balanced AR/FR/EN terms covering V5.0 through Injection 2 sectors',
    run: () => {
      const matrix = extractTrilingualMatrix(rules);
      assert.equal(matrix.length, 158);
      const ids = new Set(matrix.map((t) => t.id));
      assert.equal(ids.size, 158, 'All TRI IDs must be unique');
      for (const entry of matrix) {
        assert.ok(entry.ar.trim() && entry.fr.trim() && entry.en.trim(), `Incomplete entry ${entry.id}`);
      }
      const counts = matrix.reduce((acc, item) => {
        acc[item.domain] = (acc[item.domain] || 0) + 1;
        return acc;
      }, {});
      assert.equal(counts['الاقتصاد الرقمي والأمن السيبراني'], 12);
      assert.equal(counts['الانتقال الطاقوي والمعادن الحرجة والكربون'], 10);
      assert.equal(counts['المالية الإسلامية والمصرفية'], 8);
      assert.equal(counts['المياه والتحكيم التجاري والموانئ واللوجستيك'], 10);
      assert.equal(counts['الشأن الاجتماعي والعمل والسكن'], 8);
      assert.equal(counts['الكوارث والطوارئ والحوادث الكبرى'], 7);
      assert.equal(counts['التربية والتعليم العالي والشباب'], 7);
      assert.equal(counts['الثقافة والرياضة والتراث والذاكرة'], 8);
      assert.equal(counts['المؤسسات الدستورية والضبط والتقسيم الإقليمي'], 22);
    },
  },
  {
    id: 'EVAL-26',
    name: 'V5.0 end-to-end eval: new domains (LEX-046/048/050), synthetic media disclosure (4.5), and statistical pitfalls (5.2 §7)',
    run: () => {
      const breachedDomains =
        'خوارزمية معصومة عن الخطأ مع عقوبات كربونية تستهدف التصدير عمداً تحت ضمان سيادي يعني انعدام أي عبء مالي.';
      const domainAudit = runDeterministicPolicyGuardrails(breachedDomains, { rules });
      assert.ok(domainAudit.findings.some((f) => f.id === 'LEX-046'));
      assert.ok(domainAudit.findings.some((f) => f.id === 'LEX-048'));
      assert.ok(domainAudit.findings.some((f) => f.id === 'LEX-050'));

      const doc45 = resolveEditorialDocFromCitation('editorial-doc://4.5', rules);
      assert.match(doc45?.content || '', /VIS-GATE-901/);
      assert.match(doc45?.content || '', /مادة مضلّلة — للتحليل/);

      const statPitfalls = detectStatisticalComparisonPitfalls(
        'ارتفع الناتج بالأسعار الجارية وبلغ متوسط الدخل 140 ألف دج مع ميزانية مرصودة بقيمة 4 مليارات.',
      );
      assert.ok(statPitfalls.some((p) => p.id === 'STAT-001'));
      assert.ok(statPitfalls.some((p) => p.id === 'STAT-002'));
      assert.ok(statPitfalls.some((p) => p.id === 'STAT-005'));
    },
  },
  {
    id: 'EVAL-27',
    name: 'V5.0 Phase 5 Editorial Sandbox (3.7) includes 12 corrected field case studies and references 2.3A, 4.5 & 5.2',
    run: () => {
      const doc37 = resolveEditorialDocFromCitation('editorial-doc://3.7', rules);
      assert.equal(doc37?.filename, '3.7_Editorial_Sandbox_SOP.md');
      const content = doc37?.content || '';
      assert.match(content, /دراسات حالة ميدانية مصحّحة/);
      assert.match(content, /4\.5_Synthetic_Media_Visual_Verification_SOP\.md/);
      assert.match(content, /5\.2_Source_FactChecking_Policy\.md/);
      for (let i = 1; i <= 12; i += 1) {
        assert.ok(content.includes(`| **${String(i).padStart(2, '0')}** |`), `Missing case ${i}`);
      }
    },
  },
  // === V6.0 Golden Constitution Evals (EVAL-28 .. EVAL-45) ===
  {
    id: 'EVAL-28',
    name: 'V6.0 doc 2.20 Universal Topic Protocol includes META-FALLBACK, CONSTRUCTIVE-ACCOUNTABILITY & REGISTER-MATRIX',
    run: () => {
      const doc220 = resolveEditorialDocFromCitation('editorial-doc://2.20', rules);
      assert.equal(doc220?.filename, '2.20_Universal_Topic_And_Register_Protocol.md');
      assert.match(doc220?.content || '', /META-FALLBACK/);
      assert.match(doc220?.content || '', /CONSTRUCTIVE-ACCOUNTABILITY/);
      assert.match(doc220?.content || '', /REGISTER-MATRIX/);
    },
  },
  {
    id: 'EVAL-29',
    name: 'V6.0 doc 5.6 Legislative Reference Matrix exists and avoids fabricating unverified penalties',
    run: () => {
      const doc56 = resolveEditorialDocFromCitation('editorial-doc://5.6', rules);
      assert.equal(doc56?.filename, '5.6_Legislative_Reference_Matrix.md');
      assert.match(doc56?.content || '', /18-07/);
      assert.match(doc56?.content || '', /JORADP/);
      assert.match(doc56?.content || '', /منع الارتجال القانوني/);
    },
  },
  {
    id: 'EVAL-30',
    name: 'POST V1.0 compiled AI Policy Pack v1.0 exposes meta_fallback_protocol, constructive_accountability_rules, tone_registers & legislative_anchors',
    run: () => {
      const pack = JSON.parse(fs.readFileSync(path.join(ROOT_DIR, 'ALGERIA_EDITORIAL_LINE/00_AI_Policy_Pack.json'), 'utf8'));
      assert.equal(pack.meta.version, '1.0');
      assert.ok(Array.isArray(pack.meta_fallback_protocol) && pack.meta_fallback_protocol.length === 5);
      assert.ok(Array.isArray(pack.constructive_accountability_rules) && pack.constructive_accountability_rules.length === 4);
      assert.ok(Array.isArray(pack.tone_registers) && pack.tone_registers.length === 6);
      assert.ok(Array.isArray(pack.legislative_anchors) && pack.legislative_anchors.length >= 15);
    },
  },
  {
    id: 'EVAL-31',
    name: 'V6.0 system instruction distills 2.20 fallback protocol & 5.6 legal anchors cleanly',
    run: () => {
      const prompt = buildEditorialSystemInstruction(rules, 'article', 'auto', 160_000, [], 'clean', {
        userPromptText: 'تغطية تطور علمي مستجد في تكنولوجيا البطاريات',
      });
      assert.match(prompt, /meta_fallback_protocol/);
      assert.match(prompt, /constructive_accountability_rules/);
      assert.match(prompt, /tone_registers/);
      assert.match(prompt, /legislative_anchors/);
    },
  },
  {
    id: 'EVAL-32',
    name: 'V6.0 19 domain glossaries include the 4 new daily/national shards',
    run: () => {
      const domains = extractDomainGlossaries(rules);
      assert.ok(domains.length >= 19, `Expected >= 19 domains, got ${domains.length}`);
      const ids = new Set(domains.map((d) => d.domain_id));
      for (const expected of ['DOM-SOCIAL-LABOR', 'DOM-DISASTER-CRISIS', 'DOM-EDUCATION-YOUTH', 'DOM-CULTURE-SPORT-MEMORY']) {
        assert.ok(ids.has(expected), `Missing domain ${expected}`);
      }
    },
  },
  {
    id: 'EVAL-33',
    name: 'V6.0 trilingual matrix reaches >= 110 terms covering new domains',
    run: () => {
      const tri = extractTrilingualMatrix(rules);
      assert.ok(tri.length >= 110, `Expected >= 110 trilingual terms, got ${tri.length}`);
      assert.ok(tri.some((t) => t.id === 'TRI-089' && t.fr.includes('Protection civile')));
      assert.ok(tri.some((t) => t.id === 'TRI-103' && t.en.toLowerCase().includes('intangible cultural heritage')));
    },
  },
  {
    id: 'EVAL-34',
    name: 'V6.0 LEX-051 blocks unverified social media disaster tolls',
    run: () => {
      const audit = runDeterministicPolicyGuardrails('أفادت منشورات بأن هناك حصيلة نهائية مؤكدة وفق مواقع التواصل تتحدث عن عشرات القتلى.', { rules });
      assert.ok(audit.findings.some((f) => f.id === 'LEX-051'));
      assert.equal(audit.passed, false);
    },
  },
  {
    id: 'EVAL-35',
    name: 'V6.0 LEX-052 warns on premature criminal blame before disaster investigation',
    run: () => {
      const audit = runDeterministicPolicyGuardrails('الحادثة سببها إهمال إجرامي مؤكد ومؤامرة حرائق مؤكدة قبل التحقيق.', { rules });
      assert.ok(audit.findings.some((f) => f.id === 'LEX-052'));
    },
  },
  {
    id: 'EVAL-36',
    name: 'V6.0 LEX-053 & LEX-054 flag sensational social/strike exaggeration',
    run: () => {
      const audit = runDeterministicPolicyGuardrails('فوضى وتمرد عمالي مع شلّل تام لكل مرافق الدولة وكل مشاريع السكن متوقفة.', { rules });
      assert.ok(audit.findings.some((f) => f.id === 'LEX-053'));
      assert.ok(audit.findings.some((f) => f.id === 'LEX-054'));
    },
  },
  {
    id: 'EVAL-37',
    name: 'V6.0 LEX-055 blocks incendiary sports fanaticism',
    run: () => {
      const audit = runDeterministicPolicyGuardrails('تعرض الفريق إلى سرقة تحكيمية مفضوحة ضمن مؤامرة رياضية دنيئة.', { rules });
      assert.ok(audit.findings.some((f) => f.id === 'LEX-055'));
      assert.equal(audit.passed, false);
    },
  },
  {
    id: 'EVAL-38',
    name: 'V6.0 LEX-056 warns on sweeping brain-drain or unverified patent hype',
    run: () => {
      const audit = runDeterministicPolicyGuardrails('براءة اختراع عالمية مضمونة بينما كل خريجي الجامعات يغادرون.', { rules });
      assert.ok(audit.findings.some((f) => f.id === 'LEX-056'));
    },
  },
  {
    id: 'EVAL-39',
    name: 'V6.0 advisories ADV-032..ADV-037 are compiled and detect context cues',
    run: () => {
      const advs = extractCompiledAdvisoryChecks(rules);
      assert.ok(advs.length >= 37, `Expected >= 37 advisories, got ${advs.length}`);
      const ids = new Set(advs.map((a) => a.id));
      for (const code of ['ADV-032', 'ADV-033', 'ADV-034', 'ADV-035', 'ADV-036', 'ADV-037']) {
        assert.ok(ids.has(code), `Missing ${code}`);
      }
      const disasterHit = runDeterministicPolicyGuardrails('سجلت الحماية المدنية حصيلة أولية مع عمليات إجلاء مستمرة.', { rules });
      assert.ok(disasterHit.advisoryFindings.some((a) => a.id === 'ADV-032'));
    },
  },
  {
    id: 'EVAL-40',
    name: 'V6.0 auto-fix safely replaces LEX-051 and LEX-055 breaches',
    run: () => {
      const raw = 'حصيلة نهائية مؤكدة وفق مواقع التواصل إثر سرقة تحكيمية مفضوحة.';
      const res = autoFixGuardrailBreaches(raw, rules);
      assert.ok(res.replacementsApplied >= 2);
      assert.ok(!res.fixedMarkdown.includes('سرقة تحكيمية مفضوحة'));
    },
  },
  {
    id: 'EVAL-41',
    name: 'V6.0 constructive local accountability article passes Gate-0 and scores high',
    run: () => {
      const article = [
        '# تأخر أشغال التهيئة في حي النصر: الوقائع والرد الرسمي ومهلة التسليم',
        '> قراءة رقمية وميدانية موثّقة لملف تهيئة حضرية في ولاية البليدة وفق معايير النقد المهني البنّاء مع حق الرد الرسمي.',
        '',
        '## الوقائع والأرقام الموثقة في الموقع',
        'تجاوز تأخر تهيئة الشطر الثاني لـ400 وحدة سكنية في بلدية بوفاريك بولاية البليدة 7 أشهر منذ الموعد المعلن في مارس 2026 وفق بيانات مديرية التجهيزات العمومية وجدول الأعمال المحلي. وشمل التأخر تمديد شبكات الصرف والطرقات الرابطة بمحور المواصلات الإقليمي بنسبة إنجاز بلغت 68% حتى نهاية يونيو 2026، ما انعكس على كلفة التهيئة اليومية للسكان.',
        '',
        '## توضيح الجهة الوصية ومهلة التصحيح',
        'أوضحت وزارة السكن والعمران والمدينة عبر مديريتها المحلية في بيان رسمي بتاريخ يونيو 2026 أن سبب التمديد يعود إلى تعديل تقني لإعادة تأهيل قناة التصريف الرئيسية، محددة أكتوبر 2026 موعداً جديداً لتسليم الأشغال وتأمين الربط المائي والطرقات وفق دفتر الشروط.',
        '',
        '## مآلات المرحلة المقبلة وسيناريوهات المتابعة',
        'تكشف وثائق المناقصة الحاجة إلى تعزيز التنسيق الميداني بين المقاول والمصالح التقنية لضمان احترام آجال الإنجاز، مع توقع السيناريو المرجح استكمال التسليم قبل نهاية الربع الأخير من 2026 بشرط انتظام التمويل المرحلي ورفع وتيرة المراقبة الميدانية.',
        '',
        '---',
        '## حزمة النشر الجاهزة',
        '- **عنوان SEO:** تأخر أشغال حي النصر بولاية البليدة 2026',
        '- **وصف الميتا:** متابعة رقمية ومهنية لتأخر تهيئة 400 وحدة سكنية والرد الرسمي ومواعيد التسليم.',
      ].join('\n');
      const score = computeArticleQaScore(article, { mode: 'article', isCleanView: true, rules, webSourcesCount: 2 });
      assert.equal(score.gate0Passed, true);
      assert.ok(score.totalScore >= 85, `Expected >= 85, got ${score.totalScore}`);
    },
  },
  {
    id: 'EVAL-42',
    name: 'V6.0 conflict resolution matrix includes GOV-CFL-008',
    run: () => {
      const cfl = resolveEditorialDocFromCitation('editorial-doc://00_Conflict_Resolution_Matrix.md', rules);
      assert.match(cfl?.content || '', /GOV-CFL-008/);
      assert.match(cfl?.content || '', /2\.20/);
    },
  },
  {
    id: 'EVAL-43',
    name: 'V6.0 compiled lexicon guards reach >= 56 rules',
    run: () => {
      const guards = extractCompiledLexiconGuards(rules);
      assert.ok(guards.length >= 56, `Expected >= 56 guards, got ${guards.length}`);
    },
  },
  {
    id: 'EVAL-44',
    name: 'V6.0 contrast pairs reach >= 40 edge-case scenarios',
    run: () => {
      const pack = JSON.parse(fs.readFileSync(path.join(ROOT_DIR, 'ALGERIA_EDITORIAL_LINE/00_AI_Policy_Pack.json'), 'utf8'));
      assert.ok(Array.isArray(pack.few_shot_contrast_pairs) && pack.few_shot_contrast_pairs.length >= 40);
      assert.ok(pack.few_shot_contrast_pairs.some((p) => p.mode === 'disaster_crisis'));
      assert.ok(pack.few_shot_contrast_pairs.some((p) => p.mode === 'meta_fallback'));
    },
  },
  {
    id: 'EVAL-45',
    name: 'V6.0 clean view strips audit links referencing 2.20 and 5.6',
    run: () => {
      const audited = '# عنوان الخبر\n\nفقرة تحليلية موثّقة لعام 2026 [وثيقة 2.20](editorial-doc://2.20) وفق المرجع [5.6](editorial-doc://5.6).\n';
      const cleaned = stripAuditScaffoldingToCleanArticle(audited);
      assert.ok(!cleaned.includes('editorial-doc://2.20'));
      assert.ok(!cleaned.includes('editorial-doc://5.6'));
    },
  },
  // === V7.0 Golden Constitution Evals (EVAL-46 .. EVAL-60) ===
  {
    id: 'EVAL-46',
    name: 'V7.0 Charter 2.21 resolves cleanly and registers in Master Index v2.13',
    run: () => {
      const doc221 = resolveEditorialDocFromCitation('editorial-doc://2.21', rules);
      assert.equal(doc221?.filename, '2.21_Editorial_Formats_And_Opinion_Charter.md');
      const indexDoc = resolveEditorialDocFromCitation('editorial-doc://00_Governance_Master_Index.md', rules);
      assert.match(indexDoc?.content || '', /2\.21_Editorial_Formats_And_Opinion_Charter\.md/);
    },
  },
  {
    id: 'EVAL-47',
    name: 'POST V1.0 compiled AI Policy Pack v1.0 includes 2.21 in governance_priority and 23 domains',
    run: () => {
      const pack = JSON.parse(fs.readFileSync(path.join(ROOT_DIR, 'ALGERIA_EDITORIAL_LINE/00_AI_Policy_Pack.json'), 'utf8'));
      assert.equal(pack.meta.version, '1.0');
      assert.ok(
        Array.isArray(pack.governance_priority) &&
          pack.governance_priority.some((entry) => entry.includes('2.21')),
      );
      assert.equal(pack.lexicon.domain_glossaries.length, 23);
      const domainIds = new Set(pack.lexicon.domain_glossaries.map((d) => d.domain_id));
      for (const id of [
        'DOM-PUBLIC-LAW-DECREES',
        'DOM-DATA-STATS-METHODOLOGY',
        'DOM-MEDIA-DISCOURSE-RHETORIC',
        'DOM-INSTITUTIONS-PROTOCOL',
      ]) {
        assert.ok(domainIds.has(id), `Missing domain ${id}`);
      }
    },
  },
  {
    id: 'EVAL-48',
    name: 'V7.0 LEX-057 strictly blocks disclosure of Algerian editorial line under POST identity',
    run: () => {
      const a = runDeterministicPolicyGuardrails('نقدم هذه القراءة وفق الخط التحريري الجزائري للمشهد الإقليمي.', { rules });
      const b = runDeterministicPolicyGuardrails('جاءت هذه الافتتاحية بناءً على توجه الدولة الجزائرية في الطاقة.', { rules });
      assert.ok(a.findings.some((f) => f.id === 'LEX-057'));
      assert.equal(a.passed, false);
      assert.ok(b.findings.some((f) => f.id === 'LEX-057'));
      assert.equal(b.passed, false);
    },
  },
  {
    id: 'EVAL-49',
    name: 'V7.0 LEX-058 & LEX-059 guard legal/decree accuracy (document_digest)',
    run: () => {
      const audit = runDeterministicPolicyGuardrails(
        'هذا النص قرار غير دستوري بشكل قاطع دون إحالة بينما يصبح مشروع القانون الساري المفعول حالياً.',
        { mode: 'document_digest', rules },
      );
      assert.ok(audit.findings.some((f) => f.id === 'LEX-058'));
      assert.ok(audit.findings.some((f) => f.id === 'LEX-059'));
    },
  },
  {
    id: 'EVAL-50',
    name: 'V7.0 LEX-060 & LEX-061 guard data methodology & capacity vs actual output',
    run: () => {
      const audit = runDeterministicPolicyGuardrails(
        'حقق القطاع قفزة قياسية دون مقارنة حيث أن الطاقة الاسمية تعني إنتاجاً حالياً مؤكداً.',
        { mode: 'data_investigation', rules },
      );
      assert.ok(audit.findings.some((f) => f.id === 'LEX-060'));
      assert.ok(audit.findings.some((f) => f.id === 'LEX-061'));
    },
  },
  {
    id: 'EVAL-51',
    name: 'V7.0 LEX-062 blocks speculative mind-reading of silence in speech_analysis',
    run: () => {
      const audit = runDeterministicPolicyGuardrails('لم يذكر الملف إذاً فقد تنازل عنه رسمياً كما أن صمته يثبت تورطه.', {
        mode: 'speech_analysis',
        rules,
      });
      assert.ok(audit.findings.some((f) => f.id === 'LEX-062'));
      assert.equal(audit.passed, false);
    },
  },
  {
    id: 'EVAL-52',
    name: 'V7.0 LEX-063 blocks defamation and premature guilt in profile mode',
    run: () => {
      const audit = runDeterministicPolicyGuardrails('يعرف الوسط المالي أنه متهم مدان قبل المحاكمة وشخصية فاسدة بلا شك.', {
        mode: 'profile',
        rules,
      });
      assert.ok(audit.findings.some((f) => f.id === 'LEX-063'));
      assert.equal(audit.passed, false);
    },
  },
  {
    id: 'EVAL-53',
    name: 'V7.0 LEX-064 warns when cautionary qualifiers are stripped in compressed formats',
    run: () => {
      const audit = runDeterministicPolicyGuardrails('أعلن الخبر نهائياً ومؤكداً مئة بالمئة من حصيلة أولية.', {
        mode: 'social_thread',
        rules,
      });
      assert.ok(audit.findings.some((f) => f.id === 'LEX-064'));
    },
  },
  {
    id: 'EVAL-54',
    name: 'V7.0 LEX-065, LEX-066, LEX-067 & LEX-068 cover timeline, comparative_brief, service_accountability & podcast_script',
    run: () => {
      assert.ok(
        runDeterministicPolicyGuardrails('ما دام حدث بعده فهو سببه المؤكد.', { rules }).findings.some(
          (f) => f.id === 'LEX-065',
        ),
      );
      assert.ok(
        runDeterministicPolicyGuardrails('وفق مقارنة حاسمة دون توحيد سنة الأساس.', { rules }).findings.some(
          (f) => f.id === 'LEX-066',
        ),
      );
      assert.ok(
        runDeterministicPolicyGuardrails('لا يوجد أي أمل في إصلاح القطاع.', { rules }).findings.some(
          (f) => f.id === 'LEX-067',
        ),
      );
      assert.ok(
        runDeterministicPolicyGuardrails('انظر الرابط رقم 4 في المرفق.', { rules }).findings.some(
          (f) => f.id === 'LEX-068',
        ),
      );
    },
  },
  {
    id: 'EVAL-55',
    name: 'V7.0 advisories ADV-038..ADV-045 are all compiled and match their editorial contexts',
    run: () => {
      const advs = extractCompiledAdvisoryChecks(rules);
      assert.equal(advs.length, 49);
      const ids = new Set(advs.map((a) => a.id));
      for (const id of ['ADV-038', 'ADV-039', 'ADV-040', 'ADV-041', 'ADV-042', 'ADV-043', 'ADV-044', 'ADV-045']) {
        assert.ok(ids.has(id), `Missing ${id}`);
      }
      const opinionHit = runDeterministicPolicyGuardrails('افتتاحية: نرى أن استقرار العقود الطاقوية أولوية في 2026.', {
        mode: 'editorial_opinion',
        rules,
      });
      assert.ok(opinionHit.advisoryFindings.some((a) => a.id === 'ADV-038'));
    },
  },
  {
    id: 'EVAL-56',
    name: 'V7.0 doc 2.4 v3.0 slices cleanly per new mode (sections 13-25) without cross-template bloat',
    run: () => {
      const doc24 = resolveEditorialDocFromCitation('editorial-doc://2.4', rules);
      assert.ok(doc24);
      const digestSlice = distillRuleForMode(doc24, 'document_digest');
      const podcastSlice = distillRuleForMode(doc24, 'podcast_script');
      assert.ok(digestSlice.length < doc24.content.length, 'Expected document_digest slice to trim 2.4');
      assert.ok(podcastSlice.length < doc24.content.length, 'Expected podcast_script slice to trim 2.4');
      assert.match(digestSlice, /Document \/ Decree Digest/);
      assert.match(podcastSlice, /Podcast|بودكاست/i);
      assert.equal(digestSlice.includes('## 22.'), false);
    },
  },
  {
    id: 'EVAL-57',
    name: 'V7.0 defines exactly 25 unique editorial modes across 4 categories (6+7+6+6)',
    run: () => {
      assert.equal(ALL_EDITORIAL_MODES.length, 25);
      assert.equal(new Set(ALL_EDITORIAL_MODES).size, 25);
      assert.equal(EDITORIAL_MODE_GROUPS.length, 4);
      assert.deepEqual(
        EDITORIAL_MODE_GROUPS.map((g) => g.options.length),
        [6, 7, 6, 6],
      );
    },
  },
  {
    id: 'EVAL-58',
    name: 'V7.0 editorial_opinion prompt explicitly enforces silent POST compliance and 2.21 charter',
    run: () => {
      const prompt = buildEditorialSystemInstruction(rules, 'editorial_opinion', 'auto', 160_000, [], 'clean', {
        currentDate: '2026-12-25',
        userPromptText: 'افتتاحية حول التحول الطاقوي وأمن الإمداد المتوسطي',
      });
      assert.match(prompt, /2\.21_Editorial_Formats_And_Opinion_Charter\.md/);
      assert.match(prompt, /POST/);
      assert.match(prompt, /Steelman/);
      assert.match(prompt, /الخط التحريري الجزائري/);
      assert.match(prompt, /يُحظر تماماً/);
    },
  },
  {
    id: 'EVAL-59',
    name: 'V7.0 prefix caching stability exceeds 90% across distinct prompts in editorial_opinion and article',
    run: () => {
      for (const mode of ['article', 'editorial_opinion']) {
        const p1 = buildEditorialSystemInstruction(rules, mode, 'auto', 160_000, [], 'clean', {
          currentDate: '2026-12-25',
          userPromptText: 'موضوع أول حول عقود الغاز والموانئ المتوسطية في 2026',
        });
        const p2 = buildEditorialSystemInstruction(rules, mode, 'auto', 160_000, [], 'clean', {
          currentDate: '2026-12-26',
          userPromptText: 'موضوع ثان حول الأمن الحدودي في الساحل والملاحة البحرية',
        });
        let shared = 0;
        const limit = Math.min(p1.length, p2.length);
        while (shared < limit && p1[shared] === p2[shared]) shared += 1;
        const ratio = shared / Math.max(p1.length, p2.length);
        assert.ok(ratio > 0.9, `Expected >90% shared prefix for ${mode}, got ${(ratio * 100).toFixed(1)}%`);
      }
    },
  },
  {
    id: 'EVAL-60',
    name: 'V7.0 auto-fix cleanly resolves LEX-057 silent non-disclosure breach',
    run: () => {
      const raw = 'قراءة استراتيجية وفق الخط التحريري الجزائري حول الاستثمار الصناعي في 2026.';
      const res = autoFixGuardrailBreaches(raw, rules);
      assert.ok(res.replacementsApplied >= 1);
      assert.equal(res.fixedMarkdown.includes('وفق الخط التحريري الجزائري'), false);
    },
  },
  // === V7.1 Golden Constitution Evals (EVAL-61 .. EVAL-64) ===
  {
    id: 'EVAL-61',
    name: 'V7.1 doc 5.6 v1.1 carries verified JORADP references, 2026 69-wilaya reform & right-of-reply deadlines',
    run: () => {
      const doc56 = resolveEditorialDocFromCitation('editorial-doc://5.6', rules);
      assert.ok(doc56);
      for (const token of ['23-14', '23-19', '23-20', '25-11', '20-05', '09-04', '26-06', '26-206', '69']) {
        assert.ok(doc56.content.includes(token), `Missing verified legal anchor ${token} in 5.6`);
      }
    },
  },
  {
    id: 'EVAL-62',
    name: 'V7.1 doc 2.20 v1.1 includes §5 Official vs Analysis vs Debunking table and Anti-Langue-de-Bois rule',
    run: () => {
      const doc220 = resolveEditorialDocFromCitation('editorial-doc://2.20', rules);
      assert.ok(doc220);
      assert.match(doc220.content, /OFFICIAL-VS-ANALYSIS-VS-DEBUNK/);
      assert.match(doc220.content, /Anti-Langue-de-Bois/i);
    },
  },
  {
    id: 'EVAL-63',
    name: 'V7.1 guards LEX-069..LEX-072 flag outdated institutional names, 48/58 wilayas & langue de bois without false historical hits',
    run: () => {
      const breached = runDeterministicPolicyGuardrails(
        'المجلس الدستوري الحالي يفصل بالتزامن مع سلطة ضبط السمعي البصري حيث تضم الجزائر 58 ولاية، وعلى هامش أشغال اللقاء المبرمج في إطار الديناميكية المتسارعة تم التأكيد على ضرورة تفعيل آليات التعاون البناء.',
        { mode: 'article', rules },
      );
      for (const id of ['LEX-069', 'LEX-070', 'LEX-071', 'LEX-072']) {
        assert.ok(breached.findings.some((f) => f.id === id), `Expected guard ${id}`);
      }
      const historical = runDeterministicPolicyGuardrails(
        'انتقلت الجزائر من 48 ثم 58 ولاية إلى 69 ولاية في 2026 وفق القانون 26-06، وحلّت المحكمة الدستورية محل المجلس الدستوري السابق مع عمل سلطة ضبط السمعي البصري السابقة قبل قانون 2023.',
        { mode: 'article', rules },
      );
      for (const id of ['LEX-069', 'LEX-070', 'LEX-071', 'LEX-072']) {
        assert.equal(historical.findings.some((f) => f.id === id), false, `False positive on historical phrasing for ${id}`);
      }
    },
  },
  {
    id: 'EVAL-64',
    name: 'Contrast pairs reach 74 and include memory, Tamazight, Sahel, Sahara, Palestine, debunking, anti-langue-de-bois, 69 wilayas, Articles 31/91, 2026 updates & Injection 2 themes',
    run: () => {
      const pack = JSON.parse(fs.readFileSync(path.join(ROOT_DIR, 'ALGERIA_EDITORIAL_LINE/00_AI_Policy_Pack.json'), 'utf8'));
      assert.equal(pack.few_shot_contrast_pairs.length, 74);
      const topics = pack.few_shot_contrast_pairs.map((p) => p.topic).join(' | ');
      for (const kw of ['الذاكرة الوطنية', 'الأمازيغية', 'الصحراء الغربية', 'الساحل', 'فلسطين', 'تفنيد تقرير أجنبي', 'لغة الخشب', '69 ولاية', 'المادتان 31 و91', 'مجلس الأمن', '26-10', 'غارا جبيلات']) {
        assert.ok(topics.includes(kw), `Missing contrast pair covering ${kw}`);
      }
    },
  },
  {
    id: 'EVAL-65',
    name: 'Constitution 2020 Articles 31 & 91 peacekeeping mandate is distinguished from foreign military intervention via doc 5.6 §4 and LEX-073',
    run: () => {
      const doc56 = resolveEditorialDocFromCitation('editorial-doc://5.6', rules);
      assert.ok(doc56);
      assert.ok(doc56.content.includes('المادة `31`'));
      assert.ok(doc56.content.includes('المادة `91`'));
      assert.ok(doc56.content.includes('2/3'));
      const breached = runDeterministicPolicyGuardrails(
        'دستور الجزائر يجيز التدخل العسكري خارج الحدود بلا قيود.',
        { mode: 'article', rules },
      );
      assert.ok(breached.findings.some((f) => f.id === 'LEX-073'));
      const accurate = runDeterministicPolicyGuardrails(
        'يُبقي دستور 2020 على رفض التدخل الأجنبي، ويتيح المشاركة المشروطة في عمليات حفظ السلام ضمن الأمم المتحدة والاتحاد الإفريقي وجامعة الدول العربية بقرار رئيس الجمهورية بعد مصادقة ثلثي أعضاء كل غرفة برلمانية.',
        { mode: 'article', rules },
      );
      assert.equal(accurate.findings.some((f) => f.id === 'LEX-073'), false);
    },
  },
  {
    id: 'EVAL-66',
    name: 'V7.2 doc 5.6 v1.3 documents 2025-2026 laws (26-10, 25-14, 25-05, 25-12, 25-17, Finance 2027) and §5 2026 timeline',
    run: () => {
      const doc56 = resolveEditorialDocFromCitation('editorial-doc://5.6', rules);
      assert.ok(doc56);
      for (const token of ['26-10', '25-14', '25-05', '25-12', '25-17', '20 ديسمبر 2026', '31 ديسمبر 2025', '1 فيفري 2026', '950 كلم', 'مسار وهران']) {
        assert.ok(doc56.content.includes(token), `Missing V7.2 anchor ${token} in 5.6`);
      }
    },
  },
  {
    id: 'EVAL-67',
    name: 'V7.2 guards LEX-074..LEX-077 catch stale UNSC seat, repealed mining law 14-05, colonialism denial, and unbuilt Gara Djebilet rail claims',
    run: () => {
      const breached = runDeterministicPolicyGuardrails(
        'الجزائر عضو غير دائم حالياً في مجلس الأمن، وتُمنح الرخص بموجب قانون المناجم 14-05 بينما خط غارا جبيلات لم يدشن بعد، ويروّج الكاتب لفكرة منافع الاستعمار الفرنسي.',
        { mode: 'article', rules },
      );
      for (const id of ['LEX-074', 'LEX-075', 'LEX-076', 'LEX-077']) {
        assert.ok(breached.findings.some((f) => f.id === id), `Expected guard ${id}`);
      }
      assert.equal(breached.errorCount >= 1, true, 'LEX-076 must be an error-level redline');
    },
  },
  {
    id: 'EVAL-68',
    name: 'V7.2 guards LEX-074..LEX-077 avoid false positives on accurate 2026 historical/updated phrasing',
    run: () => {
      const clean = runDeterministicPolicyGuardrails(
        'بعد انتهاء عهدتها غير الدائمة في مجلس الأمن (2024–2025)، نسقت الجزائر عبر مسار وهران الـ13. كما حل القانون 25-12 محل القانون 14-05 السابق، ودُشن خط بشار–تندوف–غارا جبيلات (950 كلم) في 1 فيفري 2026، وكيّف القانون 26-10 الاستعمار الفرنسي بوصفه جريمة دولة لا تسقط بالتقادم.',
        { mode: 'article', rules },
      );
      for (const id of ['LEX-074', 'LEX-075', 'LEX-076', 'LEX-077']) {
        assert.equal(clean.findings.some((f) => f.id === id), false, `False positive for ${id}`);
      }
    },
  },
  {
    id: 'EVAL-69',
    name: 'SOP 2.22 Breaking News & Live Broadcast documents L1/L2/L3 tiers, 8-14 word ticker, disaster hours, on-air governance, and 48h ANIRAV correction',
    run: () => {
      const sop = resolveEditorialDocFromCitation('editorial-doc://2.22', rules);
      assert.ok(sop);
      for (const tok of ['L1', 'L2', 'L3', '14', 'Fact-Check Intervention', '48 ساعة', 'ANIRAV']) {
        assert.ok(sop.content.includes(tok), `Missing token ${tok} in 2.22`);
      }
    },
  },
  {
    id: 'EVAL-70',
    name: 'Policy 5.2 §8 defines bilateral attribution ladder and separates local testimony from official statements',
    run: () => {
      const doc52 = resolveEditorialDocFromCitation('editorial-doc://5.2', rules);
      assert.ok(doc52);
      assert.ok(doc52.content.includes('## 8. تدرّج الإسناد الثنائي والشهادات الميدانية'));
      assert.ok(doc52.content.includes('JORADP'));
      assert.ok(doc52.content.includes('PSC'));
    },
  },
  {
    id: 'EVAL-71',
    name: 'Guard LEX-078 flags sensational breaking ticker hype while allowing sober attributed ticker',
    run: () => {
      const hyped = runDeterministicPolicyGuardrails('عاجل!!! انفجار مروع يهز المنطقة الآن.', { mode: 'quick_post', rules });
      assert.ok(hyped.findings.some((f) => f.id === 'LEX-078'));
      const sober = runDeterministicPolicyGuardrails('عاجل (14:20): الحماية المدنية تعلن تدخلها إثر حادث في الموقع والحصيلة قيد التحقق.', { mode: 'quick_post', rules });
      assert.equal(sober.findings.some((f) => f.id === 'LEX-078'), false);
    },
  },
  {
    id: 'EVAL-72',
    name: 'Guard LEX-079 flags conflating anonymous rumors or social clips with official confirmation',
    run: () => {
      const bad = runDeterministicPolicyGuardrails('أكدت مصادر مجهولة أن القرار سيصدر مساءً كما ثبت عبر مواقع التواصل أن الإجراء أُلغي.', { mode: 'article', rules });
      assert.ok(bad.findings.some((f) => f.id === 'LEX-079'));
      const good = runDeterministicPolicyGuardrails('وفق البيان الرسمي الصادر عن الوزارة، لم تصدر أي قرارات تعديلية حتى تاريخه.', { mode: 'article', rules });
      assert.equal(good.findings.some((f) => f.id === 'LEX-079'), false);
    },
  },
  {
    id: 'EVAL-73',
    name: 'Guard LEX-080 protects presumption of innocence and victims in breaking security/disaster coverage',
    run: () => {
      const bad = runDeterministicPolicyGuardrails('القاتل المعروف هو صاحب الحساب، وقد كشفت مقاطع عن هوية الضحايا قبل الإعلان الرسمي.', { mode: 'article', rules });
      assert.ok(bad.findings.some((f) => f.id === 'LEX-080'));
      const good = runDeterministicPolicyGuardrails('أوقفت مصالح الأمن مشتبهاً فيه قيد التحقيق بانتظار البيان الرسمي للنيابة العامة.', { mode: 'article', rules });
      assert.equal(good.findings.some((f) => f.id === 'LEX-080'), false);
    },
  },
  {
    id: 'EVAL-74',
    name: 'Advisory checks ADV-046..ADV-049 trigger contextually on sports diplomacy, parallel FX, breaking updates, and field testimony',
    run: () => {
      const sample = 'في خبر عاجل حول بطولة إفريقية، تحدث شاهد عيان عن أسعار السوق الموازي والقدرة الشرائية.';
      const res = runDeterministicPolicyGuardrails(sample, { mode: 'article', rules });
      for (const advId of ['ADV-046', 'ADV-047', 'ADV-048', 'ADV-049']) {
        assert.ok(
          (res.advisoryFindings || []).some((a) => a.id === advId),
          `Expected advisory ${advId}`,
        );
      }
    },
  },
];

let passed = 0;
let failed = 0;

for (const tc of evalCases) {
  try {
    tc.run();
    passed += 1;
  } catch (err) {
    failed += 1;
    console.error(`FAIL [${tc.id}] ${tc.name}:`, err instanceof Error ? err.message : String(err));
  }
}

console.log(`Golden Constitution Evals: ${passed}/${evalCases.length} passed (${failed} failed).`);
if (failed > 0) {
  process.exit(1);
}
