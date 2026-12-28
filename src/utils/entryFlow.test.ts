import assert from 'node:assert/strict';
import test from 'node:test';
import {
  createInitialEntryFlowState,
  dismissResearchOverlay,
  engageEntryComposer,
  finishResearchJob,
  resetToEntryStage,
  revealWorkspace,
  startEntryResearch,
} from './entryFlow.ts';

test('entry flow starts in idle when there are no active messages and workspace when messages exist', () => {
  const empty = createInitialEntryFlowState(false);
  assert.equal(empty.stage, 'idle');
  assert.equal(empty.researchOverlayVisible, false);

  const resumed = createInitialEntryFlowState(true);
  assert.equal(resumed.stage, 'workspace');
  assert.equal(resumed.researchOverlayVisible, false);
});

test('focusing the simple entry box transitions idle -> writing without revealing workspace chrome', () => {
  const idle = createInitialEntryFlowState(false);
  const writing = engageEntryComposer(idle);
  assert.equal(writing.stage, 'writing');
  assert.equal(writing.researchOverlayVisible, false);

  // Calling again when already in workspace does not regress
  const ws = createInitialEntryFlowState(true);
  assert.equal(engageEntryComposer(ws).stage, 'workspace');
});

test('clicking start reveals workspace underneath and opens the red research overlay', () => {
  const writing = engageEntryComposer(createInitialEntryFlowState(false));
  const started = startEntryResearch(writing, 'session-1', true);

  assert.equal(started.stage, 'workspace');
  assert.equal(started.researchOverlayVisible, true);
  assert.equal(started.overlaySessionId, 'session-1');
  assert.equal(started.dismissedOverlayWhileRunning, false);
});

test('clicking the red overlay enters workspace immediately while flagging early dismissal for later alert', () => {
  const started = startEntryResearch(
    createInitialEntryFlowState(false),
    'session-1',
    true,
  );
  const enteredEarly = dismissResearchOverlay(started, true);

  assert.equal(enteredEarly.stage, 'workspace');
  assert.equal(enteredEarly.researchOverlayVisible, false);
  assert.equal(enteredEarly.dismissedOverlayWhileRunning, true);

  const finished = finishResearchJob(enteredEarly);
  assert.equal(finished.nextState.researchOverlayVisible, false);
  assert.equal(finished.nextState.overlaySessionId, null);
  assert.equal(finished.wasDismissedEarly, true);
});

test('completing research while overlay is visible auto-dismisses the overlay cleanly', () => {
  const started = startEntryResearch(
    createInitialEntryFlowState(false),
    'session-2',
    true,
  );
  const finished = finishResearchJob(started);

  assert.equal(finished.nextState.stage, 'workspace');
  assert.equal(finished.nextState.researchOverlayVisible, false);
  assert.equal(finished.wasDismissedEarly, false);
});

test('revealWorkspace and resetToEntryStage behave deterministically', () => {
  const idle = createInitialEntryFlowState(false);
  assert.equal(revealWorkspace(idle).stage, 'workspace');

  const started = startEntryResearch(idle, 'session-3', true);
  const reset = resetToEntryStage();
  assert.equal(started.researchOverlayVisible, true);
  assert.equal(reset.stage, 'idle');
  assert.equal(reset.researchOverlayVisible, false);
  assert.equal(reset.overlaySessionId, null);
});
