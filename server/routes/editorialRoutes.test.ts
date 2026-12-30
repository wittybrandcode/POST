import assert from 'node:assert/strict';
import type { AddressInfo } from 'node:net';
import test from 'node:test';
import express from 'express';
import { parseSseBuffer } from '../../src/hooks/editorial-stream/sseClient.ts';
import { createSlidingWindowRateLimiter } from '../security.ts';
import { registerDocumentRoutes } from './documentRoutes.ts';
import { registerEditorialRoutes } from './editorialRoutes.ts';

async function startTestApp(
  options: Parameters<typeof registerEditorialRoutes>[1],
) {
  const app = express();
  registerDocumentRoutes(
    app,
    createSlidingWindowRateLimiter({ windowMs: 60_000, maxRequests: 60 }),
  );
  app.use(express.json({ limit: '2mb' }));
  registerEditorialRoutes(app, options);

  const server = await new Promise<ReturnType<typeof app.listen>>((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });
  const addr = server.address() as AddressInfo;
  const baseUrl = `http://127.0.0.1:${addr.port}`;
  const close = () =>
    new Promise<void>((resolve, reject) => {
      server.close((err) => (err ? reject(err) : resolve()));
    });
  return { baseUrl, close };
}

const mockProvidersConfigured = () => ({
  defaultProvider: 'gemini' as const,
  compatiblePresets: [],
  hasCustomOpenAiBaseUrl: false,
  providers: [
    {
      id: 'gemini' as const,
      label: 'Gemini',
      model: 'gemini-2.5-flash',
      suggestedModels: ['gemini-2.5-flash'],
      secretEnvName: 'GEMINI_API_KEY',
      configured: true,
      isDefault: true,
    },
  ],
});

test('POST /api/editorial/chat returns 400 on empty or invalid messages', async () => {
  const { baseUrl, close } = await startTestApp({
    editorialRules: [],
    chatRateLimiter: createSlidingWindowRateLimiter({ windowMs: 60_000, maxRequests: 60 }),
    getProvidersInfoFn: mockProvidersConfigured,
  });
  try {
    const res = await fetch(`${baseUrl}/api/editorial/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ messages: [] }),
    });
    assert.equal(res.status, 400);
    const json = (await res.json()) as { error?: string };
    assert.ok(json.error);
  } finally {
    await close();
  }
});

test('POST /api/editorial/chat streams evidence, chunks, sources, and meta cachedTokens in order', async () => {
  let receivedStaticLength = 0;
  const { baseUrl, close } = await startTestApp({
    editorialRules: [],
    chatRateLimiter: createSlidingWindowRateLimiter({ windowMs: 60_000, maxRequests: 60 }),
    getProvidersInfoFn: mockProvidersConfigured,
    searchImagesFn: async () => [],
    researchWebFn: async () => ({
      dossierMarkdown: '### أدلة\n- [S1] خبر موثّق',
      sources: [{ title: 'APS', url: 'https://www.aps.dz/1', tier: 'A' }],
      itemsCount: 1,
      cacheHit: true,
      activeEngines: ['Tier-A RSS'],
      researchDurationMs: 120,
    }),
    generateFn: async (params) => {
      receivedStaticLength = params.staticSystemInstruction?.length ?? 0;
      params.onChunk('فقرة أولى.');
      params.onSource({ title: 'Extra', url: 'https://example.org/2' });
      return {
        provider: 'gemini',
        model: 'gemini-2.5-flash',
        emittedChars: 10,
        cachedTokens: 4096,
      };
    },
  });

  try {
    const res = await fetch(`${baseUrl}/api/editorial/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        messages: [{ role: 'user', text: 'تحليل اقتصادي سريع' }],
        mode: 'quick_post',
        includeImages: false,
        enableWebSearch: true,
      }),
    });
    assert.equal(res.status, 200);
    assert.match(res.headers.get('content-type') ?? '', /text\/event-stream/);
    const raw = await res.text();
    const { events } = parseSseBuffer(raw);

    assert.ok(receivedStaticLength > 100);
    assert.deepEqual(
      events.map((e) => e.type),
      ['evidence', 'chunk', 'sources', 'meta'],
    );
    const meta = events.find((e) => e.type === 'meta');
    assert.equal(meta?.type, 'meta');
    if (meta?.type === 'meta') {
      assert.equal(meta.cachedTokens, 4096);
    }
    assert.match(raw, /"type":"done"/);
  } finally {
    await close();
  }
});

test('POST /api/editorial/chat emits explicit researchTimedOut flag when web research exceeds timeout', async () => {
  const pendingReleases: Array<() => void> = [];
  const { baseUrl, close } = await startTestApp({
    editorialRules: [],
    chatRateLimiter: createSlidingWindowRateLimiter({ windowMs: 60_000, maxRequests: 60 }),
    getProvidersInfoFn: mockProvidersConfigured,
    searchImagesFn: async () => [],
    researchTimeoutMs: 40,
    researchWebFn: () =>
      new Promise((resolve) => {
        pendingReleases.push(() =>
          resolve({
            dossierMarkdown: '',
            sources: [],
            itemsCount: 0,
          }),
        );
      }),
    generateFn: async (params) => {
      params.onChunk('رد رغم المهلة');
      return {
        provider: 'gemini',
        model: 'gemini-2.5-flash',
        emittedChars: 13,
      };
    },
  });

  try {
    const res = await fetch(`${baseUrl}/api/editorial/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        messages: [{ role: 'user', text: 'سؤال يختبر مهلة البحث' }],
        mode: 'quick_post',
        includeImages: false,
        enableWebSearch: true,
      }),
    });
    assert.equal(res.status, 200);
    const raw = await res.text();
    const { events } = parseSseBuffer(raw);

    const evidence = events.find((e) => e.type === 'evidence');
    assert.ok(evidence, 'expected evidence event on timeout');
    if (evidence?.type === 'evidence') {
      assert.equal(evidence.sources.length, 0);
      assert.equal(evidence.telemetry.researchTimedOut, true);
    }
    const meta = events.find((e) => e.type === 'meta');
    assert.equal(meta?.type, 'meta');
    if (meta?.type === 'meta') {
      assert.equal('cachedTokens' in meta, false);
    }
  } finally {
    for (const release of pendingReleases) release();
    await close();
  }
});

test('POST /api/editorial/extract-document receives raw body when registered before express.json()', async () => {
  const { baseUrl, close } = await startTestApp({
    editorialRules: [],
    chatRateLimiter: createSlidingWindowRateLimiter({ windowMs: 60_000, maxRequests: 60 }),
    getProvidersInfoFn: mockProvidersConfigured,
  });
  try {
    const payload = JSON.stringify({ note: 'raw json document payload' });
    const res = await fetch(`${baseUrl}/api/editorial/extract-document`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-file-name': encodeURIComponent('report.json'),
        'x-file-mime': 'application/json',
      },
      body: payload,
    });
    assert.equal(res.status, 200);
    const json = (await res.json()) as {
      document?: { text?: string; name?: string };
    };
    assert.equal(json.document?.name, 'report.json');
    assert.match(json.document?.text ?? '', /raw json document payload/);
  } finally {
    await close();
  }
});

test('POST /api/editorial/chat and /rewrite-segment allow BYOK headers when zero server providers are configured', async () => {
  let receivedByokKey = '';
  const unconfiguredProviders = () => ({
    defaultProvider: 'gemini' as const,
    compatiblePresets: [],
    hasCustomOpenAiBaseUrl: false,
    providers: [
      {
        id: 'gemini' as const,
        label: 'Gemini',
        model: 'gemini-3.5-flash',
        suggestedModels: ['gemini-3.5-flash'],
        secretEnvName: 'GEMINI_API_KEY',
        configured: false,
        isDefault: true,
      },
    ],
  });

  const { baseUrl, close } = await startTestApp({
    editorialRules: [],
    chatRateLimiter: createSlidingWindowRateLimiter({ windowMs: 60_000, maxRequests: 60 }),
    getProvidersInfoFn: unconfiguredProviders,
    searchImagesFn: async () => [],
    researchWebFn: async () => ({
      dossierMarkdown: '',
      sources: [],
      itemsCount: 0,
    }),
    generateFn: async (params) => {
      receivedByokKey = params.byok?.apiKey ?? '';
      params.onChunk('رد عبر مفتاح المستخدم');
      return {
        provider: 'openrouter',
        model: 'meta-llama/llama-3.3-70b-instruct:free',
        emittedChars: 20,
      };
    },
  });

  try {
    // 1. Without BYOK header -> 500 NO_PROVIDER_CONFIGURED
    const noKeyRes = await fetch(`${baseUrl}/api/editorial/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        messages: [{ role: 'user', text: 'اختبار بلا مفتاح' }],
        enableWebSearch: false,
        includeImages: false,
      }),
    });
    assert.equal(noKeyRes.status, 500);

    // 2. With valid BYOK header (even with Bearer prefix) -> 200 SSE
    const byokRes = await fetch(`${baseUrl}/api/editorial/chat`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-byok-provider': 'openrouter',
        'x-byok-key': 'Bearer sk-or-v1-byok-works-123',
      },
      body: JSON.stringify({
        messages: [{ role: 'user', text: 'اختبار بمفتاح المستخدم' }],
        enableWebSearch: false,
        includeImages: false,
      }),
    });
    assert.equal(byokRes.status, 200);
    const raw = await byokRes.text();
    assert.match(raw, /رد عبر مفتاح المستخدم/);
    assert.equal(receivedByokKey, 'sk-or-v1-byok-works-123');

    // 3. Rewrite segment with BYOK header -> 200 JSON
    const rewriteRes = await fetch(`${baseUrl}/api/editorial/rewrite-segment`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-byok-provider': 'openrouter',
        'x-byok-key': 'sk-or-v1-rewrite-123',
      },
      body: JSON.stringify({
        targetSegment: 'هذه فقرة تجريبية طويلة بما يكفي لإعادة الصياغة.',
        action: 'simplify',
        enableWebSearch: false,
      }),
    });
    assert.equal(rewriteRes.status, 200);
    assert.equal(receivedByokKey, 'sk-or-v1-rewrite-123');

    // 4. Local URL when ALLOW_LOCAL_LLM is false -> 403 explicit error
    const prev = process.env.ALLOW_LOCAL_LLM;
    try {
      process.env.ALLOW_LOCAL_LLM = 'false';
      const localRes = await fetch(`${baseUrl}/api/editorial/chat`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-byok-provider': 'openai',
          'x-byok-base-url': 'http://localhost:11434/v1',
        },
        body: JSON.stringify({
          messages: [{ role: 'user', text: 'اختبار محلي' }],
          enableWebSearch: false,
          includeImages: false,
        }),
      });
      assert.equal(localRes.status, 403);
      const localJson = (await localRes.json()) as { error?: string };
      assert.match(localJson.error ?? '', /ALLOW_LOCAL_LLM/);
    } finally {
      if (prev === undefined) delete process.env.ALLOW_LOCAL_LLM;
      else process.env.ALLOW_LOCAL_LLM = prev;
    }
  } finally {
    await close();
  }
});
