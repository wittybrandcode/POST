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
