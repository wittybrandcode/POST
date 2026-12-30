import { sanitizeTextForLog } from '../security.ts';
import type {
  AiProviderId,
  ProviderRuntimeConfig,
  StreamGenerationParams,
  StreamGenerationResult,
} from './types.ts';
import { consumeSseLines } from './utils.ts';

export function isOpenAiReasoningModel(model: string): boolean {
  return /^(?:openai\/)?(?:o[134](?:-|$)|gpt-5)/i.test(model.trim());
}

function buildOpenAiHeaders(
  providerId: AiProviderId,
  apiKey: string,
): Record<string, string> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    Accept: 'application/json',
    'User-Agent': 'POST-Newsroom/1.0',
  };
  if (apiKey && apiKey !== 'local-llm') {
    headers.Authorization = `Bearer ${apiKey}`;
  }
  if (providerId === 'openrouter') {
    headers['X-Title'] = 'POST Editorial Newsroom';
  }
  return headers;
}

export async function streamWithOpenAiCompatible(
  cfg: ProviderRuntimeConfig,
  params: StreamGenerationParams,
): Promise<StreamGenerationResult> {
  const endpoint = `${cfg.baseUrl}/chat/completions`;
  const headers = buildOpenAiHeaders(cfg.id, cfg.apiKey);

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
  const isReasoning = isOpenAiReasoningModel(cfg.model);

  const bodyJson = JSON.stringify({
    model: cfg.model,
    messages: openAiMessages,
    stream: true,
    ...(isReasoning ? {} : { temperature: 0.45 }),
    ...(isOfficialOpenAi
      ? {
          stream_options: { include_usage: true },
          ...(params.staticSystemInstruction
            ? { prompt_cache_key: `post-editorial-${params.mode}` }
            : {}),
        }
      : {}),
  });

  let response: Response | null = null;
  for (let attempt = 0; attempt < 2; attempt += 1) {
    response = await fetch(endpoint, {
      method: 'POST',
      headers,
      body: bodyJson,
      redirect: 'manual',
      signal: params.abortSignal,
    });
    if (response.status >= 300 && response.status < 400) {
      await response.body?.cancel().catch(() => {});
      throw new Error(
        `OpenAI-compatible provider (${cfg.id}) HTTP 400: تم حظر إعادة التوجيه حفاظاً على أمان المفتاح.`,
      );
    }
    if (response.ok || attempt === 1 || params.abortSignal.aborted) break;
    if (![429, 502, 503, 504].includes(response.status)) break;
    await response.body?.cancel().catch(() => {});
    await new Promise((resolve) => setTimeout(resolve, 650));
  }

  if (!response || !response.ok || !response.body) {
    const status = response?.status ?? 502;
    const errText = response ? await response.text().catch(() => '') : '';
    throw new Error(
      `OpenAI-compatible provider (${cfg.id}) HTTP ${status}: ${sanitizeTextForLog(errText.slice(0, 300))}`,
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
  const isReasoning = isOpenAiReasoningModel(model);
  const resp = await fetch(`${baseUrl}/chat/completions`, {
    method: 'POST',
    headers: buildOpenAiHeaders(providerId, apiKey),
    body: JSON.stringify({
      model,
      messages: [{ role: 'user', content: 'OK' }],
      ...(isReasoning ? { max_completion_tokens: 16 } : { max_tokens: 16 }),
    }),
    redirect: 'manual',
    signal: abortSignal,
  });
  if (resp.status >= 300 && resp.status < 400) {
    throw new Error('HTTP 400: تم حظر إعادة التوجيه حفاظاً على أمان المفتاح.');
  }
  if (!resp.ok) {
    const errText = await resp.text().catch(() => '');
    throw new Error(`HTTP ${resp.status}: ${sanitizeTextForLog(errText.slice(0, 200))}`);
  }
}
