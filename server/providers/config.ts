import { isSafePublicHttpUrl } from '../security.ts';
import {
  OPENAI_COMPATIBLE_PRESETS,
  VALID_PROVIDER_IDS,
  type AiProviderId,
  type CompatiblePresetPublicInfo,
  type OpenAiCompatiblePreset,
  type ProviderRuntimeConfig,
  type PublicAiProviderInfo,
} from './types.ts';

export function getProviderConfigs(): ProviderRuntimeConfig[] {
  const geminiKey = process.env.GEMINI_API_KEY?.trim() ?? '';
  const openaiKey = process.env.OPENAI_API_KEY?.trim() ?? '';
  const anthropicKey = process.env.ANTHROPIC_API_KEY?.trim() ?? '';
  const openrouterKey = process.env.OPENROUTER_API_KEY?.trim() ?? '';

  const geminiModel = process.env.GEMINI_MODEL?.trim() || 'gemini-3.5-flash';
  const openaiModel = process.env.OPENAI_MODEL?.trim() || 'gpt-4o';
  const anthropicModel = process.env.ANTHROPIC_MODEL?.trim() || 'claude-sonnet-4-20250514';
  const openrouterModel = process.env.OPENROUTER_MODEL?.trim() || 'google/gemini-2.5-pro';

  return [
    {
      id: 'gemini',
      label: 'Google Gemini',
      model: geminiModel,
      fallbackModel: process.env.GEMINI_FALLBACK_MODEL?.trim() || 'gemini-3.6-flash',
      suggestedModels: Array.from(
        new Set([
          geminiModel,
          'gemini-3.5-flash',
          'gemini-3.6-flash',
          'gemini-4-hydrogen',
          'gemini-3.5-flash-lite',
        ]),
      ),
      secretEnvName: 'GEMINI_API_KEY',
      apiKey: geminiKey,
    },
    {
      id: 'openai',
      label: process.env.OPENAI_PROVIDER_LABEL?.trim() || 'OpenAI / متوافق',
      model: openaiModel,
      suggestedModels: Array.from(
        new Set([openaiModel, 'gpt-4o', 'gpt-4.1', 'deepseek-chat', 'deepseek-reasoner']),
      ),
      secretEnvName: 'OPENAI_API_KEY',
      apiKey: openaiKey,
      baseUrl: (process.env.OPENAI_BASE_URL?.trim() || 'https://api.openai.com/v1').replace(/\/+$/, ''),
    },
    {
      id: 'anthropic',
      label: 'Anthropic Claude',
      model: anthropicModel,
      suggestedModels: Array.from(
        new Set([
          anthropicModel,
          'claude-sonnet-4-20250514',
          'claude-3-7-sonnet-20250219',
          'claude-3-5-haiku-20241022',
        ]),
      ),
      secretEnvName: 'ANTHROPIC_API_KEY',
      apiKey: anthropicKey,
      baseUrl: (process.env.ANTHROPIC_BASE_URL?.trim() || 'https://api.anthropic.com').replace(/\/+$/, ''),
    },
    {
      id: 'openrouter',
      label: 'OpenRouter',
      model: openrouterModel,
      suggestedModels: Array.from(
        new Set([
          openrouterModel,
          'google/gemini-2.5-pro',
          'anthropic/claude-sonnet-4',
          'openai/gpt-4o',
          'deepseek/deepseek-chat',
        ]),
      ),
      secretEnvName: 'OPENROUTER_API_KEY',
      apiKey: openrouterKey,
      baseUrl: 'https://openrouter.ai/api/v1',
    },
  ];
}

export function resolveDefaultProviderId(): AiProviderId {
  const envDefault = process.env.AI_PROVIDER?.trim().toLowerCase() as AiProviderId | undefined;
  const configs = getProviderConfigs();
  if (envDefault && VALID_PROVIDER_IDS.includes(envDefault)) {
    const matched = configs.find((c) => c.id === envDefault);
    if (matched?.apiKey) return envDefault;
  }
  const firstConfigured = configs.find((c) => Boolean(c.apiKey));
  return firstConfigured?.id ?? 'gemini';
}

export function resolveCompatiblePreset(
  rawPreset: unknown,
): { id: OpenAiCompatiblePreset; label: string; baseUrl: string; models: string[] } | null {
  if (typeof rawPreset !== 'string') return null;
  const key = rawPreset.trim().toLowerCase() as OpenAiCompatiblePreset;
  if (!(key in OPENAI_COMPATIBLE_PRESETS)) return null;
  const entry = OPENAI_COMPATIBLE_PRESETS[key];
  if (!isSafePublicHttpUrl(entry.baseUrl)) return null;
  return { id: key, ...entry };
}

export function getPublicProvidersInfo(): {
  defaultProvider: AiProviderId;
  providers: PublicAiProviderInfo[];
  compatiblePresets: CompatiblePresetPublicInfo[];
  hasCustomOpenAiBaseUrl: boolean;
} {
  const configs = getProviderConfigs();
  const defaultProvider = resolveDefaultProviderId();
  return {
    defaultProvider,
    providers: configs.map((c) => ({
      id: c.id,
      label: c.label,
      model: c.model,
      suggestedModels: c.suggestedModels,
      secretEnvName: c.secretEnvName,
      configured: Boolean(c.apiKey),
      isDefault: c.id === defaultProvider,
    })),
    compatiblePresets: (
      Object.keys(OPENAI_COMPATIBLE_PRESETS) as OpenAiCompatiblePreset[]
    ).map((id) => ({
      id,
      label: OPENAI_COMPATIBLE_PRESETS[id].label,
      models: OPENAI_COMPATIBLE_PRESETS[id].models,
    })),
    hasCustomOpenAiBaseUrl: Boolean(process.env.OPENAI_BASE_URL?.trim()),
  };
}

export function buildProviderExecutionOrder(
  requestedProvider?: string,
): ProviderRuntimeConfig[] {
  const configs = getProviderConfigs().filter((c) => Boolean(c.apiKey));
  if (configs.length === 0) return [];

  const preferredId =
    requestedProvider &&
    requestedProvider !== 'auto' &&
    VALID_PROVIDER_IDS.includes(requestedProvider as AiProviderId)
      ? (requestedProvider as AiProviderId)
      : resolveDefaultProviderId();

  const preferred = configs.find((c) => c.id === preferredId);
  if (!preferred) return configs;

  return [preferred, ...configs.filter((c) => c.id !== preferred.id)];
}
