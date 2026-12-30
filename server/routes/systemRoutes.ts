import fs from 'node:fs';
import path from 'node:path';
import type { Express, Request, Response } from 'express';
import { APP_RELEASE_LABEL, APP_VERSION } from '../../src/constants/version.ts';
import type { EditorialRuleFile } from '../../src/types/editorial.ts';
import {
  connectAndVerifyProvider,
  getPublicProvidersInfo,
  testConfiguredProvider,
} from '../aiProvider.ts';
import { getProviderConfigs } from '../providers/config.ts';
import {
  inspectByokHeaders,
  isLocalLlmAllowed,
  listModelsForProvider,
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
      const byokCheck = inspectByokHeaders(req.headers);
      const parsed = parseProviderTestBody(req.body);
      if (byokCheck.error) {
        const providerFallback = (
          parsed.provider === 'openai' ||
          parsed.provider === 'anthropic' ||
          parsed.provider === 'openrouter' ||
          parsed.provider === 'gemini'
            ? parsed.provider
            : 'gemini'
        );
        res.status(byokCheck.error.status).json({
          ok: false,
          configured: false,
          provider: providerFallback,
          message: byokCheck.error.message,
        });
        return;
      }
      const result = await testConfiguredProvider({ ...parsed, byok: byokCheck.byok });
      res.json(result);
    },
  );

  app.post(
    '/api/providers/models',
    verifyAccessKeyIfConfigured,
    deps.providerTestRateLimiter.middleware,
    async (req: Request, res: Response) => {
      const byokCheck = inspectByokHeaders(req.headers);
      if (byokCheck.error) {
        res.status(byokCheck.error.status).json({
          ok: false,
          models: [],
          message: byokCheck.error.message,
        });
        return;
      }
      if (!byokCheck.byok) {
        const requestedProvider =
          typeof req.body?.provider === 'string'
            ? req.body.provider.trim().toLowerCase()
            : '';
        const serverConfigs = getProviderConfigs();
        const serverCfg =
          (requestedProvider
            ? serverConfigs.find((c) => c.id === requestedProvider && c.apiKey)
            : null) ?? serverConfigs.find((c) => c.apiKey);

        if (!serverCfg || !serverCfg.apiKey) {
          res.status(400).json({
            ok: false,
            models: [],
            message: 'يرجى إدخال مفتاح API ومزود صالح أولاً لجلب النماذج من حسابك.',
          });
          return;
        }
        const serverResult = await listModelsForProvider({
          provider: serverCfg.id,
          apiKey: serverCfg.apiKey,
          baseUrl: serverCfg.baseUrl,
        });
        res.json(serverResult);
        return;
      }
      const result = await listModelsForProvider({
        provider: byokCheck.byok.provider,
        apiKey: byokCheck.byok.apiKey,
        baseUrl: byokCheck.byok.baseUrl,
      });
      res.json(result);
    },
  );

  app.post(
    '/api/providers/connect',
    verifyAccessKeyIfConfigured,
    deps.providerTestRateLimiter.middleware,
    async (req: Request, res: Response) => {
      const byokCheck = inspectByokHeaders(req.headers);
      const parsed = parseProviderTestBody(req.body);
      if (byokCheck.error) {
        const errorCode =
          byokCheck.error.code === 'LOCAL_LLM_BLOCKED'
            ? 'local_blocked'
            : byokCheck.error.code === 'MISSING_KEY'
              ? 'missing_key'
              : 'bad_request';
        res.status(byokCheck.error.status).json({
          ok: false,
          configured: false,
          errorCode,
          provider:
            parsed.provider === 'openai' ||
            parsed.provider === 'anthropic' ||
            parsed.provider === 'openrouter' ||
            parsed.provider === 'gemini'
              ? parsed.provider
              : 'gemini',
          models: [],
          editorialModelsCount: 0,
          totalModelsCount: 0,
          message: byokCheck.error.message,
        });
        return;
      }

      const result = await connectAndVerifyProvider({
        provider: parsed.provider,
        model: parsed.model,
        compatiblePreset: parsed.compatiblePreset,
        byok: byokCheck.byok,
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
