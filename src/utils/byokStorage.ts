import type { AiProviderSelection } from '../types/editorial';

export type ByokProviderId = Exclude<AiProviderSelection, 'auto'>;
export type ByokPresetTier = 'free' | 'freemium' | 'paid' | 'local';
export type ByokPresetCategory = 'flagship' | 'free_cloud' | 'local';
export type ByokPresetFilter = 'all' | 'free' | 'flagship' | 'local';

export const BYOK_MAX_PROFILES = 24;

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
  shortLabel: string;
  provider: ByokProviderId;
  baseUrl: string;
  keyHintUrl: string;
  keyHintLabel: string;
  defaultModel: string;
  suggestedModels: string[];
  requiresKey: boolean;
  tier: ByokPresetTier;
  tierBadgeAr: string;
  category: ByokPresetCategory;
  keyPrefixHint?: string;
  notesAr?: string;
}

/**
 * Providers that share the generic "sk-" key prefix with OpenAI.
 * When a user manually selects one of these and pastes an "sk-..." key,
 * auto-detection must NOT silently switch them back to OpenAI.
 */
export const SHARED_SK_PREFIX_PRESET_IDS = new Set<string>([
  'deepseek',
  'mistral',
  'together',
  'fireworks',
  'siliconflow',
  'sambanova',
  'cohere',
]);

export const BYOK_PRESETS: ByokPresetOption[] = [
  // --- Flagship & Universal Gateways ---
  {
    id: 'gemini',
    label: 'Google Gemini',
    shortLabel: 'Gemini',
    provider: 'gemini',
    baseUrl: '',
    keyHintUrl: 'https://aistudio.google.com/apikey',
    keyHintLabel: 'مفتاح مجاني من AI Studio',
    defaultModel: 'gemini-3-flash-preview',
    suggestedModels: [
      'gemini-3-flash-preview',
      'gemini-3.1-flash-lite-preview',
      'gemini-3.5-flash',
      'gemini-3.5-flash-lite',
      'gemini-2.5-flash',
    ],
    requiresKey: true,
    tier: 'free',
    tierBadgeAr: 'باقة مجانية',
    category: 'flagship',
    keyPrefixHint: 'AIza...',
    notesAr: 'موصى به: باقة مجانية سخية يومياً ودعم ممتاز للعربية والبحث.',
  },
  {
    id: 'openrouter',
    label: 'OpenRouter (كل النماذج + مجاني)',
    shortLabel: 'OpenRouter',
    provider: 'openrouter',
    baseUrl: 'https://openrouter.ai/api/v1',
    keyHintUrl: 'https://openrouter.ai/keys',
    keyHintLabel: 'مفتاح OpenRouter المجاني',
    defaultModel: 'meta-llama/llama-3.3-70b-instruct:free',
    suggestedModels: [
      'meta-llama/llama-3.3-70b-instruct:free',
      'deepseek/deepseek-r1:free',
      'qwen/qwen3-235b-a22b:free',
      'google/gemini-2.5-flash',
      'anthropic/claude-sonnet-4',
      'openai/gpt-4o',
    ],
    requiresKey: true,
    tier: 'free',
    tierBadgeAr: 'نماذج مجانية',
    category: 'flagship',
    keyPrefixHint: 'sk-or-...',
    notesAr: 'مفتاح واحد يفتح عشرات النماذج المجانية (:free) والمدفوعة.',
  },
  {
    id: 'openai',
    label: 'OpenAI (GPT)',
    shortLabel: 'OpenAI',
    provider: 'openai',
    baseUrl: 'https://api.openai.com/v1',
    keyHintUrl: 'https://platform.openai.com/api-keys',
    keyHintLabel: 'مفتاح OpenAI',
    defaultModel: 'gpt-4o-mini',
    suggestedModels: ['gpt-4o-mini', 'gpt-4o', 'gpt-4.1', 'o4-mini'],
    requiresKey: true,
    tier: 'paid',
    tierBadgeAr: 'مدفوع',
    category: 'flagship',
    keyPrefixHint: 'sk-proj-...',
    notesAr: 'نماذج GPT-4o و GPT-4.1 و o4-mini للتحرير والمراجعة.',
  },
  {
    id: 'anthropic',
    label: 'Anthropic Claude',
    shortLabel: 'Claude',
    provider: 'anthropic',
    baseUrl: 'https://api.anthropic.com',
    keyHintUrl: 'https://console.anthropic.com/settings/keys',
    keyHintLabel: 'مفتاح Claude',
    defaultModel: 'claude-sonnet-4-20250514',
    suggestedModels: [
      'claude-sonnet-4-20250514',
      'claude-3-7-sonnet-20250219',
      'claude-3-5-haiku-20241022',
    ],
    requiresKey: true,
    tier: 'paid',
    tierBadgeAr: 'مدفوع',
    category: 'flagship',
    keyPrefixHint: 'sk-ant-...',
    notesAr: 'متميز في الصياغة العربية الطويلة والتحقيقات الصحفية.',
  },

  // --- Free-Tier Cloud Providers ---
  {
    id: 'groq',
    label: 'Groq (سريع ومجاني)',
    shortLabel: 'Groq',
    provider: 'openai',
    baseUrl: 'https://api.groq.com/openai/v1',
    keyHintUrl: 'https://console.groq.com/keys',
    keyHintLabel: 'مفتاح Groq المجاني',
    defaultModel: 'llama-3.3-70b-versatile',
    suggestedModels: [
      'llama-3.3-70b-versatile',
      'qwen/qwen3-32b',
      'llama-3.1-8b-instant',
      'gemma2-9b-it',
    ],
    requiresKey: true,
    tier: 'free',
    tierBadgeAr: 'مجاني وسريع',
    category: 'free_cloud',
    keyPrefixHint: 'gsk_...',
    notesAr: 'سرعة فائقة مع باقة مجانية يومية بلا بطاقة بنكية.',
  },
  {
    id: 'cerebras',
    label: 'Cerebras (فائق السرعة)',
    shortLabel: 'Cerebras',
    provider: 'openai',
    baseUrl: 'https://api.cerebras.ai/v1',
    keyHintUrl: 'https://cloud.cerebras.ai/',
    keyHintLabel: 'مفتاح Cerebras المجاني',
    defaultModel: 'llama-3.3-70b',
    suggestedModels: ['llama-3.3-70b', 'qwen-3-32b', 'llama3.1-8b'],
    requiresKey: true,
    tier: 'free',
    tierBadgeAr: 'باقة مجانية',
    category: 'free_cloud',
    keyPrefixHint: 'csk-...',
    notesAr: 'أسرع توليد نصّي في السوق مع حصة مجانية يومية.',
  },
  {
    id: 'sambanova',
    label: 'SambaNova Cloud',
    shortLabel: 'SambaNova',
    provider: 'openai',
    baseUrl: 'https://api.sambanova.ai/v1',
    keyHintUrl: 'https://cloud.sambanova.ai/apis',
    keyHintLabel: 'مفتاح SambaNova المجاني',
    defaultModel: 'Meta-Llama-3.3-70B-Instruct',
    suggestedModels: [
      'Meta-Llama-3.3-70B-Instruct',
      'DeepSeek-R1',
      'Qwen2.5-72B-Instruct',
    ],
    requiresKey: true,
    tier: 'free',
    tierBadgeAr: 'باقة مجانية',
    category: 'free_cloud',
    notesAr: 'وصول مجاني محدود لنماذج Llama 3.3 و DeepSeek-R1.',
  },
  {
    id: 'github_models',
    label: 'GitHub Models',
    shortLabel: 'GitHub Models',
    provider: 'openai',
    baseUrl: 'https://models.github.ai/inference',
    keyHintUrl: 'https://github.com/settings/tokens',
    keyHintLabel: 'إنشاء رمز GitHub PAT',
    defaultModel: 'openai/gpt-4o-mini',
    suggestedModels: [
      'openai/gpt-4o-mini',
      'openai/gpt-4o',
      'meta/Llama-3.3-70B-Instruct',
      'deepseek/DeepSeek-R1',
    ],
    requiresKey: true,
    tier: 'free',
    tierBadgeAr: 'مجاني بحساب GitHub',
    category: 'free_cloud',
    keyPrefixHint: 'github_pat_... / ghp_...',
    notesAr: 'يجرّب GPT-4o و Llama و DeepSeek مجاناً باستخدام حساب GitHub.',
  },
  {
    id: 'huggingface',
    label: 'Hugging Face Router',
    shortLabel: 'Hugging Face',
    provider: 'openai',
    baseUrl: 'https://router.huggingface.co/v1',
    keyHintUrl: 'https://huggingface.co/settings/tokens',
    keyHintLabel: 'مفتاح Hugging Face',
    defaultModel: 'Qwen/Qwen2.5-72B-Instruct',
    suggestedModels: [
      'Qwen/Qwen2.5-72B-Instruct',
      'meta-llama/Llama-3.3-70B-Instruct',
      'mistralai/Mistral-Small-24B-Instruct-2501',
    ],
    requiresKey: true,
    tier: 'freemium',
    tierBadgeAr: 'رصيد مجاني',
    category: 'free_cloud',
    keyPrefixHint: 'hf_...',
    notesAr: 'رصيد شهري مجاني للتجربة عبر عشرات النماذج المفتوحة.',
  },
  {
    id: 'mistral',
    label: 'Mistral AI',
    shortLabel: 'Mistral',
    provider: 'openai',
    baseUrl: 'https://api.mistral.ai/v1',
    keyHintUrl: 'https://console.mistral.ai/api-keys/',
    keyHintLabel: 'مفتاح Mistral المجاني',
    defaultModel: 'mistral-small-latest',
    suggestedModels: [
      'mistral-small-latest',
      'mistral-large-latest',
      'open-mistral-nemo',
    ],
    requiresKey: true,
    tier: 'free',
    tierBadgeAr: 'باقة مجانية',
    category: 'free_cloud',
    notesAr: 'قوي جداً في الفرنسية والعربية مع باقة Experiment المجانية.',
  },
  {
    id: 'nvidia',
    label: 'NVIDIA NIM',
    shortLabel: 'NVIDIA NIM',
    provider: 'openai',
    baseUrl: 'https://integrate.api.nvidia.com/v1',
    keyHintUrl: 'https://build.nvidia.com/',
    keyHintLabel: 'رصيد مجاني من NVIDIA',
    defaultModel: 'meta/llama-3.3-70b-instruct',
    suggestedModels: [
      'meta/llama-3.3-70b-instruct',
      'deepseek-ai/deepseek-r1',
      'qwen/qwen2.5-72b-instruct',
    ],
    requiresKey: true,
    tier: 'freemium',
    tierBadgeAr: 'رصيد مجاني',
    category: 'free_cloud',
    keyPrefixHint: 'nvapi-...',
    notesAr: 'رصيد مجاني سخي للتجربة عبر مئات النماذج العالمية.',
  },
  {
    id: 'cohere',
    label: 'Cohere (قوي بالعربية)',
    shortLabel: 'Cohere',
    provider: 'openai',
    baseUrl: 'https://api.cohere.com/compatibility/v1',
    keyHintUrl: 'https://dashboard.cohere.com/api-keys',
    keyHintLabel: 'مفتاح Cohere التجريبي',
    defaultModel: 'command-a-03-2025',
    suggestedModels: [
      'command-a-03-2025',
      'command-r-plus-08-2024',
      'command-r-08-2024',
    ],
    requiresKey: true,
    tier: 'freemium',
    tierBadgeAr: 'تجريبي مجاني',
    category: 'free_cloud',
    notesAr: 'مفتاح تجريبي مجاني مع أداء قوي في العربية والتلخيص.',
  },

  // --- Value & Additional Market Providers ---
  {
    id: 'deepseek',
    label: 'DeepSeek',
    shortLabel: 'DeepSeek',
    provider: 'openai',
    baseUrl: 'https://api.deepseek.com/v1',
    keyHintUrl: 'https://platform.deepseek.com/api_keys',
    keyHintLabel: 'مفتاح DeepSeek',
    defaultModel: 'deepseek-chat',
    suggestedModels: ['deepseek-chat', 'deepseek-reasoner'],
    requiresKey: true,
    tier: 'paid',
    tierBadgeAr: 'اقتصادي',
    category: 'flagship',
    notesAr: 'سعر منخفض جداً وجودة ممتازة في التحليل والمنطق.',
  },
  {
    id: 'xai',
    label: 'xAI (Grok)',
    shortLabel: 'Grok',
    provider: 'openai',
    baseUrl: 'https://api.x.ai/v1',
    keyHintUrl: 'https://console.x.ai/',
    keyHintLabel: 'مفتاح xAI',
    defaultModel: 'grok-3-mini',
    suggestedModels: ['grok-3-mini', 'grok-3-latest'],
    requiresKey: true,
    tier: 'paid',
    tierBadgeAr: 'مدفوع',
    category: 'flagship',
    keyPrefixHint: 'xai-...',
    notesAr: 'نماذج Grok من xAI للمتابعة والتحليل السريع.',
  },
  {
    id: 'together',
    label: 'Together AI',
    shortLabel: 'Together',
    provider: 'openai',
    baseUrl: 'https://api.together.xyz/v1',
    keyHintUrl: 'https://api.together.ai/settings/api-keys',
    keyHintLabel: 'مفتاح Together AI',
    defaultModel: 'meta-llama/Llama-3.3-70B-Instruct-Turbo',
    suggestedModels: [
      'meta-llama/Llama-3.3-70B-Instruct-Turbo',
      'Qwen/Qwen2.5-72B-Instruct-Turbo',
      'deepseek-ai/DeepSeek-V3',
    ],
    requiresKey: true,
    tier: 'freemium',
    tierBadgeAr: 'رصيد ترحيبي',
    category: 'free_cloud',
    notesAr: 'منصة موثوقة لنماذج Llama و Qwen و DeepSeek.',
  },
  {
    id: 'fireworks',
    label: 'Fireworks AI',
    shortLabel: 'Fireworks',
    provider: 'openai',
    baseUrl: 'https://api.fireworks.ai/inference/v1',
    keyHintUrl: 'https://fireworks.ai/account/api-keys',
    keyHintLabel: 'مفتاح Fireworks',
    defaultModel: 'accounts/fireworks/models/llama-v3p3-70b-instruct',
    suggestedModels: [
      'accounts/fireworks/models/llama-v3p3-70b-instruct',
      'accounts/fireworks/models/deepseek-v3',
    ],
    requiresKey: true,
    tier: 'freemium',
    tierBadgeAr: 'رصيد ترحيبي',
    category: 'free_cloud',
    notesAr: 'استضافة سريعة للنماذج المفتوحة المتوافقة مع OpenAI.',
  },
  {
    id: 'siliconflow',
    label: 'SiliconFlow',
    shortLabel: 'SiliconFlow',
    provider: 'openai',
    baseUrl: 'https://api.siliconflow.com/v1',
    keyHintUrl: 'https://cloud.siliconflow.com/account/ak',
    keyHintLabel: 'مفتاح SiliconFlow',
    defaultModel: 'Qwen/Qwen2.5-72B-Instruct',
    suggestedModels: [
      'Qwen/Qwen2.5-72B-Instruct',
      'deepseek-ai/DeepSeek-V3',
      'deepseek-ai/DeepSeek-R1',
    ],
    requiresKey: true,
    tier: 'freemium',
    tierBadgeAr: 'نماذج مجانية/اقتصادية',
    category: 'free_cloud',
    notesAr: 'يوفر نماذج Qwen و DeepSeek بأسعار منخفضة وخيارات مجانية.',
  },

  // --- 100% Local / Offline Self-Hosted ---
  {
    id: 'ollama',
    label: 'Ollama (محلي على جهازك)',
    shortLabel: 'Ollama',
    provider: 'openai',
    baseUrl: 'http://localhost:11434/v1',
    keyHintUrl: 'https://ollama.com/download',
    keyHintLabel: 'تنزيل Ollama مجاناً',
    defaultModel: 'qwen2.5:14b',
    suggestedModels: ['qwen2.5:14b', 'llama3.1:8b', 'gemma3:12b', 'mistral:7b'],
    requiresKey: false,
    tier: 'local',
    tierBadgeAr: 'محلي بلا مفتاح',
    category: 'local',
    notesAr: 'يعمل 100% دون إنترنت ودون أي مفتاح على نسخة سطح المكتب.',
  },
  {
    id: 'lmstudio',
    label: 'LM Studio (محلي على جهازك)',
    shortLabel: 'LM Studio',
    provider: 'openai',
    baseUrl: 'http://localhost:1234/v1',
    keyHintUrl: 'https://lmstudio.ai/',
    keyHintLabel: 'تنزيل LM Studio مجاناً',
    defaultModel: 'local-model',
    suggestedModels: ['local-model', 'qwen2.5-14b-instruct', 'gemma-3-12b-it'],
    requiresKey: false,
    tier: 'local',
    tierBadgeAr: 'محلي بلا مفتاح',
    category: 'local',
    notesAr: 'واجهة رسومية سهلة لتشغيل النماذج محلياً عبر منفذ 1234.',
  },
  {
    id: 'vllm',
    label: 'vLLM / خادم محلي مخصّص',
    shortLabel: 'vLLM / Custom',
    provider: 'openai',
    baseUrl: 'http://localhost:8000/v1',
    keyHintUrl: 'https://docs.vllm.ai/',
    keyHintLabel: 'توثيق vLLM',
    defaultModel: 'Qwen/Qwen2.5-14B-Instruct',
    suggestedModels: ['Qwen/Qwen2.5-14B-Instruct', 'meta-llama/Llama-3.1-8B-Instruct'],
    requiresKey: false,
    tier: 'local',
    tierBadgeAr: 'محلي بلا مفتاح',
    category: 'local',
    notesAr: 'لأي خادم متوافق مع OpenAI API داخل شبكتك المحلية.',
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
          .slice(0, BYOK_MAX_PROFILES)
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
    const safe: ByokConfig = {
      ...config,
      profiles: config.profiles.slice(0, BYOK_MAX_PROFILES),
    };
    window.localStorage.setItem(BYOK_STORAGE_KEY, JSON.stringify(safe));
    window.dispatchEvent(new Event('post:byok-updated'));
  } catch {
    // Ignore storage quota errors safely
  }
}

export function clearByokConfig(): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(BYOK_STORAGE_KEY);
    window.dispatchEvent(new Event('post:byok-updated'));
  } catch {
    // Ignore storage errors safely
  }
}

export function isLocalByokBaseUrl(baseUrl: string): boolean {
  return /^https?:\/\/(?:localhost|127\.0\.0\.1|\[\:\:1\])/i.test(baseUrl.trim());
}

export function normalizeApiKeyInput(raw: string): string {
  let cleaned = raw.replace(/[\r\n\t\0]/g, '').trim();
  for (let i = 0; i < 2; i += 1) {
    if (
      (cleaned.startsWith('"') && cleaned.endsWith('"')) ||
      (cleaned.startsWith("'") && cleaned.endsWith("'"))
    ) {
      cleaned = cleaned.slice(1, -1).trim();
    }
    cleaned = cleaned.replace(/^Bearer\s+/i, '').trim();
  }
  return cleaned;
}

export function buildByokHeadersFromConfig(
  config: ByokConfig,
): Record<string, string> {
  if (!config.enabled) return {};
  const trimmedKey = normalizeApiKeyInput(config.apiKey);
  const trimmedBase = config.baseUrl.trim();
  const isLocal = isLocalByokBaseUrl(trimmedBase);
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
  delete clone.post_byok_encrypted_vault_v1;
  delete clone.post_key_health_v1;
  return clone;
}

/** Detects the likely AI provider preset from a pasted API key prefix. */
export function detectProviderFromApiKey(
  rawKey: string,
): ByokPresetOption | null {
  const trimmed = normalizeApiKeyInput(rawKey);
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
  } else if (trimmed.startsWith('csk-')) {
    presetId = 'cerebras';
  } else if (trimmed.startsWith('hf_')) {
    presetId = 'huggingface';
  } else if (trimmed.startsWith('github_pat_') || trimmed.startsWith('ghp_')) {
    presetId = 'github_models';
  } else if (trimmed.startsWith('nvapi-')) {
    presetId = 'nvidia';
  } else if (trimmed.startsWith('xai-')) {
    presetId = 'xai';
  } else if (trimmed.startsWith('sk-')) {
    presetId = 'openai';
  }

  if (!presetId) return null;
  return BYOK_PRESETS.find((preset) => preset.id === presetId) ?? null;
}

/**
 * Returns true if the user's currently selected preset should be kept even when
 * auto-detection matched OpenAI via a shared "sk-" prefix.
 */
export function shouldPreservePresetOnDetect(
  currentPresetId: string | undefined,
  detectedPresetId: string | undefined,
): boolean {
  if (!currentPresetId || !detectedPresetId) return false;
  return (
    detectedPresetId === 'openai' && SHARED_SK_PREFIX_PRESET_IDS.has(currentPresetId)
  );
}

/** Finds the preset matching a given provider + baseUrl pair. */
export function findByokPreset(
  provider: ByokProviderId,
  baseUrl: string,
): ByokPresetOption | undefined {
  const normalized = baseUrl.trim().replace(/\/+$/, '');
  return BYOK_PRESETS.find(
    (p) =>
      p.provider === provider &&
      (p.baseUrl.replace(/\/+$/, '') === normalized ||
        (!p.baseUrl && !normalized)),
  );
}

/** Filters presets for the tabbed market picker UI. */
export function filterByokPresets(filter: ByokPresetFilter): ByokPresetOption[] {
  if (filter === 'all') return BYOK_PRESETS;
  if (filter === 'free') {
    return BYOK_PRESETS.filter(
      (p) => p.tier === 'free' || p.tier === 'freemium' || p.tier === 'local',
    );
  }
  if (filter === 'local') {
    return BYOK_PRESETS.filter((p) => p.category === 'local');
  }
  return BYOK_PRESETS.filter((p) => p.category === 'flagship');
}

/** Returns recommended free-tier cloud presets (zero credit card needed). */
export function getRecommendedFreePresets(): ByokPresetOption[] {
  return BYOK_PRESETS.filter((p) => p.tier === 'free');
}

/** Floats OpenRouter `:free` models to the front while preserving relative order. */
export function sortModelsFreeFirst(models: string[]): string[] {
  return [...models].sort((a, b) => {
    const aFree = /:free$/i.test(a) || a.toLowerCase().includes(':free');
    const bFree = /:free$/i.test(b) || b.toLowerCase().includes(':free');
    if (aFree !== bFree) return aFree ? -1 : 1;
    return 0;
  });
}

/** Returns true when BYOK mode is enabled with a usable key or local endpoint. */
export function isByokConfigActive(config: ByokConfig): boolean {
  return Object.keys(buildByokHeadersFromConfig(config)).length > 0;
}
