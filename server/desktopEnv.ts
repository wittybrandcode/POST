import fs from 'node:fs';
import path from 'node:path';
import type { NextFunction, Request, Response } from 'express';

export const SIDECAR_READY_PREFIX = 'POST_SIDECAR_READY:';

/**
 * Resolves the bind host. Defaults to `0.0.0.0` for web/container deployments,
 * while Tauri desktop sets `HOST=127.0.0.1` so the sidecar is never exposed on LAN.
 */
export function resolveServerHost(env: NodeJS.ProcessEnv = process.env): string {
  const raw = env.HOST?.trim();
  if (raw) return raw;
  if (env.POST_DESKTOP_MODE?.trim().toLowerCase() === 'true') {
    return '127.0.0.1';
  }
  return '0.0.0.0';
}

/**
 * Strips Windows verbatim extended-length path prefixes (`\\?\` or `\\?\UNC\`)
 * returned by Tauri v2 `resource_dir()` so Node/Bun `fs` and Express `sendFile`
 * resolve bundled resources reliably on Windows.
 */
export function stripWindowsVerbatimPrefix(rawPath: string): string {
  const trimmed = rawPath.trim();
  if (trimmed.startsWith('\\\\?\\UNC\\') || trimmed.startsWith('\\\\?\\unc\\')) {
    return `\\\\${trimmed.slice(8)}`;
  }
  if (trimmed.startsWith('\\\\?\\')) {
    return trimmed.slice(4);
  }
  return trimmed;
}

/**
 * Resolves the directory containing `ALGERIA_EDITORIAL_LINE/`, `editorial-lexicon/`,
 * and `dist/`. Honors `POST_RESOURCES_DIR` for Tauri bundled resources and safely
 * handles running the compiled server from `dist-server/server.js`.
 */
export function resolveServerResourcesDir(
  scriptDir: string,
  env: NodeJS.ProcessEnv = process.env,
  existsFn: (p: string) => boolean = fs.existsSync,
): string {
  const envDir = env.POST_RESOURCES_DIR?.trim();
  if (envDir) {
    const cleanedEnv = stripWindowsVerbatimPrefix(envDir);
    const resolvedEnv = path.resolve(cleanedEnv);
    if (existsFn(path.join(resolvedEnv, 'ALGERIA_EDITORIAL_LINE'))) {
      return resolvedEnv;
    }
    const upDir = path.join(resolvedEnv, '_up_');
    if (existsFn(path.join(upDir, 'ALGERIA_EDITORIAL_LINE'))) {
      return upDir;
    }
    if (existsFn(resolvedEnv)) {
      return resolvedEnv;
    }
  }
  if (existsFn(path.join(scriptDir, 'ALGERIA_EDITORIAL_LINE'))) {
    return scriptDir;
  }
  const parentDir = path.resolve(scriptDir, '..');
  if (existsFn(path.join(parentDir, 'ALGERIA_EDITORIAL_LINE'))) {
    return parentDir;
  }
  return scriptDir;
}

/**
 * Strict allowlist for Tauri desktop webview origins and loopback sidecar access.
 */
export function isAllowedDesktopOrigin(origin: string | undefined): boolean {
  if (!origin) return false;
  const trimmed = origin.trim().toLowerCase();
  if (
    trimmed === 'tauri://localhost' ||
    trimmed === 'https://tauri.localhost' ||
    trimmed === 'http://tauri.localhost'
  ) {
    return true;
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return false;
    return parsed.hostname === '127.0.0.1' || parsed.hostname === 'localhost';
  } catch {
    return false;
  }
}

export function isLoopbackRemoteAddress(rawIp: string | undefined): boolean {
  if (!rawIp) return false;
  const clean = rawIp.trim().toLowerCase();
  return (
    clean === '127.0.0.1' ||
    clean === '::1' ||
    clean === '::ffff:127.0.0.1' ||
    clean === 'localhost'
  );
}

/**
 * Firebase-authorized origins allowed strictly for relaying one-time desktop auth tokens
 * back to `http://127.0.0.1:<port>/api/auth/desktop/complete*`. Never granted general API access.
 */
export const DESKTOP_AUTH_BRIDGE_ORIGINS = [
  'https://ais-dev-oh2sbzfp6qn5rplxbv2dth-372087379430.europe-west3.run.app',
  'https://ais-pre-oh2sbzfp6qn5rplxbv2dth-372087379430.europe-west3.run.app',
  'https://ais-mob-oh2sbzfp6qn5rplxbv2dth-372087379430.europe-west3.run.app',
] as const;

export function isAllowedDesktopAuthRelayOrigin(
  origin: string | undefined,
): boolean {
  if (!origin) return false;
  const trimmed = origin.trim().toLowerCase();
  if (isAllowedDesktopOrigin(trimmed)) return true;
  return DESKTOP_AUTH_BRIDGE_ORIGINS.some((allowed) => allowed === trimmed);
}

export function createDesktopCorsMiddleware(
  env: NodeJS.ProcessEnv = process.env,
): (req: Request, res: Response, next: NextFunction) => void {
  const desktopEnabled =
    env.POST_DESKTOP_MODE?.trim().toLowerCase() === 'true' ||
    env.HOST?.trim() === '127.0.0.1';

  return (req: Request, res: Response, next: NextFunction): void => {
    if (!desktopEnabled) {
      next();
      return;
    }
    const origin = typeof req.headers.origin === 'string' ? req.headers.origin : undefined;
    if (isAllowedDesktopOrigin(origin)) {
      res.setHeader('Access-Control-Allow-Origin', origin!);
      res.setHeader('Vary', 'Origin');
      res.setHeader('Access-Control-Allow-Methods', 'GET, POST, DELETE, OPTIONS');
      res.setHeader(
        'Access-Control-Allow-Headers',
        'Content-Type, Authorization, X-Editorial-Token, X-Desktop-Auth-Poll, X-Byok-Provider, X-Byok-Key, X-Byok-Base-Url, X-Byok-Model',
      );
      if (req.method === 'OPTIONS') {
        res.status(204).end();
        return;
      }
    }
    next();
  };
}

export function formatSidecarReadyLine(host: string, port: number): string {
  return `${SIDECAR_READY_PREFIX}${JSON.stringify({ host, port })}`;
}

export function parseSidecarReadyLine(
  line: string,
): { host: string; port: number } | null {
  const idx = line.indexOf(SIDECAR_READY_PREFIX);
  if (idx < 0) return null;
  const jsonPart = line.slice(idx + SIDECAR_READY_PREFIX.length).trim();
  try {
    const parsed = JSON.parse(jsonPart) as { host?: unknown; port?: unknown };
    if (
      typeof parsed.host === 'string' &&
      typeof parsed.port === 'number' &&
      Number.isInteger(parsed.port) &&
      parsed.port > 0 &&
      parsed.port <= 65535
    ) {
      return { host: parsed.host, port: parsed.port };
    }
  } catch {
    return null;
  }
  return null;
}
