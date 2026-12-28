import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildCompletionAlert,
  deriveSessionInteractionLock,
  formatElapsedSeconds,
  getOperationLabelAr,
  type ActiveSessionJob,
} from './sessionJob';

const sampleJob: ActiveSessionJob = {
  sessionId: 'session-a',
  sessionTitle: 'أزمة الطاقة في المتوسط',
  kind: 'generate',
  operationLabelAr: getOperationLabelAr('generate'),
  startedAt: 1000,
};

test('getOperationLabelAr returns clear Arabic labels for all job kinds', () => {
  assert.equal(getOperationLabelAr('generate'), 'تحليل وإنتاج المادة التحريرية');
  assert.equal(getOperationLabelAr('regenerate'), 'إعادة التحليل والصياغة');
  assert.equal(getOperationLabelAr('convert'), 'تحويل الصيغة وإعادة البناء');
  assert.equal(getOperationLabelAr('surgical'), 'تنفيذ الإجراء التحريري السريع');
  assert.equal(getOperationLabelAr('partial_rewrite'), 'إعادة صياغة الفقرة المحددة');
});

test('deriveSessionInteractionLock unlocks everything when no job is running', () => {
  const lock = deriveSessionInteractionLock(null, 'session-a');
  assert.equal(lock.hasGlobalActiveJob, false);
  assert.equal(lock.isCurrentSessionBusy, false);
  assert.equal(lock.isBlockedByOtherSession, false);
  assert.equal(lock.canDispatchNewJob, true);
  assert.equal(lock.canEditCurrentSession, true);
});

test('deriveSessionInteractionLock locks current session interaction when it is being analyzed', () => {
  const lock = deriveSessionInteractionLock(sampleJob, 'session-a');
  assert.equal(lock.hasGlobalActiveJob, true);
  assert.equal(lock.isCurrentSessionBusy, true);
  assert.equal(lock.isBlockedByOtherSession, false);
  assert.equal(lock.canDispatchNewJob, false);
  assert.equal(lock.canEditCurrentSession, false);
  assert.equal(lock.activeJobTitle, 'أزمة الطاقة في المتوسط');
});

test('deriveSessionInteractionLock allows browsing other sessions while blocking concurrent dispatch', () => {
  const lockOther = deriveSessionInteractionLock(sampleJob, 'session-b');
  assert.equal(lockOther.hasGlobalActiveJob, true);
  assert.equal(lockOther.isCurrentSessionBusy, false);
  assert.equal(lockOther.isBlockedByOtherSession, true);
  assert.equal(lockOther.canDispatchNewJob, false);
  assert.equal(lockOther.canEditCurrentSession, true);

  const lockNewSession = deriveSessionInteractionLock(sampleJob, null);
  assert.equal(lockNewSession.hasGlobalActiveJob, true);
  assert.equal(lockNewSession.isCurrentSessionBusy, false);
  assert.equal(lockNewSession.isBlockedByOtherSession, true);
  assert.equal(lockNewSession.canDispatchNewJob, false);
});

test('formatElapsedSeconds formats mm:ss cleanly', () => {
  assert.equal(formatElapsedSeconds(0), '00:00');
  assert.equal(formatElapsedSeconds(7), '00:07');
  assert.equal(formatElapsedSeconds(75), '01:15');
  assert.equal(formatElapsedSeconds(-5), '00:00');
});

test('buildCompletionAlert constructs completion and error alerts cleanly', () => {
  const okAlert = buildCompletionAlert({
    job: sampleJob,
    status: 'completed',
    completedAt: 5000,
  });
  assert.equal(okAlert.status, 'completed');
  assert.equal(okAlert.sessionId, 'session-a');
  assert.match(okAlert.message, /اكتمل التحليل وظهرت النتيجة/);
  assert.match(okAlert.message, /أزمة الطاقة في المتوسط/);

  const errAlert = buildCompletionAlert({
    job: sampleJob,
    status: 'error',
    errorMessage: 'انقطع الاتصال بالخادم',
    completedAt: 6000,
  });
  assert.equal(errAlert.status, 'error');
  assert.equal(errAlert.message, 'انقطع الاتصال بالخادم');
});
