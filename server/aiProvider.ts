import type {
  ConnectProviderResponse,
  ProviderErrorCode,
} from '../src/utils/apiKeyManager.ts';
import {
  isUsableEditorialModel,
  pickBestDefaultModel,
} from '../src/utils/modelCatalog.ts';
import { sanitizeTextForLog } from './security.ts';
import { listModelsForProvider, type ByokOverride } from './byok.ts';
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
  timeoutMs?: number;
}): Promise<{
  ok: boolean;
  configured: boolean;
  provider: AiProviderId;
  model?: string;
  latencyMs?: number;
  errorStatus?: number;
  errorCode: ProviderErrorCode;
  message: string;
}> {
  const effectiveByok = params.byok ?? null;
  const providerId = (effectiveByok?.provider ?? params.provider?.trim().toLowerCase()) as AiProviderId;
  if (!VALID_PROVIDER_IDS.includes(providerId)) {
    return {
      ok: false,
      configured: false,
      provider: 'gemini',
      errorStatus: 400,
      errorCode: 'bad_request',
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
      errorStatus: 400,
      errorCode: 'missing_key',
      message: `المفتاح (${baseCfg?.secretEnvName ?? ''}) غير مضاف بعد. أضفه من نافذة «إعدادات الذكاء والمفاتيح» أو في إعدادات الخادم.`,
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
  const timer = setTimeout(() => controller.abort(), params.timeoutMs ?? 12_000);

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
      errorCode: 'ok',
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
      errorStatus: formatted.status,
      errorCode: formatted.errorCode,
      message: formatted.message,
    };
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Atomic 1-roundtrip provider connection flow:
 * 1) Fetches the live model list from the provider.
 * 2) Filters to editorial text/chat models and picks the strongest default.
 * 3) Runs a real live completion check (so public catalogs never spoof a green key).
 * 4) If the chosen model is unavailable (not an auth error), retries once with the top usable alternative.
 */
export async function connectAndVerifyProvider(params: {
  provider?: string;
  model?: string;
  compatiblePreset?: string;
  byok?: ByokOverride | null;
  listModelsFn?: typeof listModelsForProvider;
  testProviderFn?: typeof testConfiguredProvider;
}): Promise<ConnectProviderResponse> {
  const effectiveByok = params.byok ?? null;
  const requestedId = (effectiveByok?.provider ?? params.provider ?? '').trim().toLowerCase();
  const configs = getProviderConfigs();
  const serverCfg =
    (requestedId
      ? configs.find((c) => c.id === requestedId && c.apiKey)
      : null) ?? configs.find((c) => c.apiKey);

  const resolvedProviderId = (
    effectiveByok?.provider ??
    serverCfg?.id ??
    (VALID_PROVIDER_IDS.includes(requestedId as AiProviderId) ? requestedId : 'gemini')
  ) as AiProviderId;

  const baseCfg = configs.find((c) => c.id === resolvedProviderId);
  const apiKey = effectiveByok?.apiKey || serverCfg?.apiKey || '';
  if (!baseCfg || !apiKey) {
    return {
      ok: false,
      configured: false,
      errorCode: 'missing_key',
      provider: resolvedProviderId,
      models: [],
      editorialModelsCount: 0,
      totalModelsCount: 0,
      message: 'أضف مفتاح API أولاً لربط المزود وجلب النماذج تلقائياً.',
    };
  }

  const resolvedPreset = resolveCompatiblePreset(params.compatiblePreset);
  const baseUrl =
    effectiveByok?.baseUrl ||
    (resolvedProviderId === 'openai' &&
    resolvedPreset &&
    !process.env.OPENAI_BASE_URL?.trim()
      ? resolvedPreset.baseUrl
      : serverCfg?.baseUrl ?? baseCfg.baseUrl);

  const listFn = params.listModelsFn ?? listModelsForProvider;
  const testFn = params.testProviderFn ?? testConfiguredProvider;

  const modelsRes = await listFn({
    provider: resolvedProviderId,
    apiKey,
    baseUrl,
  });

  const rawModels = Array.isArray(modelsRes.models) ? modelsRes.models : [];
  const editorialModels = rawModels.filter(isUsableEditorialModel);

  // Stop immediately on hard authentication / local-block errors when discovering models
  if (!modelsRes.ok && rawModels.length === 0) {
    const msg = modelsRes.message || '';
    if (/غير صالح|صلاحية/.test(msg)) {
      return {
        ok: false,
        configured: true,
        errorCode: 'invalid_key',
        provider: resolvedProviderId,
        models: [],
        editorialModelsCount: 0,
        totalModelsCount: 0,
        message: msg,
      };
    }
    if (/ALLOW_LOCAL_LLM|معطّل/.test(msg)) {
      return {
        ok: false,
        configured: false,
        errorCode: 'local_blocked',
        provider: resolvedProviderId,
        models: [],
        editorialModelsCount: 0,
        totalModelsCount: 0,
        message: msg,
      };
    }
    if (/Ollama|LM Studio|المحلي/.test(msg)) {
      return {
        ok: false,
        configured: false,
        errorCode: 'local_offline',
        provider: resolvedProviderId,
        models: [],
        editorialModelsCount: 0,
        totalModelsCount: 0,
        message: msg,
      };
    }
  }

  const requestedModel =
    effectiveByok?.model ?? sanitizeRequestedModelName(params.model);
  const primaryCandidate =
    pickBestDefaultModel(
      editorialModels.length > 0 ? editorialModels : rawModels,
      requestedModel || baseCfg.model,
    ) ||
    requestedModel ||
    baseCfg.model;

  const makeProbeByok = (model: string): ByokOverride =>
    effectiveByok
      ? { ...effectiveByok, model }
      : {
          provider: resolvedProviderId,
          apiKey,
          ...(baseUrl ? { baseUrl } : {}),
          model,
        };

  const probeTimeoutMs = 6_500;
  let probe = await testFn({
    provider: resolvedProviderId,
    model: primaryCandidate,
    compatiblePreset: params.compatiblePreset,
    byok: makeProbeByok(primaryCandidate),
    timeoutMs: probeTimeoutMs,
  });

  let finalModel = primaryCandidate;
  const tried = new Set<string>([primaryCandidate]);
  const isRetryableFailure = (p: typeof probe) =>
    !p.ok &&
    (p.errorCode === 'model_unavailable' ||
      p.errorCode === 'bad_request' ||
      p.errorCode === 'timeout' ||
      (p.errorCode === 'server_error' && p.errorStatus === 503));

  // Auto-heal up to 3 alternative editorial models on unavailable, 503 overload, or timeout
  // (never retries on auth/quota failures so fake keys fail immediately).
  const maxAutoHealAttempts = 3;
  for (
    let attempt = 0;
    attempt < maxAutoHealAttempts &&
    isRetryableFailure(probe) &&
    editorialModels.length > 0;
    attempt += 1
  ) {
    const altCandidate = pickBestDefaultModel(
      editorialModels.filter((m) => !tried.has(m)),
    );
    if (!altCandidate) break;
    tried.add(altCandidate);
    const retryProbe = await testFn({
      provider: resolvedProviderId,
      model: altCandidate,
      compatiblePreset: params.compatiblePreset,
      byok: makeProbeByok(altCandidate),
      timeoutMs: probeTimeoutMs,
    });
    if (retryProbe.ok) {
      probe = retryProbe;
      finalModel = altCandidate;
      break;
    }
    // Stop early if we hit a hard auth/quota error during fallback
    if (!isRetryableFailure(retryProbe)) {
      probe = retryProbe;
      finalModel = altCandidate;
      break;
    }
  }

  if (probe.ok) {
    return {
      ok: true,
      configured: true,
      errorCode: 'ok',
      provider: resolvedProviderId,
      selectedModel: finalModel,
      latencyMs: probe.latencyMs,
      models: rawModels,
      editorialModelsCount: editorialModels.length,
      totalModelsCount: rawModels.length,
      message:
        editorialModels.length > 0
          ? `متصل وجاهز للتحرير · ${editorialModels.length} نموذج متاح`
          : `متصل وجاهز للتحرير (${finalModel})`,
    };
  }

  return {
    ok: false,
    configured: probe.configured,
    errorCode: probe.errorCode,
    provider: resolvedProviderId,
    selectedModel: finalModel,
    latencyMs: probe.latencyMs,
    models: rawModels,
    editorialModelsCount: editorialModels.length,
    totalModelsCount: rawModels.length,
    message: probe.message,
  };
}
