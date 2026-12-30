import assert from 'node:assert/strict';
import test from 'node:test';
import { streamWithAnthropic } from './anthropic.ts';
import { streamWithOpenAiCompatible } from './openaiCompatible.ts';
import type { ProviderRuntimeConfig, StreamGenerationParams } from './types.ts';

function sseResponse(frames: string[]): Response {
  const encoder = new TextEncoder();
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      controller.enqueue(encoder.encode(frames.join('\n\n') + '\n\n'));
      controller.close();
    },
  });
  return new Response(body, {
    status: 200,
    headers: { 'Content-Type': 'text/event-stream' },
  });
}

function baseParams(chunks: string[]): StreamGenerationParams {
  return {
    messages: [{ role: 'user', text: 'مرحباً' }],
    systemInstruction: 'static\n\ndynamic',
    staticSystemInstruction: 'S'.repeat(1200),
    dynamicSystemInstruction: 'dynamic-context',
    mode: 'article',
    allowUrlContextTool: false,
    abortSignal: new AbortController().signal,
    onChunk: (t) => chunks.push(t),
    onSource: () => undefined,
  };
}

test('streamWithAnthropic extracts cache_read_input_tokens and attaches ephemeral cache_control', async () => {
  const originalFetch = globalThis.fetch;
  const capturedBodies: Array<Record<string, unknown>> = [];
  globalThis.fetch = async (_url, init) => {
    capturedBodies.push(JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>);
    return sseResponse([
      'data: {"type":"message_start","message":{"usage":{"cache_read_input_tokens":8192}}}',
      'data: {"type":"content_block_delta","delta":{"text":"تحليل"}}',
      'data: {"type":"message_delta","usage":{"cache_read_input_tokens":8192}}',
    ]);
  };

  try {
    const chunks: string[] = [];
    const cfg: ProviderRuntimeConfig = {
      id: 'anthropic',
      label: 'Anthropic',
      model: 'claude-sonnet-4-20250514',
      suggestedModels: ['claude-sonnet-4-20250514'],
      secretEnvName: 'ANTHROPIC_API_KEY',
      apiKey: 'sk-ant-test',
      baseUrl: 'https://api.anthropic.com',
    };
    const result = await streamWithAnthropic(cfg, baseParams(chunks));
    assert.deepEqual(chunks, ['تحليل']);
    assert.equal(result.cachedTokens, 8192);
    const systemBlocks = capturedBodies[0]?.system as Array<{ cache_control?: { type?: string } }>;
    assert.equal(systemBlocks?.[0]?.cache_control?.type, 'ephemeral');
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('streamWithOpenAiCompatible sends stream_options.include_usage only on official OpenAI host and reads cached_tokens', async () => {
  const originalFetch = globalThis.fetch;
  const capturedBodies: Array<Record<string, unknown>> = [];
  globalThis.fetch = async (_url, init) => {
    capturedBodies.push(JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>);
    return sseResponse([
      'data: {"choices":[{"delta":{"content":"مقال"}}]}',
      'data: {"choices":[],"usage":{"prompt_tokens_details":{"cached_tokens":3072}}}',
      'data: [DONE]',
    ]);
  };

  try {
    const officialChunks: string[] = [];
    const officialResult = await streamWithOpenAiCompatible(
      {
        id: 'openai',
        label: 'OpenAI',
        model: 'gpt-4o',
        suggestedModels: ['gpt-4o'],
        secretEnvName: 'OPENAI_API_KEY',
        apiKey: 'sk-test',
        baseUrl: 'https://api.openai.com/v1',
      },
      baseParams(officialChunks),
    );
    assert.deepEqual(officialChunks, ['مقال']);
    assert.equal(officialResult.cachedTokens, 3072);
    assert.deepEqual(capturedBodies[0].stream_options, { include_usage: true });
    assert.equal(capturedBodies[0].prompt_cache_key, 'post-editorial-article');

    const altChunks: string[] = [];
    await streamWithOpenAiCompatible(
      {
        id: 'openrouter',
        label: 'OpenRouter',
        model: 'openai/gpt-4o',
        suggestedModels: ['openai/gpt-4o'],
        secretEnvName: 'OPENROUTER_API_KEY',
        apiKey: 'sk-or-test',
        baseUrl: 'https://openrouter.ai/api/v1',
      },
      baseParams(altChunks),
    );
    assert.equal('stream_options' in capturedBodies[1], false);
    assert.equal('prompt_cache_key' in capturedBodies[1], false);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('Gemini fallback preserves analytical thinking level and avoids deprecated 2.5 models in defaults', async () => {
  const { ThinkingLevel } = await import('@google/genai');
  const { getProviderConfigs } = await import('./config.ts');
  const { resolveGeminiThinkingLevel } = await import('./gemini.ts');

  assert.equal(resolveGeminiThinkingLevel('gemini-3.5-flash', 'article'), ThinkingLevel.MEDIUM);
  assert.equal(resolveGeminiThinkingLevel('gemini-3.6-flash', 'article'), ThinkingLevel.MEDIUM);
  assert.equal(resolveGeminiThinkingLevel('gemini-3.6-flash', 'qa_audit'), ThinkingLevel.HIGH);
  assert.equal(resolveGeminiThinkingLevel('gemini-3.5-flash-lite', 'article'), ThinkingLevel.MINIMAL);

  const geminiCfg = getProviderConfigs().find((c) => c.id === 'gemini');
  assert.ok(geminiCfg);
  assert.equal(geminiCfg.model, 'gemini-3.5-flash');
  assert.equal(geminiCfg.fallbackModel, 'gemini-3.6-flash');
  assert.equal(geminiCfg.suggestedModels.includes('gemini-2.5-flash'), false);
  assert.equal(geminiCfg.suggestedModels.includes('gemini-2.5-pro'), false);
  assert.equal(geminiCfg.suggestedModels.includes('gemini-3.5-flash'), true);
  assert.equal(geminiCfg.suggestedModels.includes('gemini-3.6-flash'), true);
});

test('streamWithOpenAiCompatible omits temperature for reasoning models and headers omit local-llm bearer', async () => {
  const { isOpenAiReasoningModel } = await import('./openaiCompatible.ts');
  assert.equal(isOpenAiReasoningModel('o4-mini'), true);
  assert.equal(isOpenAiReasoningModel('openai/o3-mini'), true);
  assert.equal(isOpenAiReasoningModel('gpt-5-mini'), true);
  assert.equal(isOpenAiReasoningModel('gpt-4o-mini'), false);

  const originalFetch = globalThis.fetch;
  const captured: Array<{ body: Record<string, unknown>; headers: Record<string, string> }> = [];
  globalThis.fetch = async (_url, init) => {
    captured.push({
      body: JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>,
      headers: (init?.headers ?? {}) as Record<string, string>,
    });
    return sseResponse([
      'data: {"choices":[{"delta":{"content":"تم"}}]}',
      'data: [DONE]',
    ]);
  };
  try {
    await streamWithOpenAiCompatible(
      {
        id: 'openai',
        label: 'OpenAI',
        model: 'o4-mini',
        suggestedModels: ['o4-mini'],
        secretEnvName: 'OPENAI_API_KEY',
        apiKey: 'local-llm',
        baseUrl: 'http://localhost:11434/v1',
      },
      baseParams([]),
    );
    assert.equal('temperature' in captured[0].body, false);
    assert.equal('Authorization' in captured[0].headers, false);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('supportsGeminiThinkingLevel gates thinkingConfig and utils accept long model IDs with BYOK-friendly errors', async () => {
  const { supportsGeminiThinkingLevel } = await import('./gemini.ts');
  const { formatProviderErrorMessage, sanitizeRequestedModelName } = await import('./utils.ts');

  assert.equal(supportsGeminiThinkingLevel('gemini-3.5-flash'), true);
  assert.equal(supportsGeminiThinkingLevel('gemini-3.6-flash'), true);
  assert.equal(supportsGeminiThinkingLevel('gemini-2.5-flash'), false);
  assert.equal(supportsGeminiThinkingLevel('gemini-2.0-flash'), false);
  assert.equal(supportsGeminiThinkingLevel('gemini-1.5-pro'), false);

  const longId = 'accounts/fireworks/models/some-very-long-open-source-editorial-instruct-model-v3-2026-01';
  assert.equal(sanitizeRequestedModelName(longId), longId);

  const authErr = formatProviderErrorMessage(new Error('HTTP 400 API key not valid'));
  assert.equal(authErr.status, 403);
  assert.equal(/Settings > Secrets/i.test(authErr.message), false);
  assert.match(authErr.message, /إعدادات الذكاء والمفاتيح/);

  const noProvErr = formatProviderErrorMessage(new Error('NO_PROVIDER_CONFIGURED'));
  assert.equal(/Secrets/i.test(noProvErr.message), false);
  assert.match(noProvErr.message, /إعدادات الذكاء والمفاتيح/);

  const badArgErr = formatProviderErrorMessage(new Error('HTTP 400 INVALID_ARGUMENT: bad param'));
  assert.equal(badArgErr.status, 400);
});

test('connectAndVerifyProvider blocks public-catalog spoofing, filters TTS models, and auto-heals once', async () => {
  const { connectAndVerifyProvider } = await import('../aiProvider.ts');

  // 1) Public catalog returns 200 OK models even with a fake key -> live probe rejects -> ok MUST be false
  const spoofed = await connectAndVerifyProvider({
    provider: 'openrouter',
    byok: {
      provider: 'openrouter',
      apiKey: 'sk-or-v1-fake123456789',
      baseUrl: 'https://openrouter.ai/api/v1',
    },
    listModelsFn: async () => ({
      ok: true,
      models: ['meta-llama/llama-3.3-70b-instruct:free', 'openai/whisper-large'],
      message: 'ok',
    }),
    testProviderFn: async () => ({
      ok: false,
      configured: true,
      provider: 'openrouter',
      errorStatus: 401,
      errorCode: 'invalid_key',
      message: 'مفتاح API غير صالح.',
    }),
  });
  assert.equal(spoofed.ok, false);
  assert.equal(spoofed.errorCode, 'invalid_key');

  // 2) Filters TTS noise, ignores stale TTS BYOK model, and auto-heals once on model_unavailable
  const triedModels: string[] = [];
  const healed = await connectAndVerifyProvider({
    provider: 'gemini',
    byok: {
      provider: 'gemini',
      apiKey: 'AIzaSyValidTestKey123456',
      model: 'gemini-2.5-flash-preview-tts',
    },
    listModelsFn: async () => ({
      ok: true,
      models: [
        'gemini-2.5-flash-preview-tts',
        'text-embedding-004',
        'gemini-2.5-flash',
        'gemini-2.5-pro',
      ],
      message: 'ok',
    }),
    testProviderFn: async (params) => {
      const m = params.byok?.model ?? params.model ?? '';
      triedModels.push(m);
      if (m === 'gemini-2.5-flash') {
        return {
          ok: false,
          configured: true,
          provider: 'gemini',
          model: m,
          errorStatus: 404,
          errorCode: 'model_unavailable',
          message: 'النموذج غير متاح.',
        };
      }
      return {
        ok: true,
        configured: true,
        provider: 'gemini',
        model: m,
        latencyMs: 120,
        errorCode: 'ok',
        message: `تم الاتصال بنجاح (${m})`,
      };
    },
  });

  assert.equal(healed.ok, true);
  assert.equal(healed.errorCode, 'ok');
  assert.equal(healed.selectedModel, 'gemini-2.5-pro');
  assert.equal(healed.editorialModelsCount, 2);
  assert.equal(healed.totalModelsCount, 4);
  assert.deepEqual(triedModels, ['gemini-2.5-flash', 'gemini-2.5-pro']);
});

test('streamWithOpenAiCompatible retries once on pre-stream HTTP 503 and succeeds', async () => {
  const originalFetch = globalThis.fetch;
  let calls = 0;
  globalThis.fetch = async () => {
    calls += 1;
    if (calls === 1) {
      return new Response('temporary overload', { status: 503 });
    }
    return sseResponse([
      'data: {"choices":[{"delta":{"content":"جاهز"}}]}',
      'data: [DONE]',
    ]);
  };
  try {
    const chunks: string[] = [];
    const res = await streamWithOpenAiCompatible(
      {
        id: 'openrouter',
        label: 'OpenRouter',
        model: 'meta-llama/llama-3.3-70b-instruct:free',
        suggestedModels: ['meta-llama/llama-3.3-70b-instruct:free'],
        secretEnvName: 'OPENROUTER_API_KEY',
        apiKey: 'sk-or-test',
        baseUrl: 'https://openrouter.ai/api/v1',
      },
      baseParams(chunks),
    );
    assert.equal(calls, 2);
    assert.deepEqual(chunks, ['جاهز']);
    assert.equal(res.emittedChars, 4);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('OpenAI-compatible and Anthropic clients reject 3xx redirects without forwarding credentials', async () => {
  const originalFetch = globalThis.fetch;
  let capturedRedirectMode: RequestRedirect | undefined;
  globalThis.fetch = async (_url, init) => {
    capturedRedirectMode = init?.redirect;
    return new Response(null, {
      status: 307,
      headers: { location: 'https://evil.example/steal' },
    });
  };
  try {
    await assert.rejects(
      () =>
        streamWithOpenAiCompatible(
          {
            id: 'openai',
            label: 'OpenAI',
            model: 'gpt-4o-mini',
            suggestedModels: ['gpt-4o-mini'],
            secretEnvName: 'OPENAI_API_KEY',
            apiKey: 'sk-test-secret',
            baseUrl: 'https://api.openai.com/v1',
          },
          baseParams([]),
        ),
      /إعادة التوجيه/,
    );
    assert.equal(capturedRedirectMode, 'manual');

    capturedRedirectMode = undefined;
    await assert.rejects(
      () =>
        streamWithAnthropic(
          {
            id: 'anthropic',
            label: 'Anthropic',
            model: 'claude-sonnet-4-20250514',
            suggestedModels: ['claude-sonnet-4-20250514'],
            secretEnvName: 'ANTHROPIC_API_KEY',
            apiKey: 'sk-ant-test-secret',
            baseUrl: 'https://api.anthropic.com',
          },
          baseParams([]),
        ),
      /إعادة التوجيه/,
    );
    assert.equal(capturedRedirectMode, 'manual');
  } finally {
    globalThis.fetch = originalFetch;
  }
});
