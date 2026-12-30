import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildConnectionFingerprint,
  mapErrorCodeToHealthStatus,
  maskApiKey,
  upsertSavedProfile,
} from './apiKeyManager.ts';
import type { ByokProfile } from './byokStorage.ts';

test('maskApiKey never exposes the middle of an API key', () => {
  assert.equal(maskApiKey(''), 'بدون مفتاح (محلي)');
  assert.equal(maskApiKey('short'), '••••••');
  assert.equal(maskApiKey('AIzaSyABCDEF123456789xQ2'), 'AIza••••9xQ2');
});

test('buildConnectionFingerprint is deterministic and contains no plaintext secret', () => {
  const secret = 'sk-or-v1-super-secret-value-998877';
  const fp1 = buildConnectionFingerprint('openrouter', 'https://openrouter.ai/api/v1/', secret);
  const fp2 = buildConnectionFingerprint('OPENROUTER', 'https://openrouter.ai/api/v1', secret);
  const fp3 = buildConnectionFingerprint('openrouter', 'https://openrouter.ai/api/v1', 'different');

  assert.equal(fp1, fp2);
  assert.notEqual(fp1, fp3);
  assert.equal(fp1.includes('super-secret'), false);
  assert.equal(fp1.startsWith('conn_'), true);
});

test('mapErrorCodeToHealthStatus maps typed error codes and HTTP statuses accurately', () => {
  assert.equal(mapErrorCodeToHealthStatus('ok'), 'verified');
  assert.equal(mapErrorCodeToHealthStatus('invalid_key'), 'invalid');
  assert.equal(mapErrorCodeToHealthStatus('server_error', 401), 'invalid');
  assert.equal(mapErrorCodeToHealthStatus('quota_exceeded'), 'quota');
  assert.equal(mapErrorCodeToHealthStatus('model_unavailable'), 'model_error');
  assert.equal(mapErrorCodeToHealthStatus('local_blocked'), 'offline');
  assert.equal(mapErrorCodeToHealthStatus('network'), 'offline');
});

test('upsertSavedProfile deduplicates identical connections, preserves existing label, and updates model', () => {
  const initial: ByokProfile[] = [
    {
      id: 'p1',
      label: 'مفتاح العمل',
      provider: 'openrouter',
      apiKey: 'sk-or-v1-abc123456789',
      baseUrl: 'https://openrouter.ai/api/v1',
      model: 'meta-llama/llama-3.3-70b-instruct:free',
      updatedAt: 100,
    },
  ];

  const merged = upsertSavedProfile(
    initial,
    {
      label: '',
      provider: 'openrouter',
      apiKey: 'sk-or-v1-abc123456789',
      baseUrl: 'https://openrouter.ai/api/v1/',
      model: 'deepseek/deepseek-r1:free',
    },
    10,
  );
  assert.equal(merged.profiles.length, 1);
  assert.equal(merged.profiles[0].id, 'p1');
  assert.equal(merged.profiles[0].label, 'مفتاح العمل');
  assert.equal(merged.profiles[0].model, 'deepseek/deepseek-r1:free');

  const added = upsertSavedProfile(
    merged.profiles,
    {
      label: 'Groq',
      provider: 'openai',
      apiKey: 'gsk_1234567890abcdef',
      baseUrl: 'https://api.groq.com/openai/v1',
      model: 'llama-3.3-70b-versatile',
    },
    2,
  );
  assert.equal(added.profiles.length, 2);
  assert.equal(added.profiles[0].label, 'Groq');
});
