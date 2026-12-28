/**
 * Unified API URL resolver supporting both web/Docker deployments (relative `/api/*`)
 * and Tauri v2 desktop builds (ephemeral loopback sidecar `http://127.0.0.1:<port>/api/*`).
 */

interface DesktopWindow extends Window {
  __POST_API_BASE__?: string;
  __TAURI_INTERNALS__?: {
    invoke?: <T>(cmd: string, args?: Record<string, unknown>) => Promise<T>;
  };
}

let cachedBaseUrl: string | null = null;

function normalizeBaseUrl(raw: string): string {
  const trimmed = raw.trim().replace(/\/+$/, '');
  if (!trimmed) return '';
  return trimmed;
}

export function isDesktopRuntime(): boolean {
  return typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;
}

export function setDesktopApiBaseUrl(url: string | null): void {
  cachedBaseUrl = url ? normalizeBaseUrl(url) : null;
}

export function getDesktopApiBaseUrl(): string {
  if (cachedBaseUrl !== null) return cachedBaseUrl;
  if (typeof window === 'undefined') return '';
  const injected = (window as DesktopWindow).__POST_API_BASE__;
  if (typeof injected === 'string' && injected.trim()) {
    return normalizeBaseUrl(injected);
  }
  return '';
}

/**
 * Resolves a relative API path against the desktop sidecar URL when running in Tauri,
 * leaving web/Docker paths untouched.
 */
export function resolveApiUrl(
  apiPath: string,
  explicitBaseUrl?: string,
): string {
  if (/^https?:\/\//i.test(apiPath)) {
    return apiPath;
  }
  const normalizedPath = apiPath.startsWith('/') ? apiPath : `/${apiPath}`;
  const base =
    explicitBaseUrl !== undefined
      ? normalizeBaseUrl(explicitBaseUrl)
      : getDesktopApiBaseUrl();
  if (!base) return normalizedPath;
  return `${base}${normalizedPath}`;
}

/**
 * Discovers the ephemeral sidecar base URL from the Tauri Rust host on startup
 * if `window.__POST_API_BASE__` has not yet been injected.
 */
export async function initDesktopApiBaseUrl(): Promise<string> {
  const existing = getDesktopApiBaseUrl();
  if (existing) return existing;
  if (!isDesktopRuntime()) return '';

  const invoker = (window as DesktopWindow).__TAURI_INTERNALS__?.invoke;
  if (typeof invoker !== 'function') return '';

  try {
    const base = await invoker<string>('get_sidecar_base_url');
    if (typeof base === 'string' && base.trim()) {
      const clean = normalizeBaseUrl(base);
      cachedBaseUrl = clean;
      (window as DesktopWindow).__POST_API_BASE__ = clean;
      return clean;
    }
  } catch {
    // Sidecar might still be booting or command unavailable in preview
  }
  return '';
}
