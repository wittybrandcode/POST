import { sanitizeTextForLog } from './security.ts';
import type { ByokOverride } from './byok.ts';
import { streamWithAnthropic, testAnthropicProvider } from './providers/anthropic.ts';
import {
  buildProviderExecutionOrder,
  getProviderConfigs,
  getPublicProvidersInfo,
  resolveCompatiblePreset,
  resolveDefaultProviderId,
} from './providers/config.ts';
import { streamWithGemini, testGeminiProvider } from './providers/gemini.ts';
import {
  streamWithOpenAiCompatible,
  testOpenAiCompatibleProvider,
} from './providers/openaiCompatible.ts';
import {
  VALID_PROVIDER_IDS,
  type AiProviderId,
  type CompatiblePresetPublicInfo,
  type OpenAiCompatiblePreset,
  type ProviderMessage,
  type ProviderRuntimeConfig,
  type PublicAiProviderInfo,
  type StreamGenerationParams,
  type StreamGenerationResult,
} from './providers/types.ts';
import {
  formatProviderErrorMessage,
  getAnthropicMaxTokens,
  isTransientProviderError,
  sanitizeRequestedModelName,
} from './providers/utils.ts';

export type {
  AiProviderId,
  CompatiblePresetPublicInfo,
  OpenAiCompatiblePreset,
  ProviderMessage,
  PublicAiProviderInfo,
  StreamGenerationParams,
  StreamGenerationResult,
};

export {
  buildProviderExecutionOrder,
  formatProviderErrorMessage,
  getAnthropicMaxTokens,
  getPublicProvidersInfo,
  resolveCompatiblePreset,
  resolveDefaultProviderId,
  sanitizeRequestedModelName,
};

async function runSingleProvider(
  cfg: ProviderRuntimeConfig,
  params: StreamGenerationParams,
): Promise<StreamGenerationResult> {
  switch (cfg.id) {
    case 'gemini':
      return streamWithGemini(cfg, params);
    case 'openai':
    case 'openrouter':
      return streamWithOpenAiCompatible(cfg, params);
    case 'anthropic':
      return streamWithAnthropic(cfg, params);
  }
}

export async function generateWithConfiguredProvider(
  params: StreamGenerationParams,
): Promise<StreamGenerationResult> {
  const safeRequestedModel = sanitizeRequestedModelName(params.requestedModel);
  const resolvedPreset = resolveCompatiblePreset(params.compatiblePreset);

  // Stateless BYOK override: strictly use caller's own key/account with zero fallback to server env keys.
  if (params.byok) {
    const byok = params.byok;
    const baseCfg = getProviderConfigs().find((c) => c.id === byok.provider);
    if (!baseCfg) {
      throw new Error('NO_PROVIDER_CONFIGURED');
    }
    const effectiveBaseUrl =
      byok.baseUrl ||
      (byok.provider === 'openai' && resolvedPreset ? resolvedPreset.baseUrl : baseCfg.baseUrl);
    const cfg: ProviderRuntimeConfig = {
      ...baseCfg,
      apiKey: byok.apiKey,
      baseUrl: effectiveBaseUrl,
      model: byok.model || safeRequestedModel || baseCfg.model,
      label: byok.baseUrl ? `${baseCfg.label} (BYOK)` : baseCfg.label,
    };
    return runSingleProvider(cfg, params);
  }

  const ordered = buildProviderExecutionOrder(params.requestedProvider);
  if (ordered.length === 0) {
    throw new Error('NO_PROVIDER_CONFIGURED');
  }

  let lastError: unknown = null;

  for (let i = 0; i < ordered.length; i += 1) {
    const baseCfg = ordered[i];
    let cfg: ProviderRuntimeConfig =
      i === 0 && safeRequestedModel
        ? { ...baseCfg, model: safeRequestedModel }
        : { ...baseCfg };

    if (
      cfg.id === 'openai' &&
      resolvedPreset &&
      !process.env.OPENAI_BASE_URL?.trim()
    ) {
      cfg = {
        ...cfg,
        baseUrl: resolvedPreset.baseUrl,
        label: resolvedPreset.label,
      };
    }

    let emittedInAttempt = 0;
    try {
      const res = await runSingleProvider(cfg, {
        ...params,
        onChunk: (chunk) => {
          emittedInAttempt += chunk.length;
          params.onChunk(chunk);
        },
      });
      if (res.emittedChars > 0 || i === ordered.length - 1) {
        return res;
      }
    } catch (err) {
      lastError = err;
      const canTryNext =
        !params.abortSignal.aborted &&
        emittedInAttempt === 0 &&
        i < ordered.length - 1 &&
        isTransientProviderError(err);
      if (canTryNext) {
        console.warn(
          `[aiProvider] Failover from ${cfg.id} to ${ordered[i + 1].id}: ${sanitizeTextForLog(err instanceof Error ? err.message : String(err))}`,
        );
        continue;
      }
      throw err;
    }
  }

  throw lastError ?? new Error('ALL_PROVIDERS_FAILED');
}

export async function testConfiguredProvider(params: {
  provider: string;
  model?: string;
  compatiblePreset?: string;
  byok?: ByokOverride | null;
}): Promise<{
  ok: boolean;
  configured: boolean;
  provider: AiProviderId;
  model?: string;
  latencyMs?: number;
  message: string;
}> {
  const effectiveByok = params.byok ?? null;
  const providerId = (effectiveByok?.provider ?? params.provider?.trim().toLowerCase()) as AiProviderId;
  if (!VALID_PROVIDER_IDS.includes(providerId)) {
    return {
      ok: false,
      configured: false,
      provider: 'gemini',
      message: 'معرّف المزود غير صالح.',
    };
  }

  const baseCfg = getProviderConfigs().find((c) => c.id === providerId);
  const effectiveApiKey = effectiveByok?.apiKey || baseCfg?.apiKey || '';
  if (!baseCfg || !effectiveApiKey) {
    return {
      ok: false,
      configured: false,
      provider: providerId,
      message: `المفتاح (${baseCfg?.secretEnvName ?? ''}) غير مضاف بعد. أضفه من نافذة «إعدادات الذكاء» أو في إعدادات الخادم.`,
    };
  }

  const safeModel =
    effectiveByok?.model ??
    sanitizeRequestedModelName(params.model) ??
    baseCfg.model;
  const resolvedPreset = resolveCompatiblePreset(params.compatiblePreset);
  const effectiveBaseUrl =
    effectiveByok?.baseUrl ||
    (providerId === 'openai' &&
    resolvedPreset &&
    !process.env.OPENAI_BASE_URL?.trim()
      ? resolvedPreset.baseUrl
      : baseCfg.baseUrl);

  const startedAt = Date.now();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 12_000);

  try {
    if (providerId === 'gemini') {
      await testGeminiProvider(effectiveApiKey, safeModel, controller.signal);
    } else if (providerId === 'openai' || providerId === 'openrouter') {
      await testOpenAiCompatibleProvider(
        providerId,
        effectiveBaseUrl,
        effectiveApiKey,
        safeModel,
        controller.signal,
      );
    } else if (providerId === 'anthropic') {
      await testAnthropicProvider(
        effectiveBaseUrl,
        effectiveApiKey,
        safeModel,
        controller.signal,
      );
    }

    return {
      ok: true,
      configured: true,
      provider: providerId,
      model: safeModel,
      latencyMs: Date.now() - startedAt,
      message: `تم الاتصال بنجاح (${safeModel})`,
    };
  } catch (err) {
    const formatted = formatProviderErrorMessage(err);
    return {
      ok: false,
      configured: true,
      provider: providerId,
      model: safeModel,
      latencyMs: Date.now() - startedAt,
      message: formatted.message,
    };
  } finally {
    clearTimeout(timer);
  }
}
