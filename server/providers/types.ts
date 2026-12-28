import type { EditorialMode, WebGroundingSource } from '../../src/types/editorial.ts';

export type AiProviderId = 'gemini' | 'openai' | 'anthropic' | 'openrouter';
export type OpenAiCompatiblePreset = 'openai' | 'deepseek' | 'groq' | 'xai';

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
    models: ['gpt-4o', 'gpt-4.1', 'o4-mini'],
  },
  deepseek: {
    label: 'DeepSeek',
    baseUrl: 'https://api.deepseek.com/v1',
    models: ['deepseek-chat', 'deepseek-reasoner'],
  },
  groq: {
    label: 'Groq',
    baseUrl: 'https://api.groq.com/openai/v1',
    models: ['llama-3.3-70b-versatile', 'qwen/qwen3-32b'],
  },
  xai: {
    label: 'xAI (Grok)',
    baseUrl: 'https://api.x.ai/v1',
    models: ['grok-3-latest', 'grok-3-mini'],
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
