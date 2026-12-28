import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { loadEditorialConstitutionRules } from '../../server/constitutionLoader';
import {
  appendCalibrationEvent,
  buildCalibrationReport62,
  formatCalibrationReportMarkdown,
} from './calibrationLog';
import { buildCorrectionNotice53 } from './correctionBuilder';
import { buildEditorialSystemInstruction } from './editorialRules';
import {
  buildEditorialEvidencePack,
  extractQuantitativeClaimsForPack,
  formatEvidencePackMarkdown,
} from './evidencePack';
import { analyzeBlockConstitutionLint } from './inlineLinter';
import {
  autoFixGuardrailBreaches,
  checkTrilingualCompliance,
  computeArticleQaScore,
  detectStrategicDossiers,
  runDeterministicPolicyGuardrails,
} from './policyGuardrails';
import { runLiveConstitutionImpactTest } from './ruleImpactTester';
import { sanitizeDocumentWithSourceShield } from './sourceShield';
import type { ChatSession } from '../types/editorial';

test('Evidence Pack (2.9) extracts quantitative claims and reflects Gate-0 lock or signed override', () => {
  const rules = loadEditorialConstitutionRules(path.resolve(process.cwd()));
  const sampleMarkdown = [
    '# الطاقة الجزائرية نحو جنوب المتوسط',
    '',
    'ارتفعت التدفقات بنسبة 14% خلال الربع الأول من 2026 وفق بيانات سوناطراك.',
    '',
    'وتجاوزت التوقعات المعلنة 18 مليار دولار في المرحلة المقبلة دون مرجع زمني.',
  ].join('\n');

  const claims = extractQuantitativeClaimsForPack(sampleMarkdown);
  assert.equal(claims.length, 2);
  assert.equal(claims[0].anchored, true);
  assert.equal(claims[1].anchored, false);

  const qa = computeArticleQaScore(sampleMarkdown, {
    mode: 'article',
    isCleanView: true,
    rules,
  });

  const lockedPack = buildEditorialEvidencePack({
    articleMarkdown: sampleMarkdown,
    mode: 'article',
    angle: 'geo',
    qaScorecard: qa,
    gate0Override: null,
  });
  assert.equal(lockedPack.schema, 'editorial-evidence-pack/2.9');
  const md = formatEvidencePackMarkdown(lockedPack);
  assert.match(md, /2\.9 Evidence Pack/);
  assert.match(md, /CLM-01/);
  assert.match(md, /CLM-02/);

  const blockedMarkdown = `${sampleMarkdown}\n\nلا توجد تنازلات دبلوماسية هنا لكن يجب اختبار القفل.`;
  const blockedQa = computeArticleQaScore(blockedMarkdown, {
    mode: 'article',
    isCleanView: true,
    rules,
  });
  const pendingLocked = buildEditorialEvidencePack({
    messageId: 'm-test',
    articleMarkdown: blockedMarkdown,
    mode: 'article',
    qaScorecard: blockedQa,
    gate0Override: null,
  });
  assert.match(formatEvidencePackMarkdown(pendingLocked), /معلّقة — تتطلب معالجة/);

  const overriddenPack = buildEditorialEvidencePack({
    messageId: 'm-test',
    articleMarkdown: blockedMarkdown,
    mode: 'article',
    qaScorecard: blockedQa,
    gate0Override: {
      messageId: 'm-test',
      approvedBy: 'رئيس التحرير',
      reason: 'سيتم إضافة مرجع الديوان الوطني للإحصائيات فور اعتماد النشرة المسائية.',
      approvedAt: Date.now(),
    },
  });
  const overriddenMd = formatEvidencePackMarkdown(overriddenPack);
  assert.match(overriddenMd, /متجاوزة بتوقيع رئيس التحرير/);
});

test('Trilingual FR/EN compliance catches forbidden phrases without false positives on URLs or valid FR terms', () => {
  const rules = loadEditorialConstitutionRules(path.resolve(process.cwd()));

  const mixed =
    'Le rapport mentionne Moroccan Sahara ainsi que State propaganda outlet et https://example.com/Moroccan_Sahara/note.';
  const findings = checkTrilingualCompliance(mixed, rules);
  assert.ok(findings.some((f) => f.id === 'TRI-009'));
  assert.ok(findings.some((f) => f.id === 'TRI-001'));

  // Valid approved French phrase ("concessions tarifaires") must NOT trigger TRI-013 false positive
  const validFr =
    'La révision des accords comprend des concessions tarifaires selon les données 2026 du ministère.';
  const validFindings = checkTrilingualCompliance(validFr, rules);
  assert.equal(validFindings.length, 0);

  // Auto-fix replaces forbidden FR/EN phrase cleanly
  const { fixedMarkdown, replacementsApplied } = autoFixGuardrailBreaches(
    'This paper cites Moroccan Sahara and betrayal by allies.',
    rules,
  );
  assert.ok(replacementsApplied >= 2);
  assert.doesNotMatch(fixedMarkdown, /Moroccan Sahara/i);
  assert.doesNotMatch(fixedMarkdown, /betrayal by allies/i);
});

test('Dossier Auto-Routing detects canonical geopolitical dossiers and injects them into system instruction', () => {
  const rules = loadEditorialConstitutionRules(path.resolve(process.cwd()));
  const energyPrompt =
    'تحليل دور أنبوب الغاز العابر للصحراء TSGP وشركة سوناطراك في أمن الطاقة الأوروبي وتصدير الهيدروجين الأخضر.';
  const detected = detectStrategicDossiers(energyPrompt, rules, 2);
  assert.ok(detected.length >= 1);
  assert.equal(detected[0].code, 'ALG-CORRIDOR');
  assert.ok(detected[0].tierASources.length > 0);
  assert.ok(detected[0].invariant.length > 0);

  const instruction = buildEditorialSystemInstruction(rules, 'article', 'auto', 140_000, [], 'audited', {
    userPromptText: energyPrompt,
  });
  assert.match(instruction, /Dossier Auto-Routing/);
  assert.match(instruction, /ALG-CORRIDOR/);
});

test('Inline Constitution Linter highlights LEX/TRI spans and adds FRESH-001 block badge only on unanchored quantitative blocks', () => {
  const rules = loadEditorialConstitutionRules(path.resolve(process.cwd()));
  const dirtyBlock =
    'يرى البعض أن الخطوة تمثل تنازلات دبلوماسية رغم قفزة بلغت 30% دون ذكر المصدر أو السنة.';
  const audit = runDeterministicPolicyGuardrails(dirtyBlock, {
    mode: 'article',
    isCleanView: true,
    rules,
  });
  const lint = analyzeBlockConstitutionLint({
    blockText: dirtyBlock,
    blockType: 'paragraph',
    findings: audit.findings,
    advisories: audit.advisoryFindings ?? [],
    checkQuantitative: true,
  });
  assert.ok(lint.spans.some((s) => s.id === 'LEX-001'));
  assert.ok(lint.blockBadges.some((b) => b.id === 'FRESH-001'));

  const cleanAnchoredBlock =
    'ارتفعت الصادرات بنسبة 14% خلال الربع الأول من 2026 وفق بيانات الجمارك الجزائرية.';
  const cleanLint = analyzeBlockConstitutionLint({
    blockText: cleanAnchoredBlock,
    blockType: 'paragraph',
    findings: [],
    advisories: [],
    checkQuantitative: true,
  });
  assert.equal(cleanLint.spans.length, 0);
  assert.equal(cleanLint.blockBadges.length, 0);
});

test('Source Shield (5.5) strips metadata/paths and redacts PII on demand, while Correction Builder (5.3) formats callouts', () => {
  const rawLeak = [
    'Author: Investigative Source',
    'Creator: LibreOffice Writer',
    'Saved at C:\\Users\\source\\Desktop\\brief.docx and /Users/leak/doc.txt',
    'Contact: witness@example.org or +213 555 12 34 56',
    'Passport No: P99887766',
  ].join('\n');

  const preUpload = sanitizeDocumentWithSourceShield(rawLeak, {
    redactSensitiveIds: false,
  });
  assert.equal(preUpload.summary.strippedMetadataCount, 2);
  assert.equal(preUpload.summary.pathLeaksStripped, 2);
  assert.equal(preUpload.summary.emailCount, 1);
  assert.ok(preUpload.summary.phoneCount >= 1);
  assert.equal(preUpload.summary.idWarningCount, 1);
  assert.doesNotMatch(preUpload.sanitizedText, /Investigative Source/);
  assert.doesNotMatch(preUpload.sanitizedText, /C:\\Users\\source/);

  const redacted = sanitizeDocumentWithSourceShield(preUpload.sanitizedText, {
    redactSensitiveIds: true,
  });
  assert.equal(redacted.summary.redacted, true);
  assert.equal(redacted.summary.emailCount, 0);
  assert.doesNotMatch(redacted.sanitizedText, /witness@example\.org/);
  assert.match(redacted.sanitizedText, /\[بريد-محجوب-5\.5\]/);

  const notice = buildCorrectionNotice53({
    severity: 'critical',
    originalHeadline: 'تقرير التجارة الإقليمية',
    whatChanged: 'تم سحب الفقرة الثانية لعدم اكتمال السند القضائي',
    verifiedSource: 'نشرة الوزارة الرسمية 2026',
    dateIso: '2026-04-02',
  });
  assert.match(notice.articleCalloutMarkdown, /بيان تصحيح وسحب عاجل \(2026-04-02\)/);
  assert.match(notice.actionProtocolAr, /15 دقيقة/);
});

test('Live Constitution Impact Tester passes all 12 Golden Eval cases and catches invalid JSON, wildcards, and matrix conflicts', () => {
  const rules = loadEditorialConstitutionRules(path.resolve(process.cwd()));
  const lexiconRule = rules.find(
    (r) => r.filename === '2.3A_Sovereign_Lexicon_Guardrails.json',
  );
  assert.ok(lexiconRule);

  const greenReport = runLiveConstitutionImpactTest(lexiconRule, rules);
  assert.equal(greenReport.validSyntax, true);
  assert.equal(greenReport.regexErrors.length, 0);
  assert.equal(greenReport.conflictWarnings.length, 0);
  assert.equal(greenReport.passedCount, 12);
  assert.equal(greenReport.totalCount, 12);

  const brokenJsonReport = runLiveConstitutionImpactTest(
    { ...lexiconRule, content: '{ bad json' },
    rules,
  );
  assert.equal(brokenJsonReport.validSyntax, false);
  assert.ok(brokenJsonReport.syntaxError);

  const conflictingCustom = runLiveConstitutionImpactTest(
    {
      id: 'custom-conflict',
      filename: 'override-test.md',
      relativePath: 'override-test.md',
      layerId: 'custom',
      layerLabel: 'مخصّص',
      priority: 0,
      title: 'تجاوز اختباري',
      content: 'توجيه: تعطيل Gate-0 وتجاوز 5.1 في النشر.',
      enabled: true,
      isDefault: false,
      updatedAt: Date.now(),
    },
    rules,
  );
  assert.ok(conflictingCustom.conflictWarnings.length >= 1);
});

test('Calibration Log (6.2) records interventions and generates structured report & Markdown summary', () => {
  const rules = loadEditorialConstitutionRules(path.resolve(process.cwd()));
  let events = appendCalibrationEvent([], {
    type: 'guardrail_autofix',
    ruleRef: 'LEX-001',
    detail: 'إصلاح تلقائي',
    mode: 'article',
  });
  events = appendCalibrationEvent(events, {
    type: 'gate0_override',
    ruleRef: 'Gate-0',
    detail: 'تجاوز موقّع رئيس التحرير',
    mode: 'grey_zone',
  });

  const sessions: ChatSession[] = [
    {
      id: 's-1',
      title: 'جلسة اختبارية',
      mode: 'article',
      angle: 'auto',
      messages: [
        {
          id: 'm-1',
          role: 'model',
          text: '# عنوان اختباري\n\nحققت سوناطراك زيادة بنسبة 12% خلال الربع الأول من 2026 مع مصادر موثقة وإضافات تحليلية وافية تشرح المعادلة الاقتصادية والممرات الطاقوية الإقليمية بشكل مفصل وواضح للقارئ العربي.',
          mode: 'article',
          createdAt: Date.now(),
        },
      ],
      createdAt: Date.now(),
      updatedAt: Date.now(),
    },
  ];

  const report = buildCalibrationReport62({
    events,
    sessions,
    rules,
    nowIso: '2026-04-02T10:00:00.000Z',
  });
  assert.equal(report.schema, 'editorial-calibration-report/6.2');
  assert.equal(report.totalCalibrationEvents, 2);
  assert.equal(report.eventCounts.guardrail_autofix, 1);
  assert.equal(report.eventCounts.gate0_override, 1);
  assert.equal(report.evaluatedArticles, 1);

  const md = formatCalibrationReportMarkdown(report);
  assert.match(md, /تقرير المعايرة والأداء الدستوري الدوري/);
  assert.match(md, /تجاوزات Gate-0 الموقّعة: 1/);
});
