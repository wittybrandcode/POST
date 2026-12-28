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
