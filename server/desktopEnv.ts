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
    const resolvedEnv = path.resolve(envDir);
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
      res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
      res.setHeader(
        'Access-Control-Allow-Headers',
        'Content-Type, Authorization, X-Editorial-Token, X-Byok-Provider, X-Byok-Key, X-Byok-Base-Url, X-Byok-Model',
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
