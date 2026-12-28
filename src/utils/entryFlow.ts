export type EntryStage = 'idle' | 'writing' | 'workspace';

export interface EntryFlowState {
  stage: EntryStage;
  researchOverlayVisible: boolean;
  dismissedOverlayWhileRunning: boolean;
  overlaySessionId: string | null;
}

export function createInitialEntryFlowState(
  hasActiveMessages: boolean,
): EntryFlowState {
  return {
    stage: hasActiveMessages ? 'workspace' : 'idle',
    researchOverlayVisible: false,
    dismissedOverlayWhileRunning: false,
    overlaySessionId: null,
  };
}

/** Reveal bottom composer tools once the user focuses/clicks the entry input. */
export function engageEntryComposer(state: EntryFlowState): EntryFlowState {
  if (state.stage !== 'idle') return state;
  return {
    ...state,
    stage: 'writing',
  };
}

/** Transition to full workspace underneath and show the red research overlay. */
export function startEntryResearch(
  state: EntryFlowState,
  sessionId: string,
  showOverlay = true,
): EntryFlowState {
  return {
    ...state,
    stage: 'workspace',
    researchOverlayVisible: showOverlay,
    dismissedOverlayWhileRunning: false,
    overlaySessionId: showOverlay ? sessionId : null,
  };
}

/** Dismiss the red overlay without aborting the active background job. */
export function dismissResearchOverlay(
  state: EntryFlowState,
  isJobStillRunning: boolean,
): EntryFlowState {
  if (!state.researchOverlayVisible) return state;
  return {
    ...state,
    stage: 'workspace',
    researchOverlayVisible: false,
    dismissedOverlayWhileRunning: isJobStillRunning,
  };
}

/** Automatically close the red overlay when the job completes or errors. */
export function finishResearchJob(state: EntryFlowState): {
  nextState: EntryFlowState;
  wasDismissedEarly: boolean;
} {
  const wasDismissedEarly = state.dismissedOverlayWhileRunning;
  return {
    nextState: {
      ...state,
      researchOverlayVisible: false,
      dismissedOverlayWhileRunning: false,
      overlaySessionId: null,
    },
    wasDismissedEarly,
  };
}

/** Ensure full workspace opens immediately (e.g. selecting an existing session). */
export function revealWorkspace(state: EntryFlowState): EntryFlowState {
  if (state.stage === 'workspace') return state;
  return {
    ...state,
    stage: 'workspace',
  };
}

/** Return to the calm, distraction-free entry view on a brand-new empty session. */
export function resetToEntryStage(): EntryFlowState {
  return {
    stage: 'idle',
    researchOverlayVisible: false,
    dismissedOverlayWhileRunning: false,
    overlaySessionId: null,
  };
}
