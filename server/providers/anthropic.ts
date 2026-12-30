import { sanitizeTextForLog } from '../security.ts';
import type {
  ProviderRuntimeConfig,
  StreamGenerationParams,
  StreamGenerationResult,
} from './types.ts';
import { consumeSseLines, getAnthropicMaxTokens } from './utils.ts';

export async function streamWithAnthropic(
  cfg: ProviderRuntimeConfig,
  params: StreamGenerationParams,
): Promise<StreamGenerationResult> {
  const endpoint = `${cfg.baseUrl}/v1/messages`;
  const anthropicMessages = params.messages.map((m) => ({
    role: m.role === 'model' ? ('assistant' as const) : ('user' as const),
    content: m.text,
  }));

  const response = await fetch(endpoint, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-api-key': cfg.apiKey,
      'anthropic-version': '2023-06-01',
    },
    body: JSON.stringify({
      model: cfg.model,
      max_tokens: getAnthropicMaxTokens(cfg.model),
      stream: true,
      system:
        params.staticSystemInstruction && params.staticSystemInstruction.length >= 1024
          ? [
              {
                type: 'text',
                text: params.staticSystemInstruction,
                cache_control: { type: 'ephemeral' },
              },
              ...(params.dynamicSystemInstruction?.trim()
                ? [{ type: 'text', text: params.dynamicSystemInstruction }]
                : []),
            ]
          : params.systemInstruction || undefined,
      messages: anthropicMessages,
    }),
    redirect: 'manual',
    signal: params.abortSignal,
  });

  if (response.status >= 300 && response.status < 400) {
    await response.body?.cancel().catch(() => {});
    throw new Error('Anthropic HTTP 400: تم حظر إعادة التوجيه حفاظاً على أمان المفتاح.');
  }

  if (!response.ok || !response.body) {
    const errText = await response.text().catch(() => '');
    throw new Error(
      `Anthropic HTTP ${response.status}: ${sanitizeTextForLog(errText.slice(0, 300))}`,
    );
  }

  let emittedChars = 0;
  let cachedTokens = 0;
  await consumeSseLines(response.body, params.abortSignal, (payload) => {
    try {
      const parsed = JSON.parse(payload) as {
        type?: string;
        delta?: { type?: string; text?: string };
        message?: { usage?: { cache_read_input_tokens?: number } };
        usage?: { cache_read_input_tokens?: number };
      };
      if (parsed.type === 'content_block_delta' && parsed.delta?.text) {
        emittedChars += parsed.delta.text.length;
        params.onChunk(parsed.delta.text);
      }
      const msgCached = parsed.message?.usage?.cache_read_input_tokens;
      const deltaCached = parsed.usage?.cache_read_input_tokens;
      if (typeof msgCached === 'number' && msgCached > 0) {
        cachedTokens = Math.max(cachedTokens, msgCached);
      }
      if (typeof deltaCached === 'number' && deltaCached > 0) {
        cachedTokens = Math.max(cachedTokens, deltaCached);
      }
    } catch {
      // Ignore partial frames
    }
  });

  return {
    provider: cfg.id,
    model: cfg.model,
    emittedChars,
    ...(cachedTokens > 0 ? { cachedTokens } : {}),
  };
}

export async function testAnthropicProvider(
  baseUrl: string | undefined,
  apiKey: string,
  model: string,
  abortSignal: AbortSignal,
): Promise<void> {
  const resp = await fetch(`${baseUrl}/v1/messages`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-api-key': apiKey,
      'anthropic-version': '2023-06-01',
    },
    body: JSON.stringify({
      model,
      max_tokens: 4,
      messages: [{ role: 'user', content: 'OK' }],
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
