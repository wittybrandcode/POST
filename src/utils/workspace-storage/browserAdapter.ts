import {
  WORKSPACE_BACKUP_SCHEMA,
  loadSessionsFromIdb,
  saveSessionsToIdb,
} from '../indexedDbStorage';
import {
  loadActiveSessionId,
  loadCalibrationLog,
  loadEnginePreferences,
  loadGate0Overrides,
  loadHiddenAuditMap,
  loadStoredSessions,
  saveStoredSessions,
} from '../storage';
import {
  loadCustomComplianceProfiles,
  saveCustomComplianceProfiles,
} from '../complianceProfilesStorage';
import { loadReviewComments, saveReviewComments } from '../reviewComments';
import { createSignedBackupEnvelope } from '../backupIntegrity';
import type {
  UnifiedWorkspacePayload,
  WorkspaceLoadResult,
  WorkspaceSaveResult,
  WorkspaceStorageAdapter,
  WorkspaceStorageStatus,
  WorkspaceTargetResult,
} from './types';
import { DEFAULT_WORKSPACE_FILENAME } from './types';
import { buildDailyBackupFilename } from './autoBackupPolicy';

function triggerJsonDownload(filename: string, content: string): boolean {
  if (typeof document === 'undefined' || typeof URL === 'undefined') return false;
  try {
    const blob = new Blob([content], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = filename;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    return true;
  } catch {
    return false;
  }
}

export function createBrowserStorageAdapter(): WorkspaceStorageAdapter {
  let lastSavedAt: number | null = null;
  let lastChecksumSha256: string | null = null;
  let lastSizeBytes: number | null = null;
  let labelAr = 'المتصفح (IndexedDB)';
  let lastErrorAr: string | null = null;

  const isSupported = (): boolean => typeof window !== 'undefined';

  const getStatus = (): WorkspaceStorageStatus => ({
    kind: 'browser',
    labelAr,
    fileName: null,
    filePath: null,
    lastSavedAt,
    lastChecksumSha256,
    lastModifiedAt: lastSavedAt,
    lastSizeBytes,
    permissionState: 'not_applicable',
    supported: isSupported(),
    saving: false,
    dirty: false,
    conflict: null,
    errorAr: lastErrorAr,
  });

  return {
    kind: 'browser',
    isSupported,
    getStatus,
    async selectTarget(): Promise<WorkspaceTargetResult> {
      return { ok: true, fileName: null, filePath: null, isNewFile: false };
    },
    async loadWorkspace(): Promise<WorkspaceLoadResult> {
      const idb = await loadSessionsFromIdb();
      const sessions = idb.supported && idb.sessions ? idb.sessions : loadStoredSessions();
      labelAr = idb.supported ? 'المتصفح (IndexedDB)' : 'المتصفح (localStorage)';
      const payload: UnifiedWorkspacePayload = {
        schema: WORKSPACE_BACKUP_SCHEMA,
        exportedAt: new Date().toISOString(),
        activeSessionId: loadActiveSessionId(),
        sessions,
        customRules: [],
        disabledRuleIds: [],
        editedRules: {},
        calibrationEvents: loadCalibrationLog(),
        gate0Overrides: loadGate0Overrides(),
        hiddenAuditByMsg: loadHiddenAuditMap(),
        enginePrefs: loadEnginePreferences(),
        customComplianceProfiles: loadCustomComplianceProfiles(),
        reviewComments: loadReviewComments(),
      };
      return { ok: true, payload };
    },
    async saveWorkspace(payload: UnifiedWorkspacePayload): Promise<WorkspaceSaveResult> {
      const localRes = saveStoredSessions(payload.sessions);
      const idbRes = await saveSessionsToIdb(payload.sessions);
      if (Array.isArray(payload.customComplianceProfiles)) {
        saveCustomComplianceProfiles(payload.customComplianceProfiles);
      }
      if (Array.isArray(payload.reviewComments)) {
        saveReviewComments(payload.reviewComments);
      }

      if (idbRes.ok) {
        labelAr = 'المتصفح (IndexedDB)';
        lastErrorAr = null;
      } else if (localRes.quotaExceeded) {
        lastErrorAr =
          'مساحة التخزين المحلية ممتلئة؛ يُنصح بالتبديل إلى ملف محلي أو تصدير نسخة احتياطية.';
        return { ok: false, errorAr: lastErrorAr };
      } else {
        labelAr = 'المتصفح (localStorage)';
        lastErrorAr = null;
      }

      const now = Date.now();
      lastSavedAt = now;
      return { ok: true, savedAt: now, modifiedAt: now };
    },
    async exportSnapshotBackup(payload: UnifiedWorkspacePayload): Promise<WorkspaceSaveResult> {
      const envelope = await createSignedBackupEnvelope<UnifiedWorkspacePayload>(payload);
      const jsonText = JSON.stringify(envelope, null, 2);
      const filename = buildDailyBackupFilename(DEFAULT_WORKSPACE_FILENAME);
      const ok = triggerJsonDownload(filename, jsonText);
      if (!ok) {
        return { ok: false, errorAr: 'تعذر إنشاء ملف النسخة الاحتياطية في هذا المتصفح.' };
      }
      lastChecksumSha256 = envelope.checksumSha256;
      lastSizeBytes = new TextEncoder().encode(jsonText).byteLength;
      return {
        ok: true,
        savedAt: Date.now(),
        checksumSha256: envelope.checksumSha256,
        sizeBytes: lastSizeBytes,
      };
    },
  };
}
