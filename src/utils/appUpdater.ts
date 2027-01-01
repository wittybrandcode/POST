import {
  APP_LATEST_RELEASE_API,
  APP_RELEASES_URL,
  APP_REPO_SLUG,
  APP_SEMVER,
  getAppBuildNumber,
} from '../constants/version';
import { getTauriInvoke, type TauriInvokeFn } from './workspace-storage/tauriBridgeRuntime';

export type UpdateChannel = 'stable' | 'beta';

export type UpdateErrorKind = 'network' | 'integrity' | 'precheck' | 'unknown';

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

export type UpdateSource = 'direct_github' | 'signed_tauri' | 'github_release';

export type VerificationLevel = 'signed_and_hashed' | 'hashed_only' | 'unverified';

export interface UpdateInfo {
  version: string;
  currentVersion: string;
  date: string | null;
  body: string | null;
  channel?: UpdateChannel;
  source?: UpdateSource;
  verificationLevel?: VerificationLevel;
  isPrerelease?: boolean;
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
      canAutoInstall?: boolean;
      update: null;
    }
  | {
      status: 'up_to_date';
      currentVersion: string;
      canAutoInstall?: boolean;
      update: null;
    }
  | {
      status: 'available';
      currentVersion: string;
      canAutoInstall?: boolean;
      update: UpdateInfo;
    };

export interface AppUpdaterState {
  isSupported: boolean;
  canAutoInstall: boolean;
  status: UpdateStatus;
  channel: UpdateChannel;
  autoCheckOnStartup: boolean;
  skippedVersion: string | null;
  currentVersion: string;
  buildNumber: number;
  availableUpdate: UpdateInfo | null;
  latestRelease: UpdateInfo | null;
  downloadedBytes: number;
  totalBytes: number | null;
  progressPercent: number | null;
  lastCheckedAt: number | null;
  errorMessageAr: string | null;
  errorKind: UpdateErrorKind | null;
  promptOpen: boolean;
  bannerDismissedVersion: string | null;
}

export interface TauriUpdaterBridge {
  checkForUpdate(channel?: UpdateChannel): Promise<UpdateCheckDto>;
  downloadAndInstall(
    onProgress?: (event: UpdateProgressEvent) => void,
    channel?: UpdateChannel,
  ): Promise<void>;
  cancelDownload?(): Promise<void>;
  applyStagedAndRelaunch?(): Promise<void>;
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
const UPDATER_PREFS_KEY = 'post_updater_prefs_v1';

interface PersistedUpdaterPrefs {
  skippedVersion?: string | null;
  autoCheckOnStartup?: boolean;
  channel?: UpdateChannel;
}

export interface UpdaterPrefsStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

function getDefaultPrefsStorage(): UpdaterPrefsStorage | null {
  if (typeof window === 'undefined') return null;
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

function readUpdaterPrefs(storage: UpdaterPrefsStorage | null): Required<PersistedUpdaterPrefs> {
  const defaults: Required<PersistedUpdaterPrefs> = {
    skippedVersion: null,
    autoCheckOnStartup: true,
    channel: 'stable',
  };
  if (!storage) return defaults;
  try {
    const raw = storage.getItem(UPDATER_PREFS_KEY);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw) as PersistedUpdaterPrefs;
    return {
      skippedVersion:
        typeof parsed.skippedVersion === 'string' && parsed.skippedVersion.trim()
          ? parsed.skippedVersion.trim().replace(/^v/i, '')
          : null,
      autoCheckOnStartup:
        typeof parsed.autoCheckOnStartup === 'boolean'
          ? parsed.autoCheckOnStartup
          : true,
      channel: parsed.channel === 'beta' ? 'beta' : 'stable',
    };
  } catch {
    return defaults;
  }
}

function writeUpdaterPrefs(
  storage: UpdaterPrefsStorage | null,
  prefs: Required<PersistedUpdaterPrefs>,
): void {
  if (!storage) return;
  try {
    storage.setItem(UPDATER_PREFS_KEY, JSON.stringify(prefs));
  } catch {
    // Ignore storage quota/privacy restrictions
  }
}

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
 * Compares a GitHub release tag (including legacy `v1.0.0-build.12`) against local version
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
  digest?: unknown;
}

interface GitHubReleaseDto {
  tag_name?: unknown;
  body?: unknown;
  published_at?: unknown;
  html_url?: unknown;
  draft?: unknown;
  prerelease?: unknown;
  assets?: unknown;
}

function pickBestExeAsset(assets: GitHubReleaseAssetDto[]): GitHubReleaseAssetDto | null {
  const valid = assets.filter(
    (a) =>
      typeof a?.name === 'string' &&
      /\.exe$/i.test(a.name) &&
      typeof a.browser_download_url === 'string' &&
      isSafeReleaseUrl(a.browser_download_url),
  );
  return (
    valid.find(
      (a) =>
        typeof a.name === 'string' &&
        /setup/i.test(a.name) &&
        /x64/i.test(a.name),
    ) ??
    valid.find((a) => typeof a.name === 'string' && /setup/i.test(a.name)) ??
    valid[0] ??
    null
  );
}

/**
 * Classifies how strongly a GitHub Release's Windows installer asset can be verified
 * from published metadata assets (`latest.json`, `.sig`, `SHA256SUMS.txt`, or `digest`).
 */
export function computeVerificationLevel(
  assets: Array<{ name?: unknown; browser_download_url?: unknown; digest?: unknown }>,
  installer: { name?: unknown; digest?: unknown } | null,
): VerificationLevel {
  const safeAssets = assets.filter(
    (a) =>
      typeof a?.name === 'string' &&
      typeof a.browser_download_url === 'string' &&
      isSafeReleaseUrl(a.browser_download_url),
  );
  const installerName =
    installer && typeof installer.name === 'string'
      ? installer.name.toLowerCase()
      : '';

  const hasSig = safeAssets.some((a) => {
    const lower = (a.name as string).toLowerCase();
    return (
      lower === 'latest.json' ||
      (installerName && lower === `${installerName}.sig`) ||
      lower.endsWith('.sig')
    );
  });

  const hasDigest =
    installer !== null &&
    typeof installer.digest === 'string' &&
    /^sha256:[0-9a-f]{64}$/i.test(installer.digest.trim());

  const hasChecksumFile = safeAssets.some((a) => {
    const lower = (a.name as string).toLowerCase();
    return (
      lower === 'sha256sums.txt' ||
      lower === 'checksums.txt' ||
      lower === 'sha256sums' ||
      (installerName && lower === `${installerName}.sha256`) ||
      lower.endsWith('.sha256')
    );
  });

  const hasHash = hasDigest || hasChecksumFile;
  if (hasSig && hasHash) return 'signed_and_hashed';
  if (hasHash) return 'hashed_only';
  return 'unverified';
}

/**
 * Queries the public GitHub Releases API for the latest Windows `.exe` release.
 * Never sends credentials or user data; validates all external URLs strictly.
 */
export async function fetchLatestGitHubRelease(
  currentVersion: string,
  fetchImpl: typeof fetch = fetch,
  channel: UpdateChannel = 'stable',
): Promise<UpdateInfo | null> {
  const url =
    channel === 'beta'
      ? `https://api.github.com/repos/${APP_REPO_SLUG}/releases?per_page=15`
      : APP_LATEST_RELEASE_API;

  const res = await fetchImpl(url, {
    method: 'GET',
    headers: { Accept: 'application/vnd.github+json' },
  });
  if (res.status === 404) {
    throw new Error(
      'تعذر الوصول إلى الإصدارات على GitHub (404): قد يكون المستودع خاصاً (Private) أو لا يوجد إصدار منشور للعامة بعد.',
    );
  }
  if (!res.ok) {
    throw new Error(`GitHub Releases API (${res.status})`);
  }

  let data: GitHubReleaseDto | null = null;
  if (channel === 'beta') {
    const list = (await res.json()) as unknown;
    if (Array.isArray(list)) {
      for (const item of list as GitHubReleaseDto[]) {
        if (item?.draft === true || typeof item?.tag_name !== 'string' || !item.tag_name.trim()) {
          continue;
        }
        if (!data || compareSemver(item.tag_name, data.tag_name as string) > 0) {
          data = item;
        }
      }
    }
  } else {
    data = (await res.json()) as GitHubReleaseDto;
  }

  if (!data || data.draft === true || typeof data.tag_name !== 'string' || !data.tag_name.trim()) {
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
  const exeAsset = pickBestExeAsset(assets);
  const verificationLevel = computeVerificationLevel(assets, exeAsset);
  const isPrerelease = data.prerelease === true || version.includes('-');

  return {
    version,
    currentVersion,
    date: typeof data.published_at === 'string' ? data.published_at : null,
    body: typeof data.body === 'string' ? sanitizeReleaseNotes(data.body) : null,
    channel,
    source: 'github_release',
    verificationLevel,
    isPrerelease,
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
    lower.includes('econn') ||
    lower.includes('انقطع الاتصال') ||
    lower.includes('http ')
  );
}

export function classifyUpdateError(rawMessage: string): UpdateErrorKind {
  const lower = rawMessage.toLowerCase();
  if (
    lower.includes('sha-256') ||
    lower.includes('sha256') ||
    lower.includes('signature') ||
    lower.includes('pubkey') ||
    lower.includes('pe/mz') ||
    lower.includes('pe غير') ||
    lower.includes('pe خارج') ||
    lower.includes('نطاق غير موثوق') ||
    lower.includes('untrusted') ||
    lower.includes('غير مكتمل') ||
    lower.includes('أقل من الحد الأدنى') ||
    lower.includes('التوقيع الرقمي') ||
    lower.includes('بصمة التحقق')
  ) {
    return 'integrity';
  }
  if (
    lower.includes('precheck') ||
    lower.includes('backup') ||
    lower.includes('snapshot') ||
    lower.includes('حفظ الجلسات')
  ) {
    return 'precheck';
  }
  if (isLikelyNetworkOfflineError(rawMessage)) {
    return 'network';
  }
  return 'unknown';
}

/**
 * Strips HTML tags and unsafe control chars from release notes fetched from GitHub.
 */
export function sanitizeReleaseNotes(raw: string | null | undefined): string {
  if (!raw || typeof raw !== 'string') return '';
  const withoutTags = raw.replace(/<[^>]*>/g, '');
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

function normalizeUpdateErrorAr(err: unknown, forcedKind?: UpdateErrorKind): {
  messageAr: string;
  kind: UpdateErrorKind;
} {
  const raw = err instanceof Error ? err.message : String(err ?? '');
  const kind = forcedKind ?? classifyUpdateError(raw);
  if (kind === 'precheck') {
    return {
      kind,
      messageAr: 'تعذر حفظ الجلسات وملف العمل المحلي قبل التحديث — أُلغيت العملية حفاظاً على بياناتك.',
    };
  }
  if (kind === 'network') {
    return {
      kind,
      messageAr: 'تعذر الاتصال بالإنترنت أو انقطع التنزيل. تحقق من الاتصال ثم أعد المحاولة.',
    };
  }
  if (kind === 'integrity') {
    return {
      kind,
      messageAr:
        /signature|pubkey|التوقيع/i.test(raw)
          ? 'تم رفض التحديث تلقائياً لأن التوقيع الرقمي غير صالح أو مفقود.'
          : 'تم رفض ملف التحديث تلقائياً لأنه لم يجتز فحص السلامة (SHA-256 / Windows PE).',
    };
  }
  if (!raw.trim()) {
    return { kind: 'unknown', messageAr: 'تعذر إتمام عملية التحديث حالياً.' };
  }
  return {
    kind: 'unknown',
    messageAr: raw.length > 180 ? `${raw.slice(0, 180)}…` : raw,
  };
}

/**
 * Dependency-free runtime bridge connecting to the hardened direct GitHub Releases
 * updater commands in `src-tauri/src/lib.rs`.
 */
export function createRuntimeTauriUpdaterBridge(
  invokeFn?: TauriInvokeFn | null,
): TauriUpdaterBridge | null {
  const invoke = invokeFn ?? getTauriInvoke();
  if (!invoke) return null;

  return {
    async checkForUpdate(channel: UpdateChannel = 'stable'): Promise<UpdateCheckDto> {
      const dto = await invoke<UpdateCheckDto>('post_check_update', { channel });
      if (!dto || typeof dto !== 'object') {
        return {
          status: 'up_to_date',
          currentVersion: APP_SEMVER,
          canAutoInstall: false,
          update: null,
        };
      }
      if (dto.status === 'available' && dto.update) {
        return {
          status: 'available',
          currentVersion: dto.currentVersion || APP_SEMVER,
          canAutoInstall: dto.canAutoInstall ?? true,
          update: {
            version: dto.update.version,
            currentVersion: dto.update.currentVersion || dto.currentVersion || APP_SEMVER,
            date: dto.update.date ?? null,
            body: dto.update.body ? sanitizeReleaseNotes(dto.update.body) : null,
            channel: dto.update.channel === 'beta' ? 'beta' : channel,
            source: 'direct_github',
            verificationLevel: dto.update.verificationLevel ?? 'unverified',
            isPrerelease:
              typeof dto.update.isPrerelease === 'boolean'
                ? dto.update.isPrerelease
                : dto.update.version.includes('-'),
            releaseUrl: dto.update.releaseUrl ?? null,
            downloadUrl: dto.update.downloadUrl ?? null,
            assetName: dto.update.assetName ?? null,
            assetSizeBytes: dto.update.assetSizeBytes ?? null,
          },
        };
      }
      return {
        status: dto.status === 'unconfigured' ? 'unconfigured' : 'up_to_date',
        currentVersion: dto.currentVersion || APP_SEMVER,
        canAutoInstall: false,
        update: null,
      };
    },

    async downloadAndInstall(
      onProgress?: (event: UpdateProgressEvent) => void,
      channel: UpdateChannel = 'stable',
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
          callbackId = null;
          unlistenId = null;
        }
      }

      try {
        await invoke('post_install_update', { channel });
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

    async cancelDownload(): Promise<void> {
      await invoke('post_cancel_update_download');
    },

    async applyStagedAndRelaunch(): Promise<void> {
      await invoke('post_apply_staged_update_and_relaunch');
    },
  };
}

export interface AppUpdaterControllerOptions {
  bridge: TauriUpdaterBridge | null;
  currentVersion?: string;
  buildNumber?: number;
  fetchLatestRelease?: (
    currentVersion: string,
    fetchImpl?: typeof fetch,
    channel?: UpdateChannel,
  ) => Promise<UpdateInfo | null>;
  onBeforeRestart?: () => Promise<void> | void;
  prefsStorage?: UpdaterPrefsStorage | null;
  now?: () => number;
}

export interface AppUpdaterController {
  getState(): AppUpdaterState;
  subscribe(listener: (state: AppUpdaterState) => void): () => void;
  checkForUpdates(options?: { silent?: boolean }): Promise<UpdateStatus>;
  installUpdate(): Promise<{ ok: boolean; errorAr?: string; cancelled?: boolean }>;
  cancelDownload(): Promise<void>;
  skipCurrentUpdate(): void;
  setAutoCheckOnStartup(enabled: boolean): void;
  setChannel(channel: UpdateChannel): void;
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
    prefsStorage = getDefaultPrefsStorage(),
    now = () => Date.now(),
  } = options;

  const initialPrefs = readUpdaterPrefs(prefsStorage);

  let state: AppUpdaterState = {
    isSupported: true,
    canAutoInstall: false,
    status: 'idle',
    channel: initialPrefs.channel,
    autoCheckOnStartup: initialPrefs.autoCheckOnStartup,
    skippedVersion: initialPrefs.skippedVersion,
    currentVersion,
    buildNumber,
    availableUpdate: null,
    latestRelease: null,
    downloadedBytes: 0,
    totalBytes: null,
    progressPercent: null,
    lastCheckedAt: null,
    errorMessageAr: null,
    errorKind: null,
    promptOpen: false,
    bannerDismissedVersion: null,
  };

  let inFlightCheck: Promise<UpdateStatus> | null = null;
  let installing = false;
  let activeInstallId = 0;
  const listeners = new Set<(next: AppUpdaterState) => void>();

  const emit = (patch: Partial<AppUpdaterState>) => {
    state = { ...state, ...patch };
    for (const listener of listeners) {
      listener(state);
    }
  };

  const persistPrefs = (next: Partial<Required<PersistedUpdaterPrefs>>) => {
    writeUpdaterPrefs(prefsStorage, {
      skippedVersion:
        next.skippedVersion !== undefined ? next.skippedVersion : state.skippedVersion,
      autoCheckOnStartup:
        next.autoCheckOnStartup !== undefined
          ? next.autoCheckOnStartup
          : state.autoCheckOnStartup,
      channel: next.channel !== undefined ? next.channel : state.channel,
    });
  };

  const reconcileSkippedVersion = (remoteVersion: string, silent: boolean): {
    skippedVersion: string | null;
    suppressBanner: boolean;
  } => {
    const cleanRemote = remoteVersion.trim().replace(/^v/i, '');
    if (!state.skippedVersion) {
      return { skippedVersion: null, suppressBanner: false };
    }
    const cmp = compareSemver(cleanRemote, state.skippedVersion);
    if (cmp > 0) {
      // Strictly newer release overrides any previously skipped version
      persistPrefs({ skippedVersion: null });
      return { skippedVersion: null, suppressBanner: false };
    }
    return {
      skippedVersion: state.skippedVersion,
      suppressBanner: silent && cmp === 0,
    };
  };

  const applyGitHubReleaseCheck = async (
    baseVersion: string,
    checkedAt: number,
    silent: boolean,
  ): Promise<UpdateStatus> => {
    const latest = await fetchLatestRelease(baseVersion, fetch, state.channel);
    if (!latest) {
      emit({
        status: 'up_to_date',
        canAutoInstall: false,
        currentVersion: baseVersion,
        availableUpdate: null,
        latestRelease: null,
        lastCheckedAt: checkedAt,
        errorMessageAr: null,
        errorKind: null,
      });
      return 'up_to_date';
    }

    const cmp = compareReleaseTag(latest.version, baseVersion, buildNumber);
    if (cmp > 0) {
      const { skippedVersion, suppressBanner } = reconcileSkippedVersion(
        latest.version,
        silent,
      );
      emit({
        status: 'available',
        canAutoInstall: false,
        currentVersion: baseVersion,
        skippedVersion,
        availableUpdate: latest,
        latestRelease: latest,
        bannerDismissedVersion: suppressBanner
          ? latest.version
          : state.bannerDismissedVersion,
        lastCheckedAt: checkedAt,
        errorMessageAr: null,
        errorKind: null,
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
      errorKind: null,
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
      emit({ status: 'checking', errorMessageAr: null, errorKind: null });
    }

    inFlightCheck = (async () => {
      try {
        if (bridge) {
          const res = await bridge.checkForUpdate(state.channel);
          const checkedAt = now();

          if (res.status === 'available' && res.update) {
            if (
              compareSemver(
                res.update.version,
                res.currentVersion || state.currentVersion,
              ) > 0
            ) {
              const info: UpdateInfo = {
                ...res.update,
                source: res.update.source ?? 'direct_github',
                body: res.update.body ? sanitizeReleaseNotes(res.update.body) : null,
              };
              const { skippedVersion, suppressBanner } = reconcileSkippedVersion(
                info.version,
                silent,
              );
              emit({
                status: 'available',
                canAutoInstall: res.canAutoInstall ?? true,
                currentVersion: res.currentVersion || state.currentVersion,
                skippedVersion,
                availableUpdate: info,
                latestRelease: info,
                bannerDismissedVersion: suppressBanner
                  ? info.version
                  : state.bannerDismissedVersion,
                downloadedBytes: 0,
                totalBytes: null,
                progressPercent: null,
                lastCheckedAt: checkedAt,
                errorMessageAr: null,
                errorKind: null,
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
              errorKind: null,
            });
            return 'up_to_date' as UpdateStatus;
          }

          // Signed updater unconfigured — fall back to public GitHub Releases API check
          return await applyGitHubReleaseCheck(
            res.currentVersion || state.currentVersion,
            checkedAt,
            silent,
          );
        }

        return await applyGitHubReleaseCheck(state.currentVersion, now(), silent);
      } catch (err) {
        const raw = err instanceof Error ? err.message : String(err ?? '');
        if (
          silent &&
          (isLikelyNetworkOfflineError(raw) || raw.includes('(404)'))
        ) {
          if (state.status === 'checking') {
            emit({ status: 'idle', errorMessageAr: null, errorKind: null });
          }
          return state.status;
        }
        const normalized = normalizeUpdateErrorAr(err);
        emit({
          status: 'error',
          lastCheckedAt: now(),
          errorMessageAr: normalized.messageAr,
          errorKind: normalized.kind,
        });
        return 'error' as UpdateStatus;
      } finally {
        inFlightCheck = null;
      }
    })();

    return inFlightCheck;
  };

  const installUpdate = async (): Promise<{
    ok: boolean;
    errorAr?: string;
    cancelled?: boolean;
  }> => {
    if (!bridge || !state.canAutoInstall || !state.availableUpdate || installing) {
      return {
        ok: false,
        errorAr:
          installing
            ? 'عملية التنزيل قيد التنفيذ بالفعل.'
            : 'التثبيت التلقائي غير متاح لهذا الإصدار — استخدم زر التنزيل من GitHub.',
      };
    }

    const installId = ++activeInstallId;
    installing = true;
    emit({
      status: 'downloading',
      downloadedBytes: 0,
      totalBytes: state.availableUpdate.assetSizeBytes ?? null,
      progressPercent: 0,
      errorMessageAr: null,
      errorKind: null,
      promptOpen: true,
    });

    try {
      // Mandatory safety gate: flush pending workspace/file writes BEFORE downloading & installing
      if (onBeforeRestart) {
        try {
          await onBeforeRestart();
        } catch (preErr) {
          if (installId !== activeInstallId) {
            return { ok: false, cancelled: true };
          }
          const normalized = normalizeUpdateErrorAr(preErr, 'precheck');
          emit({
            status: 'error',
            errorMessageAr: normalized.messageAr,
            errorKind: normalized.kind,
            promptOpen: true,
          });
          return { ok: false, errorAr: normalized.messageAr };
        }
      }

      if (installId !== activeInstallId) {
        return { ok: false, cancelled: true };
      }

      await bridge.downloadAndInstall((evt) => {
        if (installId !== activeInstallId) return;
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
      }, state.channel);

      if (installId !== activeInstallId) {
        return { ok: false, cancelled: true };
      }

      if (bridge.applyStagedAndRelaunch) {
        emit({ status: 'restarting', progressPercent: 100 });
        await bridge.applyStagedAndRelaunch();
      } else {
        emit({ status: 'restarting', progressPercent: 100 });
      }

      return { ok: true };
    } catch (err) {
      if (installId !== activeInstallId) {
        return { ok: false, cancelled: true };
      }
      const raw = err instanceof Error ? err.message : String(err ?? '');
      if (raw.includes('UPDATE_CANCELLED')) {
        emit({
          status: 'available',
          downloadedBytes: 0,
          totalBytes: null,
          progressPercent: null,
          errorMessageAr: null,
          errorKind: null,
        });
        return { ok: false, cancelled: true };
      }
      const normalized = normalizeUpdateErrorAr(err);
      emit({
        status: 'error',
        errorMessageAr: normalized.messageAr,
        errorKind: normalized.kind,
        promptOpen: true,
      });
      return { ok: false, errorAr: normalized.messageAr };
    } finally {
      if (installId === activeInstallId) {
        installing = false;
      }
    }
  };

  const cancelDownload = async (): Promise<void> => {
    if (!installing) return;
    activeInstallId += 1;
    installing = false;
    emit({
      status: state.availableUpdate ? 'available' : 'idle',
      downloadedBytes: 0,
      totalBytes: null,
      progressPercent: null,
      errorMessageAr: null,
      errorKind: null,
    });
    if (bridge?.cancelDownload) {
      try {
        await bridge.cancelDownload();
      } catch {
        // State is already safely restored
      }
    }
  };

  const skipCurrentUpdate = () => {
    if (!state.availableUpdate) return;
    const cleanVer = state.availableUpdate.version.trim().replace(/^v/i, '');
    persistPrefs({ skippedVersion: cleanVer });
    emit({
      skippedVersion: cleanVer,
      bannerDismissedVersion: state.availableUpdate.version,
      promptOpen: false,
    });
  };

  const setAutoCheckOnStartup = (enabled: boolean) => {
    persistPrefs({ autoCheckOnStartup: enabled });
    emit({ autoCheckOnStartup: enabled });
  };

  const setChannel = (channel: UpdateChannel) => {
    if (channel === state.channel) return;
    persistPrefs({ channel, skippedVersion: null });
    emit({
      channel,
      skippedVersion: null,
      bannerDismissedVersion: null,
      availableUpdate: null,
      latestRelease: null,
      status: 'idle',
      errorMessageAr: null,
      errorKind: null,
    });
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
    cancelDownload,
    skipCurrentUpdate,
    setAutoCheckOnStartup,
    setChannel,
    openPrompt() {
      emit({ promptOpen: true });
    },
    closePrompt() {
      if (state.status === 'installing' || state.status === 'restarting') {
        return;
      }
      if (state.status === 'downloading') {
        void cancelDownload();
        emit({ promptOpen: false });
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
