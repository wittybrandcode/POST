import { initDesktopApiBaseUrl, resolveApiUrl } from './apiBase';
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
  fetchImpl?: typeof fetch;
  openExternalUrl?: (url: string) => Promise<void>;
  apiBaseUrl?: string;
}

/**
 * Coordinates RFC 8252 system-browser Google Sign-In with the loopback Express sidecar.
 * All tokens stay strictly in memory and never touch disk or localStorage.
 */
export async function runDesktopGoogleBrowserAuth(
  options: RunDesktopGoogleAuthOptions = {},
): Promise<DesktopAuthTokens> {
  const fetchFn = options.fetchImpl ?? fetch;
  const pollIntervalMs = options.pollIntervalMs ?? 1200;
  const timeoutMs = options.timeoutMs ?? 180_000;
  const signal = options.signal;

  const baseUrl =
    options.apiBaseUrl !== undefined
      ? options.apiBaseUrl
      : await initDesktopApiBaseUrl();

  const startUrl = resolveApiUrl('/api/auth/desktop/start', baseUrl);
  const startRes = await fetchFn(startUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    signal,
  });

  if (!startRes.ok) {
    throw new Error('تعذر تهيئة جلسة تسجيل الدخول المحلية.');
  }

  const started = (await startRes.json()) as DesktopAuthStartResponse;
  if (!started.sessionId || !started.pollToken || !started.browserUrl) {
    throw new Error('استجابة جلسة الدخول المحلية غير مكتملة.');
  }

  const openUrl =
    options.openExternalUrl ??
    (async (url: string) => {
      const invoke = getTauriInvoke();
      if (!invoke) {
        throw new Error('تعذر الوصول إلى مشغّل المتصفح في سطح المكتب.');
      }
      await invoke('post_open_external_url', { url });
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
      headers: { 'X-Desktop-Auth-Poll': started.pollToken },
    }).catch(() => {
      // Ignore cleanup errors
    });
  };

  const deadline = Date.now() + timeoutMs;

  try {
    while (Date.now() < deadline) {
      if (signal?.aborted) {
        cancelRemote();
        const abortErr = new Error('AUTH_CANCELLED');
        abortErr.name = 'AbortError';
        throw abortErr;
      }

      await new Promise<void>((resolve, reject) => {
        const timer = setTimeout(resolve, pollIntervalMs);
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

export function isDesktopAuthBridgePath(pathname: string): boolean {
  return pathname.replace(/\/+$/, '') === '/desktop-auth';
}
