import { APP_SEMVER } from '../constants/version';
import { getTauriInvoke, type TauriInvokeFn } from './workspace-storage/tauriBridgeRuntime';

export type UpdateStatus =
  | 'idle'
  | 'checking'
  | 'up_to_date'
  | 'unconfigured'
  | 'available'
  | 'downloading'
  | 'installing'
  | 'restarting'
  | 'error';

export interface UpdateInfo {
  version: string;
  currentVersion: string;
  date: string | null;
  body: string | null;
}

export interface UpdateProgressEvent {
  phase: 'downloading' | 'installing' | 'restarting';
  downloadedBytes: number;
  totalBytes: number | null;
}

export type UpdateCheckDto =
  | {
      status: 'unconfigured';
      currentVersion: string;
      update: null;
    }
  | {
      status: 'up_to_date';
      currentVersion: string;
      update: null;
    }
  | {
      status: 'available';
      currentVersion: string;
      update: UpdateInfo;
    };

export interface AppUpdaterState {
  isSupported: boolean;
  status: UpdateStatus;
  currentVersion: string;
  availableUpdate: UpdateInfo | null;
  downloadedBytes: number;
  totalBytes: number | null;
  progressPercent: number | null;
  lastCheckedAt: number | null;
  errorMessageAr: string | null;
  promptOpen: boolean;
  bannerDismissedVersion: string | null;
}

export interface TauriUpdaterBridge {
  checkForUpdate(): Promise<UpdateCheckDto>;
  downloadAndInstall(
    onProgress?: (event: UpdateProgressEvent) => void,
  ): Promise<void>;
}

interface TauriCallbackWindow extends Window {
  __TAURI_INTERNALS__?: {
    invoke?: TauriInvokeFn;
    transformCallback?: (
      callback: (payload: unknown) => void,
      once?: boolean,
    ) => number;
    unregisterCallback?: (id: number) => void;
  };
}

const MAX_RELEASE_NOTES_LEN = 2500;

interface ParsedSemver {
  major: number;
  minor: number;
  patch: number;
  prerelease: string[];
}

function parseSemver(raw: string): ParsedSemver | null {
  const clean = raw.trim().replace(/^v/i, '');
  const match = clean.match(/^(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?(?:\+[0-9A-Za-z.-]+)?$/);
  if (!match) return null;
  return {
    major: Number(match[1]),
    minor: Number(match[2]),
    patch: Number(match[3]),
    prerelease: match[4] ? match[4].split('.').filter(Boolean) : [],
  };
}

/**
 * Compares two SemVer strings (`1.2.3`, `v1.2.3-beta.1`).
 * Returns `1` if `a > b`, `-1` if `a < b`, or `0` if equal/unparseable.
 */
export function compareSemver(a: string, b: string): -1 | 0 | 1 {
  const pa = parseSemver(a);
  const pb = parseSemver(b);
  if (!pa || !pb) return 0;

  if (pa.major !== pb.major) return pa.major > pb.major ? 1 : -1;
  if (pa.minor !== pb.minor) return pa.minor > pb.minor ? 1 : -1;
  if (pa.patch !== pb.patch) return pa.patch > pb.patch ? 1 : -1;

  const aPre = pa.prerelease;
  const bPre = pb.prerelease;
  if (aPre.length === 0 && bPre.length === 0) return 0;
  if (aPre.length === 0) return 1;
  if (bPre.length === 0) return -1;

  const len = Math.max(aPre.length, bPre.length);
  for (let i = 0; i < len; i++) {
    const ai = aPre[i];
    const bi = bPre[i];
    if (ai === undefined) return -1;
    if (bi === undefined) return 1;
    if (ai === bi) continue;

    const aNum = /^\d+$/.test(ai);
    const bNum = /^\d+$/.test(bi);
    if (aNum && bNum) {
      return Number(ai) > Number(bi) ? 1 : -1;
    }
    if (aNum !== bNum) {
      return aNum ? -1 : 1;
    }
    return ai > bi ? 1 : -1;
  }
  return 0;
}

export function computeDownloadPercent(
  downloadedBytes: number,
  totalBytes: number | null | undefined,
): number | null {
  if (
    typeof totalBytes !== 'number' ||
    !Number.isFinite(totalBytes) ||
    totalBytes <= 0
  ) {
    return null;
  }
  if (!Number.isFinite(downloadedBytes) || downloadedBytes <= 0) return 0;
  return Math.max(0, Math.min(100, Math.round((downloadedBytes / totalBytes) * 100)));
}

export function formatBytesCompact(bytes: number | null | undefined): string | null {
  if (typeof bytes !== 'number' || !Number.isFinite(bytes) || bytes < 0) {
    return null;
  }
  if (bytes < 1024) return `${Math.round(bytes)} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function isLikelyNetworkOfflineError(rawMessage: string): boolean {
  const lower = rawMessage.toLowerCase();
  return (
    lower.includes('network') ||
    lower.includes('offline') ||
    lower.includes('timeout') ||
    lower.includes('timed out') ||
    lower.includes('dns') ||
    lower.includes('failed to fetch') ||
    lower.includes('connection refused') ||
    lower.includes('connection reset') ||
    lower.includes('unreachable') ||
    lower.includes('error sending request') ||
    lower.includes('enotfound') ||
    lower.includes('econn')
  );
}

/**
 * Strips HTML tags and unsafe control chars from release notes fetched from `latest.json`.
 */
export function sanitizeReleaseNotes(raw: string | null | undefined): string {
  if (!raw || typeof raw !== 'string') return '';
  const withoutTags = raw.replace(/<[^>]*>/g, '');
  // Strip control characters except tab, LF, CR
  let cleaned = '';
  for (let i = 0; i < withoutTags.length; i++) {
    const code = withoutTags.charCodeAt(i);
    if (
      code === 9 ||
      code === 10 ||
      code === 13 ||
      (code >= 32 && code !== 127)
    ) {
      cleaned += withoutTags[i];
    }
  }
  const normalized = cleaned.replace(/\r\n/g, '\n').trim();
  if (normalized.length <= MAX_RELEASE_NOTES_LEN) return normalized;
  return `${normalized.slice(0, MAX_RELEASE_NOTES_LEN).trimEnd()}…`;
}

function normalizeUpdateErrorAr(err: unknown): string {
  const raw = err instanceof Error ? err.message : String(err ?? '');
  if (!raw.trim()) return 'تعذر إتمام عملية التحديث حالياً.';
  if (isLikelyNetworkOfflineError(raw)) {
    return 'لا يوجد اتصال بالإنترنت حالياً للتحقق من التحديثات أو تنزيلها.';
  }
  if (/signature|pubkey|verify/i.test(raw)) {
    return 'تم رفض التحديث تلقائياً لأن التوقيع الرقمي غير صالح أو مفقود.';
  }
  return raw.length > 180 ? `${raw.slice(0, 180)}…` : raw;
}

/**
 * Dependency-free runtime bridge connecting to the hardened `post_check_update`
 * and `post_install_update` commands in `src-tauri/src/lib.rs`.
 */
export function createRuntimeTauriUpdaterBridge(
  invokeFn?: TauriInvokeFn | null,
): TauriUpdaterBridge | null {
  const invoke = invokeFn ?? getTauriInvoke();
  if (!invoke) return null;

  return {
    async checkForUpdate(): Promise<UpdateCheckDto> {
      const dto = await invoke<UpdateCheckDto>('post_check_update');
      if (!dto || typeof dto !== 'object') {
        return {
          status: 'up_to_date',
          currentVersion: APP_SEMVER,
          update: null,
        };
      }
      if (dto.status === 'available' && dto.update) {
        return {
          status: 'available',
          currentVersion: dto.currentVersion || APP_SEMVER,
          update: {
            version: dto.update.version,
            currentVersion: dto.update.currentVersion || dto.currentVersion || APP_SEMVER,
            date: dto.update.date ?? null,
            body: dto.update.body ? sanitizeReleaseNotes(dto.update.body) : null,
          },
        };
      }
      return {
        status: dto.status === 'unconfigured' ? 'unconfigured' : 'up_to_date',
        currentVersion: dto.currentVersion || APP_SEMVER,
        update: null,
      };
    },

    async downloadAndInstall(
      onProgress?: (event: UpdateProgressEvent) => void,
    ): Promise<void> {
      let unlistenId: number | null = null;
      let callbackId: number | null = null;
      const win =
        typeof window !== 'undefined' ? (window as TauriCallbackWindow) : null;
      const transformCallback = win?.__TAURI_INTERNALS__?.transformCallback;
      const unregisterCallback = win?.__TAURI_INTERNALS__?.unregisterCallback;

      if (onProgress && typeof transformCallback === 'function') {
        try {
          callbackId = transformCallback((rawEvent: unknown) => {
            const evt = rawEvent as { payload?: Partial<UpdateProgressEvent> };
            const payload = evt?.payload ?? (rawEvent as Partial<UpdateProgressEvent>);
            if (!payload || !payload.phase) return;
            onProgress({
              phase: payload.phase,
              downloadedBytes:
                typeof payload.downloadedBytes === 'number'
                  ? payload.downloadedBytes
                  : 0,
              totalBytes:
                typeof payload.totalBytes === 'number'
                  ? payload.totalBytes
                  : null,
            });
          });
          unlistenId = await invoke<number>('plugin:event|listen', {
            event: 'post-update-progress',
            target: { kind: 'Any' },
            handler: callbackId,
          });
        } catch {
          // Proceed cleanly without progress ticks if event listener plugin is restricted
          callbackId = null;
          unlistenId = null;
        }
      }

      try {
        await invoke('post_install_update');
      } finally {
        if (unlistenId !== null) {
          try {
            await invoke('plugin:event|unlisten', {
              event: 'post-update-progress',
              eventId: unlistenId,
            });
          } catch {
            // Ignore cleanup errors on restart
          }
        }
        if (callbackId !== null && typeof unregisterCallback === 'function') {
          try {
            unregisterCallback(callbackId);
          } catch {
            // Ignore cleanup errors on restart
          }
        }
      }
    },
  };
}

export interface AppUpdaterControllerOptions {
  bridge: TauriUpdaterBridge | null;
  currentVersion?: string;
  onBeforeRestart?: () => Promise<void> | void;
  now?: () => number;
}

export interface AppUpdaterController {
  getState(): AppUpdaterState;
  subscribe(listener: (state: AppUpdaterState) => void): () => void;
  checkForUpdates(options?: { silent?: boolean }): Promise<UpdateStatus>;
  installUpdate(): Promise<{ ok: boolean; errorAr?: string }>;
  openPrompt(): void;
  closePrompt(): void;
  dismissBanner(): void;
}

export function createAppUpdaterController(
  options: AppUpdaterControllerOptions,
): AppUpdaterController {
  const {
    bridge,
    currentVersion = APP_SEMVER,
    onBeforeRestart,
    now = () => Date.now(),
  } = options;

  let state: AppUpdaterState = {
    isSupported: Boolean(bridge),
    status: 'idle',
    currentVersion,
    availableUpdate: null,
    downloadedBytes: 0,
    totalBytes: null,
    progressPercent: null,
    lastCheckedAt: null,
    errorMessageAr: null,
    promptOpen: false,
    bannerDismissedVersion: null,
  };

  let inFlightCheck: Promise<UpdateStatus> | null = null;
  let installing = false;
  const listeners = new Set<(next: AppUpdaterState) => void>();

  const emit = (patch: Partial<AppUpdaterState>) => {
    state = { ...state, ...patch };
    for (const listener of listeners) {
      listener(state);
    }
  };

  const checkForUpdates = async (opts?: { silent?: boolean }): Promise<UpdateStatus> => {
    if (!bridge || installing) {
      return state.status;
    }
    if (inFlightCheck) return inFlightCheck;

    const silent = Boolean(opts?.silent);
    if (!silent) {
      emit({ status: 'checking', errorMessageAr: null });
    }

    inFlightCheck = (async () => {
      try {
        const res = await bridge.checkForUpdate();
        const checkedAt = now();

        if (res.status === 'unconfigured') {
          emit({
            status: 'unconfigured',
            currentVersion: res.currentVersion || state.currentVersion,
            availableUpdate: null,
            lastCheckedAt: checkedAt,
            errorMessageAr: null,
          });
          return 'unconfigured' as UpdateStatus;
        }

        if (
          res.status === 'available' &&
          res.update &&
          compareSemver(res.update.version, res.currentVersion || state.currentVersion) > 0
        ) {
          emit({
            status: 'available',
            currentVersion: res.currentVersion || state.currentVersion,
            availableUpdate: {
              ...res.update,
              body: res.update.body ? sanitizeReleaseNotes(res.update.body) : null,
            },
            downloadedBytes: 0,
            totalBytes: null,
            progressPercent: null,
            lastCheckedAt: checkedAt,
            errorMessageAr: null,
          });
          return 'available' as UpdateStatus;
        }

        emit({
          status: 'up_to_date',
          currentVersion: res.currentVersion || state.currentVersion,
          availableUpdate: null,
          downloadedBytes: 0,
          totalBytes: null,
          progressPercent: null,
          lastCheckedAt: checkedAt,
          errorMessageAr: null,
        });
        return 'up_to_date' as UpdateStatus;
      } catch (err) {
        const raw = err instanceof Error ? err.message : String(err ?? '');
        if (silent && isLikelyNetworkOfflineError(raw)) {
          // Stay completely quiet when offline during background startup checks
          if (state.status === 'checking') {
            emit({ status: 'idle', errorMessageAr: null });
          }
          return state.status;
        }
        const messageAr = normalizeUpdateErrorAr(err);
        emit({
          status: 'error',
          lastCheckedAt: now(),
          errorMessageAr: messageAr,
        });
        return 'error' as UpdateStatus;
      } finally {
        inFlightCheck = null;
      }
    })();

    return inFlightCheck;
  };

  const installUpdate = async (): Promise<{ ok: boolean; errorAr?: string }> => {
    if (!bridge || !state.availableUpdate || installing) {
      return { ok: false, errorAr: 'لا يوجد تحديث جاهز للتثبيت حالياً.' };
    }

    installing = true;
    emit({
      status: 'downloading',
      downloadedBytes: 0,
      totalBytes: null,
      progressPercent: 0,
      errorMessageAr: null,
      promptOpen: true,
    });

    try {
      // Critical safety gate: flush pending workspace/file writes BEFORE installing & restarting
      if (onBeforeRestart) {
        await onBeforeRestart();
      }

      await bridge.downloadAndInstall((evt) => {
        if (evt.phase === 'downloading') {
          emit({
            status: 'downloading',
            downloadedBytes: evt.downloadedBytes,
            totalBytes: evt.totalBytes,
            progressPercent: computeDownloadPercent(
              evt.downloadedBytes,
              evt.totalBytes,
            ),
          });
        } else if (evt.phase === 'installing') {
          emit({
            status: 'installing',
            progressPercent: 100,
          });
        } else if (evt.phase === 'restarting') {
          emit({
            status: 'restarting',
            progressPercent: 100,
          });
        }
      });

      emit({ status: 'restarting', progressPercent: 100 });
      return { ok: true };
    } catch (err) {
      const errorAr = normalizeUpdateErrorAr(err);
      emit({
        status: 'error',
        errorMessageAr: errorAr,
        promptOpen: true,
      });
      return { ok: false, errorAr };
    } finally {
      installing = false;
    }
  };

  return {
    getState: () => state,
    subscribe(listener) {
      listeners.add(listener);
      listener(state);
      return () => {
        listeners.delete(listener);
      };
    },
    checkForUpdates,
    installUpdate,
    openPrompt() {
      if (state.availableUpdate) {
        emit({ promptOpen: true });
      }
    },
    closePrompt() {
      if (
        state.status === 'downloading' ||
        state.status === 'installing' ||
        state.status === 'restarting'
      ) {
        return;
      }
      emit({ promptOpen: false });
    },
    dismissBanner() {
      if (state.availableUpdate) {
        emit({
          bannerDismissedVersion: state.availableUpdate.version,
        });
      }
    },
  };
}
