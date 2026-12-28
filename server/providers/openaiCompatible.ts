import { sanitizeTextForLog } from '../security.ts';
import type {
  AiProviderId,
  ProviderRuntimeConfig,
  StreamGenerationParams,
  StreamGenerationResult,
} from './types.ts';
import { consumeSseLines } from './utils.ts';

export async function streamWithOpenAiCompatible(
  cfg: ProviderRuntimeConfig,
  params: StreamGenerationParams,
): Promise<StreamGenerationResult> {
  const endpoint = `${cfg.baseUrl}/chat/completions`;
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${cfg.apiKey}`,
  };
  if (cfg.id === 'openrouter') {
    headers['X-Title'] = 'Hodoth Editorial Newsroom';
  }

  const openAiMessages = [
    ...(params.systemInstruction
      ? [{ role: 'system' as const, content: params.systemInstruction }]
      : []),
    ...params.messages.map((m) => ({
      role: m.role === 'model' ? ('assistant' as const) : ('user' as const),
      content: m.text,
    })),
  ];

  const isOfficialOpenAi =
    cfg.id === 'openai' &&
    Boolean(cfg.baseUrl?.includes('api.openai.com')) &&
    !cfg.baseUrl?.includes('localhost');

  const response = await fetch(endpoint, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      model: cfg.model,
      messages: openAiMessages,
      stream: true,
      temperature: 0.45,
      ...(isOfficialOpenAi
        ? {
            stream_options: { include_usage: true },
            ...(params.staticSystemInstruction
              ? { prompt_cache_key: `post-editorial-${params.mode}` }
              : {}),
          }
        : {}),
    }),
    signal: params.abortSignal,
  });

  if (!response.ok || !response.body) {
    const errText = await response.text().catch(() => '');
    throw new Error(
      `OpenAI-compatible provider (${cfg.id}) HTTP ${response.status}: ${sanitizeTextForLog(errText.slice(0, 300))}`,
    );
  }

  let emittedChars = 0;
  let cachedTokens = 0;
  await consumeSseLines(response.body, params.abortSignal, (payload) => {
    try {
      const parsed = JSON.parse(payload) as {
        choices?: Array<{ delta?: { content?: string } }>;
        usage?: { prompt_tokens_details?: { cached_tokens?: number } };
      };
      const deltaText = parsed.choices?.[0]?.delta?.content;
      if (deltaText) {
        emittedChars += deltaText.length;
        params.onChunk(deltaText);
      }
      const promptCached = parsed.usage?.prompt_tokens_details?.cached_tokens;
      if (typeof promptCached === 'number' && promptCached > 0) {
        cachedTokens = Math.max(cachedTokens, promptCached);
      }
    } catch {
      // Ignore partial JSON frames
    }
  });

  return {
    provider: cfg.id,
    model: cfg.model,
    emittedChars,
    ...(cachedTokens > 0 ? { cachedTokens } : {}),
  };
}

export async function testOpenAiCompatibleProvider(
  providerId: AiProviderId,
  baseUrl: string | undefined,
  apiKey: string,
  model: string,
  abortSignal: AbortSignal,
): Promise<void> {
  const resp = await fetch(`${baseUrl}/chat/completions`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiKey}`,
      ...(providerId === 'openrouter'
        ? { 'X-Title': 'Hodoth Editorial Newsroom' }
        : {}),
    },
    body: JSON.stringify({
      model,
      messages: [{ role: 'user', content: 'OK' }],
      max_tokens: 4,
    }),
    signal: abortSignal,
  });
  if (!resp.ok) {
    const errText = await resp.text().catch(() => '');
    throw new Error(`HTTP ${resp.status}: ${sanitizeTextForLog(errText.slice(0, 200))}`);
  }
}
