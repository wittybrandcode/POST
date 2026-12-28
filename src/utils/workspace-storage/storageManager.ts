import { createBrowserStorageAdapter } from './browserAdapter';
import { mergeUnifiedWorkspaces } from './conflictResolver';
import {
  createTauriFileAdapter,
  isTauriRuntime,
  type TauriFsBridge,
} from './tauriFileAdapter';
import { createRuntimeTauriFsBridge } from './tauriBridgeRuntime';
import {
  createWebFileAdapter,
  isFileSystemAccessSupported,
  parseWorkspaceFileText,
} from './webFileAdapter';
import {
  WORKSPACE_STORAGE_META_KEY,
  WORKSPACE_STORAGE_MODE_KEY,
  WORKSPACE_STORAGE_UPDATED_EVENT,
  type PersistedStorageMeta,
  type UnifiedWorkspacePayload,
  type WorkspaceConflictState,
  type WorkspaceLoadResult,
  type WorkspaceSaveResult,
  type WorkspaceStorageAdapter,
  type WorkspaceStorageKind,
  type WorkspaceStorageStatus,
} from './types';

export const DEFAULT_AUTO_SAVE_DEBOUNCE_MS = 800;

function readPersistedMeta(): PersistedStorageMeta {
  if (typeof window === 'undefined') {
    return {
      kind: 'browser',
      fileName: null,
      filePath: null,
      lastSavedAt: null,
      lastChecksumSha256: null,
      lastModifiedAt: null,
      lastSizeBytes: null,
    };
  }
  try {
    const rawMeta = window.localStorage.getItem(WORKSPACE_STORAGE_META_KEY);
    if (rawMeta) {
      const parsed = JSON.parse(rawMeta) as Partial<PersistedStorageMeta>;
      const validKind: WorkspaceStorageKind =
        parsed.kind === 'web_file' || parsed.kind === 'tauri_file'
          ? parsed.kind
          : 'browser';
      return {
        kind: validKind,
        fileName: typeof parsed.fileName === 'string' ? parsed.fileName : null,
        filePath: typeof parsed.filePath === 'string' ? parsed.filePath : null,
        lastSavedAt: typeof parsed.lastSavedAt === 'number' ? parsed.lastSavedAt : null,
        lastChecksumSha256:
          typeof parsed.lastChecksumSha256 === 'string' ? parsed.lastChecksumSha256 : null,
        lastModifiedAt:
          typeof parsed.lastModifiedAt === 'number' ? parsed.lastModifiedAt : null,
        lastSizeBytes: typeof parsed.lastSizeBytes === 'number' ? parsed.lastSizeBytes : null,
      };
    }
    const mode = window.localStorage.getItem(WORKSPACE_STORAGE_MODE_KEY);
    return {
      kind: mode === 'web_file' || mode === 'tauri_file' ? mode : 'browser',
      fileName: null,
      filePath: null,
      lastSavedAt: null,
      lastChecksumSha256: null,
      lastModifiedAt: null,
      lastSizeBytes: null,
    };
  } catch {
    return {
      kind: 'browser',
      fileName: null,
      filePath: null,
      lastSavedAt: null,
      lastChecksumSha256: null,
      lastModifiedAt: null,
      lastSizeBytes: null,
    };
  }
}

function writePersistedMeta(meta: PersistedStorageMeta): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(WORKSPACE_STORAGE_MODE_KEY, meta.kind);
    window.localStorage.setItem(WORKSPACE_STORAGE_META_KEY, JSON.stringify(meta));
  } catch {
    // Ignore storage restrictions
  }
}

export interface WorkspaceStorageManagerOptions {
  debounceMs?: number;
  tauriBridge?: TauriFsBridge;
  browserAdapter?: WorkspaceStorageAdapter;
  webFileAdapter?: WorkspaceStorageAdapter;
  tauriFileAdapter?: WorkspaceStorageAdapter;
}

export function createWorkspaceStorageManager(
  options?: WorkspaceStorageManagerOptions,
) {
  const debounceMs = options?.debounceMs ?? DEFAULT_AUTO_SAVE_DEBOUNCE_MS;
  const persisted = readPersistedMeta();

  const browserAdapter = options?.browserAdapter ?? createBrowserStorageAdapter();
  const webFileAdapter =
    options?.webFileAdapter ??
    createWebFileAdapter({
      fileName: persisted.kind === 'web_file' ? persisted.fileName : null,
      lastSavedAt: persisted.kind === 'web_file' ? persisted.lastSavedAt : null,
      lastChecksumSha256:
        persisted.kind === 'web_file' ? persisted.lastChecksumSha256 : null,
      lastModifiedAt:
        persisted.kind === 'web_file' ? persisted.lastModifiedAt : null,
      lastSizeBytes: persisted.kind === 'web_file' ? persisted.lastSizeBytes : null,
    });
  const resolvedTauriBridge =
    options?.tauriBridge ??
    (isTauriRuntime() ? createRuntimeTauriFsBridge() ?? undefined : undefined);

  const tauriFileAdapter =
    options?.tauriFileAdapter ??
    createTauriFileAdapter({
      bridge: resolvedTauriBridge,
      initialPath: persisted.kind === 'tauri_file' ? persisted.filePath : null,
      lastSavedAt: persisted.kind === 'tauri_file' ? persisted.lastSavedAt : null,
      lastChecksumSha256:
        persisted.kind === 'tauri_file' ? persisted.lastChecksumSha256 : null,
      lastModifiedAt:
        persisted.kind === 'tauri_file' ? persisted.lastModifiedAt : null,
      lastSizeBytes: persisted.kind === 'tauri_file' ? persisted.lastSizeBytes : null,
    });

  let activeKind: WorkspaceStorageKind = persisted.kind;
  let saving = false;
  let dirty = false;
  let conflict: WorkspaceConflictState | null = null;
  let errorAr: string | null = null;
  let pendingTimer: ReturnType<typeof setTimeout> | null = null;
  let pendingPayload: UnifiedWorkspacePayload | null = null;
  let activeSavePromise: Promise<WorkspaceSaveResult> | null = null;

  const listeners = new Set<(status: WorkspaceStorageStatus) => void>();

  const getAdapter = (kind: WorkspaceStorageKind = activeKind): WorkspaceStorageAdapter => {
    if (kind === 'tauri_file') return tauriFileAdapter;
    if (kind === 'web_file') return webFileAdapter;
    return browserAdapter;
  };

  const getPreferredLocalKind = (): WorkspaceStorageKind =>
    options?.tauriBridge || isTauriRuntime() ? 'tauri_file' : 'web_file';

  const getStatus = (): WorkspaceStorageStatus => {
    const base = getAdapter().getStatus();
    return {
      ...base,
      kind: activeKind,
      saving,
      dirty,
      conflict: conflict ?? base.conflict,
      errorAr: errorAr ?? base.errorAr,
    };
  };

  const persistCurrentMeta = () => {
    const st = getAdapter().getStatus();
    writePersistedMeta({
      kind: activeKind,
      fileName: st.fileName,
      filePath: st.filePath,
      lastSavedAt: st.lastSavedAt,
      lastChecksumSha256: st.lastChecksumSha256,
      lastModifiedAt: st.lastModifiedAt,
      lastSizeBytes: st.lastSizeBytes,
    });
  };

  const emit = () => {
    const st = getStatus();
    for (const listener of listeners) {
      listener(st);
    }
    if (typeof window !== 'undefined') {
      window.dispatchEvent(
        new CustomEvent(WORKSPACE_STORAGE_UPDATED_EVENT, { detail: st }),
      );
    }
  };

  const subscribe = (listener: (status: WorkspaceStorageStatus) => void): (() => void) => {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  };

  const executeSave = async (
    payload: UnifiedWorkspacePayload,
    saveOptions?: { force?: boolean; createBackup?: boolean },
  ): Promise<WorkspaceSaveResult> => {
    saving = true;
    errorAr = null;
    emit();

    const adapter = getAdapter();
    try {
      const res = await adapter.saveWorkspace(payload, saveOptions);
      if (res.ok) {
        dirty = false;
        conflict = null;
        errorAr = null;
        persistCurrentMeta();
      } else if (res.conflict) {
        conflict = res.conflict;
        dirty = true;
      } else {
        errorAr = res.errorAr ?? 'تعذر حفظ مساحة العمل.';
      }
      return res;
    } finally {
      saving = false;
      emit();
    }
  };

  const saveNow = async (
    payload: UnifiedWorkspacePayload,
    saveOptions?: { force?: boolean; createBackup?: boolean },
  ): Promise<WorkspaceSaveResult> => {
    if (pendingTimer) {
      clearTimeout(pendingTimer);
      pendingTimer = null;
    }
    pendingPayload = null;
    const p = executeSave(payload, saveOptions);
    activeSavePromise = p;
    try {
      return await p;
    } finally {
      if (activeSavePromise === p) activeSavePromise = null;
    }
  };

  const scheduleAutoSave = (payload: UnifiedWorkspacePayload): void => {
    if (activeKind === 'browser') return;
    pendingPayload = payload;
    dirty = true;
    emit();
    if (pendingTimer) {
      clearTimeout(pendingTimer);
    }
    pendingTimer = setTimeout(() => {
      pendingTimer = null;
      const toWrite = pendingPayload;
      pendingPayload = null;
      if (toWrite) {
        void saveNow(toWrite);
      }
    }, debounceMs);
  };

  /**
   * Flushes any pending debounced save immediately (used before closing or
   * applying an app update in Phase 4).
   */
  const flushPendingSave = async (): Promise<WorkspaceSaveResult | null> => {
    if (pendingTimer) {
      clearTimeout(pendingTimer);
      pendingTimer = null;
    }
    const toWrite = pendingPayload;
    pendingPayload = null;
    if (toWrite) {
      return saveNow(toWrite);
    }
    if (activeSavePromise) {
      return activeSavePromise;
    }
    return null;
  };

  const switchToLocalFile = async (opts: {
    mode: 'create' | 'open';
    currentPayload: UnifiedWorkspacePayload;
    migrateCurrent?: boolean;
  }): Promise<{
    ok: boolean;
    cancelled?: boolean;
    loadedPayload?: UnifiedWorkspacePayload;
    errorAr?: string;
  }> => {
    const targetKind = getPreferredLocalKind();
    const adapter = getAdapter(targetKind);
    if (!adapter.isSupported()) {
      const msg =
        'متصفحك الحالي لا يدعم الحفظ المباشر في ملف على الجهاز. استخدم Chrome/Edge أو التصدير اليدوي بصيغة JSON.';
      errorAr = msg;
      emit();
      return { ok: false, errorAr: msg };
    }

    const picked = await adapter.selectTarget({ mode: opts.mode });
    if (!picked.ok) {
      if (!picked.cancelled) {
        errorAr = picked.errorAr ?? 'تعذر اختيار الملف.';
        emit();
      }
      return {
        ok: false,
        cancelled: picked.cancelled,
        errorAr: picked.errorAr,
      };
    }

    activeKind = targetKind;
    conflict = null;
    errorAr = null;

    if (opts.mode === 'open') {
      const loaded = await adapter.loadWorkspace();
      if (!loaded.ok || !loaded.payload) {
        errorAr = loaded.errorAr ?? 'تعذر تحميل محتوى الملف.';
        emit();
        return { ok: false, errorAr };
      }
      persistCurrentMeta();
      emit();
      return { ok: true, loadedPayload: loaded.payload };
    }

    if (opts.migrateCurrent !== false) {
      const saved = await saveNow(opts.currentPayload, { force: true });
      if (!saved.ok) {
        return { ok: false, errorAr: saved.errorAr };
      }
    } else {
      persistCurrentMeta();
      emit();
    }
    return { ok: true };
  };

  const switchToBrowser = async (): Promise<void> => {
    if (pendingTimer) {
      clearTimeout(pendingTimer);
      pendingTimer = null;
    }
    pendingPayload = null;
    const prevAdapter = getAdapter();
    if (activeKind !== 'browser' && prevAdapter.detach) {
      await prevAdapter.detach();
    }
    activeKind = 'browser';
    dirty = false;
    conflict = null;
    errorAr = null;
    persistCurrentMeta();
    emit();
  };

  const loadFromFile = async (): Promise<WorkspaceLoadResult> => {
    const adapter = getAdapter();
    if (activeKind === 'browser') {
      return adapter.loadWorkspace();
    }
    const res = await adapter.loadWorkspace();
    if (res.ok) {
      conflict = null;
      errorAr = null;
      persistCurrentMeta();
    } else {
      errorAr = res.errorAr ?? null;
    }
    emit();
    return res;
  };

  const requestFilePermission = async (): Promise<boolean> => {
    const adapter = getAdapter();
    if (!adapter.requestPermission) return true;
    const ok = await adapter.requestPermission();
    if (ok) errorAr = null;
    emit();
    return ok;
  };

  const resolveConflict = async (
    choice: 'merge' | 'use_disk' | 'overwrite_disk',
    currentPayload: UnifiedWorkspacePayload,
  ): Promise<{
    ok: boolean;
    nextPayload?: UnifiedWorkspacePayload;
    errorAr?: string;
  }> => {
    const adapter = getAdapter();
    if (choice === 'overwrite_disk') {
      // Create a snapshot backup first before forcing overwrite
      await adapter.exportSnapshotBackup(currentPayload).catch(() => null);
      const saved = await saveNow(currentPayload, { force: true });
      return { ok: saved.ok, nextPayload: currentPayload, errorAr: saved.errorAr };
    }

    const disk = await adapter.loadWorkspace();
    if (!disk.ok || !disk.payload) {
      errorAr = disk.errorAr ?? 'تعذر قراءة نسخة القرص لحل التعارض.';
      emit();
      return { ok: false, errorAr };
    }

    if (choice === 'use_disk') {
      conflict = null;
      dirty = false;
      errorAr = null;
      persistCurrentMeta();
      emit();
      return { ok: true, nextPayload: disk.payload };
    }

    const merged = mergeUnifiedWorkspaces(currentPayload, disk.payload);
    const saved = await saveNow(merged, { force: true });
    return { ok: saved.ok, nextPayload: merged, errorAr: saved.errorAr };
  };

  const exportSnapshotBackup = async (
    payload: UnifiedWorkspacePayload,
  ): Promise<WorkspaceSaveResult> => {
    const res = await getAdapter().exportSnapshotBackup(payload);
    if (!res.ok) {
      errorAr = res.errorAr ?? 'تعذر إنشاء نسخة احتياطية.';
      emit();
    }
    return res;
  };

  const importRawWorkspaceJson = async (
    rawText: string,
  ): Promise<{ ok: true; payload: UnifiedWorkspacePayload } | { ok: false; errorAr: string }> => {
    const parsed = await parseWorkspaceFileText(rawText);
    if (!parsed.ok) {
      return {
        ok: false,
        errorAr: 'errorAr' in parsed ? parsed.errorAr : 'الملف غير صالح.',
      };
    }
    return { ok: true, payload: parsed.payload };
  };

  return {
    getStatus,
    getActiveKind: () => activeKind,
    isDirectFileSupported: () => Boolean(options?.tauriBridge) || isTauriRuntime() || isFileSystemAccessSupported(),
    subscribe,
    saveNow,
    scheduleAutoSave,
    flushPendingSave,
    switchToLocalFile,
    switchToBrowser,
    loadFromFile,
    requestFilePermission,
    resolveConflict,
    exportSnapshotBackup,
    importRawWorkspaceJson,
  };
}

export type WorkspaceStorageManager = ReturnType<typeof createWorkspaceStorageManager>;

let singletonManager: WorkspaceStorageManager | null = null;

export function getWorkspaceStorageManager(): WorkspaceStorageManager {
  if (!singletonManager) {
    singletonManager = createWorkspaceStorageManager();
  }
  return singletonManager;
}
