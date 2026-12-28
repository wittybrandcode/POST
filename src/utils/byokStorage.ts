import type { AiProviderSelection } from '../types/editorial';

export type ByokProviderId = Exclude<AiProviderSelection, 'auto'>;

export interface ByokProfile {
  id: string;
  label: string;
  provider: ByokProviderId;
  apiKey: string;
  baseUrl?: string;
  model?: string;
  updatedAt: number;
}

export interface ByokConfig {
  enabled: boolean;
  activeProvider: ByokProviderId;
  apiKey: string;
  baseUrl: string;
  model: string;
  profiles: ByokProfile[];
}

export const BYOK_STORAGE_KEY = 'post_byok_config_v1';

export interface ByokPresetOption {
  id: string;
  label: string;
  provider: ByokProviderId;
  baseUrl: string;
  keyHintUrl: string;
  keyHintLabel: string;
  defaultModel: string;
  requiresKey: boolean;
}

export const BYOK_PRESETS: ByokPresetOption[] = [
  {
    id: 'gemini',
    label: 'Google Gemini',
    provider: 'gemini',
    baseUrl: '',
    keyHintUrl: 'https://aistudio.google.com/apikey',
    keyHintLabel: 'الحصول على مفتاح Gemini',
    defaultModel: 'gemini-3.5-flash',
    requiresKey: true,
  },
  {
    id: 'openrouter',
    label: 'OpenRouter (كل النماذج)',
    provider: 'openrouter',
    baseUrl: 'https://openrouter.ai/api/v1',
    keyHintUrl: 'https://openrouter.ai/keys',
    keyHintLabel: 'الحصول على مفتاح OpenRouter',
    defaultModel: 'google/gemini-2.5-flash',
    requiresKey: true,
  },
  {
    id: 'openai',
    label: 'OpenAI (GPT)',
    provider: 'openai',
    baseUrl: 'https://api.openai.com/v1',
    keyHintUrl: 'https://platform.openai.com/api-keys',
    keyHintLabel: 'مفتاح OpenAI',
    defaultModel: 'gpt-4o',
    requiresKey: true,
  },
  {
    id: 'anthropic',
    label: 'Anthropic Claude',
    provider: 'anthropic',
    baseUrl: 'https://api.anthropic.com',
    keyHintUrl: 'https://console.anthropic.com/settings/keys',
    keyHintLabel: 'مفتاح Anthropic',
    defaultModel: 'claude-sonnet-4-20250514',
    requiresKey: true,
  },
  {
    id: 'deepseek',
    label: 'DeepSeek',
    provider: 'openai',
    baseUrl: 'https://api.deepseek.com/v1',
    keyHintUrl: 'https://platform.deepseek.com/api_keys',
    keyHintLabel: 'مفتاح DeepSeek',
    defaultModel: 'deepseek-chat',
    requiresKey: true,
  },
  {
    id: 'groq',
    label: 'Groq (سريع ومجاني)',
    provider: 'openai',
    baseUrl: 'https://api.groq.com/openai/v1',
    keyHintUrl: 'https://console.groq.com/keys',
    keyHintLabel: 'مفتاح Groq',
    defaultModel: 'llama-3.3-70b-versatile',
    requiresKey: true,
  },
  {
    id: 'xai',
    label: 'xAI (Grok)',
    provider: 'openai',
    baseUrl: 'https://api.x.ai/v1',
    keyHintUrl: 'https://console.x.ai/',
    keyHintLabel: 'مفتاح xAI',
    defaultModel: 'grok-3-mini',
    requiresKey: true,
  },
  {
    id: 'ollama',
    label: 'Ollama / محلي (Self-Hosted)',
    provider: 'openai',
    baseUrl: 'http://localhost:11434/v1',
    keyHintUrl: 'https://ollama.com/download',
    keyHintLabel: 'تنزيل Ollama',
    defaultModel: 'qwen2.5:14b',
    requiresKey: false,
  },
];

export function createEmptyByokConfig(): ByokConfig {
  return {
    enabled: false,
    activeProvider: 'gemini',
    apiKey: '',
    baseUrl: '',
    model: '',
    profiles: [],
  };
}

function isValidProviderId(value: unknown): value is ByokProviderId {
  return (
    value === 'gemini' ||
    value === 'openai' ||
    value === 'anthropic' ||
    value === 'openrouter'
  );
}

export function loadByokConfig(): ByokConfig {
  if (typeof window === 'undefined') return createEmptyByokConfig();
  try {
    const raw = window.localStorage.getItem(BYOK_STORAGE_KEY);
    if (!raw) return createEmptyByokConfig();
    const parsed = JSON.parse(raw) as Partial<ByokConfig>;
    const profiles = Array.isArray(parsed.profiles)
      ? parsed.profiles
          .filter(
            (p): p is ByokProfile =>
              Boolean(p) &&
              typeof p.id === 'string' &&
              typeof p.label === 'string' &&
              isValidProviderId(p.provider) &&
              typeof p.apiKey === 'string',
          )
          .slice(0, 12)
      : [];
    return {
      enabled: Boolean(parsed.enabled),
      activeProvider: isValidProviderId(parsed.activeProvider)
        ? parsed.activeProvider
        : 'gemini',
      apiKey: typeof parsed.apiKey === 'string' ? parsed.apiKey.trim() : '',
      baseUrl: typeof parsed.baseUrl === 'string' ? parsed.baseUrl.trim() : '',
      model: typeof parsed.model === 'string' ? parsed.model.trim() : '',
      profiles,
    };
  } catch {
    return createEmptyByokConfig();
  }
}

export function saveByokConfig(config: ByokConfig): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(BYOK_STORAGE_KEY, JSON.stringify(config));
  } catch {
    // Ignore storage quota errors safely
  }
}

export function clearByokConfig(): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(BYOK_STORAGE_KEY);
  } catch {
    // Ignore storage errors safely
  }
}

export function buildByokHeadersFromConfig(
  config: ByokConfig,
): Record<string, string> {
  if (!config.enabled) return {};
  const trimmedKey = config.apiKey.trim();
  const trimmedBase = config.baseUrl.trim();
  const isLocal = /^https?:\/\/(?:localhost|127\.0\.0\.1|\[\:\:1\])/i.test(
    trimmedBase,
  );
  if (!trimmedKey && !isLocal) return {};

  const headers: Record<string, string> = {
    'x-byok-provider': config.activeProvider,
  };
  if (trimmedKey) headers['x-byok-key'] = trimmedKey;
  if (trimmedBase) headers['x-byok-base-url'] = trimmedBase;
  if (config.model.trim()) headers['x-byok-model'] = config.model.trim();
  return headers;
}

export function buildByokHeaders(): Record<string, string> {
  return buildByokHeadersFromConfig(loadByokConfig());
}

/** Ensures exported backups or debug objects never accidentally carry user API keys. */
export function redactSecretsForExport<T extends Record<string, unknown>>(
  payload: T,
): T {
  const clone = { ...payload };
  delete clone.apiKey;
  delete clone.byok;
  delete clone[BYOK_STORAGE_KEY];
  return clone;
}

/** Detects the likely AI provider preset from a pasted API key prefix. */
export function detectProviderFromApiKey(
  rawKey: string,
): ByokPresetOption | null {
  const trimmed = rawKey.trim();
  if (trimmed.length < 6) return null;

  let presetId: string | null = null;
  if (trimmed.startsWith('AIza')) {
    presetId = 'gemini';
  } else if (trimmed.startsWith('sk-ant-')) {
    presetId = 'anthropic';
  } else if (trimmed.startsWith('sk-or-')) {
    presetId = 'openrouter';
  } else if (trimmed.startsWith('gsk_')) {
    presetId = 'groq';
  } else if (trimmed.startsWith('xai-')) {
    presetId = 'xai';
  } else if (trimmed.startsWith('sk-')) {
    presetId = 'openai';
  }

  if (!presetId) return null;
  return BYOK_PRESETS.find((preset) => preset.id === presetId) ?? null;
}

/** Returns true when BYOK mode is enabled with a usable key or local endpoint. */
export function isByokConfigActive(config: ByokConfig): boolean {
  return Object.keys(buildByokHeadersFromConfig(config)).length > 0;
}
