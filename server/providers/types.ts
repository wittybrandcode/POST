import type { EditorialMode, WebGroundingSource } from '../../src/types/editorial.ts';

export type AiProviderId = 'gemini' | 'openai' | 'anthropic' | 'openrouter';
export type OpenAiCompatiblePreset =
  | 'openai'
  | 'deepseek'
  | 'groq'
  | 'xai'
  | 'cerebras'
  | 'sambanova'
  | 'huggingface'
  | 'github_models'
  | 'mistral'
  | 'nvidia'
  | 'cohere'
  | 'together'
  | 'fireworks'
  | 'siliconflow';

export interface CompatiblePresetPublicInfo {
  id: OpenAiCompatiblePreset;
  label: string;
  models: string[];
}

export interface PublicAiProviderInfo {
  id: AiProviderId;
  label: string;
  model: string;
  suggestedModels: string[];
  secretEnvName: string;
  configured: boolean;
  isDefault: boolean;
}

export interface ProviderMessage {
  role: 'user' | 'model';
  text: string;
}

export interface StreamGenerationParams {
  requestedProvider?: string;
  requestedModel?: string;
  compatiblePreset?: string;
  byok?: {
    provider: AiProviderId;
    apiKey: string;
    baseUrl?: string;
    model?: string;
  } | null;
  messages: ProviderMessage[];
  systemInstruction: string;
  staticSystemInstruction?: string;
  dynamicSystemInstruction?: string;
  mode: EditorialMode;
  allowUrlContextTool: boolean;
  abortSignal: AbortSignal;
  onChunk: (text: string) => void;
  onReset?: () => void;
  onSource: (source: WebGroundingSource) => void;
}

export interface StreamGenerationResult {
  provider: AiProviderId;
  model: string;
  emittedChars: number;
  cachedTokens?: number;
}

export interface ProviderRuntimeConfig {
  id: AiProviderId;
  label: string;
  model: string;
  fallbackModel?: string;
  suggestedModels: string[];
  secretEnvName: string;
  apiKey: string;
  baseUrl?: string;
}

export const VALID_PROVIDER_IDS: AiProviderId[] = [
  'gemini',
  'openai',
  'anthropic',
  'openrouter',
];

export const OPENAI_COMPATIBLE_PRESETS: Record<
  OpenAiCompatiblePreset,
  { label: string; baseUrl: string; models: string[] }
> = {
  openai: {
    label: 'OpenAI (GPT)',
    baseUrl: 'https://api.openai.com/v1',
    models: ['gpt-4o', 'gpt-4.1', 'gpt-4o-mini', 'o4-mini'],
  },
  deepseek: {
    label: 'DeepSeek',
    baseUrl: 'https://api.deepseek.com/v1',
    models: ['deepseek-chat', 'deepseek-reasoner'],
  },
  groq: {
    label: 'Groq',
    baseUrl: 'https://api.groq.com/openai/v1',
    models: ['llama-3.3-70b-versatile', 'qwen/qwen3-32b', 'llama-3.1-8b-instant'],
  },
  cerebras: {
    label: 'Cerebras',
    baseUrl: 'https://api.cerebras.ai/v1',
    models: ['llama-3.3-70b', 'qwen-3-32b', 'llama3.1-8b'],
  },
  sambanova: {
    label: 'SambaNova',
    baseUrl: 'https://api.sambanova.ai/v1',
    models: ['Meta-Llama-3.3-70B-Instruct', 'DeepSeek-R1', 'Qwen2.5-72B-Instruct'],
  },
  huggingface: {
    label: 'Hugging Face Router',
    baseUrl: 'https://router.huggingface.co/v1',
    models: [
      'Qwen/Qwen2.5-72B-Instruct',
      'meta-llama/Llama-3.3-70B-Instruct',
      'mistralai/Mistral-Small-24B-Instruct-2501',
    ],
  },
  github_models: {
    label: 'GitHub Models',
    baseUrl: 'https://models.github.ai/inference',
    models: ['openai/gpt-4o-mini', 'openai/gpt-4o', 'meta/Llama-3.3-70B-Instruct'],
  },
  mistral: {
    label: 'Mistral AI',
    baseUrl: 'https://api.mistral.ai/v1',
    models: ['mistral-small-latest', 'mistral-large-latest', 'open-mistral-nemo'],
  },
  nvidia: {
    label: 'NVIDIA NIM',
    baseUrl: 'https://integrate.api.nvidia.com/v1',
    models: [
      'meta/llama-3.3-70b-instruct',
      'deepseek-ai/deepseek-r1',
      'qwen/qwen2.5-72b-instruct',
    ],
  },
  cohere: {
    label: 'Cohere',
    baseUrl: 'https://api.cohere.com/compatibility/v1',
    models: ['command-a-03-2025', 'command-r-plus-08-2024', 'command-r-08-2024'],
  },
  xai: {
    label: 'xAI (Grok)',
    baseUrl: 'https://api.x.ai/v1',
    models: ['grok-3-latest', 'grok-3-mini'],
  },
  together: {
    label: 'Together AI',
    baseUrl: 'https://api.together.xyz/v1',
    models: [
      'meta-llama/Llama-3.3-70B-Instruct-Turbo',
      'Qwen/Qwen2.5-72B-Instruct-Turbo',
      'deepseek-ai/DeepSeek-V3',
    ],
  },
  fireworks: {
    label: 'Fireworks AI',
    baseUrl: 'https://api.fireworks.ai/inference/v1',
    models: [
      'accounts/fireworks/models/llama-v3p3-70b-instruct',
      'accounts/fireworks/models/deepseek-v3',
    ],
  },
  siliconflow: {
    label: 'SiliconFlow',
    baseUrl: 'https://api.siliconflow.com/v1',
    models: [
      'Qwen/Qwen2.5-72B-Instruct',
      'deepseek-ai/DeepSeek-V3',
      'deepseek-ai/DeepSeek-R1',
    ],
  },
};

export const DEEP_THINKING_MODES = new Set<EditorialMode>([
  'qa_audit',
  'foresight',
  'strategic_inference',
  'data_investigation',
  'document_digest',
  'editorial_opinion',
  'speech_analysis',
  'comparative_brief',
]);
