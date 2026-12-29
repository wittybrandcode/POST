import { initDesktopApiBaseUrl, isDesktopRuntime, resolveApiUrl } from './apiBase';
import { getTauriInvoke } from './workspace-storage/tauriBridgeRuntime';

export interface DesktopAuthTokens {
  idToken: string | null;
  accessToken: string | null;
}

export interface DesktopAuthStartResponse {
  sessionId: string;
  pollToken: string;
  browserUrl: string;
  expiresAt: number;
}

export interface DesktopAuthPollResult {
  status: 'pending' | 'ready' | 'error' | 'expired' | 'forbidden';
  idToken?: string | null;
  accessToken?: string | null;
  errorCode?: string;
  errorMessage?: string;
}

export interface RunDesktopGoogleAuthOptions {
  signal?: AbortSignal;
  pollIntervalMs?: number;
  timeoutMs?: number;
  startRetries?: number;
  startRetryDelayMs?: number;
  fetchImpl?: typeof fetch;
  openExternalUrl?: (url: string) => Promise<void>;
  onBrowserUrlReady?: (url: string) => void;
  apiBaseUrl?: string;
}

/**
 * Safely opens an allowed HTTPS URL or local desktop-auth loopback URL
 * in the user's real system browser when running under Tauri desktop.
 */
export async function openExternalSafeUrl(url: string): Promise<boolean> {
  const clean = url.trim();
  if (!clean) return false;
  if (!isDesktopRuntime()) return false;
  const invoke = getTauriInvoke();
  if (!invoke) return false;
  await invoke('post_open_external_url', { url: clean });
  return true;
}

async function readSidecarLastError(): Promise<string | null> {
  const invoke = getTauriInvoke();
  if (!invoke) return null;
  try {
    const err = await invoke<string | null>('get_sidecar_last_error');
    return typeof err === 'string' && err.trim() ? err.trim() : null;
  } catch {
    return null;
  }
}

async function sleepWithAbort(ms: number, signal?: AbortSignal): Promise<void> {
  await new Promise<void>((resolve, reject) => {
    if (signal?.aborted) {
      const abortErr = new Error('AUTH_CANCELLED');
      abortErr.name = 'AbortError';
      reject(abortErr);
      return;
    }
    const timer = setTimeout(resolve, ms);
    if (signal) {
      const onAbort = () => {
        clearTimeout(timer);
        const abortErr = new Error('AUTH_CANCELLED');
        abortErr.name = 'AbortError';
        reject(abortErr);
      };
      signal.addEventListener('abort', onAbort, { once: true });
    }
  });
}

/**
 * Coordinates RFC 8252 system-browser Google Sign-In with the loopback Express sidecar.
 * Retries sidecar startup cleanly and keeps all tokens strictly in memory.
 */
export async function runDesktopGoogleBrowserAuth(
  options: RunDesktopGoogleAuthOptions = {},
): Promise<DesktopAuthTokens> {
  const fetchFn = options.fetchImpl ?? fetch;
  const pollIntervalMs = options.pollIntervalMs ?? 1200;
  const timeoutMs = options.timeoutMs ?? 180_000;
  const maxStartAttempts = Math.max(1, options.startRetries ?? 6);
  const startRetryDelayMs = options.startRetryDelayMs ?? 600;
  const signal = options.signal;

  const baseUrl =
    options.apiBaseUrl !== undefined
      ? options.apiBaseUrl
      : await initDesktopApiBaseUrl();

  const startUrl = resolveApiUrl('/api/auth/desktop/start', baseUrl);
  let started: DesktopAuthStartResponse | null = null;
  let lastStartErr: unknown = null;

  for (let attempt = 1; attempt <= maxStartAttempts; attempt += 1) {
    if (signal?.aborted) {
      const abortErr = new Error('AUTH_CANCELLED');
      abortErr.name = 'AbortError';
      throw abortErr;
    }
    try {
      const startRes = await fetchFn(startUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal,
      });
      if (startRes.ok) {
        started = (await startRes.json()) as DesktopAuthStartResponse;
        break;
      }
      if (startRes.status === 404 || startRes.status === 403) {
        lastStartErr = new Error(
          startRes.status === 403
            ? 'رفض الخادم المحلي طلب المصادقة (403).'
            : 'واجهة المصادقة المحلية غير متوفرة في هذه النسخة (404).',
        );
        break;
      }
      lastStartErr = new Error(`تعذر تهيئة جلسة الدخول المحلية (${startRes.status}).`);
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') {
        throw err;
      }
      lastStartErr = err;
    }
    if (attempt < maxStartAttempts) {
      await sleepWithAbort(startRetryDelayMs * attempt, signal);
    }
  }

  if (!started || !started.sessionId || !started.pollToken || !started.browserUrl) {
    const sidecarErr = await readSidecarLastError();
    if (sidecarErr) {
      throw new Error(`الخادم المحلي لم يستجب للدخول: ${sidecarErr}`);
    }
    if (lastStartErr instanceof Error && lastStartErr.message) {
      throw new Error(
        `تعذر الاتصال بالخادم المحلي لإطلاق تسجيل دخول Google (${lastStartErr.message}).`,
      );
    }
    throw new Error('تعذر تهيئة جلسة تسجيل الدخول المحلية.');
  }

  options.onBrowserUrlReady?.(started.browserUrl);

  const openUrl =
    options.openExternalUrl ??
    (async (url: string) => {
      const opened = await openExternalSafeUrl(url);
      if (!opened) {
        throw new Error('تعذر الوصول إلى مشغّل المتصفح في سطح المكتب.');
      }
    });

  await openUrl(started.browserUrl);

  const statusUrl = resolveApiUrl(
    `/api/auth/desktop/status?session=${encodeURIComponent(started.sessionId)}`,
    baseUrl,
  );
  const cancelUrl = resolveApiUrl(
    `/api/auth/desktop/${encodeURIComponent(started.sessionId)}`,
    baseUrl,
  );

  const cancelRemote = () => {
    void fetchFn(cancelUrl, {
      method: 'DELETE',
      headers: { 'X-Desktop-Auth-Poll': started!.pollToken },
    }).catch(() => {
      // Ignore cleanup errors
    });
  };

  const deadline = Date.now() + timeoutMs;

  try {
    while (Date.now() < deadline) {
      await sleepWithAbort(pollIntervalMs, signal);

      const pollRes = await fetchFn(statusUrl, {
        method: 'GET',
        headers: { 'X-Desktop-Auth-Poll': started.pollToken },
        signal,
      });

      if (pollRes.status === 404) {
        throw new Error('انتهت صلاحية جلسة الدخول. حاول مرة أخرى.');
      }
      if (!pollRes.ok) {
        throw new Error('تعذر التحقق من حالة تسجيل الدخول.');
      }

      const data = (await pollRes.json()) as DesktopAuthPollResult;
      if (data.status === 'pending') {
        continue;
      }
      if (data.status === 'error') {
        const code = data.errorCode ? `[${data.errorCode}] ` : '';
        const err = new Error(
          data.errorMessage || `${code}تعذر إتمام تسجيل الدخول بحساب Google.`,
        ) as Error & { code?: string };
        if (data.errorCode) {
          err.code = data.errorCode;
        }
        throw err;
      }
      if (data.status === 'ready') {
        return {
          idToken: data.idToken ?? null,
          accessToken: data.accessToken ?? null,
        };
      }
      throw new Error('انتهت صلاحية جلسة الدخول.');
    }

    cancelRemote();
    throw new Error('انتهى وقت انتظار إكمال تسجيل الدخول من المتصفح.');
  } catch (err) {
    if (signal?.aborted) {
      cancelRemote();
    }
    throw err;
  }
}

export const DESKTOP_AUTH_BRIDGE_ORIGIN =
  'https://ais-dev-oh2sbzfp6qn5rplxbv2dth-372087379430.europe-west3.run.app';

export function parseValidLoopbackPort(raw: string | null | undefined): number | null {
  if (!raw) return null;
  const clean = raw.trim();
  if (!/^\d{4,5}$/.test(clean)) return null;
  const num = Number.parseInt(clean, 10);
  return Number.isInteger(num) && num >= 1024 && num <= 65535 ? num : null;
}

export function isValidDesktopAuthSessionId(raw: string | null | undefined): boolean {
  if (!raw) return false;
  return /^[A-Za-z0-9_-]{16,128}$/.test(raw.trim());
}

export function buildAuthorizedBridgeUrl(
  sessionId: string,
  port: string | number | null | undefined,
  bridgeOrigin: string = DESKTOP_AUTH_BRIDGE_ORIGIN,
): string | null {
  const cleanSession = sessionId.trim();
  if (!isValidDesktopAuthSessionId(cleanSession)) return null;
  const validPort = parseValidLoopbackPort(
    port !== null && port !== undefined ? String(port) : '',
  );
  if (!validPort) return null;
  const url = new URL('/desktop-auth', bridgeOrigin);
  if (url.protocol !== 'https:') return null;
  url.searchParams.set('session', cleanSession);
  url.searchParams.set('port', String(validPort));
  return url.toString();
}

export function isDesktopAuthBridgePath(pathname: string): boolean {
  return pathname.replace(/\/+$/, '') === '/desktop-auth';
}
