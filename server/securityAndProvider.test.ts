import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createSlidingWindowRateLimiter,
  fetchPublicUrlSafe,
  isSafePublicHttpUrl,
  resolveAndValidatePublicUrl,
  sanitizeTextForLog,
} from './security.ts';
import { BoundedTtlCache } from './ttlCache.ts';
import {
  buildProviderExecutionOrder,
  getAnthropicMaxTokens,
  getPublicProvidersInfo,
  resolveCompatiblePreset,
  sanitizeRequestedModelName,
  testConfiguredProvider,
} from './aiProvider.ts';

test('isSafePublicHttpUrl blocks SSRF targets and allows clean public HTTPS URLs', () => {
  assert.equal(isSafePublicHttpUrl('https://www.reuters.com/world/africa/'), true);
  assert.equal(isSafePublicHttpUrl('http://aps.dz/ar/economie'), true);

  assert.equal(isSafePublicHttpUrl('http://localhost:3000/api/health'), false);
  assert.equal(isSafePublicHttpUrl('http://127.0.0.1:8080/admin'), false);
  assert.equal(isSafePublicHttpUrl('http://169.254.169.254/latest/meta-data/'), false);
  assert.equal(isSafePublicHttpUrl('http://10.0.0.1/internal'), false);
  assert.equal(isSafePublicHttpUrl('http://172.16.4.12/secret'), false);
  assert.equal(isSafePublicHttpUrl('http://192.168.1.1/router'), false);
  assert.equal(isSafePublicHttpUrl('http://[::1]:3000/'), false);
  assert.equal(isSafePublicHttpUrl('http://metadata.google.internal/computeMetadata/v1/'), false);
  assert.equal(isSafePublicHttpUrl('file:///etc/passwd'), false);
  assert.equal(isSafePublicHttpUrl('https://user:pass@example.com/'), false);
});

test('sanitizeTextForLog redacts Gemini, OpenAI, Anthropic, and Bearer credentials', () => {
  const dirty =
    'Auth failed for AIzaSyDummySecretKey1234567890123 and sk-proj-abc1234567890xyz with Bearer eyJhbGciOiJIUzI1NiJ9.payload.sig';
  const clean = sanitizeTextForLog(dirty);
  assert.doesNotMatch(clean, /AIzaSyDummySecretKey/);
  assert.doesNotMatch(clean, /sk-proj-abc/);
  assert.doesNotMatch(clean, /eyJhbGciOi/);
  assert.match(clean, /\[REDACTED_GEMINI_KEY\]/);
  assert.match(clean, /\[REDACTED_API_KEY\]/);
  assert.match(clean, /Bearer \[REDACTED\]/);
});

test('createSlidingWindowRateLimiter enforces per-client window caps accurately', () => {
  const limiter = createSlidingWindowRateLimiter({
    windowMs: 60_000,
    maxRequests: 2,
  });

  const t0 = 1_000_000;
  assert.equal(limiter.check('1.2.3.4', t0).allowed, true);
  assert.equal(limiter.check('1.2.3.4', t0 + 1000).allowed, true);
  const third = limiter.check('1.2.3.4', t0 + 2000);
  assert.equal(third.allowed, false);
  assert.ok(third.retryAfterSec >= 50);

  // Separate client still allowed
  assert.equal(limiter.check('5.6.7.8', t0 + 2000).allowed, true);
  // After window expires, allowed again
  assert.equal(limiter.check('1.2.3.4', t0 + 61_000).allowed, true);
});

test('BoundedTtlCache evicts oldest LRU entry at capacity and expires past TTL', () => {
  const cache = new BoundedTtlCache<string>(2, 10_000);
  cache.set('a', 'one', 10_000, 1000);
  cache.set('b', 'two', 10_000, 1001);
  // Access 'a' so 'b' becomes LRU
  assert.equal(cache.get('a', 1002), 'one');
  cache.set('c', 'three', 10_000, 1003);

  assert.equal(cache.get('b', 1004), undefined);
  assert.equal(cache.get('a', 1004), 'one');
  assert.equal(cache.get('c', 1004), 'three');

  // Expired after TTL
  assert.equal(cache.get('a', 12_000), undefined);
});

test('sanitizeRequestedModelName validates safe model slugs and rejects malformed input', () => {
  assert.equal(sanitizeRequestedModelName('gemini-4-hydrogen'), 'gemini-4-hydrogen');
  assert.equal(sanitizeRequestedModelName('  deepseek/deepseek-chat:free  '), 'deepseek/deepseek-chat:free');
  assert.equal(sanitizeRequestedModelName('claude-sonnet-4-20250514'), 'claude-sonnet-4-20250514');

  assert.equal(sanitizeRequestedModelName(''), undefined);
  assert.equal(sanitizeRequestedModelName('a'), undefined);
  assert.equal(sanitizeRequestedModelName('../secret'), undefined);
  assert.equal(sanitizeRequestedModelName('gpt-4o; rm -rf /'), undefined);
  assert.equal(sanitizeRequestedModelName('model\nnewline'), undefined);
  assert.equal(sanitizeRequestedModelName('x'.repeat(145)), undefined);
});

test('multi-provider AI gateway resolves configured providers safely without leaking keys', () => {
  const prevGemini = process.env.GEMINI_API_KEY;
  const prevOpenAi = process.env.OPENAI_API_KEY;
  const prevDefault = process.env.AI_PROVIDER;

  try {
    process.env.GEMINI_API_KEY = 'test-gem-secret-1234567890';
    process.env.OPENAI_API_KEY = 'sk-test-openai-secret-1234567890';
    process.env.AI_PROVIDER = 'openai';

    const info = getPublicProvidersInfo();
    assert.equal(info.defaultProvider, 'openai');
    assert.ok(
      info.providers.some(
        (p) =>
          p.id === 'openai' &&
          p.configured &&
          p.isDefault &&
          p.secretEnvName === 'OPENAI_API_KEY' &&
          p.suggestedModels.length > 0,
      ),
    );
    assert.ok(info.providers.some((p) => p.id === 'gemini' && p.configured && !p.isDefault));
    assert.doesNotMatch(JSON.stringify(info), /secret-1234567890/);

    const orderAuto = buildProviderExecutionOrder('auto');
    assert.equal(orderAuto[0]?.id, 'openai');
    assert.equal(orderAuto[1]?.id, 'gemini');

    const orderGemini = buildProviderExecutionOrder('gemini');
    assert.equal(orderGemini[0]?.id, 'gemini');
    assert.equal(orderGemini[1]?.id, 'openai');
  } finally {
    if (prevGemini === undefined) delete process.env.GEMINI_API_KEY;
    else process.env.GEMINI_API_KEY = prevGemini;
    if (prevOpenAi === undefined) delete process.env.OPENAI_API_KEY;
    else process.env.OPENAI_API_KEY = prevOpenAi;
    if (prevDefault === undefined) delete process.env.AI_PROVIDER;
    else process.env.AI_PROVIDER = prevDefault;
  }
});

test('resolveCompatiblePreset maps only allowlisted OpenAI-compatible presets and blocks arbitrary input', () => {
  assert.equal(resolveCompatiblePreset('deepseek')?.baseUrl, 'https://api.deepseek.com/v1');
  assert.equal(resolveCompatiblePreset('groq')?.baseUrl, 'https://api.groq.com/openai/v1');
  assert.equal(resolveCompatiblePreset('xai')?.baseUrl, 'https://api.x.ai/v1');
  assert.equal(resolveCompatiblePreset('http://127.0.0.1:8000'), null);
  assert.equal(resolveCompatiblePreset('evil.com'), null);
});

test('testConfiguredProvider safely reports unconfigured providers without throwing', async () => {
  const prevAnthropic = process.env.ANTHROPIC_API_KEY;
  delete process.env.ANTHROPIC_API_KEY;
  try {
    const res = await testConfiguredProvider({ provider: 'anthropic' });
    assert.equal(res.ok, false);
    assert.equal(res.configured, false);
    assert.match(res.message, /ANTHROPIC_API_KEY/);
  } finally {
    if (prevAnthropic !== undefined) process.env.ANTHROPIC_API_KEY = prevAnthropic;
  }
});

test('createSlidingWindowRateLimiter middleware ignores spoofed X-Forwarded-For and enforces req.ip', () => {
  const limiter = createSlidingWindowRateLimiter({
    windowMs: 60_000,
    maxRequests: 1,
  });

  let nextCount = 0;
  let statusCode = 200;
  const makeRes = () =>
    ({
      setHeader: () => {},
      status: (code: number) => {
        statusCode = code;
        return { json: () => {} };
      },
    }) as unknown as import('express').Response;

  limiter.middleware(
    {
      ip: '203.0.113.10',
      headers: { 'x-forwarded-for': '1.1.1.1' },
    } as unknown as import('express').Request,
    makeRes(),
    () => {
      nextCount += 1;
    },
  );
  assert.equal(nextCount, 1);

  limiter.middleware(
    {
      ip: '203.0.113.10',
      headers: { 'x-forwarded-for': '8.8.8.8' },
    } as unknown as import('express').Request,
    makeRes(),
    () => {
      nextCount += 1;
    },
  );
  assert.equal(nextCount, 1);
  assert.equal(statusCode, 429);
});

test('resolveAndValidatePublicUrl blocks hostnames resolving to private or loopback IPs', async () => {
  const blocked = await resolveAndValidatePublicUrl(
    'https://rebind.example.com/feed.xml',
    async () => [{ address: '127.0.0.1' }],
  );
  assert.equal(blocked.ok, false);

  const blockedMetadata = await resolveAndValidatePublicUrl(
    'https://rebind6.example.com/',
    async () => [{ address: '::ffff:169.254.169.254' }],
  );
  assert.equal(blockedMetadata.ok, false);

  const allowed = await resolveAndValidatePublicUrl(
    'https://aps.dz/ar',
    async () => [{ address: '41.111.128.10' }],
  );
  assert.equal(allowed.ok, true);
});

test('fetchPublicUrlSafe blocks redirects to private targets and follows safe public redirects', async () => {
  const publicDns = async () => [{ address: '93.184.216.34' }];

  const blockedRedirectRes = await fetchPublicUrlSafe('https://news.example.com/start', {
    lookupFn: publicDns,
    fetchImpl: async () =>
      new Response(null, {
        status: 302,
        headers: { location: 'http://169.254.169.254/latest/meta-data/' },
      }),
  });
  assert.equal(blockedRedirectRes, null);

  let callCount = 0;
  let capturedSecondHeaders: Record<string, string> = {};
  const okRedirectRes = await fetchPublicUrlSafe('https://news.example.com/start', {
    lookupFn: publicDns,
    headers: {
      Authorization: 'Bearer sk-secret-should-strip',
      'x-api-key': 'secret-api-key',
      'x-goog-api-key': 'secret-goog-key',
      'x-byok-key': 'secret-byok-key',
      Accept: 'application/json',
    },
    fetchImpl: async (targetUrl, init) => {
      callCount += 1;
      if (callCount === 1) {
        return new Response(null, {
          status: 302,
          headers: { location: 'https://aps.dz/final' },
        });
      }
      assert.equal(String(targetUrl), 'https://aps.dz/final');
      capturedSecondHeaders = (init?.headers ?? {}) as Record<string, string>;
      return new Response('ok', { status: 200 });
    },
  });
  assert.ok(okRedirectRes);
  assert.equal(await okRedirectRes.text(), 'ok');
  assert.equal(capturedSecondHeaders.Accept, 'application/json');
  assert.equal('Authorization' in capturedSecondHeaders, false);
  assert.equal('x-api-key' in capturedSecondHeaders, false);
  assert.equal('x-goog-api-key' in capturedSecondHeaders, false);
  assert.equal('x-byok-key' in capturedSecondHeaders, false);
});

test('getAnthropicMaxTokens provides 8192 for modern models and caps legacy claude-3 opus/haiku at 4096', () => {
  assert.equal(getAnthropicMaxTokens('claude-sonnet-4-20250514'), 8192);
  assert.equal(getAnthropicMaxTokens('claude-3-7-sonnet-20250219'), 8192);
  assert.equal(getAnthropicMaxTokens('claude-3-5-sonnet-latest'), 8192);
  assert.equal(getAnthropicMaxTokens('claude-3-opus-20240229'), 4096);
  assert.equal(getAnthropicMaxTokens('claude-3-haiku-20240307'), 4096);
});
