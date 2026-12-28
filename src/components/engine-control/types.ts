export type ModalTab = 'engines' | 'byok' | 'keys-guide';

export interface ProviderTestState {
  loading: boolean;
  ok?: boolean;
  message?: string;
  latencyMs?: number;
}

export const CUSTOM_MODEL_OPTION = '__custom__';

export const ENV_TEMPLATE = `# Add only the key(s) you need on your server:
OPENAI_API_KEY="your_openai_deepseek_or_groq_key"
ANTHROPIC_API_KEY="your_anthropic_claude_key"
OPENROUTER_API_KEY="your_openrouter_key"`;
