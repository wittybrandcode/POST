import assert from 'node:assert/strict';
import test from 'node:test';
import {
  filterAndGroupModels,
  formatModelDisplayName,
  isUsableEditorialModel,
  pickBestDefaultModel,
} from './modelCatalog.ts';

test('isUsableEditorialModel filters out TTS, audio, embeddings, image, and moderation models', () => {
  assert.equal(isUsableEditorialModel('gemini-2.5-flash-preview-tts'), false);
  assert.equal(isUsableEditorialModel('whisper-large-v3'), false);
  assert.equal(isUsableEditorialModel('text-embedding-3-large'), false);
  assert.equal(isUsableEditorialModel('imagen-3.0-generate-002'), false);
  assert.equal(isUsableEditorialModel('veo-2.0-generate'), false);
  assert.equal(isUsableEditorialModel('dall-e-3'), false);
  assert.equal(isUsableEditorialModel('omni-moderation-latest'), false);

  assert.equal(isUsableEditorialModel('gemini-2.5-flash'), true);
  assert.equal(isUsableEditorialModel('gemini-3.5-flash'), true);
  assert.equal(isUsableEditorialModel('meta-llama/llama-3.3-70b-instruct:free'), true);
  assert.equal(isUsableEditorialModel('anthropic/claude-sonnet-4'), true);
});

test('formatModelDisplayName produces readable labels', () => {
  assert.equal(formatModelDisplayName('gemini-2.5-flash'), 'Gemini 2.5 Flash');
  assert.equal(
    formatModelDisplayName('meta-llama/llama-3.3-70b-instruct:free'),
    'Llama 3.3 70B Instruct (meta-llama)',
  );
  assert.equal(formatModelDisplayName('openai/gpt-4o-mini'), 'GPT 4o Mini (openai)');
});

test('filterAndGroupModels hides non-text models, ranks recommended and free first, and supports search', () => {
  const result = filterAndGroupModels([
    'gemini-2.5-flash-preview-tts',
    'text-embedding-004',
    'some-legacy-model',
    'meta-llama/llama-3.3-70b-instruct:free',
    'gemini-2.5-flash',
    'gemini-2.5-pro',
  ]);

  assert.equal(result.hiddenNonTextCount, 2);
  assert.equal(
    result.editorialModels.some((m) => m.id.includes('tts')),
    false,
  );
  assert.equal(result.editorialModels[0].id, 'meta-llama/llama-3.3-70b-instruct:free');
  assert.equal(result.groups.recommended.length >= 3, true);

  const searched = filterAndGroupModels(
    ['gemini-2.5-flash', 'gemini-2.5-pro', 'deepseek-chat'],
    'deepseek',
  );
  assert.deepEqual(
    searched.editorialModels.map((m) => m.id),
    ['deepseek-chat'],
  );
});

test('pickBestDefaultModel skips non-text preferred models and honors valid preferred models', () => {
  const catalog = [
    'gemini-2.5-flash-preview-tts',
    'text-embedding-004',
    'gemini-2.0-flash',
    'gemini-2.5-flash',
    'gemini-2.5-pro',
  ];
  assert.equal(pickBestDefaultModel(catalog, 'gemini-2.5-flash-preview-tts'), 'gemini-2.5-flash');
  assert.equal(pickBestDefaultModel(catalog, 'gemini-2.5-pro'), 'gemini-2.5-pro');
  assert.equal(pickBestDefaultModel(catalog, 'non-existent-model'), 'gemini-2.5-flash');
  assert.equal(pickBestDefaultModel([], 'custom-model'), 'custom-model');
});
