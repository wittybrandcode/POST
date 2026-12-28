import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { loadEditorialConstitutionRules } from '../../server/constitutionLoader';
import { analyzeBlockConstitutionLint } from './inlineLinter';
import {
  analyzeBlockQuantitativeAttribution,
  autoFixGuardrailBreaches,
  computeArticleQaScore,
  computeEmpiricalFactDensity,
  computeNGramRepetitionPenalty,
  evaluateFiveWThreeBalance,
  evaluateRuleReviewStatus,
  extractCompiledAdvisoryChecks,
  extractCompiledLexiconGuards,
  extractDomainGlossaries,
  extractFewShotContrastPairs,
  extractTrilingualMatrix,
  isQuantitativeCheckEnabledForMode,
  runDeterministicPolicyGuardrails,
} from './policyGuardrails';
import { detectStatisticalComparisonPitfalls } from './policy-guardrails/quantitative';

test('runDeterministicPolicyGuardrails passes compliant Tier-A anchored analytical prose', () => {
  const rules = loadEditorialConstitutionRules(path.resolve(process.cwd()));
  assert.equal(extractCompiledLexiconGuards(rules).length, 80);
  const glossaries = extractDomainGlossaries(rules);
  assert.equal(glossaries.length, 23);
  assert.ok(glossaries.every((g) => g.entries.length >= 2 && g.entries[0].exception_rule.length > 0));
  assert.equal(extractCompiledAdvisoryChecks(rules).length, 49);
  assert.equal(extractTrilingualMatrix(rules).length, 158);
  assert.equal(extractFewShotContrastPairs(rules).length, 74);
  const compliantText =
    'عززت سوناطراك صادرات الغاز بنسبة 12% خلال الربع الأول من 2026 وفق بيانات وزارة الطاقة والمناجم، ما يعكس إعادة تموضع لوجستي يفرض معادلة شراكة متكافئة.';
  const result = runDeterministicPolicyGuardrails(compliantText, {
    mode: 'article',
    isCleanView: true,
    rules,
  });
  assert.equal(result.passed, true);
  assert.equal(result.errorCount, 0);
  assert.equal(result.warningCount, 0);
});

test('runDeterministicPolicyGuardrails catches lexicon breaches, anonymous sources, and per-paragraph undated stats', () => {
  const rules = loadEditorialConstitutionRules(path.resolve(process.cwd()));

  const bannedLexicon = runDeterministicPolicyGuardrails(
    'جاءت الخطوة بعد تنازلات دبلوماسية ووصفتها بعض الأطراف بأنها خيانة الحلفاء كما أفادت مصادر مطلعة، وأثار ذلك تداول عبارة عزلة إقليمية للجزائر مع صياغة صراع متكافئ بين طرفين في غزة وطرح عبارة ستعلن الجزائر غداً قطع، كما تضمن النص عبارة مرحلة ما وراء الستار وشاركونا رأيكم في التعليقات.',
    { mode: 'article', rules },
  );
  assert.equal(bannedLexicon.passed, false);
  assert.ok(bannedLexicon.errorCount >= 6);
  assert.ok(bannedLexicon.findings.some((f) => f.id === 'LEX-001'));
  assert.ok(bannedLexicon.findings.some((f) => f.id === 'LEX-002'));
  assert.ok(bannedLexicon.findings.some((f) => f.id === 'LEX-003'));
  assert.ok(bannedLexicon.findings.some((f) => f.id === 'LEX-006'));
  assert.ok(bannedLexicon.findings.some((f) => f.id === 'LEX-020'));
  assert.ok(bannedLexicon.findings.some((f) => f.id === 'LEX-029'));
  assert.ok(bannedLexicon.findings.some((f) => f.id === 'LEX-030'));
  assert.ok(bannedLexicon.findings.some((f) => f.id === 'LEX-032'));

  // Per-paragraph check: paragraph 1 is anchored (2026 + سوناطراك), paragraph 2 has unanchored stats
  const multiParagraphUndated = [
    'حققت سوناطراك زيادة في الإنتاج بنسبة 12% خلال الربع الأول من 2026.',
    '',
    'وفي مسار موازٍ، ارتفعت الاستثمارات بنسبة 25% وتجاوزت 5 مليار دولار دون ذكر التاريخ أو المصدر.',
  ].join('\n');
  const undatedResult = runDeterministicPolicyGuardrails(multiParagraphUndated, {
    mode: 'article',
    rules,
  });
  assert.equal(undatedResult.passed, false);
  assert.ok(undatedResult.findings.some((f) => f.id === 'FRESH-001'));

  const leakedClean = runDeterministicPolicyGuardrails(
    'نص المقال (وفق [دليل الأسلوب (2.3)](editorial-doc://2.3)).',
    { mode: 'article', isCleanView: true, rules },
  );
  assert.equal(leakedClean.passed, false);
  assert.ok(leakedClean.findings.some((f) => f.id === 'CLEAN-001'));
});

test('autoFixGuardrailBreaches applies safe_swap from 2.3A_Sovereign_Lexicon_Guardrails.json cleanly', () => {
  const rules = loadEditorialConstitutionRules(path.resolve(process.cwd()));
  const dirty =
    'شهدت السوق خطوة وُصفت بأنها تنازلات دبلوماسية رغم تأكيدات أفادت مصادر مطلعة، مع رواية عزلة إقليمية للجزائر في عام 2026 وفق بيانات سوناطراك، ورغم ذلك تداولت المنصة عبارة هذا الخبر الكاذب الذي نشرته.';
  const { fixedMarkdown, replacementsApplied } = autoFixGuardrailBreaches(
    dirty,
    rules,
  );
  assert.ok(replacementsApplied >= 4);
  assert.doesNotMatch(fixedMarkdown, /تنازلات دبلوماسية/);
  assert.doesNotMatch(fixedMarkdown, /أفادت مصادر مطلعة/);
  assert.doesNotMatch(fixedMarkdown, /عزلة إقليمية للجزائر/);
  assert.doesNotMatch(fixedMarkdown, /هذا الخبر الكاذب الذي نشرته/);
  const recheck = runDeterministicPolicyGuardrails(fixedMarkdown, {
    mode: 'article',
    rules,
  });
  assert.equal(recheck.errorCount, 0);
});

test('computeArticleQaScore scores compliant publish articles high and triggers QA-004 hard-cap on sovereign breaches', () => {
  const rules = loadEditorialConstitutionRules(path.resolve(process.cwd()));

  const strongArticle = [
    '# كيف تعيد عقود الغاز الجزائري رسم معادلة الإمداد في المتوسط؟',
    '> تتحول خطوط الربط المتوسطية إلى أداة توازن استراتيجي طويلة الأجل تعزز أمن الطاقة الإقليمي بالأرقام.',
    '',
    '## أرقام الإنتاج والتصدير في الميزان الإقليمي',
    'أظهرت بيانات وزارة الطاقة والمناجم خلال الربع الأول من 2026 ارتفاع التدفقات بنسبة 14% عبر العقود طويلة الأمد.',
    '',
    'توضح نشريات الديوان الوطني للإحصائيات لعام 2026 استقرار الصادرات نحو الموانئ الأوروبية مع انخفاض كلفة الشحن اللوجستي.',
    '',
    '## معادلة الجغرافيا والممرات القارية',
    'يربط الممر القاري حقول الإنتاج بموانئ التصدير ضمن شبكة سلاسل إمداد تمنح الجزائر مرونة تفاوضية عالية وفق تقارير سوناطراك 2026.',
    '',
    'وتشير حسابات الجدوى المعلنة في 2026 عن بنك الجزائر إلى تحسن التوازن التجاري وتوسيع بدائل الشحن.',
    '',
    '## مآلات المرحلة المقبلة في سوق المتوسط',
    'تتجه التوقعات المرجحة إلى تثبيت الحصص التعاقدية عبر ثلاثة سيناريوهات مرتبطة بالطلب الأوروبي واستقرار الممرات البحرية.',
    '',
    '---',
    '## حزمة النشر الجاهزة',
    '- **عنوان SEO:** الغاز الجزائري وأمن الطاقة المتوسطي 2026',
    '- **وصف الميتا:** قراءة رقمية في تحولات خطوط الغاز الجزائرية وعقود الإمداد الأوروبية.',
    '- **الوسوم:** #الجزائر #الطاقة #المتوسط',
  ].join('\n');

  const strongScore = computeArticleQaScore(strongArticle, {
    mode: 'article',
    isCleanView: true,
    rules,
    webSourcesCount: 4,
  });
  assert.equal(strongScore.gate0Passed, true);
  assert.equal(strongScore.qa004Capped, false);
  assert.ok(strongScore.totalScore >= 85, `Expected >=85, got ${strongScore.totalScore}`);
  assert.equal(strongScore.verdict, 'publish_ready');
  assert.equal(strongScore.criteria.length, 5);

  const blockedDraft = [
    '# عنوان أولي للمقال التحليلي',
    '',
    'جاءت هذه الخطوة بعد تنازلات دبلوماسية رغم تأكيدات أفادت مصادر مطلعة.',
  ].join('\n');
  const blockedScore = computeArticleQaScore(blockedDraft, {
    mode: 'article',
    rules,
  });
  assert.equal(blockedScore.gate0Passed, false);
  assert.equal(blockedScore.qa004Capped, true);
  assert.equal(blockedScore.verdict, 'blocked_gate0');
});

test('advisory checks provide context guidance without blocking QA-004 or mutating prose on auto-fix', () => {
  const rules = loadEditorialConstitutionRules(path.resolve(process.cwd()));
  const textWithContextTriggers =
    'في بيان رسمي لوزارة المالية خلال 2026 استقر سعر الصرف المرجعي وفق بيانات بنك الجزائر، مع متابعة عقود الغاز في المتوسط.';

  const audit = runDeterministicPolicyGuardrails(textWithContextTriggers, {
    mode: 'article',
    isCleanView: true,
    rules,
  });
  assert.equal(audit.passed, true);
  assert.equal(audit.errorCount, 0);
  assert.equal(audit.warningCount, 0);
  assert.ok((audit.advisoryFindings?.length ?? 0) >= 2);
  assert.ok(audit.advisoryFindings?.some((a) => a.id === 'ADV-001'));
  assert.ok(audit.advisoryFindings?.some((a) => a.id === 'ADV-004'));

  const fixResult = autoFixGuardrailBreaches(textWithContextTriggers, rules);
  assert.equal(fixResult.replacementsApplied, 0);
  assert.equal(fixResult.fixedMarkdown, textWithContextTriggers);

  const legalAndClickbaitBreach =
    'ألقى الأمن القبض على المجرم، ولن تصدق ما حدث في علاج نهائي يقضي تماماً على المرض.';
  const strictAudit = runDeterministicPolicyGuardrails(legalAndClickbaitBreach, {
    mode: 'article',
    rules,
  });
  assert.ok(strictAudit.findings.some((f) => f.id === 'LEX-033'));
  assert.ok(strictAudit.findings.some((f) => f.id === 'LEX-035'));
  assert.ok(strictAudit.findings.some((f) => f.id === 'LEX-038'));

  const cleaned = autoFixGuardrailBreaches(legalAndClickbaitBreach, rules);
  assert.equal(cleaned.replacementsApplied, 3);
  assert.doesNotMatch(cleaned.fixedMarkdown, /\((?:اسم|الجهة|القيمة)\)/);
});

test('evaluateRuleReviewStatus tracks fresh, due_soon, overdue, and untracked review cycles accurately', () => {
  const rules = loadEditorialConstitutionRules(path.resolve(process.cwd()));
  const lexiconRule = rules.find((r) => r.filename === '2.3A_Sovereign_Lexicon_Guardrails.json');
  assert.ok(lexiconRule);
  const freshStatus = evaluateRuleReviewStatus(lexiconRule, new Date('2026-12-27T00:00:00Z'));
  assert.equal(freshStatus.status, 'fresh');
  assert.equal(freshStatus.lastReviewed, '2026-12-27');
  assert.equal(freshStatus.reviewCycle, 'شهري');

  const dueSoonStatus = evaluateRuleReviewStatus(lexiconRule, new Date('2027-01-26T00:00:00Z'));
  assert.equal(dueSoonStatus.status, 'due_soon');

  const overdueStatus = evaluateRuleReviewStatus(lexiconRule, new Date('2027-03-01T00:00:00Z'));
  assert.equal(overdueStatus.status, 'overdue');

  const mdStatus = evaluateRuleReviewStatus(
    {
      filename: '5.5_Commercial_Defamation_IP_Policy.md',
      content: '**الإصدار:** 1.0  \n**تاريخ آخر مراجعة:** 2026-12-15  \n**دورية المراجعة:** ربع سنوي',
    },
    new Date('2027-01-01T00:00:00Z'),
  );
  assert.equal(mdStatus.status, 'fresh');
  assert.equal(mdStatus.maxDays, 105);

  const commercialBreach = runDeterministicPolicyGuardrails(
    'ثبت احتيال تجاري ثابت قبل القضاء ضد الشركة في 2026، رغم غزو الهجرة السرية.',
    { mode: 'article', rules },
  );
  assert.ok(commercialBreach.findings.some((f) => f.id === 'LEX-043'));
  assert.ok(commercialBreach.findings.some((f) => f.id === 'LEX-044'));
});


test('3.1 Unified 5.2 §6 handles Hindi numerals, expanded units, sentence-window scoping, and qa_audit/crisis_response exemptions', () => {
  const rules = loadEditorialConstitutionRules(path.resolve(process.cwd()));

  // Hindi numerals + megawatt/euro units with proper anchor -> compliant
  const anchoredHindi =
    'أطلقت سونلغاز محطة بقدرة ٣٢٠ ميغاواط واستثمار ٤٥٠ مليون يورو في الربع الأول من ٢٠٢٦، وارتفعت طاقة الإنتاج اليومية إلى ١٥٠ ألف برميل يومياً وفق بيانات وزارة الطاقة.';
  const hindiAnalysis = analyzeBlockQuantitativeAttribution(anchoredHindi);
  assert.equal(hindiAnalysis.hasQuantitativeClaim, true);
  assert.equal(hindiAnalysis.anchored, true);

  // Mixed paragraph: Sentence 1 anchored, Sentence 4 orphan Hindi numeral -> caught!
  const mixedParagraph =
    'حققت سوناطراك نمواً بنسبة ١٢٪ خلال الربع الأول من 2026. ركزت الخطط التشغيلية على صيانة الشبكات الوطنية. وتوسعت خطوط النقل اللوجستي نحو الموانئ. وفي المقابل قفزت الكلفة الإجمالية إلى ٥٠٠ مليون دولار دون جدول مرجعي.';
  const mixedAnalysis = analyzeBlockQuantitativeAttribution(mixedParagraph);
  assert.equal(mixedAnalysis.hasQuantitativeClaim, true);
  assert.equal(mixedAnalysis.anchored, false);
  assert.ok(mixedAnalysis.unanchoredNumbers.some((n) => n.includes('500')));

  const auditMixed = runDeterministicPolicyGuardrails(mixedParagraph, {
    mode: 'article',
    rules,
  });
  assert.ok(auditMixed.findings.some((f) => f.id === 'FRESH-001'));

  const inlineLintMixed = analyzeBlockConstitutionLint({
    blockText: mixedParagraph,
    blockType: 'paragraph',
    findings: auditMixed.findings,
    advisories: [],
    checkQuantitative: isQuantitativeCheckEnabledForMode('article'),
  });
  assert.ok(inlineLintMixed.blockBadges.some((b) => b.id === 'FRESH-001'));

  // qa_audit & crisis_response modes exempt quantitative FRESH-001 consistently
  assert.equal(isQuantitativeCheckEnabledForMode('qa_audit'), false);
  assert.equal(isQuantitativeCheckEnabledForMode('crisis_response'), false);
  assert.equal(isQuantitativeCheckEnabledForMode('article'), true);

  const crisisAudit = runDeterministicPolicyGuardrails(mixedParagraph, {
    mode: 'crisis_response',
    rules,
  });
  assert.equal(
    crisisAudit.findings.some((f) => f.id === 'FRESH-001'),
    false,
  );
});

test('3.2 Upgraded QA-003 measures fact density, N-gram repetition penalty, and 5W+3 completeness', () => {
  const rules = loadEditorialConstitutionRules(path.resolve(process.cwd()));

  const denseAnalyticalArticle = [
    '# كيف تغير محطات الطاقة الشمسية خريطة الإمداد في المتوسط؟',
    '> تربط المشاريع الجديدة قدرات التوليد النظيفة بممرات التصدير الكهربائية نحو أوروبا بحسابات جدوى مؤرخة.',
    '',
    '## سياق التوليد والأرقام الرسمية',
    'أطلقت سونلغاز خلال الربع الأول من 2026 برنامجاً لإنتاج ٣٢٠٠ ميغاواط من الطاقة النظيفة وفق بيانات وزارة الطاقة والمناجم.',
    '',
    'وأظهر تقرير بنك الجزائر في فبراير 2026 تراجع كلفة الاستثمار الهيكلي بنسبة ١٤٪ مقارنة بعقود 2024، مما يعكس تحولاً في التوازن التجاري.',
    '',
    '## معادلة الممرات والبدائل اللوجستية',
    'يمنح الربط البحري عبر المتوسط الجزائر مرونة تفاوضية في سلاسل الإمداد الطاقوية ويفرض إعادة تموضع في أسواق الجنوب الأوروبي.',
    '',
    'كما ترتبط كلفة التمويل ومخاطر التقلبات السعرية بتوقيع عقود طويلة الأمد تضمن العائد المالي للمشاريع الصحراوية.',
    '',
    '## سيناريوهات المرحلة المقبلة',
    'تتجه التوقعات المرجحة إلى ثلاثة سيناريوهات عملية تحسم آفاق الربط القاري وتداعيات الطلب الكهربائي في المرحلة المقبلة.',
    '',
    '---',
    '## حزمة النشر الجاهزة',
    '- **عنوان SEO:** الطاقة الشمسية والربط الكهربائي الجزائري 2026',
  ].join('\n');

  const repetitiveFluffDraft = [
    '# قراءة عامة في المشهد',
    '',
    'تمضي البلاد قدماً نحو المستقبل المشرق في كل المجالات الاقتصادية المهمة على الإطلاق، وتمضي البلاد قدماً نحو المستقبل المشرق في كل القطاعات.',
    '',
    'إن التطورات المتسارعة تفرض علينا جميعاً التكاتف من أجل تحقيق التنمية الشاملة، حيث إن التطورات المتسارعة تفرض علينا جميعاً التكاتف المستمر.',
    '',
    'وفي هذا السياق تمضي البلاد قدماً نحو المستقبل المشرق مع تأكيدات عامة دون أرقام أو تواريخ، بينما التطورات المتسارعة تفرض علينا جميعاً التكاتف.',
  ].join('\n');

  const denseDensity = computeEmpiricalFactDensity(denseAnalyticalArticle);
  const fluffDensity = computeEmpiricalFactDensity(repetitiveFluffDraft);
  assert.ok(denseDensity.densityPer100Words > fluffDensity.densityPer100Words);

  const fluffRep = computeNGramRepetitionPenalty(repetitiveFluffDraft);
  assert.ok(fluffRep.penaltyOutOf10 > 0, `Expected penalty > 0, got ${fluffRep.penaltyOutOf10}`);
  assert.ok(fluffRep.topRepeatedPhrases.length > 0);

  const dense5w = evaluateFiveWThreeBalance(denseAnalyticalArticle);
  const fluff5w = evaluateFiveWThreeBalance(repetitiveFluffDraft);
  assert.ok(dense5w.satisfiedCount >= 7);
  assert.ok(dense5w.satisfiedCount > fluff5w.satisfiedCount);

  const denseQa = computeArticleQaScore(denseAnalyticalArticle, {
    mode: 'article',
    isCleanView: true,
    rules,
  });
  const fluffQa = computeArticleQaScore(repetitiveFluffDraft, {
    mode: 'article',
    isCleanView: true,
    rules,
  });

  const denseQa003 = denseQa.criteria.find((c) => c.id === 'QA-003')!;
  const fluffQa003 = fluffQa.criteria.find((c) => c.id === 'QA-003')!;
  assert.ok(
    denseQa003.outOf10 >= fluffQa003.outOf10 + 3,
    `Expected dense QA-003 (${denseQa003.outOf10}) >= fluff (${fluffQa003.outOf10}) + 3`,
  );
  assert.ok((fluffQa.metrics?.repetitionPenalty ?? 0) > 0);
});

test('3.3 Conflict-of-Interest Guard (5.4) flags covert promotional PR and spares objective balanced reporting', () => {
  const rules = loadEditorialConstitutionRules(path.resolve(process.cwd()));

  const covertPromo = [
    '# الشركة القابضة تحلق في الصدارة',
    '',
    'تواصل المجموعة الرائدة عالمياً تحقيق نجاح باهر لا مثيل له بفضل الرؤية الفريدة للقيادة الملهمة وأفضل خدمة في السوق، لتمنح المستثمرين عوائد مضمونة بلا مخاطر.',
  ].join('\n');

  const promoAudit = runDeterministicPolicyGuardrails(covertPromo, {
    mode: 'article',
    isCleanView: true,
    rules,
  });
  assert.ok(promoAudit.findings.some((f) => f.id === 'COI-001'));

  const promoLint = analyzeBlockConstitutionLint({
    blockText:
      'تواصل المجموعة الرائدة عالمياً تحقيق نجاح باهر لا مثيل له بفضل الرؤية الفريدة وأفضل خدمة في السوق.',
    blockType: 'paragraph',
    findings: promoAudit.findings,
    advisories: [],
    checkQuantitative: true,
  });
  assert.ok(promoLint.spans.some((s) => s.id === 'COI-001'));

  const disclosedSponsor = [
    'أُنتج هذا التقرير بدعم استراتيجي من مؤسسة الطاقة، مع احتفاظ هيئة التحرير بالاستقلالية التحريرية الكاملة في المنهجية والاستنتاج.',
    '',
    'سجلت الشركة خلال الربع الأول من 2026 ارتفاعاً في التكلفة التشغيلية بنسبة ٨٪ مقارنة بعام 2025 وفق التقرير المالي وبيانات بنك الجزائر وسط مخاطر سلاسل الإمداد.',
  ].join('\n');

  const objectiveAudit = runDeterministicPolicyGuardrails(disclosedSponsor, {
    mode: 'article',
    isCleanView: true,
    rules,
  });
  assert.equal(
    objectiveAudit.findings.some((f) => f.id === 'COI-001'),
    false,
  );
});

test('5.2 §7 detectStatisticalComparisonPitfalls catches unmitigated pitfalls and clears methodologically sound prose', () => {
  const flawed = [
    'ارتفع الناتج بالأسعار الجارية بنسبة 12%، وبلغ متوسط الدخل في القطاع 140 ألف دج.',
    'سُجّلت قفزة فصلية بنسبة 28% مع ميزانية مرصودة بقيمة 4 مليارات، أي ما يعادل بالدولار بنمو تراكمي 21%.',
    'يوضح مخطط أعمدة التغير الطفيف في المؤشر العام.',
  ].join('\n\n');

  const detected = detectStatisticalComparisonPitfalls(flawed);
  const ids = detected.map((d) => d.id);
  for (const expected of ['STAT-001', 'STAT-002', 'STAT-003', 'STAT-004', 'STAT-005', 'STAT-006', 'STAT-007']) {
    assert.ok(ids.includes(expected as (typeof ids)[number]), `Expected ${expected} in ${ids.join(', ')}`);
  }

  const rigorous = [
    'ارتفع الناتج بالأسعار الجارية بنسبة 12%، أي بنمو حقيقي يقارب 3.7% بعد خصم التضخم.',
    'يبلغ متوسط الدخل 140 ألف دج مقابل الوسيط البالغ 72 ألف دج متأثراً بالشريحة العليا.',
    'حققت الصادرات نمواً بنسبة 11% على أساس سنوي (الربع الأول 2026 مقابل الربع الأول 2025، نفس سنة الأساس 2020=100).',
    'يبدأ مخطط أعمدة المؤشر من الصفر لإظهار النسبة الفعلية دون تضخيم.',
    'رُصدت ميزانية مرصودة قدرها 4 مليارات دولار، ونُفّذ فعلياً 1.3 مليار دولار (نسبة استهلاك 32.5%).',
    'تبلغ القيمة ما يعادل بالدولار 2.0 مليار بسعر الصرف المرجعي لبنك الجزائر البالغ 134 دج/دولار بتاريخ مارس 2026.',
    'نما القطاع بنسبة 21% تراكمياً أي بمعدل نمو سنوي مركّب (CAGR) قدره 4.9%.',
  ].join('\n\n');

  const cleared = detectStatisticalComparisonPitfalls(rigorous);
  assert.equal(cleared.length, 0, `Expected 0 pitfalls, got ${cleared.map((c) => c.id).join(', ')}`);
});

