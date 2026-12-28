import assert from 'node:assert/strict';
import test from 'node:test';
import {
  createRequestId,
  sanitizeLogFields,
  withRetry,
} from './observability.ts';

test('createRequestId preserves safe incoming IDs and generates UUIDs otherwise', () => {
  assert.equal(createRequestId('req_1234567890'), 'req_1234567890');
  const generated = createRequestId('bad id with spaces!');
  assert.ok(generated.length >= 16);
  assert.notEqual(generated, 'bad id with spaces!');
});

test('sanitizeLogFields redacts secret keys and API key patterns', () => {
  const clean = sanitizeLogFields({
    apiKey: 'AIzaSySecretValue1234567890',
    authorization: 'Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9',
    message: 'upstream failed with gsk_1234567890abcdefghij',
    status: 502,
  });
  assert.equal(clean.apiKey, '[REDACTED]');
  assert.equal(clean.authorization, '[REDACTED]');
  assert.equal(String(clean.message).includes('gsk_'), false);
  assert.equal(clean.status, 502);
});

test('withRetry retries transient errors and returns result when recovered', async () => {
  let calls = 0;
  const result = await withRetry(
    async () => {
      calls += 1;
      if (calls < 2) throw new Error('503 service unavailable');
      return 'recovered';
    },
    { maxAttempts: 3, baseDelayMs: 10 },
  );
  assert.equal(result, 'recovered');
  assert.equal(calls, 2);
});

test('withRetry does not retry non-transient errors', async () => {
  let calls = 0;
  await assert.rejects(
    withRetry(
      async () => {
        calls += 1;
        throw new Error('400 invalid request');
      },
      { maxAttempts: 3, baseDelayMs: 10 },
    ),
  );
  assert.equal(calls, 1);
});
