import 'dotenv/config';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import type { Request, Response } from 'express';
import { getPublicProvidersInfo } from './server/aiProvider.ts';
import { loadEditorialConstitutionRules } from './server/constitutionLoader.ts';
import { registerDesktopAuthRoutes } from './server/routes/desktopAuthRoutes.ts';
import { registerDocumentRoutes } from './server/routes/documentRoutes.ts';
import { registerEditorialRoutes } from './server/routes/editorialRoutes.ts';
import { registerSystemRoutes } from './server/routes/systemRoutes.ts';
import { registerTtsRoutes } from './server/routes/ttsRoutes.ts';
import { requestLoggerMiddleware } from './server/observability.ts';
import {
  createSlidingWindowRateLimiter,
  sanitizeTextForLog,
  securityHeadersMiddleware,
} from './server/security.ts';

import {
  createDesktopCorsMiddleware,
  formatSidecarReadyLine,
  resolveServerHost,
  resolveServerResourcesDir,
} from './server/desktopEnv.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT =
  process.env.PORT !== undefined && process.env.PORT.trim() !== ''
    ? Number(process.env.PORT)
    : 3000;
const HOST = resolveServerHost(process.env);
const RESOURCES_DIR = resolveServerResourcesDir(__dirname, process.env);
const RATE_LIMIT_RPM = Math.max(5, Number(process.env.RATE_LIMIT_RPM) || 30);

async function startServer(): Promise<void> {
  const startedAt = Date.now();
  const editorialRules = loadEditorialConstitutionRules(RESOURCES_DIR);
  console.log(`Loaded ${editorialRules.length} POST governance files from ${RESOURCES_DIR}.`);

  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);
  app.use(securityHeadersMiddleware);
  app.use(createDesktopCorsMiddleware(process.env));
  app.use(requestLoggerMiddleware);

  const uploadRateLimiter = createSlidingWindowRateLimiter({
    windowMs: 60_000,
    maxRequests: Math.max(10, RATE_LIMIT_RPM),
  });
  const chatRateLimiter = createSlidingWindowRateLimiter({
    windowMs: 60_000,
    maxRequests: RATE_LIMIT_RPM,
  });
  const imageRateLimiter = createSlidingWindowRateLimiter({
    windowMs: 60_000,
    maxRequests: RATE_LIMIT_RPM * 2,
  });
  const providerTestRateLimiter = createSlidingWindowRateLimiter({
    windowMs: 60_000,
    maxRequests: 15,
  });
  const desktopAuthRateLimiter = createSlidingWindowRateLimiter({
    windowMs: 60_000,
    maxRequests: 20,
  });
  const ttsRateLimiter = createSlidingWindowRateLimiter({
    windowMs: 60_000,
    maxRequests: Math.max(90, RATE_LIMIT_RPM * 4),
  });

  // Register raw upload route before JSON body parser
  registerDocumentRoutes(app, uploadRateLimiter);

  app.use(express.json({ limit: '2mb' }));

  const httpServer = http.createServer(app);
  const desktopAuthEnabled =
    process.env.POST_DESKTOP_MODE?.trim().toLowerCase() === 'true' ||
    HOST === '127.0.0.1';

  registerDesktopAuthRoutes(app, {
    desktopEnabled: desktopAuthEnabled,
    getBoundPort: () => {
      const address = httpServer.address();
      return address && typeof address === 'object' ? address.port : PORT;
    },
    rateLimiter: desktopAuthRateLimiter,
  });

  registerSystemRoutes(app, {
    rootDir: RESOURCES_DIR,
    startedAt,
    editorialRules,
    imageRateLimiter,
    providerTestRateLimiter,
  });
  registerEditorialRoutes(app, {
    editorialRules,
    chatRateLimiter,
  });
  registerTtsRoutes(app, {
    rateLimiter: ttsRateLimiter,
  });
  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const hmrDisabled = process.env.DISABLE_HMR === 'true';
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        allowedHosts: true,
        ws: { server: httpServer },
        hmr: hmrDisabled ? false : { server: httpServer },
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(RESOURCES_DIR, 'dist');
    app.get('/sw.js', (_req: Request, res: Response) => {
      const swPath = path.join(distDir, 'sw.js');
      if (fs.existsSync(swPath)) {
        res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
        res.sendFile(swPath);
      } else {
        res.status(404).type('text/plain').send('Not Found');
      }
    });
    app.use(express.static(distDir, { maxAge: '1d', index: false }));
    app.get('*', (req: Request, res: Response) => {
      const reqPath = req.path || '';
      if (
        reqPath.startsWith('/api/') ||
        reqPath.startsWith('/assets/') ||
        /\.(?:js|mjs|cjs|css|map|png|jpe?g|gif|svg|ico|webp|avif|woff2?|ttf|eot|json|webmanifest|wasm)$/i.test(reqPath)
      ) {
        res.status(404).type('text/plain').send('Not Found');
        return;
      }
      const indexHtml = path.join(distDir, 'index.html');
      if (fs.existsSync(indexHtml)) {
        res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
        res.sendFile(indexHtml);
      } else {
        res.status(404).send('Not Found');
      }
    });
  }

  httpServer.listen(Number.isFinite(PORT) ? PORT : 3000, HOST, () => {
    const address = httpServer.address();
    const boundPort =
      address && typeof address === 'object' ? address.port : PORT;
    const providerInfo = getPublicProvidersInfo();
    const configured = providerInfo.providers
      .filter((p) => p.configured)
      .map((p) => `${p.id}(${p.model})`)
      .join(', ');
    console.log(
      `POST editorial server listening on http://${HOST}:${boundPort} | Providers: ${configured || 'NONE'}`,
    );
    console.log(formatSidecarReadyLine(HOST, boundPort));
  });

  const gracefulShutdown = (signal: string) => {
    console.log(`Received ${signal}, shutting down POST editorial server cleanly...`);
    httpServer.close(() => {
      process.exit(0);
    });
    setTimeout(() => process.exit(0), 5000).unref();
  };

  process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));
  process.on('SIGINT', () => gracefulShutdown('SIGINT'));
}

startServer().catch((err) => {
  console.error('Failed to start POST server:', sanitizeTextForLog(String(err)));
  process.exit(1);
});
