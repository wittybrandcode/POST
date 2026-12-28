import assert from 'node:assert/strict';
import test from 'node:test';
import { isAllowedByokBaseUrl, parseByokHeaders } from './byok.ts';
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

test('isAllowedByokBaseUrl blocks private/metadata IPs and gates localhost on ALLOW_LOCAL_LLM', () => {
  const prev = process.env.ALLOW_LOCAL_LLM;
  try {
    process.env.ALLOW_LOCAL_LLM = 'false';
    assert.equal(isAllowedByokBaseUrl('https://api.openai.com/v1'), true);
    assert.equal(isAllowedByokBaseUrl('http://169.254.169.254/latest/meta-data'), false);
    assert.equal(isAllowedByokBaseUrl('http://192.168.1.5:11434/v1'), false);
    assert.equal(isAllowedByokBaseUrl('http://10.0.0.1:8080/v1'), false);
    assert.equal(isAllowedByokBaseUrl('http://localhost:11434/v1'), false);
    assert.equal(isAllowedByokBaseUrl('ftp://api.openai.com/v1'), false);

    process.env.ALLOW_LOCAL_LLM = 'true';
    assert.equal(isAllowedByokBaseUrl('http://localhost:11434/v1'), true);
    assert.equal(isAllowedByokBaseUrl('http://127.0.0.1:1234/v1'), true);
    // Private/metadata IPs stay blocked even when local LLM is allowed
    assert.equal(isAllowedByokBaseUrl('http://169.254.169.254/latest'), false);
    assert.equal(isAllowedByokBaseUrl('http://10.0.0.1:8080/v1'), false);
  } finally {
    if (prev === undefined) delete process.env.ALLOW_LOCAL_LLM;
    else process.env.ALLOW_LOCAL_LLM = prev;
  }
});

test('sanitizeTextForLog redacts Gemini, OpenAI, Groq, and xAI key formats', () => {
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
});
