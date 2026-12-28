import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { loadEditorialConstitutionRules } from '../../server/constitutionLoader';
import { runDeterministicPolicyGuardrails } from './policyGuardrails';
import { buildRepairBatchPlan } from './repairPlanner';

test('runDeterministicPolicyGuardrails populates matchedText for FRESH-001 (§ 5.2) without raw markdown stars', () => {
  const rules = loadEditorialConstitutionRules(path.resolve(process.cwd()));
  const text = [
    '# عنوان تحليلي للممرات التجارية',
    '',
    '**المسار المرجح:** ارتفع حجم التبادل التجاري بنسبة 18% خلال الفترة الماضية دون ذكر المصدر.',
  ].join('\n');

  const audit = runDeterministicPolicyGuardrails(text, {
    mode: 'article',
    isCleanView: true,
    rules,
  });

  const fresh = audit.findings.find((f) => f.id === 'FRESH-001');
  assert.ok(fresh, 'Expected FRESH-001 finding');
  assert.ok(fresh.matchedText && fresh.matchedText.includes('18%'));
  assert.ok(fresh.replacement && fresh.replacement.includes('Tier-A'));
  assert.equal(fresh.message.includes('**'), false);
});

test('buildRepairBatchPlan combines instant swaps and deduplicates overlapping findings on the same segment bottom-to-top', () => {
  const rules = loadEditorialConstitutionRules(path.resolve(process.cwd()));
  const text = [
    '# ملف الممرات والطاقة 2026',
    '',
    'شهدت الخطوة تنازلات دبلوماسية رغم تأكيدات أفادت مصادر مطلعة.',
    '',
    'وسجلت حصة السوق ارتفاعاً بنسبة 22% مع توسع المناطق الحرة في الموانئ.',
  ].join('\n');

  const plan = buildRepairBatchPlan(text, {
    mode: 'article',
    isCleanView: true,
    rules,
    scope: 'all',
  });

  assert.ok(plan.deterministicSwapsCount >= 2);
  assert.doesNotMatch(plan.afterDeterministicMarkdown, /تنازلات دبلوماسية/);
  assert.doesNotMatch(plan.afterDeterministicMarkdown, /أفادت مصادر مطلعة/);

  // The second paragraph has FRESH-001 (22%) plus advisory terms (حصة السوق / المناطق الحرة) merged into one segment task
  assert.ok(plan.segmentTasks.length >= 1);
  const lastParaTask = plan.segmentTasks.find((t) =>
    t.segment.raw.includes('22%'),
  );
  assert.ok(lastParaTask);
  assert.ok(lastParaTask.refs.includes('5.2 §6'));
  assert.ok(lastParaTask.guidanceContext.includes('22%') || lastParaTask.guidanceContext.includes('5.2'));

  // Verify descending start order (bottom-to-top) when multiple segments exist
  for (let i = 1; i < plan.segmentTasks.length; i += 1) {
    assert.ok(
      plan.segmentTasks[i - 1].segment.start > plan.segmentTasks[i].segment.start,
    );
  }
});

test('buildRepairBatchPlan respects advisories_only scope without running deterministic lexicon swaps', () => {
  const rules = loadEditorialConstitutionRules(path.resolve(process.cwd()));
  const text = [
    '# ملف التجارة والممرات',
    '',
    'شهدت الخطوة تنازلات دبلوماسية مع توسع حصة السوق والمناطق الحرة.',
  ].join('\n');

  const plan = buildRepairBatchPlan(text, {
    mode: 'article',
    isCleanView: true,
    rules,
    scope: 'advisories_only',
  });

  assert.equal(plan.deterministicSwapsCount, 0);
  assert.equal(plan.guardrailTasksCount, 0);
  assert.ok(plan.advisoryTasksCount >= 1);
  assert.equal(plan.segmentTasks.length, 1);
  assert.equal(plan.segmentTasks[0].sourceType, 'advisory');
});
