import React from 'react';
import type {
  AiProviderSelection,
  CalibrationEvent,
  CalibrationEventType,
  ChatSession,
  ComposerIntent,
  EditorialAngle,
  EditorialMode,
  EnginePreferences,
  Gate0OverrideRecord,
} from '../types/editorial';
import { normalizeEditorialSelection } from '../utils/editorialRules';
import {
  DEFAULT_COMPLIANCE_PROFILE_ID,
  type ComplianceProfileDefinition,
  type ComplianceProfileId,
} from '../utils/complianceAuditor';
import {
  COMPLIANCE_PROFILES_UPDATED_EVENT,
  getAllComplianceProfiles,
  loadActiveComplianceProfileId,
  loadCustomComplianceProfiles,
  resolveComplianceProfileById,
  saveActiveComplianceProfileId,
  saveCustomComplianceProfiles,
} from '../utils/complianceProfilesStorage';
import {
  loadActiveSessionId,
  loadCalibrationLog,
  loadEnginePreferences,
  loadGate0Overrides,
  loadHiddenAuditMap,
  loadStoredSessions,
} from '../utils/storage';
import { appendCalibrationEvent } from '../utils/calibrationLog';
import {
  createInitialEntryFlowState,
  type EntryFlowState,
} from '../utils/entryFlow';
import { useArticleSpeech } from '../components/ArticleAudioPlayer';
import { useCloudArchiveSync } from '../hooks/useCloudArchiveSync';
import { useEditorialAttachments } from '../hooks/useEditorialAttachments';
import { useEditorialStream } from '../hooks/useEditorialStream';
import { usePartialEditorialActions } from '../hooks/usePartialEditorialActions';
import { useWorkspaceExports } from '../hooks/useWorkspaceExports';
import { useWorkspacePersistence } from '../hooks/useWorkspacePersistence';
import { useRules } from './RulesContext';
import { useWorkspaceUI } from './WorkspaceUIContext';
import type { SessionsContextValue } from './sessions/types';
import { useSessionActions } from './sessions/useSessionActions';
import { useSessionDerivations } from './sessions/useSessionDerivations';

export type { SessionsContextValue } from './sessions/types';

const SessionsContext = React.createContext<SessionsContextValue | null>(null);

export function SessionsProvider({ children }: { children: React.ReactNode }) {
  const ui = useWorkspaceUI();
  const rules = useRules();

  const [sessions, setSessions] = React.useState<ChatSession[]>(() =>
    loadStoredSessions(),
  );
  const [activeSessionId, setActiveSessionId] = React.useState<string | null>(
    () => {
      const storedId = loadActiveSessionId();
      const loadedSessions = loadStoredSessions();
      if (storedId && loadedSessions.some((s) => s.id === storedId)) {
        return storedId;
      }
      return null;
    },
  );
  const [entryFlow, setEntryFlow] = React.useState<EntryFlowState>(() => {
    const storedId = loadActiveSessionId();
    const loadedSessions = loadStoredSessions();
    const active = storedId
      ? loadedSessions.find((s) => s.id === storedId)
      : undefined;
    return createInitialEntryFlowState(
      Boolean(active && active.messages.length > 0),
    );
  });

  const [enginePrefs, setEnginePrefs] = React.useState<EnginePreferences>(() =>
    loadEnginePreferences(),
  );
  const [composerIntent, setComposerIntent] = React.useState<ComposerIntent>('write');
  const [customComplianceProfiles, setCustomComplianceProfiles] = React.useState<
    ComplianceProfileDefinition[]
  >(() => loadCustomComplianceProfiles());
  const [activeComplianceProfileId, setActiveComplianceProfileIdState] =
    React.useState<ComplianceProfileId>(() =>
      loadActiveComplianceProfileId(loadCustomComplianceProfiles()),
    );

  const allComplianceProfiles = React.useMemo(
    () => getAllComplianceProfiles(customComplianceProfiles),
    [customComplianceProfiles],
  );
  const activeComplianceProfile = React.useMemo(
    () => resolveComplianceProfileById(activeComplianceProfileId, customComplianceProfiles),
    [activeComplianceProfileId, customComplianceProfiles],
  );

  const setActiveComplianceProfileId = React.useCallback(
    (nextId: ComplianceProfileId) => {
      setActiveComplianceProfileIdState(nextId);
      saveActiveComplianceProfileId(nextId);
    },
    [],
  );

  const handleSaveCustomComplianceProfile = React.useCallback(
    (profile: ComplianceProfileDefinition) => {
      setCustomComplianceProfiles((prev) => {
        const exists = prev.some((p) => p.id === profile.id);
        const next = exists
          ? prev.map((p) => (p.id === profile.id ? profile : p))
          : [profile, ...prev];
        saveCustomComplianceProfiles(next);
        return next;
      });
      setActiveComplianceProfileIdState(profile.id);
      saveActiveComplianceProfileId(profile.id);
    },
    [],
  );

  const handleDeleteCustomComplianceProfile = React.useCallback((id: string) => {
    setCustomComplianceProfiles((prev) => {
      const next = prev.filter((p) => p.id !== id);
      saveCustomComplianceProfiles(next);
      return next;
    });
    setActiveComplianceProfileIdState((prev) => {
      if (prev === id) {
        saveActiveComplianceProfileId(DEFAULT_COMPLIANCE_PROFILE_ID);
        return DEFAULT_COMPLIANCE_PROFILE_ID;
      }
      return prev;
    });
  }, []);
  React.useEffect(() => {
    const onProfilesUpdated = () => {
      setCustomComplianceProfiles(loadCustomComplianceProfiles());
    };
    window.addEventListener(COMPLIANCE_PROFILES_UPDATED_EVENT, onProfilesUpdated);
    return () => {
      window.removeEventListener(COMPLIANCE_PROFILES_UPDATED_EVENT, onProfilesUpdated);
    };
  }, []);

  const [mode, setMode] = React.useState<EditorialMode>('article');
  const [angle, setAngle] = React.useState<EditorialAngle>('auto');
  const [customAngle, setCustomAngle] = React.useState<string>('');
  const defaultViewFormat = enginePrefs.defaultArticleFormat;
  const [selectedProvider, setSelectedProvider] =
    React.useState<AiProviderSelection>(() => loadEnginePreferences().provider);
  const [includeImages, setIncludeImages] = React.useState(
    () => loadEnginePreferences().defaultIncludeImages,
  );
  const [enableWebSearch, setEnableWebSearch] = React.useState(
    () => loadEnginePreferences().defaultWebSearch,
  );
  const [input, setInput] = React.useState('');
  const [calibrationEvents, setCalibrationEvents] = React.useState<
    CalibrationEvent[]
  >(() => loadCalibrationLog());
  const [hiddenAuditByMsg, setHiddenAuditByMsg] = React.useState<
    Record<string, boolean>
  >(() => loadHiddenAuditMap());
  const [gate0Overrides, setGate0Overrides] = React.useState<
    Record<string, Gate0OverrideRecord>
  >(() => loadGate0Overrides());

  const activeSessionIdRef = React.useRef<string | null>(activeSessionId);
  React.useEffect(() => {
    activeSessionIdRef.current = activeSessionId;
  }, [activeSessionId]);

  const recordCalibrationEvent = React.useCallback(
    (event: {
      type: CalibrationEventType;
      ruleRef?: string;
      detail: string;
      mode?: EditorialMode;
    }) => {
      setCalibrationEvents((prev) => appendCalibrationEvent(prev, event));
    },
    [],
  );

  const {
    attachments,
    setAttachments,
    handleAddAttachments,
    handleRemoveAttachment,
    handleUpdateAttachment,
    handleRedactAttachment,
  } = useEditorialAttachments({
    mode,
    onLogCalibration: recordCalibrationEvent,
  });

  const articleSpeech = useArticleSpeech();
  const prevAudioSessionIdRef = React.useRef<string | null>(activeSessionId);
  React.useEffect(() => {
    if (prevAudioSessionIdRef.current !== activeSessionId) {
      prevAudioSessionIdRef.current = activeSessionId;
      articleSpeech.close();
    }
  }, [activeSessionId, articleSpeech.close]);

  const handleSaveEnginePreferences = React.useCallback(
    (next: EnginePreferences) => {
      setEnginePrefs(next);
      setSelectedProvider(next.provider);
      setEnableWebSearch(next.defaultWebSearch);
      setIncludeImages(next.defaultIncludeImages);
    },
    [],
  );

  const persistence = useWorkspacePersistence({
    sessions,
    setSessions,
    activeSessionId,
    setActiveSessionId,
    activeSessionIdRef,
    setEntryFlow,
    hiddenAuditByMsg,
    setHiddenAuditByMsg,
    enginePrefs,
    onApplyEnginePrefs: handleSaveEnginePreferences,
    calibrationEvents,
    setCalibrationEvents,
    gate0Overrides,
    setGate0Overrides,
    customComplianceProfiles,
    setCustomComplianceProfiles,
    customRules: rules.customRules,
    setCustomRules: rules.setCustomRules,
    disabledRuleIds: rules.disabledRuleIds,
    setDisabledRuleIds: rules.setDisabledRuleIds,
    editedRules: rules.editedRules,
    setEditedRules: rules.setEditedRules,
    setStorageQuotaWarning: ui.setStorageQuotaWarning,
  });

  const activeProviderOption = React.useMemo(() => {
    if (selectedProvider === 'auto') {
      return (
        persistence.providers.find((p) => p.isDefault) ??
        persistence.providers[0] ??
        null
      );
    }
    return (
      persistence.providers.find((p) => p.id === selectedProvider) ?? null
    );
  }, [persistence.providers, selectedProvider]);

  const activeModelOverride = React.useMemo(() => {
    const targetId =
      selectedProvider === 'auto'
        ? activeProviderOption?.id
        : selectedProvider;
    if (!targetId) return undefined;
    return enginePrefs.modelOverrides[targetId];
  }, [activeProviderOption?.id, enginePrefs.modelOverrides, selectedProvider]);

  const activeSession = React.useMemo(
    () => sessions.find((s) => s.id === activeSessionId) ?? null,
    [sessions, activeSessionId],
  );

  React.useEffect(() => {
    if (activeSession) {
      const normalized = normalizeEditorialSelection(
        activeSession.mode,
        activeSession.articleFormat,
        activeSession.angle,
        activeSession.customAngle,
      );
      setMode(normalized.mode);
      setAngle(normalized.angle);
      setCustomAngle(normalized.customAngle);
    }
  }, [activeSession?.id]);

  const stream = useEditorialStream({
    activeSession,
    activeSessionId,
    activeSessionIdRef,
    setActiveSessionId,
    setSessions,
    setEntryFlow,
    setInput,
    setAttachments,
    setHiddenAuditByMsg,
    mode,
    angle,
    customAngle,
    selectedProvider,
    activeModelOverride,
    enginePrefs,
    includeImages,
    enableWebSearch,
    disabledRuleIds: rules.disabledRuleIds,
    editedRules: rules.editedRules,
    customRules: rules.customRules,
  });

  const partial = usePartialEditorialActions({
    activeSession,
    activeSessionId,
    setSessions,
    activeJob: stream.activeJob,
    setActiveJob: stream.setActiveJob,
    activeJobRef: stream.activeJobRef,
    abortControllerRef: stream.abortControllerRef,
    finalizeJob: stream.finalizeJob,
    mode,
    angle,
    customAngle,
    defaultViewFormat,
    hiddenAuditByMsg,
    selectedProvider,
    activeModelOverride,
    enginePrefs,
    enableWebSearch,
    disabledRuleIds: rules.disabledRuleIds,
    editedRules: rules.editedRules,
    customRules: rules.customRules,
    effectiveRules: rules.effectiveRules,
    recordCalibrationEvent,
  });

  const cloudSync = useCloudArchiveSync({
    sessions,
    setSessions,
    isStreaming: stream.isCurrentSessionStreaming,
  });

  const handleCloudSyncAll = React.useCallback(() => {
    void Promise.all([cloudSync.syncNow(), rules.syncRulesNow()]);
  }, [cloudSync.syncNow, rules.syncRulesNow]);

  const actions = useSessionActions({
    activeSessionId,
    activeSessionIdRef,
    setActiveSessionId,
    setSessions,
    setEntryFlow,
    setInput,
    setAttachments,
    setHiddenAuditByMsg,
    setGate0Overrides,
    gate0Overrides,
    composerIntent,
    setComposerIntent,
    activeComplianceProfile,
    customComplianceProfiles,
    mode,
    angle,
    customAngle,
    input,
    attachments,
    setMode,
    setAngle,
    setIncludeImages,
    setEnableWebSearch,
    effectiveRules: rules.effectiveRules,
    recordCalibrationEvent,
    stream,
    partial,
    cloudSync,
    ui,
  });

  const derivations = useSessionDerivations({
    activeSession,
    isCurrentSessionStreaming: stream.isCurrentSessionStreaming,
    providers: persistence.providers,
    selectedProvider,
    enginePrefs,
    defaultViewFormat,
    hiddenAuditByMsg,
    gate0Overrides,
    effectiveRules: rules.effectiveRules,
    articleSpeech,
    handleSelectArticleViewMode: actions.handleSelectArticleViewMode,
    onRegenerate: () => void stream.handleRegenerate(),
    onConvertArticleMode: stream.handleConvertArticleMode,
  });

  React.useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'f') {
        if (activeSession && activeSession.messages.length > 0) {
          e.preventDefault();
          ui.setArticleSearchOpen(true);
          requestAnimationFrame(() => {
            ui.articleSearchInputRef.current?.focus();
            ui.articleSearchInputRef.current?.select();
          });
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeSession, ui.articleSearchInputRef, ui.setArticleSearchOpen]);

  const hasSessionMessages = Boolean(
    activeSession && activeSession.messages.length > 0,
  );
  const isEntryChromeHidden =
    entryFlow.stage !== 'workspace' &&
    !hasSessionMessages &&
    !stream.activeJob;
  const isEntryIdle =
    entryFlow.stage === 'idle' && !hasSessionMessages && !stream.activeJob;

  const exports = useWorkspaceExports({
    activeSessionId,
    activeSessionIdRef,
    sessions,
    setSessions,
    setActiveSessionId,
    customRules: rules.customRules,
    setCustomRules: rules.setCustomRules,
    disabledRuleIds: rules.disabledRuleIds,
    setDisabledRuleIds: rules.setDisabledRuleIds,
    editedRules: rules.editedRules,
    setEditedRules: rules.setEditedRules,
    effectiveRules: rules.effectiveRules,
    calibrationEvents,
    setCalibrationEvents,
    gate0Overrides,
    setGate0Overrides,
    hiddenAuditByMsg,
    setHiddenAuditByMsg,
    enginePrefs,
    handleSaveEnginePreferences,
    handleAddCustomRules: rules.handleAddCustomRules,
    dockedArticleActions: derivations.dockedArticleActions,
    hasActiveJob: () => Boolean(stream.activeJobRef.current),
  });

  const value: SessionsContextValue = {
    sessions,
    activeSessionId,
    activeSession,
    entryFlow,
    setEntryFlow,
    enginePrefs,
    handleSaveEnginePreferences,
    providers: persistence.providers,
    compatiblePresets: persistence.compatiblePresets,
    hasCustomOpenAiBaseUrl: persistence.hasCustomOpenAiBaseUrl,
    refreshProviders: persistence.refreshProviders,
    storageEngineLabel: persistence.storageEngineLabel,
    workspaceStorage: persistence.workspaceStorage,
    accessGatePromptOpen: persistence.accessGatePromptOpen,
    setAccessGatePromptOpen: persistence.setAccessGatePromptOpen,
    accessKeyDraft: persistence.accessKeyDraft,
    setAccessKeyDraft: persistence.setAccessKeyDraft,
    accessKeyActive: persistence.accessKeyActive,
    setAccessKeyActive: persistence.setAccessKeyActive,
    mode,
    angle,
    customAngle,
    defaultViewFormat,
    selectedProvider,
    setSelectedProvider,
    includeImages,
    toggleIncludeImages: actions.toggleIncludeImages,
    enableWebSearch,
    toggleEnableWebSearch: actions.toggleEnableWebSearch,
    input,
    setInput,
    handleModeChange: actions.handleModeChange,
    setAngle,
    setCustomAngle,
    composerIntent,
    setComposerIntent,
    activeComplianceProfileId,
    activeComplianceProfile,
    customComplianceProfiles,
    allComplianceProfiles,
    setActiveComplianceProfileId,
    handleSaveCustomComplianceProfile,
    handleDeleteCustomComplianceProfile,
    runAiDeepAuditFromReport: actions.runAiDeepAuditFromReport,
    submitPrompt: actions.submitPrompt,
    onEntryFocus: actions.onEntryFocus,
    dismissOverlay: actions.dismissOverlay,
    calibrationEvents,
    recordCalibrationEvent,
    attachments,
    sessionAttachments: derivations.sessionAttachments,
    handleAddAttachments,
    handleRemoveAttachment,
    handleUpdateAttachment,
    handleRedactAttachment,
    hiddenAuditByMsg,
    gate0Overrides,
    handleSignGate0Override: actions.handleSignGate0Override,
    handleClearGate0Override: actions.handleClearGate0Override,
    activeEngineSummary: derivations.activeEngineSummary,
    headerModelTag: derivations.headerModelTag,
    latestCompletedModelMsg: derivations.latestCompletedModelMsg,
    latestQaSnapshot: derivations.latestQaSnapshot,
    dockedArticleActions: derivations.dockedArticleActions,
    hasSessionMessages,
    isEntryChromeHidden,
    isEntryIdle,
    handleGoHome: actions.handleGoHome,
    handleNewSession: actions.handleNewSession,
    handleSelectSession: actions.handleSelectSession,
    handleDeleteSession: actions.handleDeleteSession,
    handleSelectArticleViewMode: actions.handleSelectArticleViewMode,
    handleOpenDocLink: actions.handleOpenDocLink,
    stream,
    partial,
    exports,
    articleSpeech,
    cloudSync,
    handleCloudSyncAll,
  };

  return (
    <SessionsContext.Provider value={value}>
      {children}
    </SessionsContext.Provider>
  );
}

export function useSessions(): SessionsContextValue {
  const ctx = React.useContext(SessionsContext);
  if (!ctx) {
    throw new Error('useSessions must be used within SessionsProvider');
  }
  return ctx;
}
