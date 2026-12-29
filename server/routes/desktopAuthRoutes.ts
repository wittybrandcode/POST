import crypto from 'node:crypto';
import express, { type Express, type Request, type Response } from 'express';
import {
  isAllowedDesktopAuthRelayOrigin,
  isAllowedDesktopOrigin,
  isLoopbackRemoteAddress,
} from '../desktopEnv.ts';
import type { RateLimiter } from '../security.ts';

const SESSION_TTL_MS = 3 * 60_000;
const MAX_PENDING_SESSIONS = 5;
const MAX_ID_TOKEN_LEN = 8192;
const MAX_ACCESS_TOKEN_LEN = 4096;
const MAX_ERROR_CODE_LEN = 120;
const MAX_ERROR_MSG_LEN = 240;

interface DesktopAuthSession {
  sessionId: string;
  pollToken: string;
  status: 'pending' | 'ready' | 'error';
  createdAt: number;
  expiresAt: number;
  idToken?: string;
  accessToken?: string;
  errorCode?: string;
  errorMessage?: string;
}

export interface DesktopAuthStore {
  createSession(port: number): {
    sessionId: string;
    pollToken: string;
    browserUrl: string;
    expiresAt: number;
  };
  completeSession(
    sessionId: string,
    payload: {
      idToken?: string;
      accessToken?: string;
      errorCode?: string;
      errorMessage?: string;
    },
  ): { ok: boolean; status: number; error?: string };
  pollSession(
    sessionId: string,
    pollToken: string,
  ):
    | { status: 'pending' }
    | { status: 'ready'; idToken: string | null; accessToken: string | null }
    | { status: 'error'; errorCode: string; errorMessage: string }
    | { status: 'forbidden' }
    | { status: 'expired' };
  cancelSession(sessionId: string, pollToken: string): boolean;
  size(): number;
}

function timingSafeEqualStr(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

/**
 * In-memory, single-use session relay for RFC 8252 desktop system-browser Google Sign-In.
 * Tokens never touch disk, logs, localStorage, or browser query strings.
 */
export function createDesktopAuthStore(
  now: () => number = () => Date.now(),
): DesktopAuthStore {
  const sessions = new Map<string, DesktopAuthSession>();

  const prune = () => {
    const t = now();
    for (const [id, entry] of sessions.entries()) {
      if (entry.expiresAt <= t) {
        sessions.delete(id);
      }
    }
  };

  return {
    createSession(port: number) {
      prune();
      if (sessions.size >= MAX_PENDING_SESSIONS) {
        const oldestKey = sessions.keys().next().value;
        if (oldestKey !== undefined) {
          sessions.delete(oldestKey);
        }
      }
      const createdAt = now();
      const expiresAt = createdAt + SESSION_TTL_MS;
      const sessionId = crypto.randomBytes(24).toString('base64url');
      const pollToken = crypto.randomBytes(32).toString('base64url');

      sessions.set(sessionId, {
        sessionId,
        pollToken,
        status: 'pending',
        createdAt,
        expiresAt,
      });

      return {
        sessionId,
        pollToken,
        browserUrl: `http://localhost:${port}/desktop-auth?session=${encodeURIComponent(sessionId)}`,
        expiresAt,
      };
    },

    completeSession(sessionId, payload) {
      prune();
      const cleanId = sessionId.trim();
      if (!cleanId || cleanId.length > 128) {
        return { ok: false, status: 400, error: 'معرّف الجلسة غير صالح.' };
      }
      const entry = sessions.get(cleanId);
      if (!entry) {
        return { ok: false, status: 404, error: 'انتهت صلاحية جلسة تسجيل الدخول.' };
      }
      if (entry.status !== 'pending') {
        return { ok: false, status: 409, error: 'تم استخدام هذه الجلسة مسبقاً.' };
      }

      if (payload.errorCode || payload.errorMessage) {
        entry.status = 'error';
        entry.errorCode = (payload.errorCode ?? 'auth/desktop-failed').slice(
          0,
          MAX_ERROR_CODE_LEN,
        );
        entry.errorMessage = (payload.errorMessage ?? '').slice(0, MAX_ERROR_MSG_LEN);
        return { ok: true, status: 200 };
      }

      const idToken =
        typeof payload.idToken === 'string' ? payload.idToken.trim() : '';
      const accessToken =
        typeof payload.accessToken === 'string' ? payload.accessToken.trim() : '';

      if (!idToken && !accessToken) {
        return { ok: false, status: 400, error: 'بيانات التحقق من Google مفقودة.' };
      }
      if (idToken.length > MAX_ID_TOKEN_LEN || accessToken.length > MAX_ACCESS_TOKEN_LEN) {
        return { ok: false, status: 400, error: 'حجم بيانات التحقق غير مسموح.' };
      }

      entry.status = 'ready';
      entry.idToken = idToken || undefined;
      entry.accessToken = accessToken || undefined;
      return { ok: true, status: 200 };
    },

    pollSession(sessionId, pollToken) {
      prune();
      const cleanId = sessionId.trim();
      const cleanPoll = pollToken.trim();
      if (!cleanId || cleanId.length > 128) {
        return { status: 'expired' };
      }
      const entry = sessions.get(cleanId);
      if (!entry) {
        return { status: 'expired' };
      }
      if (!cleanPoll || !timingSafeEqualStr(entry.pollToken, cleanPoll)) {
        return { status: 'forbidden' };
      }
      if (entry.status === 'pending') {
        return { status: 'pending' };
      }

      // Single-use delivery: delete immediately upon retrieval
      sessions.delete(cleanId);

      if (entry.status === 'error') {
        return {
          status: 'error',
          errorCode: entry.errorCode ?? 'auth/desktop-failed',
          errorMessage: entry.errorMessage ?? '',
        };
      }

      return {
        status: 'ready',
        idToken: entry.idToken ?? null,
        accessToken: entry.accessToken ?? null,
      };
    },

    cancelSession(sessionId, pollToken) {
      prune();
      const entry = sessions.get(sessionId.trim());
      if (!entry) return false;
      if (!pollToken || !timingSafeEqualStr(entry.pollToken, pollToken.trim())) {
        return false;
      }
      sessions.delete(entry.sessionId);
      return true;
    },

    size() {
      prune();
      return sessions.size;
    },
  };
}

export interface RegisterDesktopAuthRoutesOptions {
  desktopEnabled: boolean;
  getBoundPort: () => number;
  rateLimiter: RateLimiter;
  store?: DesktopAuthStore;
}

export function registerDesktopAuthRoutes(
  app: Express,
  options: RegisterDesktopAuthRoutesOptions,
): void {
  if (!options.desktopEnabled) {
    return;
  }

  const store = options.store ?? createDesktopAuthStore();

  const ensureLoopback = (req: Request, res: Response): boolean => {
    const remoteIp = req.socket?.remoteAddress;
    if (!isLoopbackRemoteAddress(remoteIp)) {
      res.status(403).json({ error: 'هذه الواجهة متاحة محلياً على هذا الجهاز فقط.' });
      return false;
    }
    const origin = typeof req.headers.origin === 'string' ? req.headers.origin : undefined;
    if (origin && !isAllowedDesktopOrigin(origin)) {
      res.status(403).json({ error: 'مصدر الطلب غير مصرّح به.' });
      return false;
    }
    return true;
  };

  app.post('/api/auth/desktop/start', options.rateLimiter.middleware, (req: Request, res: Response) => {
    if (!ensureLoopback(req, res)) return;
    res.setHeader('Cache-Control', 'no-store');
    const port = options.getBoundPort();
    if (!Number.isInteger(port) || port <= 0 || port > 65535) {
      res.status(503).json({ error: 'الخادم المحلي غير جاهز بعد.' });
      return;
    }
    const created = store.createSession(port);
    res.status(200).json(created);
  });

  const ensureRelayLoopback = (req: Request, res: Response): string | null => {
    const remoteIp = req.socket?.remoteAddress;
    if (!isLoopbackRemoteAddress(remoteIp)) {
      res.status(403).json({ error: 'هذه الواجهة متاحة محلياً على هذا الجهاز فقط.' });
      return null;
    }
    const origin = typeof req.headers.origin === 'string' ? req.headers.origin : undefined;
    if (origin && !isAllowedDesktopAuthRelayOrigin(origin)) {
      res.status(403).json({ error: 'مصدر الطلب غير مصرّح به.' });
      return null;
    }
    if (origin) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Vary', 'Origin');
      res.setHeader('Access-Control-Allow-Private-Network', 'true');
    }
    return origin ?? '';
  };

  app.options('/api/auth/desktop/complete', (req: Request, res: Response) => {
    const origin = ensureRelayLoopback(req, res);
    if (origin === null) return;
    res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
    res.status(204).end();
  });

  app.post('/api/auth/desktop/complete', options.rateLimiter.middleware, (req: Request, res: Response) => {
    if (ensureRelayLoopback(req, res) === null) return;
    res.setHeader('Cache-Control', 'no-store');
    const body = (req.body ?? {}) as Record<string, unknown>;
    const sessionId = typeof body.sessionId === 'string' ? body.sessionId : '';
    const result = store.completeSession(sessionId, {
      idToken: typeof body.idToken === 'string' ? body.idToken : undefined,
      accessToken: typeof body.accessToken === 'string' ? body.accessToken : undefined,
      errorCode: typeof body.errorCode === 'string' ? body.errorCode : undefined,
      errorMessage: typeof body.errorMessage === 'string' ? body.errorMessage : undefined,
    });
    if (!result.ok) {
      res.status(result.status).json({ error: result.error });
      return;
    }
    res.status(200).json({ ok: true });
  });

  app.post(
    '/api/auth/desktop/complete-form',
    options.rateLimiter.middleware,
    express.urlencoded({ extended: false, limit: '32kb' }),
    (req: Request, res: Response) => {
      if (ensureRelayLoopback(req, res) === null) return;
      res.setHeader('Cache-Control', 'no-store');
      const body = (req.body ?? {}) as Record<string, unknown>;
      const sessionId = typeof body.sessionId === 'string' ? body.sessionId : '';
      const result = store.completeSession(sessionId, {
        idToken: typeof body.idToken === 'string' ? body.idToken : undefined,
        accessToken: typeof body.accessToken === 'string' ? body.accessToken : undefined,
        errorCode: typeof body.errorCode === 'string' ? body.errorCode : undefined,
        errorMessage: typeof body.errorMessage === 'string' ? body.errorMessage : undefined,
      });
      if (!result.ok) {
        res.redirect(303, '/desktop-auth?relayError=1');
        return;
      }
      res.redirect(303, '/desktop-auth?done=1');
    },
  );

  app.get('/api/auth/desktop/status', (req: Request, res: Response) => {
    if (!ensureLoopback(req, res)) return;
    res.setHeader('Cache-Control', 'no-store');
    const sessionId = typeof req.query.session === 'string' ? req.query.session : '';
    const pollToken =
      typeof req.headers['x-desktop-auth-poll'] === 'string'
        ? req.headers['x-desktop-auth-poll']
        : '';
    const result = store.pollSession(sessionId, pollToken);
    if (result.status === 'forbidden') {
      res.status(403).json({ status: 'forbidden' });
      return;
    }
    if (result.status === 'expired') {
      res.status(404).json({ status: 'expired' });
      return;
    }
    res.status(200).json(result);
  });

  app.delete('/api/auth/desktop/:sessionId', (req: Request, res: Response) => {
    if (!ensureLoopback(req, res)) return;
    res.setHeader('Cache-Control', 'no-store');
    const pollToken =
      typeof req.headers['x-desktop-auth-poll'] === 'string'
        ? req.headers['x-desktop-auth-poll']
        : '';
    store.cancelSession(req.params.sessionId ?? '', pollToken);
    res.status(200).json({ ok: true });
  });
}
