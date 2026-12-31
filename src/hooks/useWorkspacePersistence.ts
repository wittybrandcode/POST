import React from 'react';
import type {
  CalibrationEvent,
  ChatSession,
  CompatiblePresetOption,
  EditorialRuleFile,
  EnginePreferences,
  Gate0OverrideRecord,
  PublicAiProviderOption,
} from '../types/editorial';
import type { ComplianceProfileDefinition } from '../utils/complianceAuditor';
import {
  loadActiveSessionId,
  loadStoredSessions,
  saveActiveSessionId,
  saveCalibrationLog,
  saveEnginePreferences,
  saveGate0Overrides,
  saveHiddenAuditMap,
  saveStoredSessions,
} from '../utils/storage';
import {
  WORKSPACE_BACKUP_SCHEMA,
  migrateSessionsToIdb,
  saveSessionsToIdb,
} from '../utils/indexedDbStorage';
import {
  saveCustomComplianceProfiles,
} from '../utils/complianceProfilesStorage';
import { registerDesktopCloseGuard } from '../utils/pendingSaveGuard';
import {
  loadReviewComments,
  saveReviewComments,
} from '../utils/reviewComments';
import {
  getWorkspaceStorageManager,
  type UnifiedWorkspacePayload,
  type WorkspaceStorageStatus,
} from '../utils/workspace-storage';
import { subscribeAccessGateRequired } from '../utils/accessGate';
import { resolveApiUrl } from '../utils/apiBase';
import { revealWorkspace, type EntryFlowState } from '../utils/entryFlow';
import type { WorkspaceStorageController } from '../context/sessions/types';

interface UseWorkspacePersistenceArgs {
  sessions: ChatSession[];
  setSessions: React.Dispatch<React.SetStateAction<ChatSession[]>>;
  activeSessionId: string | null;
  setActiveSessionId: React.Dispatch<React.SetStateAction<string | null>>;
  activeSessionIdRef: React.MutableRefObject<string | null>;
  setEntryFlow: React.Dispatch<React.SetStateAction<EntryFlowState>>;
  hiddenAuditByMsg: Record<string, boolean>;
  setHiddenAuditByMsg: React.Dispatch<
    React.SetStateAction<Record<string, boolean>>
  >;
  enginePrefs: EnginePreferences;
  onApplyEnginePrefs: (next: EnginePreferences) => void;
  calibrationEvents: CalibrationEvent[];
  setCalibrationEvents: React.Dispatch<
    React.SetStateAction<CalibrationEvent[]>
  >;
  gate0Overrides: Record<string, Gate0OverrideRecord>;
  setGate0Overrides: React.Dispatch<
    React.SetStateAction<Record<string, Gate0OverrideRecord>>
  >;
  customComplianceProfiles: ComplianceProfileDefinition[];
  setCustomComplianceProfiles: React.Dispatch<
    React.SetStateAction<ComplianceProfileDefinition[]>
  >;
  customRules: EditorialRuleFile[];
  setCustomRules: React.Dispatch<React.SetStateAction<EditorialRuleFile[]>>;
  disabledRuleIds: string[];
  setDisabledRuleIds: React.Dispatch<React.SetStateAction<string[]>>;
  editedRules: Record<string, string>;
  setEditedRules: React.Dispatch<React.SetStateAction<Record<string, string>>>;
  setStorageQuotaWarning: React.Dispatch<React.SetStateAction<string | null>>;
}

export function useWorkspacePersistence({
  sessions,
  setSessions,
  activeSessionId,
  setActiveSessionId,
  activeSessionIdRef,
  setEntryFlow,
  hiddenAuditByMsg,
  setHiddenAuditByMsg,
  enginePrefs,
  onApplyEnginePrefs,
  calibrationEvents,
  setCalibrationEvents,
  gate0Overrides,
  setGate0Overrides,
  customComplianceProfiles,
  setCustomComplianceProfiles,
  customRules,
  setCustomRules,
  disabledRuleIds,
  setDisabledRuleIds,
  editedRules,
  setEditedRules,
  setStorageQuotaWarning,
}: UseWorkspacePersistenceArgs) {
  const storageManagerRef = React.useRef(getWorkspaceStorageManager());
  const storageManager = storageManagerRef.current;

  const [providers, setProviders] = React.useState<PublicAiProviderOption[]>([]);
  const [compatiblePresets, setCompatiblePresets] = React.useState<
    CompatiblePresetOption[]
  >([]);
  const [hasCustomOpenAiBaseUrl, setHasCustomOpenAiBaseUrl] =
    React.useState(false);

  const [accessGatePromptOpen, setAccessGatePromptOpen] = React.useState(false);
  const [accessKeyDraft, setAccessKeyDraft] = React.useState('');
  const [accessKeyActive, setAccessKeyActive] = React.useState(false);
  const [browserEngineLabel, setBrowserEngineLabel] =
    React.useState<string>('IndexedDB');
  const [storageStatus, setStorageStatus] =
    React.useState<WorkspaceStorageStatus>(() => storageManager.getStatus());

  const idbHydratedRef = React.useRef<boolean>(false);
  const sessionsModifiedBeforeHydrationRef = React.useRef<boolean>(false);
  const isInitialSessionsEffectRef = React.useRef<boolean>(true);
  const pendingActiveSessionIdRef = React.useRef<string | null>(
    loadActiveSessionId(),
  );
  const latestSessionsRef = React.useRef<ChatSession[]>(sessions);
  latestSessionsRef.current = sessions;

  const buildUnifiedPayloadRef = React.useRef<() => UnifiedWorkspacePayload>(
    () => ({
      schema: WORKSPACE_BACKUP_SCHEMA,
      exportedAt: new Date().toISOString(),
      activeSessionId: null,
      sessions: [],
      customRules: [],
      disabledRuleIds: [],
      editedRules: {},
      calibrationEvents: [],
      gate0Overrides: {},
      hiddenAuditByMsg: {},
      enginePrefs,
      customComplianceProfiles: [],
      reviewComments: [],
    }),
  );

  buildUnifiedPayloadRef.current = () => ({
    schema: WORKSPACE_BACKUP_SCHEMA,
    exportedAt: new Date().toISOString(),
    activeSessionId,
    sessions,
    customRules,
    disabledRuleIds,
    editedRules,
    calibrationEvents,
    gate0Overrides,
    hiddenAuditByMsg,
    enginePrefs,
    customComplianceProfiles,
    reviewComments: loadReviewComments(),
  });

  React.useEffect(() => {
    return storageManager.subscribe((nextStatus) => {
      setStorageStatus(nextStatus);
    });
  }, [storageManager]);

  const applyLoadedWorkspace = React.useCallback(
    (payload: UnifiedWorkspacePayload) => {
      setSessions(payload.sessions);
      saveStoredSessions(payload.sessions);
      void saveSessionsToIdb(payload.sessions);

      const nextActive =
        payload.activeSessionId &&
        payload.sessions.some((s) => s.id === payload.activeSessionId)
          ? payload.activeSessionId
          : payload.sessions[0]?.id ?? null;
      setActiveSessionId(nextActive);
      saveActiveSessionId(nextActive);
      if (nextActive) {
        const activeMatch = payload.sessions.find((s) => s.id === nextActive);
        if (activeMatch && activeMatch.messages.length > 0) {
          setEntryFlow((prev) => revealWorkspace(prev));
        }
      }

      if (Array.isArray(payload.customRules)) {
        setCustomRules(payload.customRules);
      }
      if (Array.isArray(payload.disabledRuleIds)) {
        setDisabledRuleIds(payload.disabledRuleIds);
      }
      if (payload.editedRules && typeof payload.editedRules === 'object') {
        setEditedRules(payload.editedRules);
      }
      if (Array.isArray(payload.calibrationEvents)) {
        setCalibrationEvents(payload.calibrationEvents);
      }
      if (payload.gate0Overrides && typeof payload.gate0Overrides === 'object') {
        setGate0Overrides(payload.gate0Overrides);
      }
      if (
        payload.hiddenAuditByMsg &&
        typeof payload.hiddenAuditByMsg === 'object'
      ) {
        setHiddenAuditByMsg(payload.hiddenAuditByMsg);
      }
      if (payload.enginePrefs) {
        onApplyEnginePrefs(payload.enginePrefs);
      }
      if (Array.isArray(payload.customComplianceProfiles)) {
        setCustomComplianceProfiles(payload.customComplianceProfiles);
        saveCustomComplianceProfiles(payload.customComplianceProfiles);
      }
      if (Array.isArray(payload.reviewComments)) {
        saveReviewComments(payload.reviewComments);
      }
    },
    [
      onApplyEnginePrefs,
      setActiveSessionId,
      setCalibrationEvents,
      setCustomComplianceProfiles,
      setCustomRules,
      setDisabledRuleIds,
      setEditedRules,
      setEntryFlow,
      setGate0Overrides,
      setHiddenAuditByMsg,
      setSessions,
    ],
  );

  const refreshProviders = React.useCallback(async () => {
    try {
      const res = await fetch(resolveApiUrl('/api/providers'));
      if (!res.ok) return;
      const data = (await res.json()) as {
        providers?: PublicAiProviderOption[];
        compatiblePresets?: CompatiblePresetOption[];
        hasCustomOpenAiBaseUrl?: boolean;
      };
      if (Array.isArray(data.providers)) {
        setProviders(data.providers);
      }
      if (Array.isArray(data.compatiblePresets)) {
        setCompatiblePresets(data.compatiblePresets);
      }
      if (typeof data.hasCustomOpenAiBaseUrl === 'boolean') {
        setHasCustomOpenAiBaseUrl(data.hasCustomOpenAiBaseUrl);
      }
    } catch {
      // Keep existing state if unreachable
    }
  }, []);

  React.useEffect(() => {
    let cancelled = false;
    const fetchHealthGate = async () => {
      try {
        const res = await fetch(resolveApiUrl('/api/health'));
        if (!res.ok) return;
        const data = (await res.json()) as { accessGateEnabled?: boolean };
        if (!cancelled && data.accessGateEnabled) {
          setAccessGatePromptOpen(true);
        }
      } catch {
        // Ignore if health endpoint unavailable
      }
    };
    void fetchHealthGate();
    void refreshProviders();
    const unsubscribeGate = subscribeAccessGateRequired(() => {
      setAccessGatePromptOpen(true);
    });
    return () => {
      cancelled = true;
      unsubscribeGate();
    };
  }, [refreshProviders]);

  React.useEffect(() => {
    let cancelled = false;
    void migrateSessionsToIdb({
      loadLocalSessions: loadStoredSessions,
    }).then(({ source, sessions: hydrated }) => {
      if (cancelled) return;
      idbHydratedRef.current = true;
      setBrowserEngineLabel(
        source === 'local_fallback' ? 'localStorage' : 'IndexedDB',
      );
      if (
        !sessionsModifiedBeforeHydrationRef.current &&
        hydrated.length > 0
      ) {
        setSessions(hydrated);
        const storedActive =
          pendingActiveSessionIdRef.current ?? loadActiveSessionId();
        pendingActiveSessionIdRef.current = null;
        const matchedActive = storedActive
          ? hydrated.find((s) => s.id === storedActive)
          : undefined;
        if (matchedActive) {
          setActiveSessionId(matchedActive.id);
          saveActiveSessionId(matchedActive.id);
          if (matchedActive.messages.length > 0) {
            setEntryFlow((prev) => revealWorkspace(prev));
          }
        } else {
          saveActiveSessionId(activeSessionIdRef.current);
        }
      } else if (
        source === 'idb' &&
        sessionsModifiedBeforeHydrationRef.current
      ) {
        void saveSessionsToIdb(latestSessionsRef.current);
      }
    });
    return () => {
      cancelled = true;
    };
    // Run once on initial mount to hydrate full attachments/sessions from IndexedDB
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  React.useEffect(() => {
    if (isInitialSessionsEffectRef.current) {
      isInitialSessionsEffectRef.current = false;
      return;
    }
    if (!idbHydratedRef.current) {
      sessionsModifiedBeforeHydrationRef.current = true;
    }
    const localRes = saveStoredSessions(sessions);
    void saveSessionsToIdb(sessions).then((idbRes) => {
      if (idbRes.ok) {
        setBrowserEngineLabel('IndexedDB');
        setStorageQuotaWarning(null);
      } else if (localRes.quotaExceeded) {
        setStorageQuotaWarning(
          'مساحة التخزين المحلية ممتلئة؛ قد لا تُحفظ أحدث التعديلات بعد إعادة التحميل. يُنصح بتصدير نسخة احتياطية.',
        );
      } else if (localRes.ok && !localRes.compacted) {
        setStorageQuotaWarning(null);
      }
    });
    if (storageManager.getActiveKind() !== 'browser') {
      storageManager.scheduleAutoSave(buildUnifiedPayloadRef.current());
    }
  }, [sessions, setStorageQuotaWarning, storageManager]);

  // Also trigger debounced local-file auto-save when custom compliance profiles or rules change
  React.useEffect(() => {
    if (!idbHydratedRef.current) return;
    if (storageManager.getActiveKind() !== 'browser') {
      storageManager.scheduleAutoSave(buildUnifiedPayloadRef.current());
    }
  }, [
    customComplianceProfiles,
    customRules,
    disabledRuleIds,
    editedRules,
    storageManager,
  ]);

  // Flush pending local-file write on tab close/unload safety seam (never block WebView2 close on desktop)
  React.useEffect(() => {
    const cleanupDesktop = registerDesktopCloseGuard({
      hasPendingWrites: () => storageManager.getStatus().dirty,
      flushWrites: async () => {
        await storageManager.flushPendingSave();
      },
    });
    const onBeforeUnload = () => {
      if (storageManager.getStatus().dirty) {
        void storageManager.flushPendingSave();
      }
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => {
      window.removeEventListener('beforeunload', onBeforeUnload);
      cleanupDesktop();
    };
  }, [storageManager]);

  React.useEffect(() => {
    const res = saveHiddenAuditMap(hiddenAuditByMsg);
    if (res.quotaExceeded) {
      setStorageQuotaWarning(
        'مساحة التخزين المحلية ممتلئة؛ قد لا يُحفظ وضع عرض بعض المقالات.',
      );
    }
  }, [hiddenAuditByMsg, setStorageQuotaWarning]);

  React.useEffect(() => {
    if (!idbHydratedRef.current && activeSessionId === null) {
      return;
    }
    saveActiveSessionId(activeSessionId);
  }, [activeSessionId]);

  React.useEffect(() => {
    saveEnginePreferences(enginePrefs);
  }, [enginePrefs]);

  React.useEffect(() => {
    saveCalibrationLog(calibrationEvents);
  }, [calibrationEvents]);

  React.useEffect(() => {
    saveGate0Overrides(gate0Overrides);
  }, [gate0Overrides]);

  const workspaceStorage = React.useMemo<WorkspaceStorageController>(
    () => ({
      status: storageStatus,
      isDirectFileSupported: storageManager.isDirectFileSupported(),
      switchToLocalFile: async (mode, migrateCurrent = true) => {
        const res = await storageManager.switchToLocalFile({
          mode,
          migrateCurrent,
          currentPayload: buildUnifiedPayloadRef.current(),
        });
        if (res.ok && res.loadedPayload) {
          applyLoadedWorkspace(res.loadedPayload);
        }
        return {
          ok: res.ok,
          cancelled: res.cancelled,
          errorAr: res.errorAr,
        };
      },
      switchToBrowser: () => storageManager.switchToBrowser(),
      saveNow: () => storageManager.saveNow(buildUnifiedPayloadRef.current()),
      flushPendingSave: () => storageManager.flushPendingSave(),
      requestPermission: () => storageManager.requestFilePermission(),
      resolveConflict: async (choice) => {
        const res = await storageManager.resolveConflict(
          choice,
          buildUnifiedPayloadRef.current(),
        );
        if (res.ok && res.nextPayload && choice !== 'overwrite_disk') {
          applyLoadedWorkspace(res.nextPayload);
        }
        return { ok: res.ok, errorAr: res.errorAr };
      },
      exportSnapshotBackup: () =>
        storageManager.exportSnapshotBackup(buildUnifiedPayloadRef.current()),
      importRawWorkspaceJson: (rawText) =>
        storageManager.importRawWorkspaceJson(rawText),
      applyLoadedWorkspace,
    }),
    [applyLoadedWorkspace, storageManager, storageStatus],
  );

  const storageEngineLabel =
    storageStatus.kind !== 'browser' && storageStatus.fileName
      ? `ملف: ${storageStatus.fileName}`
      : browserEngineLabel;

  return {
    providers,
    compatiblePresets,
    hasCustomOpenAiBaseUrl,
    refreshProviders,
    accessGatePromptOpen,
    setAccessGatePromptOpen,
    accessKeyDraft,
    setAccessKeyDraft,
    accessKeyActive,
    setAccessKeyActive,
    storageEngineLabel,
    workspaceStorage,
  };
}
