import assert from 'node:assert/strict';
import test from 'node:test';
import {
  canTransitionStage,
  getAllowedNextStages,
  recordWorkflowTransition,
  verifyAuditTrailIntegrity,
} from './editorialWorkflow.ts';

test('RBAC workflow enforces strict sequential role permissions', () => {
  assert.equal(canTransitionStage('draft', 'fact_check', 'editor'), true);
  assert.equal(canTransitionStage('draft', 'published', 'editor'), false);
  assert.equal(canTransitionStage('fact_check', 'chief_review', 'fact_checker'), true);
  assert.equal(canTransitionStage('chief_review', 'approved', 'fact_checker'), false);
  assert.equal(canTransitionStage('chief_review', 'approved', 'chief_editor'), true);
  assert.equal(canTransitionStage('approved', 'published', 'publisher'), true);
  assert.deepEqual(getAllowedNextStages('approved', 'publisher'), ['published']);
});

test('audit trail hash chain verifies cleanly and detects retroactive tampering', async () => {
  let chain = await recordWorkflowTransition({
    chain: [],
    actorId: 'u1',
    actorName: 'أحمد',
    actorRole: 'editor',
    fromStage: 'draft',
    toStage: 'fact_check',
    articleText: 'نص أولي موثّق.',
    note: 'إرسال للتدقيق',
    timestamp: '2026-12-22T01:00:00.000Z',
  });
  chain = await recordWorkflowTransition({
    chain,
    actorId: 'u2',
    actorName: 'سارة',
    actorRole: 'fact_checker',
    fromStage: 'fact_check',
    toStage: 'chief_review',
    articleText: 'نص أولي موثّق.',
    note: 'الأرقام متطابقة',
    timestamp: '2026-12-22T01:10:00.000Z',
  });

  const validCheck = await verifyAuditTrailIntegrity(chain);
  assert.equal(validCheck.valid, true);

  const tampered = [{ ...chain[0], note: 'تعديل خفي' }, chain[1]];
  const badCheck = await verifyAuditTrailIntegrity(tampered);
  assert.equal(badCheck.valid, false);
  assert.equal(badCheck.brokenAtIndex, 0);
});
