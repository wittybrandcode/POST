import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildByokHeadersFromConfig,
  BYOK_STORAGE_KEY,
  createEmptyByokConfig,
  detectProviderFromApiKey,
  isByokConfigActive,
  redactSecretsForExport,
} from './byokStorage.ts';

test('buildByokHeadersFromConfig returns empty headers when disabled or missing key', () => {
  const empty = createEmptyByokConfig();
  assert.deepEqual(buildByokHeadersFromConfig(empty), {});
  assert.deepEqual(
    buildByokHeadersFromConfig({ ...empty, enabled: true, apiKey: '' }),
    {},
  );
});

test('buildByokHeadersFromConfig allows keyless local Ollama endpoint and forwards cloud keys', () => {
  const ollama = buildByokHeadersFromConfig({
    enabled: true,
    activeProvider: 'openai',
    apiKey: '',
    baseUrl: 'http://localhost:11434/v1',
    model: 'qwen2.5:14b',
    profiles: [],
  });
  assert.equal(ollama['x-byok-provider'], 'openai');
  assert.equal(ollama['x-byok-base-url'], 'http://localhost:11434/v1');
  assert.equal(ollama['x-byok-model'], 'qwen2.5:14b');

  const cloud = buildByokHeadersFromConfig({
    enabled: true,
    activeProvider: 'gemini',
    apiKey: 'AIzaTestKey1234567890',
    baseUrl: '',
    model: 'gemini-2.5-flash',
    profiles: [],
  });
  assert.equal(cloud['x-byok-provider'], 'gemini');
  assert.equal(cloud['x-byok-key'], 'AIzaTestKey1234567890');
});

test('redactSecretsForExport strips API key fields from exported payloads', () => {
  const cleaned = redactSecretsForExport({
    sessions: [],
    apiKey: 'secret',
    byok: { enabled: true },
    [BYOK_STORAGE_KEY]: 'raw',
  });
  assert.equal('apiKey' in cleaned, false);
  assert.equal('byok' in cleaned, false);
  assert.equal(BYOK_STORAGE_KEY in cleaned, false);
  assert.ok(Array.isArray(cleaned.sessions));
});

test('detectProviderFromApiKey recognizes common API key prefixes', () => {
  assert.equal(detectProviderFromApiKey('AIzaSyExampleKey12345')?.id, 'gemini');
  assert.equal(detectProviderFromApiKey('sk-ant-api03-example')?.id, 'anthropic');
  assert.equal(detectProviderFromApiKey('sk-or-v1-example123')?.id, 'openrouter');
  assert.equal(detectProviderFromApiKey('gsk_exampleGroqKey123')?.id, 'groq');
  assert.equal(detectProviderFromApiKey('xai-exampleXaiKey123')?.id, 'xai');
  assert.equal(detectProviderFromApiKey('sk-proj-exampleOpenAi')?.id, 'openai');
  assert.equal(detectProviderFromApiKey('   '), null);
  assert.equal(detectProviderFromApiKey('AIza'), null);
  assert.equal(detectProviderFromApiKey('unknown-prefix-12345'), null);
});

test('isByokConfigActive mirrors usable header state', () => {
  const empty = createEmptyByokConfig();
  assert.equal(isByokConfigActive(empty), false);
  assert.equal(isByokConfigActive({ ...empty, enabled: true, apiKey: '' }), false);
  assert.equal(
    isByokConfigActive({
      ...empty,
      enabled: true,
      apiKey: 'AIzaSyExampleKey12345',
    }),
    true,
  );
  assert.equal(
    isByokConfigActive({
      ...empty,
      enabled: true,
      activeProvider: 'openai',
      baseUrl: 'http://localhost:11434/v1',
    }),
    true,
  );
});
