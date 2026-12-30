import assert from 'node:assert/strict';
import test from 'node:test';
import {
  inspectByokHeaders,
  isAllowedByokBaseUrl,
  parseByokHeaders,
  parseModelsPayloadSafely,
  resolveModelsEndpointUrl,
  sanitizeHeaderSecret,
} from './byok.ts';
import { sanitizeTextForLog } from './security.ts';

test('parseByokHeaders extracts valid BYOK override and rejects invalid provider or missing key', () => {
  assert.equal(parseByokHeaders({}), null);
  assert.equal(
    parseByokHeaders({ 'x-byok-provider': 'unknown', 'x-byok-key': 'sk-test1234567890' }),
    null,
  );
  assert.equal(parseByokHeaders({ 'x-byok-provider': 'openai' }), null);

  const parsed = parseByokHeaders({
    'x-byok-provider': 'openrouter',
    'x-byok-key': 'sk-or-v1-abcdefghijklmnop',
    'x-byok-base-url': 'https://openrouter.ai/api/v1/',
    'x-byok-model': 'google/gemini-2.5-flash',
  });
  assert.deepEqual(parsed, {
    provider: 'openrouter',
    apiKey: 'sk-or-v1-abcdefghijklmnop',
    baseUrl: 'https://openrouter.ai/api/v1',
    model: 'google/gemini-2.5-flash',
  });
});

test('inspectByokHeaders strips Bearer prefix and quotes and reports explicit errors for blocked local URLs', () => {
  assert.equal(sanitizeHeaderSecret('  "Bearer sk-or-v1-abc123"  '), 'sk-or-v1-abc123');
  assert.equal(sanitizeHeaderSecret(" 'AIzaTestKey123456' "), 'AIzaTestKey123456');

  const cleaned = inspectByokHeaders({
    'x-byok-provider': 'openrouter',
    'x-byok-key': 'Bearer sk-or-v1-clean123456',
  });
  assert.equal(cleaned.error, undefined);
  assert.equal(cleaned.byok?.apiKey, 'sk-or-v1-clean123456');

  const prev = process.env.ALLOW_LOCAL_LLM;
  try {
    process.env.ALLOW_LOCAL_LLM = 'false';
    const localBlocked = inspectByokHeaders({
      'x-byok-provider': 'openai',
      'x-byok-base-url': 'http://localhost:11434/v1',
    });
    assert.equal(localBlocked.byok, null);
    assert.equal(localBlocked.error?.code, 'LOCAL_LLM_BLOCKED');
    assert.equal(localBlocked.error?.status, 403);
    assert.match(localBlocked.error?.message ?? '', /ALLOW_LOCAL_LLM/);

    const missingRemoteKey = inspectByokHeaders({
      'x-byok-provider': 'openai',
      'x-byok-base-url': 'https://api.groq.com/openai/v1',
    });
    assert.equal(missingRemoteKey.error?.code, 'MISSING_KEY');
    assert.equal(missingRemoteKey.error?.status, 400);

    const badUrl = inspectByokHeaders({
      'x-byok-provider': 'openai',
      'x-byok-base-url': 'http://169.254.169.254/latest',
      'x-byok-key': 'sk-test1234567890',
    });
    assert.equal(badUrl.error?.code, 'INVALID_BASE_URL');
  } finally {
    if (prev === undefined) delete process.env.ALLOW_LOCAL_LLM;
    else process.env.ALLOW_LOCAL_LLM = prev;
  }
});

test('resolveModelsEndpointUrl maps GitHub Models to catalog endpoint and parseModelsPayloadSafely handles arrays and non-JSON', () => {
  const gh = resolveModelsEndpointUrl('openai', 'https://models.github.ai/inference');
  assert.equal(gh.url, 'https://models.github.ai/catalog/models');
  assert.equal(gh.isLocal, false);

  const nonJson = parseModelsPayloadSafely('openai', 'OK\r\n');
  assert.equal(nonJson.ok, false);
  assert.equal(nonJson.nonJson, true);
  assert.deepEqual(nonJson.models, []);

  const arrayPayload = parseModelsPayloadSafely(
    'openai',
    JSON.stringify([{ id: 'openai/gpt-4o-mini' }, { id: 'meta/llama-3.3-70b-instruct:free' }]),
  );
  assert.equal(arrayPayload.ok, true);
  assert.deepEqual(arrayPayload.models, [
    'meta/llama-3.3-70b-instruct:free',
    'openai/gpt-4o-mini',
  ]);
});

test('isAllowedByokBaseUrl blocks private/metadata IPs and gates localhost on ALLOW_LOCAL_LLM', () => {
  const prev = process.env.ALLOW_LOCAL_LLM;
  try {
    process.env.ALLOW_LOCAL_LLM = 'false';
    assert.equal(isAllowedByokBaseUrl('https://api.openai.com/v1'), true);
    assert.equal(isAllowedByokBaseUrl('http://api.openai.com/v1'), false);
    assert.equal(isAllowedByokBaseUrl('http://169.254.169.254/latest/meta-data'), false);
    assert.equal(isAllowedByokBaseUrl('http://192.168.1.5:11434/v1'), false);
    assert.equal(isAllowedByokBaseUrl('http://10.0.0.1:8080/v1'), false);
    assert.equal(isAllowedByokBaseUrl('http://localhost:11434/v1'), false);
    assert.equal(isAllowedByokBaseUrl('ftp://api.openai.com/v1'), false);

    process.env.ALLOW_LOCAL_LLM = 'true';
    assert.equal(isAllowedByokBaseUrl('http://localhost:11434/v1'), true);
    assert.equal(isAllowedByokBaseUrl('http://127.0.0.1:1234/v1'), true);
    // Plaintext external HTTP stays blocked even when local LLM is allowed
    assert.equal(isAllowedByokBaseUrl('http://example.com/v1'), false);
    // Private/metadata IPs stay blocked even when local LLM is allowed
    assert.equal(isAllowedByokBaseUrl('http://169.254.169.254/latest'), false);
    assert.equal(isAllowedByokBaseUrl('http://10.0.0.1:8080/v1'), false);
  } finally {
    if (prev === undefined) delete process.env.ALLOW_LOCAL_LLM;
    else process.env.ALLOW_LOCAL_LLM = prev;
  }
});

test('sanitizeTextForLog redacts Gemini, OpenAI, Groq, xAI, Hugging Face, GitHub, headers, and query keys', () => {
  assert.equal(
    sanitizeTextForLog('err AIzaSyD1234567890abcdefghijklmnop'),
    'err [REDACTED_GEMINI_KEY]',
  );
  assert.equal(
    sanitizeTextForLog('key gsk_1234567890abcdefghij'),
    'key [REDACTED_API_KEY]',
  );
  assert.equal(
    sanitizeTextForLog('key xai-1234567890abcdefghij'),
    'key [REDACTED_API_KEY]',
  );
  assert.equal(
    sanitizeTextForLog('key hf_1234567890abcdefghijklmnop'),
    'key [REDACTED_API_KEY]',
  );
  assert.equal(
    sanitizeTextForLog('key github_pat_11ABCDEF1234567890'),
    'key [REDACTED_API_KEY]',
  );
  assert.equal(
    sanitizeTextForLog('key ghp_1234567890abcdefghijklmnop'),
    'key [REDACTED_API_KEY]',
  );
  assert.equal(
    sanitizeTextForLog('key pplx-1234567890abcdef'),
    'key [REDACTED_API_KEY]',
  );
  assert.equal(
    sanitizeTextForLog('x-byok-key: my-custom-secret-value'),
    'x-byok-key: [REDACTED]',
  );
  assert.equal(
    sanitizeTextForLog('https://example.com/v1?api_key=secret12345&foo=1'),
    'https://example.com/v1?api_key=[REDACTED]&foo=1',
  );
});
