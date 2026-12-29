import test from 'node:test';
import assert from 'node:assert/strict';
import { createDesktopAuthStore } from './desktopAuthRoutes.ts';
import {
  isAllowedDesktopAuthRelayOrigin,
  isAllowedDesktopOrigin,
  isLoopbackRemoteAddress,
  resolveServerResourcesDir,
  stripWindowsVerbatimPrefix,
} from '../desktopEnv.ts';

test('desktopAuthStore enforces single-use pollToken delivery and rejects tampering', () => {
  let clock = 1_000_000;
  const store = createDesktopAuthStore(() => clock);

  const started = store.createSession(43210);
  assert.ok(started.sessionId.length >= 20);
  assert.ok(started.pollToken.length >= 30);
  assert.ok(started.browserUrl.startsWith('http://localhost:43210/desktop-auth?session='));
  assert.equal(started.browserUrl.includes(started.pollToken), false);

  // Wrong pollToken is rejected even before completion
  assert.deepEqual(store.pollSession(started.sessionId, 'wrong-token'), {
    status: 'forbidden',
  });
  assert.deepEqual(store.pollSession(started.sessionId, started.pollToken), {
    status: 'pending',
  });

  // Completing without tokens fails cleanly
  assert.equal(store.completeSession(started.sessionId, {}).ok, false);

  // Completing with real tokens succeeds once, replay returns 409
  const done = store.completeSession(started.sessionId, {
    idToken: 'fake-id-token',
    accessToken: 'fake-access-token',
  });
  assert.equal(done.ok, true);
  assert.equal(
    store.completeSession(started.sessionId, { idToken: 'replay' }).status,
    409,
  );

  // Single-use delivery: first poll gets tokens, second poll reports expired
  const polled = store.pollSession(started.sessionId, started.pollToken);
  assert.deepEqual(polled, {
    status: 'ready',
    idToken: 'fake-id-token',
    accessToken: 'fake-access-token',
  });
  assert.deepEqual(store.pollSession(started.sessionId, started.pollToken), {
    status: 'expired',
  });
  assert.equal(store.size(), 0);
});

test('desktopAuthStore expires stale sessions, forwards errors, and honors cancel', () => {
  let clock = 2_000_000;
  const store = createDesktopAuthStore(() => clock);

  const errSession = store.createSession(50000);
  assert.equal(
    store.completeSession(errSession.sessionId, {
      errorCode: 'auth/unauthorized-domain',
      errorMessage: 'النطاق غير مصرح به',
    }).ok,
    true,
  );
  assert.deepEqual(store.pollSession(errSession.sessionId, errSession.pollToken), {
    status: 'error',
    errorCode: 'auth/unauthorized-domain',
    errorMessage: 'النطاق غير مصرح به',
  });

  const cancelSession = store.createSession(50000);
  assert.equal(store.cancelSession(cancelSession.sessionId, 'bad'), false);
  assert.equal(store.cancelSession(cancelSession.sessionId, cancelSession.pollToken), true);
  assert.equal(store.size(), 0);

  const ttlSession = store.createSession(50000);
  clock += 3 * 60_000 + 1;
  assert.deepEqual(store.pollSession(ttlSession.sessionId, ttlSession.pollToken), {
    status: 'expired',
  });
});

test('resolveServerResourcesDir falls back to Tauri _up_ layout and checks loopback IPs', () => {
  const withDirect = resolveServerResourcesDir(
    '/app/bin',
    { POST_RESOURCES_DIR: '/res' },
    (p) => p === '/res' || p === '/res/ALGERIA_EDITORIAL_LINE',
  );
  assert.equal(withDirect, '/res');

  const withUp = resolveServerResourcesDir(
    '/app/bin',
    { POST_RESOURCES_DIR: '/res' },
    (p) => p === '/res' || p === '/res/_up_/ALGERIA_EDITORIAL_LINE',
  );
  assert.equal(withUp, '/res/_up_');

  assert.equal(isLoopbackRemoteAddress('127.0.0.1'), true);
  assert.equal(isLoopbackRemoteAddress('::1'), true);
  assert.equal(isLoopbackRemoteAddress('::ffff:127.0.0.1'), true);
  assert.equal(isLoopbackRemoteAddress('192.168.1.5'), false);
  assert.equal(isLoopbackRemoteAddress('8.8.8.8'), false);
});

test('stripWindowsVerbatimPrefix removes Tauri Windows extended-length path prefixes', () => {
  assert.equal(
    stripWindowsVerbatimPrefix('\\\\?\\C:\\Program Files\\POST'),
    'C:\\Program Files\\POST',
  );
  assert.equal(
    stripWindowsVerbatimPrefix('\\\\?\\UNC\\server\\share\\POST'),
    '\\\\server\\share\\POST',
  );
  assert.equal(stripWindowsVerbatimPrefix('/opt/post'), '/opt/post');
});

test('isAllowedDesktopAuthRelayOrigin restricts bridge relay to official authorized origins only', () => {
  const authorized = 'https://ais-dev-oh2sbzfp6qn5rplxbv2dth-372087379430.europe-west3.run.app';
  assert.equal(isAllowedDesktopAuthRelayOrigin(authorized), true);
  assert.equal(isAllowedDesktopAuthRelayOrigin('http://localhost:43210'), true);
  assert.equal(isAllowedDesktopAuthRelayOrigin('https://evil.example.com'), false);
  // General API CORS must NOT allow external web origins
  assert.equal(isAllowedDesktopOrigin(authorized), false);
});
