import crypto from 'node:crypto';
import dns from 'node:dns/promises';
import net from 'node:net';
import type { NextFunction, Request, Response as ExpressResponse } from 'express';

const BLOCKED_HOSTNAMES = new Set([
  'localhost',
  'localhost.localdomain',
  'ip6-localhost',
  'ip6-loopback',
  'metadata.google.internal',
  'metadata',
]);

function isPrivateOrReservedIpv4(ip: string): boolean {
  const parts = ip.split('.').map((p) => Number.parseInt(p, 10));
  if (parts.length !== 4 || parts.some((n) => Number.isNaN(n) || n < 0 || n > 255)) {
    return true;
  }
  const [a, b] = parts;
  if (a === 0 || a === 10 || a === 127) return true;
  if (a === 169 && b === 254) return true;
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 192 && b === 168) return true;
  if (a === 100 && b >= 64 && b <= 127) return true;
  if (a >= 224) return true;
  return false;
}

function isPrivateOrReservedIpv6(rawIp: string): boolean {
  const ip = rawIp.replace(/^\[|\]$/g, '').toLowerCase();
  if (ip === '::' || ip === '::1') return true;
  if (ip.startsWith('::ffff:')) {
    const mappedV4 = ip.slice(7);
    if (net.isIPv4(mappedV4)) {
      return isPrivateOrReservedIpv4(mappedV4);
    }
  }
  if (ip.startsWith('fc') || ip.startsWith('fd')) return true;
  if (ip.startsWith('fe8') || ip.startsWith('fe9') || ip.startsWith('fea') || ip.startsWith('feb')) {
    return true;
  }
  if (ip.startsWith('ff')) return true;
  return false;
}

export function isPrivateOrReservedIp(rawIp: string): boolean {
  const cleaned = rawIp.replace(/^\[|\]$/g, '').trim();
  const ipType = net.isIP(cleaned);
  if (ipType === 4) {
    return isPrivateOrReservedIpv4(cleaned);
  }
  if (ipType === 6) {
    return isPrivateOrReservedIpv6(cleaned);
  }
  return true;
}

export function isSafePublicHttpUrl(rawUrl: string): boolean {
  const trimmed = rawUrl.trim();
  if (!trimmed || trimmed.length > 2048) return false;

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return false;
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return false;
  }
  if (parsed.username || parsed.password) {
    return false;
  }

  const host = parsed.hostname.replace(/^\[|\]$/g, '').toLowerCase();
  if (!host) return false;
  if (
    BLOCKED_HOSTNAMES.has(host) ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    host.endsWith('.localhost')
  ) {
    return false;
  }

  const ipType = net.isIP(host);
  if (ipType === 4) {
    return !isPrivateOrReservedIpv4(host);
  }
  if (ipType === 6) {
    return !isPrivateOrReservedIpv6(host);
  }

  return host.includes('.');
}

export type DnsLookupFn = (
  hostname: string,
) => Promise<Array<{ address: string }>>;

const defaultDnsLookup: DnsLookupFn = async (hostname: string) => {
  const records = await dns.lookup(hostname, { all: true });
  return records.map((rec) => ({ address: rec.address }));
};

export async function resolveAndValidatePublicUrl(
  rawUrl: string,
  lookupFn: DnsLookupFn = defaultDnsLookup,
): Promise<{ ok: boolean; parsed?: URL }> {
  if (!isSafePublicHttpUrl(rawUrl)) {
    return { ok: false };
  }
  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    return { ok: false };
  }

  const host = parsed.hostname.replace(/^\[|\]$/g, '').toLowerCase();
  if (net.isIP(host) !== 0) {
    return isPrivateOrReservedIp(host) ? { ok: false } : { ok: true, parsed };
  }

  try {
    const records = await lookupFn(host);
    if (!Array.isArray(records) || records.length === 0) {
      return { ok: false };
    }
    for (const record of records) {
      if (!record?.address || isPrivateOrReservedIp(record.address)) {
        return { ok: false };
      }
    }
    return { ok: true, parsed };
  } catch {
    return { ok: false };
  }
}

export interface SafeFetchOptions {
  timeoutMs?: number;
  headers?: Record<string, string>;
  maxRedirects?: number;
  fetchImpl?: typeof fetch;
  lookupFn?: DnsLookupFn;
}

const REDIRECT_STATUSES = new Set([301, 302, 303, 307, 308]);
const SENSITIVE_REDIRECT_HEADERS = new Set([
  'authorization',
  'proxy-authorization',
  'cookie',
  'x-api-key',
  'x-goog-api-key',
  'x-byok-key',
]);

function stripSensitiveHeaders(headers: Record<string, string>): Record<string, string> {
  const clean: Record<string, string> = {};
  for (const [key, value] of Object.entries(headers)) {
    if (!SENSITIVE_REDIRECT_HEADERS.has(key.toLowerCase())) {
      clean[key] = value;
    }
  }
  return clean;
}

export async function fetchPublicUrlSafe(
  rawUrl: string,
  options: SafeFetchOptions = {},
): Promise<Response | null> {
  const timeoutMs = options.timeoutMs ?? 2400;
  const maxRedirects = Math.max(0, Math.min(5, options.maxRedirects ?? 3));
  const fetchFn = options.fetchImpl ?? fetch;
  let currentUrl = rawUrl.trim();
  let currentHeaders: Record<string, string> = options.headers ? { ...options.headers } : {};

  for (let hop = 0; hop <= maxRedirects; hop += 1) {
    const check = await resolveAndValidatePublicUrl(currentUrl, options.lookupFn);
    if (!check.ok || !check.parsed) {
      return null;
    }

    const res = await fetchFn(check.parsed.toString(), {
      headers: currentHeaders,
      redirect: 'manual',
      signal: AbortSignal.timeout(timeoutMs),
    });

    if (REDIRECT_STATUSES.has(res.status)) {
      const location = res.headers.get('location');
      if (!location || hop >= maxRedirects) {
        return null;
      }
      let nextParsed: URL;
      try {
        nextParsed = new URL(location, check.parsed);
      } catch {
        return null;
      }
      // Never forward API keys or session credentials across origins on redirect
      if (nextParsed.origin !== check.parsed.origin) {
        currentHeaders = stripSensitiveHeaders(currentHeaders);
      }
      currentUrl = nextParsed.toString();
      continue;
    }

    if (res.url && !isSafePublicHttpUrl(res.url)) {
      return null;
    }
    return res;
  }

  return null;
}

export function sanitizeTextForLog(input: string): string {
  return input
    .replace(/AIza[0-9A-Za-z_-]{20,}/g, '[REDACTED_GEMINI_KEY]')
    .replace(/sk-(?:ant-|proj-|svcacct-|or-v1-)?[0-9A-Za-z_-]{16,}/g, '[REDACTED_API_KEY]')
    .replace(/(?:gsk_|xai-|nvapi-|csk-|hf_|pplx-|r8_|fw_|tgp_v1_)[0-9A-Za-z_-]{12,}/g, '[REDACTED_API_KEY]')
    .replace(/(?:github_pat_|ghp_)[0-9A-Za-z_-]{16,}/g, '[REDACTED_API_KEY]')
    .replace(/Bearer\s+[0-9A-Za-z._-]{12,}/gi, 'Bearer [REDACTED]')
    .replace(/((?:x-byok-key|x-goog-api-key|x-api-key)\s*[:=]\s*)[^\s,;]+/gi, '$1[REDACTED]')
    .replace(/([?&](?:api_)?key=)[^&\s"']+/gi, '$1[REDACTED]');
}

export interface RateLimiterOptions {
  windowMs: number;
  maxRequests: number;
}

export type RateLimiter = ReturnType<typeof createSlidingWindowRateLimiter>;

export function createSlidingWindowRateLimiter(options: RateLimiterOptions) {
  const windowMs = Math.max(1000, options.windowMs);
  const maxRequests = Math.max(1, options.maxRequests);
  const buckets = new Map<string, number[]>();

  const check = (clientKey: string, now = Date.now()): { allowed: boolean; retryAfterSec: number; remaining: number } => {
    const cutoff = now - windowMs;
    const prev = buckets.get(clientKey) ?? [];
    const active = prev.filter((ts) => ts > cutoff);

    if (active.length >= maxRequests) {
      const oldest = active[0] ?? now;
      const retryAfterSec = Math.max(1, Math.ceil((oldest + windowMs - now) / 1000));
      buckets.set(clientKey, active);
      return { allowed: false, retryAfterSec, remaining: 0 };
    }

    active.push(now);
    buckets.set(clientKey, active);

    // Prevent unbounded memory growth across ephemeral keys
    if (buckets.size > 2000) {
      const firstKey = buckets.keys().next().value;
      if (firstKey !== undefined) {
        buckets.delete(firstKey);
      }
    }

    return {
      allowed: true,
      retryAfterSec: 0,
      remaining: Math.max(0, maxRequests - active.length),
    };
  };

  const middleware = (req: Request, res: ExpressResponse, next: NextFunction): void => {
    const clientIp = req.ip || req.socket?.remoteAddress || 'unknown';
    const result = check(clientIp);
    res.setHeader('X-RateLimit-Limit', String(maxRequests));
    res.setHeader('X-RateLimit-Remaining', String(result.remaining));
    if (!result.allowed) {
      res.setHeader('Retry-After', String(result.retryAfterSec));
      res.status(429).json({
        error: `تم تجاوز الحد المسموح للطلبات حالياً. يرجى المحاولة بعد ${result.retryAfterSec} ثانية.`,
      });
      return;
    }
    next();
  };

  return { check, middleware };
}

export function verifyAccessKeyIfConfigured(req: Request, res: ExpressResponse, next: NextFunction): void {
  const expectedKey = process.env.EDITORIAL_ACCESS_KEY?.trim();
  if (!expectedKey) {
    next();
    return;
  }

  const authHeader = req.headers.authorization ?? '';
  const bearer = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  const headerToken = typeof req.headers['x-editorial-token'] === 'string'
    ? req.headers['x-editorial-token'].trim()
    : '';
  const provided = bearer || headerToken;

  if (!provided) {
    res.status(401).json({
      errorCode: 'ACCESS_GATE_REQUIRED',
      error: 'الوصول مقيّد: يتطلب مفتاح وصول صالح في الترويسة.',
    });
    return;
  }

  const expectedBuf = Buffer.from(expectedKey, 'utf8');
  const providedBuf = Buffer.from(provided, 'utf8');
  if (
    expectedBuf.length !== providedBuf.length ||
    !crypto.timingSafeEqual(expectedBuf, providedBuf)
  ) {
    res.status(403).json({
      errorCode: 'ACCESS_GATE_REQUIRED',
      error: 'مفتاح الوصول غير صحيح.',
    });
    return;
  }

  next();
}

export function securityHeadersMiddleware(_req: Request, res: ExpressResponse, next: NextFunction): void {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  res.setHeader('X-DNS-Prefetch-Control', 'off');
  res.setHeader('Cross-Origin-Opener-Policy', 'same-origin-allow-popups');
  if (process.env.NODE_ENV === 'production') {
    res.setHeader(
      'Strict-Transport-Security',
      'max-age=31536000; includeSubDomains',
    );
  }
  next();
}
