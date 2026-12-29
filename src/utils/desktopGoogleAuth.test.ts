import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildAuthorizedBridgeUrl,
  isDesktopAuthBridgePath,
  isValidDesktopAuthSessionId,
  parseValidLoopbackPort,
  runDesktopGoogleBrowserAuth,
} from './desktopGoogleAuth';

test('isDesktopAuthBridgePath matches /desktop-auth with optional trailing slash', () => {
  assert.equal(isDesktopAuthBridgePath('/desktop-auth'), true);
  assert.equal(isDesktopAuthBridgePath('/desktop-auth/'), true);
  assert.equal(isDesktopAuthBridgePath('/'), false);
  assert.equal(isDesktopAuthBridgePath('/api/auth/desktop/start'), false);
});

test('runDesktopGoogleBrowserAuth opens external browser and returns relayed tokens', async () => {
  let openedUrl = '';
  let pollCount = 0;

  const mockFetch: typeof fetch = async (input, init) => {
    const url = String(input);
    if (url.endsWith('/api/auth/desktop/start')) {
      return new Response(
        JSON.stringify({
          sessionId: 'sess-123',
          pollToken: 'poll-secret',
          browserUrl: 'http://localhost:41234/desktop-auth?session=sess-123',
          expiresAt: Date.now() + 60_000,
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    }
    if (url.includes('/api/auth/desktop/status?session=sess-123')) {
      const headers = new Headers(init?.headers);
      assert.equal(headers.get('X-Desktop-Auth-Poll'), 'poll-secret');
      pollCount += 1;
      if (pollCount === 1) {
        return new Response(JSON.stringify({ status: 'pending' }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      return new Response(
        JSON.stringify({
          status: 'ready',
          idToken: 'id-abc',
          accessToken: 'acc-xyz',
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    }
    return new Response(JSON.stringify({ ok: true }), { status: 200 });
  };

  const tokens = await runDesktopGoogleBrowserAuth({
    apiBaseUrl: 'http://127.0.0.1:41234',
    pollIntervalMs: 1,
    timeoutMs: 1000,
    fetchImpl: mockFetch,
    openExternalUrl: async (url) => {
      openedUrl = url;
    },
  });

  assert.equal(openedUrl, 'http://localhost:41234/desktop-auth?session=sess-123');
  assert.equal(pollCount, 2);
  assert.deepEqual(tokens, { idToken: 'id-abc', accessToken: 'acc-xyz' });
});

test('runDesktopGoogleBrowserAuth cancels remote session on abort', async () => {
  const controller = new AbortController();
  let deleted = false;

  const mockFetch: typeof fetch = async (input, init) => {
    const url = String(input);
    if (url.endsWith('/api/auth/desktop/start')) {
      return new Response(
        JSON.stringify({
          sessionId: 'sess-cancel',
          pollToken: 'poll-cancel',
          browserUrl: 'http://localhost:41234/desktop-auth?session=sess-cancel',
          expiresAt: Date.now() + 60_000,
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    }
    if (init?.method === 'DELETE' && url.includes('sess-cancel')) {
      deleted = true;
      return new Response(JSON.stringify({ ok: true }), { status: 200 });
    }
    return new Response(JSON.stringify({ status: 'pending' }), { status: 200 });
  };

  await assert.rejects(
    runDesktopGoogleBrowserAuth({
      apiBaseUrl: 'http://127.0.0.1:41234',
      pollIntervalMs: 50,
      timeoutMs: 1000,
      signal: controller.signal,
      fetchImpl: mockFetch,
      openExternalUrl: async () => {
        setTimeout(() => controller.abort(), 10);
      },
    }),
    (err: unknown) => err instanceof Error && err.name === 'AbortError',
  );

  assert.equal(deleted, true);
});

test('runDesktopGoogleBrowserAuth retries transient sidecar startup failures and notifies browserUrl', async () => {
  let startAttempts = 0;
  let notifiedUrl = '';

  const mockFetch: typeof fetch = async (input) => {
    const url = String(input);
    if (url.endsWith('/api/auth/desktop/start')) {
      startAttempts += 1;
      if (startAttempts < 3) {
        throw new Error('Failed to fetch');
      }
      return new Response(
        JSON.stringify({
          sessionId: 'sess-retry',
          pollToken: 'poll-retry',
          browserUrl: 'http://localhost:41234/desktop-auth?session=sess-retry',
          expiresAt: Date.now() + 60_000,
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    }
    return new Response(
      JSON.stringify({ status: 'ready', idToken: 'id-ok', accessToken: null }),
      { status: 200, headers: { 'Content-Type': 'application/json' } },
    );
  };

  const tokens = await runDesktopGoogleBrowserAuth({
    apiBaseUrl: 'http://127.0.0.1:41234',
    startRetries: 4,
    startRetryDelayMs: 1,
    pollIntervalMs: 1,
    timeoutMs: 1000,
    fetchImpl: mockFetch,
    onBrowserUrlReady: (url) => {
      notifiedUrl = url;
    },
    openExternalUrl: async () => {},
  });

  assert.equal(startAttempts, 3);
  assert.equal(notifiedUrl, 'http://localhost:41234/desktop-auth?session=sess-retry');
  assert.deepEqual(tokens, { idToken: 'id-ok', accessToken: null });
});

test('buildAuthorizedBridgeUrl validates session nonce, loopback port, and HTTPS origin', () => {
  assert.equal(parseValidLoopbackPort('43210'), 43210);
  assert.equal(parseValidLoopbackPort('80'), null);
  assert.equal(parseValidLoopbackPort('99999'), null);
  assert.equal(parseValidLoopbackPort('43210/evil'), null);

  const validSession = 'AbCdEfGhIjKlMnOpQrStUv12';
  assert.equal(isValidDesktopAuthSessionId(validSession), true);
  assert.equal(isValidDesktopAuthSessionId('short'), false);
  assert.equal(isValidDesktopAuthSessionId('bad/session?x=1'), false);

  const built = buildAuthorizedBridgeUrl(validSession, '43210');
  assert.ok(built?.startsWith('https://ais-dev-oh2sbzfp6qn5rplxbv2dth-372087379430.europe-west3.run.app/desktop-auth?'));
  assert.ok(built?.includes(`session=${validSession}`));
  assert.ok(built?.includes('port=43210'));

  assert.equal(buildAuthorizedBridgeUrl('bad', '43210'), null);
  assert.equal(buildAuthorizedBridgeUrl(validSession, '22'), null);
  assert.equal(buildAuthorizedBridgeUrl(validSession, '43210', 'http://insecure.example'), null);
});
