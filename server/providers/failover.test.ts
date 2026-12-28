import assert from 'node:assert/strict';
import test from 'node:test';
import {
  ModelCooldownTracker,
  canContinueFallbackChain,
  classifyFailoverError,
  getFailoverBackoffMs,
  shouldRetrySameModelWithoutTools,
  sleepWithAbort,
} from './failover.ts';
import { formatProviderErrorMessage } from './utils.ts';

test('classifyFailoverError distinguishes overload, timeout, tool_error, model_unavailable, network, and fatal', () => {
  assert.equal(
    classifyFailoverError(new Error('got status: UNAVAILABLE. {"error":{"code":503,"message":"This model is currently experiencing high demand."}}')),
    'overload',
  );
  assert.equal(classifyFailoverError(new Error('RESOURCE_EXHAUSTED 429')), 'overload');
  assert.equal(classifyFailoverError(new Error('FIRST_TOKEN_TIMEOUT: exceeded 22000ms')), 'timeout');
  assert.equal(classifyFailoverError(new Error('404 NOT_FOUND model does not exist')), 'model_unavailable');
  assert.equal(classifyFailoverError(new Error('INVALID_ARGUMENT: url_context tool not supported')), 'tool_error');
  assert.equal(classifyFailoverError(new Error('502 Bad Gateway')), 'network');
  assert.equal(classifyFailoverError(new Error('401 API_KEY_INVALID')), 'fatal');
});

test('shouldRetrySameModelWithoutTools skips same-model retry on 503 overload and timeout', () => {
  const overload = new Error('503 UNAVAILABLE high demand');
  const timeout = new Error('FIRST_TOKEN_TIMEOUT');
  const toolErr = new Error('INVALID_ARGUMENT: unsupported tool url_context');

  assert.equal(shouldRetrySameModelWithoutTools(overload, true), false);
  assert.equal(shouldRetrySameModelWithoutTools(timeout, true), false);
  assert.equal(shouldRetrySameModelWithoutTools(toolErr, true), true);
  assert.equal(shouldRetrySameModelWithoutTools(toolErr, false), false);

  assert.equal(canContinueFallbackChain(overload), true);
  assert.equal(canContinueFallbackChain(timeout), true);
  assert.equal(canContinueFallbackChain(new Error('404 NOT_FOUND')), true);
  assert.equal(canContinueFallbackChain(new Error('401 API_KEY_INVALID')), false);
});

test('ModelCooldownTracker escalates cooldown, skips cooling primary, recovers on success, and handles all-cooling', () => {
  const tracker = new ModelCooldownTracker();
  const baseNow = 1_000_000;
  const chain = ['gemini-4-hydrogen', 'gemini-3.6-flash', 'gemini-3.5-flash'];

  assert.deepEqual(tracker.orderModelsByHealth(chain, baseNow), chain);

  const first = tracker.recordFailure('gemini-4-hydrogen', new Error('503 UNAVAILABLE'), baseNow);
  assert.equal(first.kind, 'overload');
  assert.equal(first.cooldownMs, 60_000);
  assert.equal(tracker.isCoolingDown('gemini-4-hydrogen', baseNow + 10_000), true);
  assert.deepEqual(tracker.orderModelsByHealth(chain, baseNow + 10_000), [
    'gemini-3.6-flash',
    'gemini-3.5-flash',
    'gemini-4-hydrogen',
  ]);

  // Escalates on repeated overload, capped at 300s
  const second = tracker.recordFailure('gemini-4-hydrogen', new Error('503 UNAVAILABLE'), baseNow + 10_000);
  assert.equal(second.cooldownMs, 120_000);

  // When all models are cooling, orders soonest-to-recover first instead of returning empty
  tracker.recordFailure('gemini-3.6-flash', new Error('502 Bad Gateway'), baseNow + 10_000); // 30s -> expires +40s
  tracker.recordFailure('gemini-3.5-flash', new Error('FIRST_TOKEN_TIMEOUT'), baseNow + 10_000); // 45s -> expires +55s
  assert.deepEqual(tracker.orderModelsByHealth(chain, baseNow + 15_000), [
    'gemini-3.6-flash',
    'gemini-3.5-flash',
    'gemini-4-hydrogen',
  ]);

  // Success clears cooldown immediately
  tracker.recordSuccess('gemini-4-hydrogen');
  assert.equal(tracker.isCoolingDown('gemini-4-hydrogen', baseNow + 15_000), false);
  assert.equal(tracker.orderModelsByHealth(chain, baseNow + 15_000)[0], 'gemini-4-hydrogen');
});

test('getFailoverBackoffMs switches immediately on first hop and sleepWithAbort cancels promptly', async () => {
  assert.equal(getFailoverBackoffMs(0, new Error('503 UNAVAILABLE'), () => 0.5), 0);
  assert.equal(getFailoverBackoffMs(1, new Error('404 NOT_FOUND'), () => 0.5), 0);
  assert.equal(getFailoverBackoffMs(1, new Error('503 UNAVAILABLE'), () => 0), 350);

  const controller = new AbortController();
  const started = Date.now();
  setTimeout(() => controller.abort(), 15);
  await sleepWithAbort(5_000, controller.signal);
  assert.ok(Date.now() - started < 500);
});

test('formatProviderErrorMessage returns HTTP 503 with clear Arabic guidance on overload spikes', () => {
  const formatted = formatProviderErrorMessage(
    new Error('got status: UNAVAILABLE. {"error":{"code":503,"message":"high demand"}}'),
  );
  assert.equal(formatted.status, 503);
  assert.match(formatted.message, /ضغطاً مؤقتاً/);
  assert.match(formatted.message, /إعدادات الذكاء/);
});
