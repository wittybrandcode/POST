import assert from 'node:assert/strict';
import test from 'node:test';
import type { CalibrationEvent, EditorialRuleFile } from '../types/editorial';
import { suggestRulesFromCalibrationLog } from './calibrationLog.ts';
import { runDeterministicPolicyGuardrails } from './policyGuardrails.ts';

test('4.3 suggests custom 2.3A rule when >= 3 similar calibration events occur without duplicating existing guards', () => {
  const events: CalibrationEvent[] = [
    {
      id: 'c1',
      type: 'inline_lint_fix',
      ruleRef: 'ADV-CUSTOM',
      detail: 'تصويب مباشر للعبارة «قفزة غير مسبوقة» إلى «ارتفاع ملحوظ»',
      createdAt: 1000,
    },
    {
      id: 'c2',
      type: 'inline_lint_fix',
      ruleRef: 'ADV-CUSTOM',
      detail: 'تصويب مباشر للعبارة «قفزة غير مسبوقة»',
      createdAt: 2000,
    },
    {
      id: 'c3',
      type: 'partial_rewrite',
      ruleRef: 'apply_guidance',
      detail: 'العبارة: «قفزة غير مسبوقة» — استبدل بتقدير إحصائي',
      createdAt: 3000,
    },
    // Already exists in FALLBACK_LEXICON_GUARDS (LEX-001 -> انفراجة بعد ضغوط) -> must NOT suggest duplicate!
    {
      id: 'd1',
      type: 'inline_lint_fix',
      ruleRef: 'LEX-001',
      detail: 'تصويب مباشر للعبارة «انفراجة بعد ضغوط»',
      createdAt: 4000,
    },
    {
      id: 'd2',
      type: 'inline_lint_fix',
      ruleRef: 'LEX-001',
      detail: 'تصويب مباشر للعبارة «انفراجة بعد ضغوط»',
      createdAt: 5000,
    },
    {
      id: 'd3',
      type: 'inline_lint_fix',
      ruleRef: 'LEX-001',
      detail: 'تصويب مباشر للعبارة «انفراجة بعد ضغوط»',
      createdAt: 6000,
    },
    // Only 2 occurrences -> must NOT suggest yet
    {
      id: 's1',
      type: 'inline_lint_fix',
      ruleRef: '2.3A',
      detail: 'تصويب مباشر للعبارة «انهيار وشيك»',
      createdAt: 7000,
    },
    {
      id: 's2',
      type: 'inline_lint_fix',
      ruleRef: '2.3A',
      detail: 'تصويب مباشر للعبارة «انهيار وشيك»',
      createdAt: 8000,
    },
  ];

  const existingRules: EditorialRuleFile[] = [];
  const suggestions = suggestRulesFromCalibrationLog({
    events,
    existingRules,
    minOccurrences: 3,
  });

  assert.equal(suggestions.length, 1);
  assert.equal(suggestions[0].phrase, 'قفزة غير مسبوقة');
  assert.equal(suggestions[0].count, 3);

  // Approving the rule adds it to rules -> suggestion vanishes and deterministic guard enforces it
  const updatedRules: EditorialRuleFile[] = [suggestions[0].ruleDraft];
  const afterApproval = suggestRulesFromCalibrationLog({
    events,
    existingRules: updatedRules,
    minOccurrences: 3,
  });
  assert.equal(afterApproval.length, 0);

  const audit = runDeterministicPolicyGuardrails(
    'سجلت الصادرات قفزة غير مسبوقة خلال الربع الأول من عام 2026 وفق بيان الجمارك.',
    { mode: 'article', rules: updatedRules },
  );
  assert.ok(
    audit.findings.some((f) => f.matchedText === 'قفزة غير مسبوقة'),
    'Approved custom calibration rule should immediately enforce deterministically',
  );
});
