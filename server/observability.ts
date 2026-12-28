import crypto from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import { sanitizeTextForLog } from './security.ts';

export type LogLevel = 'info' | 'warn' | 'error';

export function createRequestId(incomingHeader?: string | string[]): string {
  const raw = Array.isArray(incomingHeader) ? incomingHeader[0] : incomingHeader;
  if (raw && /^[A-Za-z0-9._-]{8,64}$/.test(raw.trim())) {
    return raw.trim();
  }
  return crypto.randomUUID();
}

export function sanitizeLogFields(
  fields: Record<string, unknown>,
): Record<string, unknown> {
  const clean: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(fields)) {
    const lowerKey = key.toLowerCase();
    if (
      lowerKey.includes('key') ||
      lowerKey.includes('token') ||
      lowerKey.includes('secret') ||
      lowerKey.includes('authorization') ||
      lowerKey.includes('cookie') ||
      lowerKey.includes('password')
    ) {
      clean[key] = '[REDACTED]';
      continue;
    }
    if (typeof value === 'string') {
      clean[key] = sanitizeTextForLog(value);
    } else if (
      typeof value === 'number' ||
      typeof value === 'boolean' ||
      value === null
    ) {
      clean[key] = value;
    } else if (value !== undefined) {
      clean[key] = sanitizeTextForLog(String(value));
    }
  }
  return clean;
}

export function structuredLog(
  level: LogLevel,
  event: string,
  fields: Record<string, unknown> = {},
): string {
  const entry = {
    ts: new Date().toISOString(),
    level,
    event,
    ...sanitizeLogFields(fields),
  };
  const line = JSON.stringify(entry);
  if (level === 'error') {
    console.error(line);
  } else if (level === 'warn') {
    console.warn(line);
  } else {
    console.log(line);
  }
  return line;
}

export function requestLoggerMiddleware(
  req: Request,
  res: Response,
  next: NextFunction,
): void {
  const requestId = createRequestId(req.headers['x-request-id']);
  res.setHeader('X-Request-Id', requestId);
  const startedAt = Date.now();

  res.on('finish', () => {
    if (!req.path.startsWith('/api/')) return;
    if (req.path === '/api/health' || req.path === '/api/ready') return;
    const durationMs = Date.now() - startedAt;
    const level: LogLevel =
      res.statusCode >= 500 ? 'error' : res.statusCode >= 400 ? 'warn' : 'info';
    structuredLog(level, 'http_request', {
      requestId,
      method: req.method,
      path: req.path,
      status: res.statusCode,
      durationMs,
    });
  });

  next();
}

export interface RetryOptions {
  maxAttempts?: number;
  baseDelayMs?: number;
  shouldRetry?: (err: unknown, attempt: number) => boolean;
}

export async function withRetry<T>(
  operation: (attempt: number) => Promise<T>,
  options: RetryOptions = {},
): Promise<T> {
  const maxAttempts = Math.max(1, Math.min(5, options.maxAttempts ?? 3));
  const baseDelayMs = Math.max(10, options.baseDelayMs ?? 150);
  const shouldRetry =
    options.shouldRetry ??
    ((err: unknown) => {
      const msg = String(err ?? '').toLowerCase();
      return (
        msg.includes('429') ||
        msg.includes('502') ||
        msg.includes('503') ||
        msg.includes('504') ||
        msg.includes('timeout') ||
        msg.includes('econnreset') ||
        msg.includes('fetch failed')
      );
    });

  let lastError: unknown;
  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    try {
      return await operation(attempt);
    } catch (err) {
      lastError = err;
      if (attempt >= maxAttempts || !shouldRetry(err, attempt)) {
        throw err;
      }
      const jitter = Math.floor(Math.random() * 40);
      const delayMs = baseDelayMs * 2 ** (attempt - 1) + jitter;
      await new Promise((resolve) => setTimeout(resolve, delayMs));
    }
  }
  throw lastError;
}
