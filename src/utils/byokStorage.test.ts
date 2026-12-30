import assert from 'node:assert/strict';
import test from 'node:test';
import {
  BYOK_MAX_PROFILES,
  BYOK_PRESETS,
  buildByokHeadersFromConfig,
  BYOK_STORAGE_KEY,
  createEmptyByokConfig,
  detectProviderFromApiKey,
  filterByokPresets,
  findByokPreset,
  getRecommendedFreePresets,
  isByokConfigActive,
  isLocalByokBaseUrl,
  normalizeApiKeyInput,
  redactSecretsForExport,
  shouldPreservePresetOnDetect,
  sortModelsFreeFirst,
} from './byokStorage.ts';

test('buildByokHeadersFromConfig returns empty headers when disabled or missing key', () => {
  const empty = createEmptyByokConfig();
  assert.deepEqual(buildByokHeadersFromConfig(empty), {});
  assert.deepEqual(
    buildByokHeadersFromConfig({ ...empty, enabled: true, apiKey: '' }),
    {},
  );
});

test('buildByokHeadersFromConfig allows keyless local Ollama & LM Studio endpoints and forwards cloud keys', () => {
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

  const lmstudio = buildByokHeadersFromConfig({
    enabled: true,
    activeProvider: 'openai',
    apiKey: '',
    baseUrl: 'http://localhost:1234/v1',
    model: 'local-model',
    profiles: [],
  });
  assert.equal(lmstudio['x-byok-base-url'], 'http://localhost:1234/v1');
  assert.equal(isLocalByokBaseUrl('http://127.0.0.1:8000/v1'), true);
  assert.equal(isLocalByokBaseUrl('https://api.openai.com/v1'), false);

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

test('detectProviderFromApiKey recognizes flagship, free-cloud, and market API key prefixes', () => {
  assert.equal(detectProviderFromApiKey('AIzaSyExampleKey12345')?.id, 'gemini');
  assert.equal(detectProviderFromApiKey('sk-ant-api03-example')?.id, 'anthropic');
  assert.equal(detectProviderFromApiKey('sk-or-v1-example123')?.id, 'openrouter');
  assert.equal(detectProviderFromApiKey('gsk_exampleGroqKey123')?.id, 'groq');
  assert.equal(detectProviderFromApiKey('csk-exampleCerebras123')?.id, 'cerebras');
  assert.equal(detectProviderFromApiKey('hf_exampleHuggingFace1')?.id, 'huggingface');
  assert.equal(detectProviderFromApiKey('github_pat_11ABCDEF123')?.id, 'github_models');
  assert.equal(detectProviderFromApiKey('ghp_exampleGithubToken1')?.id, 'github_models');
  assert.equal(detectProviderFromApiKey('nvapi-exampleNvidiaKey1')?.id, 'nvidia');
  assert.equal(detectProviderFromApiKey('xai-exampleXaiKey123')?.id, 'xai');
  assert.equal(detectProviderFromApiKey('sk-proj-exampleOpenAi')?.id, 'openai');
  assert.equal(detectProviderFromApiKey('   '), null);
  assert.equal(detectProviderFromApiKey('AIza'), null);
  assert.equal(detectProviderFromApiKey('unknown-prefix-12345'), null);
});

test('shouldPreservePresetOnDetect protects shared sk- prefix providers', () => {
  assert.equal(shouldPreservePresetOnDetect('deepseek', 'openai'), true);
  assert.equal(shouldPreservePresetOnDetect('mistral', 'openai'), true);
  assert.equal(shouldPreservePresetOnDetect('together', 'openai'), true);
  assert.equal(shouldPreservePresetOnDetect('fireworks', 'openai'), true);
  assert.equal(shouldPreservePresetOnDetect('siliconflow', 'openai'), true);
  assert.equal(shouldPreservePresetOnDetect('sambanova', 'openai'), true);
  assert.equal(shouldPreservePresetOnDetect('cohere', 'openai'), true);
  assert.equal(shouldPreservePresetOnDetect('gemini', 'openai'), false);
  assert.equal(shouldPreservePresetOnDetect('deepseek', 'anthropic'), false);
});

test('BYOK_PRESETS covers flagship, free-tier, and local providers cleanly', () => {
  assert.ok(BYOK_PRESETS.length >= 18);
  assert.ok(BYOK_MAX_PROFILES >= 20);
  const freeCloud = getRecommendedFreePresets();
  for (const id of ['gemini', 'openrouter', 'groq', 'cerebras', 'sambanova', 'github_models', 'mistral']) {
    assert.ok(
      freeCloud.some((p) => p.id === id),
      `Expected ${id} to be included in recommended free presets`,
    );
  }
  const locals = filterByokPresets('local');
  assert.deepEqual(
    locals.map((p) => p.id),
    ['ollama', 'lmstudio', 'vllm'],
  );
  const freeAndLocal = filterByokPresets('free');
  assert.ok(freeAndLocal.every((p) => p.tier !== 'paid'));
  assert.ok(filterByokPresets('flagship').some((p) => p.id === 'anthropic'));
  assert.equal(
    findByokPreset('openai', 'https://api.mistral.ai/v1/')?.id,
    'mistral',
  );
  assert.equal(findByokPreset('gemini', '')?.id, 'gemini');
});

test('sortModelsFreeFirst floats OpenRouter :free models ahead of paid ones', () => {
  const sorted = sortModelsFreeFirst([
    'openai/gpt-4o',
    'meta-llama/llama-3.3-70b-instruct:free',
    'anthropic/claude-sonnet-4',
    'deepseek/deepseek-r1:free',
  ]);
  assert.deepEqual(sorted, [
    'meta-llama/llama-3.3-70b-instruct:free',
    'deepseek/deepseek-r1:free',
    'openai/gpt-4o',
    'anthropic/claude-sonnet-4',
  ]);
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

test('normalizeApiKeyInput strips whitespace, surrounding quotes, and Bearer prefix', () => {
  assert.equal(normalizeApiKeyInput('  "sk-or-v1-abc123"  '), 'sk-or-v1-abc123');
  assert.equal(normalizeApiKeyInput("'AIzaSyTest123456'"), 'AIzaSyTest123456');
  assert.equal(normalizeApiKeyInput('Bearer sk-proj-xyz987'), 'sk-proj-xyz987');
  assert.equal(normalizeApiKeyInput('  "Bearer gsk_abc123"  '), 'gsk_abc123');
  assert.equal(detectProviderFromApiKey('Bearer sk-or-v1-abc123')?.id, 'openrouter');
  assert.equal(
    buildByokHeadersFromConfig({
      enabled: true,
      activeProvider: 'openrouter',
      apiKey: 'Bearer "sk-or-v1-clean"',
      baseUrl: 'https://openrouter.ai/api/v1',
      model: '',
      profiles: [],
    })['x-byok-key'],
    'sk-or-v1-clean',
  );
});
