import {
  APP_LATEST_RELEASE_API,
  APP_RELEASES_URL,
  APP_SEMVER,
  getAppBuildNumber,
} from '../constants/version';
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

export type UpdateSource = 'signed_tauri' | 'github_release';

export interface UpdateInfo {
  version: string;
  currentVersion: string;
  date: string | null;
  body: string | null;
  source?: UpdateSource;
  releaseUrl?: string | null;
  downloadUrl?: string | null;
  assetName?: string | null;
  assetSizeBytes?: number | null;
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
  canAutoInstall: boolean;
  status: UpdateStatus;
  currentVersion: string;
  buildNumber: number;
  availableUpdate: UpdateInfo | null;
  latestRelease: UpdateInfo | null;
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

const ALLOWED_RELEASE_HOSTS = new Set([
  'github.com',
  'www.github.com',
  'objects.githubusercontent.com',
  'release-assets.githubusercontent.com',
  'github-releases.githubusercontent.com',
]);

/**
 * Allows only HTTPS URLs pointing to official GitHub release hosts.
 */
export function isSafeReleaseUrl(raw: string | null | undefined): boolean {
  if (!raw || typeof raw !== 'string') return false;
  try {
    const parsed = new URL(raw.trim());
    if (parsed.protocol !== 'https:') return false;
    return ALLOWED_RELEASE_HOSTS.has(parsed.hostname.toLowerCase());
  } catch {
    return false;
  }
}

function parseReleaseTag(raw: string): { base: string; build: number } {
  const clean = raw.trim().replace(/^v/i, '');
  const buildMatch = clean.match(/^(\d+\.\d+\.\d+)-build\.(\d+)$/i);
  if (buildMatch) {
    return {
      base: buildMatch[1],
      build: Number.parseInt(buildMatch[2], 10),
    };
  }
  return { base: clean, build: 0 };
}

/**
 * Compares a GitHub release tag (including `v1.0.0-build.12`) against local version
 * and optional build number (`VITE_APP_BUILD_NUMBER`).
 */
export function compareReleaseTag(
  remoteTag: string,
  localVersion: string,
  localBuildNumber = 0,
): -1 | 0 | 1 {
  const remote = parseReleaseTag(remoteTag);
  const local = parseReleaseTag(localVersion);
  const baseCmp = compareSemver(remote.base, local.base);
  if (baseCmp !== 0) return baseCmp;

  const effectiveLocalBuild = localBuildNumber > 0 ? localBuildNumber : local.build;
  if (remote.build > 0 && effectiveLocalBuild > 0) {
    if (remote.build === effectiveLocalBuild) return 0;
    return remote.build > effectiveLocalBuild ? 1 : -1;
  }
  return 0;
}

interface GitHubReleaseAssetDto {
  name?: unknown;
  size?: unknown;
  browser_download_url?: unknown;
}

interface GitHubReleaseDto {
  tag_name?: unknown;
  body?: unknown;
  published_at?: unknown;
  html_url?: unknown;
  draft?: unknown;
  assets?: unknown;
}

/**
 * Queries the public GitHub Releases API for the latest Windows `.exe` release.
 * Never sends credentials or user data; validates all external URLs strictly.
 */
export async function fetchLatestGitHubRelease(
  currentVersion: string,
  fetchImpl: typeof fetch = fetch,
): Promise<UpdateInfo | null> {
  const res = await fetchImpl(APP_LATEST_RELEASE_API, {
    method: 'GET',
    headers: { Accept: 'application/vnd.github+json' },
  });
  if (res.status === 404) {
    return null;
  }
  if (!res.ok) {
    throw new Error(`GitHub Releases API (${res.status})`);
  }

  const data = (await res.json()) as GitHubReleaseDto;
  if (data.draft === true || typeof data.tag_name !== 'string' || !data.tag_name.trim()) {
    return null;
  }

  const version = data.tag_name.trim().replace(/^v/i, '');
  const releaseUrl =
    typeof data.html_url === 'string' && isSafeReleaseUrl(data.html_url)
      ? data.html_url.trim()
      : APP_RELEASES_URL;

  const assets = Array.isArray(data.assets)
    ? (data.assets as GitHubReleaseAssetDto[])
    : [];
  const exeAsset =
    assets.find(
      (a) =>
        typeof a?.name === 'string' &&
        /setup\.exe$/i.test(a.name) &&
        typeof a.browser_download_url === 'string' &&
        isSafeReleaseUrl(a.browser_download_url),
    ) ??
    assets.find(
      (a) =>
        typeof a?.name === 'string' &&
        /\.exe$/i.test(a.name) &&
        typeof a.browser_download_url === 'string' &&
        isSafeReleaseUrl(a.browser_download_url),
    ) ??
    null;

  return {
    version,
    currentVersion,
    date: typeof data.published_at === 'string' ? data.published_at : null,
    body: typeof data.body === 'string' ? sanitizeReleaseNotes(data.body) : null,
    source: 'github_release',
    releaseUrl,
    downloadUrl:
      exeAsset && typeof exeAsset.browser_download_url === 'string'
        ? exeAsset.browser_download_url.trim()
        : releaseUrl,
    assetName: exeAsset && typeof exeAsset.name === 'string' ? exeAsset.name : null,
    assetSizeBytes:
      exeAsset && typeof exeAsset.size === 'number' && Number.isFinite(exeAsset.size)
        ? exeAsset.size
        : null,
  };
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
  buildNumber?: number;
  fetchLatestRelease?: (currentVersion: string) => Promise<UpdateInfo | null>;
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
    buildNumber = getAppBuildNumber(),
    fetchLatestRelease = fetchLatestGitHubRelease,
    onBeforeRestart,
    now = () => Date.now(),
  } = options;

  let state: AppUpdaterState = {
    isSupported: true,
    canAutoInstall: false,
    status: 'idle',
    currentVersion,
    buildNumber,
    availableUpdate: null,
    latestRelease: null,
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

  const applyGitHubReleaseCheck = async (
    baseVersion: string,
    checkedAt: number,
  ): Promise<UpdateStatus> => {
    const latest = await fetchLatestRelease(baseVersion);
    if (!latest) {
      emit({
        status: 'up_to_date',
        canAutoInstall: false,
        currentVersion: baseVersion,
        availableUpdate: null,
        latestRelease: null,
        lastCheckedAt: checkedAt,
        errorMessageAr: null,
      });
      return 'up_to_date';
    }

    const cmp = compareReleaseTag(latest.version, baseVersion, buildNumber);
    if (cmp > 0) {
      emit({
        status: 'available',
        canAutoInstall: false,
        currentVersion: baseVersion,
        availableUpdate: latest,
        latestRelease: latest,
        lastCheckedAt: checkedAt,
        errorMessageAr: null,
      });
      return 'available';
    }

    emit({
      status: 'up_to_date',
      canAutoInstall: false,
      currentVersion: baseVersion,
      availableUpdate: null,
      latestRelease: latest,
      lastCheckedAt: checkedAt,
      errorMessageAr: null,
    });
    return 'up_to_date';
  };

  const checkForUpdates = async (opts?: { silent?: boolean }): Promise<UpdateStatus> => {
    if (installing) {
      return state.status;
    }
    if (inFlightCheck) return inFlightCheck;

    const silent = Boolean(opts?.silent);
    if (!silent) {
      emit({ status: 'checking', errorMessageAr: null });
    }

    inFlightCheck = (async () => {
      try {
        if (bridge) {
          const res = await bridge.checkForUpdate();
          const checkedAt = now();

          if (res.status === 'available' && res.update) {
            if (
              compareSemver(
                res.update.version,
                res.currentVersion || state.currentVersion,
              ) > 0
            ) {
              const signedInfo: UpdateInfo = {
                ...res.update,
                source: 'signed_tauri',
                body: res.update.body ? sanitizeReleaseNotes(res.update.body) : null,
              };
              emit({
                status: 'available',
                canAutoInstall: true,
                currentVersion: res.currentVersion || state.currentVersion,
                availableUpdate: signedInfo,
                latestRelease: signedInfo,
                downloadedBytes: 0,
                totalBytes: null,
                progressPercent: null,
                lastCheckedAt: checkedAt,
                errorMessageAr: null,
              });
              return 'available' as UpdateStatus;
            }
          }

          if (res.status === 'up_to_date') {
            emit({
              status: 'up_to_date',
              canAutoInstall: false,
              currentVersion: res.currentVersion || state.currentVersion,
              availableUpdate: null,
              downloadedBytes: 0,
              totalBytes: null,
              progressPercent: null,
              lastCheckedAt: checkedAt,
              errorMessageAr: null,
            });
            return 'up_to_date' as UpdateStatus;
          }

          // Signed updater unconfigured — fall back to public GitHub Releases API check
          return await applyGitHubReleaseCheck(
            res.currentVersion || state.currentVersion,
            checkedAt,
          );
        }

        // Standard web build — check public GitHub Releases for latest Windows .exe release
        return await applyGitHubReleaseCheck(state.currentVersion, now());
      } catch (err) {
        const raw = err instanceof Error ? err.message : String(err ?? '');
        if (silent && isLikelyNetworkOfflineError(raw)) {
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
    if (!bridge || !state.canAutoInstall || !state.availableUpdate || installing) {
      return { ok: false, errorAr: 'التثبيت التلقائي غير متاح لهذا الإصدار — استخدم زر التنزيل من GitHub.' };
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
      emit({ promptOpen: true });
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
