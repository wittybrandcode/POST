import fs from 'node:fs';
import path from 'node:path';
import type { Express, Request, Response } from 'express';
import { APP_RELEASE_LABEL, APP_VERSION } from '../../src/constants/version.ts';
import type { EditorialRuleFile } from '../../src/types/editorial.ts';
import {
  getPublicProvidersInfo,
  testConfiguredProvider,
} from '../aiProvider.ts';
import {
  isLocalLlmAllowed,
  listModelsForProvider,
  parseByokHeaders,
} from '../byok.ts';
import {
  getImageSearchCacheSize,
  searchInternetEditorialImages,
} from '../imageSearch.ts';
import {
  parseImageSearchQuery,
  parseProviderTestBody,
} from '../requestValidation.ts';
import { verifyAccessKeyIfConfigured } from '../security.ts';
import type { RateLimiter } from '../security.ts';
import { fetchDailyStudioBackdrops } from '../studioBackdrops.ts';
import { getWebResearchCacheSize } from '../webResearch.ts';

export interface SystemRoutesDeps {
  rootDir: string;
  startedAt: number;
  editorialRules: EditorialRuleFile[];
  imageRateLimiter: RateLimiter;
  providerTestRateLimiter: RateLimiter;
}

export function registerSystemRoutes(
  app: Express,
  deps: SystemRoutesDeps,
): void {
  app.get('/api/health', (_req: Request, res: Response) => {
    const providerSummary = getPublicProvidersInfo();
    const configuredProviders = providerSummary.providers.filter(
      (p) => p.configured,
    );
    const isProd = process.env.NODE_ENV === 'production';
    const distBuilt = fs.existsSync(
      path.resolve(deps.rootDir, 'dist', 'index.html'),
    );

    res.json({
      ok: configuredProviders.length > 0 && deps.editorialRules.length > 0,
      version: APP_RELEASE_LABEL,
      constitutionVersion: APP_VERSION,
      uptimeSec: Math.round((Date.now() - deps.startedAt) / 1000),
      nodeEnv: isProd ? 'production' : 'development',
      distBuilt,
      rulesCount: deps.editorialRules.length,
      defaultProvider: providerSummary.defaultProvider,
      configuredProvidersCount: configuredProviders.length,
      accessGateEnabled: Boolean(process.env.EDITORIAL_ACCESS_KEY?.trim()),
      byokEnabled: true,
      localLlmAllowed: isLocalLlmAllowed(),
      researchEngines: {
        searxngConfigured: Boolean(process.env.SEARXNG_BASE_URL?.trim()),
        gdeltEnabled: process.env.ENABLE_GDELT_RESEARCH?.trim().toLowerCase() !== 'false',
        tierAFeedsEnabled: process.env.ENABLE_TIER_A_FEEDS?.trim().toLowerCase() !== 'false',
      },
      cache: {
        webEntries: getWebResearchCacheSize(),
        imageEntries: getImageSearchCacheSize(),
      },
    });
  });

  app.get('/api/ready', (_req: Request, res: Response) => {
    const isProd = process.env.NODE_ENV === 'production';
    const distBuilt = fs.existsSync(
      path.resolve(deps.rootDir, 'dist', 'index.html'),
    );
    const rulesLoaded = deps.editorialRules.length > 0;
    const ready = rulesLoaded && (!isProd || distBuilt);
    res.status(ready ? 200 : 503).json({
      ready,
      version: APP_RELEASE_LABEL,
      constitutionVersion: APP_VERSION,
      rulesLoaded,
      rulesCount: deps.editorialRules.length,
      distBuilt,
      byokEnabled: true,
    });
  });

  app.get('/api/providers', (_req: Request, res: Response) => {
    res.json({
      ...getPublicProvidersInfo(),
      byokEnabled: true,
      localLlmAllowed: isLocalLlmAllowed(),
    });
  });

  app.post(
    '/api/providers/test',
    verifyAccessKeyIfConfigured,
    deps.providerTestRateLimiter.middleware,
    async (req: Request, res: Response) => {
      const byok = parseByokHeaders(req.headers);
      const parsed = parseProviderTestBody(req.body);
      const result = await testConfiguredProvider({ ...parsed, byok });
      res.json(result);
    },
  );

  app.post(
    '/api/providers/models',
    verifyAccessKeyIfConfigured,
    deps.providerTestRateLimiter.middleware,
    async (req: Request, res: Response) => {
      const byok = parseByokHeaders(req.headers);
      if (!byok) {
        res.status(400).json({
          ok: false,
          models: [],
          message: 'يرجى إدخال مفتاح API ومزود صالح أولاً لجلب النماذج من حسابك.',
        });
        return;
      }
      const result = await listModelsForProvider({
        provider: byok.provider,
        apiKey: byok.apiKey,
        baseUrl: byok.baseUrl,
      });
      res.json(result);
    },
  );

  app.get('/api/editorial/rules', (_req: Request, res: Response) => {
    res.json({ rules: deps.editorialRules });
  });

  app.get(
    '/api/editorial/images',
    verifyAccessKeyIfConfigured,
    deps.imageRateLimiter.middleware,
    async (req: Request, res: Response) => {
      const q = parseImageSearchQuery(req.query.q);
      if (!q) {
        res.json({ images: [] });
        return;
      }
      try {
        const images = await searchInternetEditorialImages(q, 6);
        res.json({ images });
      } catch {
        res.json({ images: [] });
      }
    },
  );

  app.get(
    '/api/studio/backdrops',
    deps.imageRateLimiter.middleware,
    async (req: Request, res: Response) => {
      const forceRefresh = req.query.refresh === '1';
      try {
        const payload = await fetchDailyStudioBackdrops(forceRefresh);
        res.json(payload);
      } catch {
        res.json({
          items: [],
          cachedAt: new Date().toISOString(),
          sources: { bing: 0, wikimedia: 0 },
        });
      }
    },
  );
}
