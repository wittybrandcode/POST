import assert from 'node:assert/strict';
import test from 'node:test';
import type { EditorialRuleFile } from '../src/types/editorial.ts';
import {
  decodeUploadFilename,
  MAX_MESSAGE_CHARS,
  MAX_MESSAGES_PER_REQUEST,
  parseEditorialSelection,
  parseImageSearchQuery,
  parseMessages,
  parseProviderTestBody,
  parseRewriteRequestBody,
  resolveEffectiveRules,
} from './requestValidation.ts';

test('parseMessages validates roles, trims, drops empty payloads, and bounds length', () => {
  assert.equal(parseMessages([]), null);
  assert.equal(parseMessages('not-array'), null);
  assert.equal(parseMessages([{ role: 'system', text: 'hi' }]), null);
  assert.equal(parseMessages([{ role: 'user', text: '   ' }]), null);

  const many = Array.from({ length: MAX_MESSAGES_PER_REQUEST + 5 }, (_, i) => ({
    role: i % 2 === 0 ? 'user' : 'model',
    text: `  msg-${i}  `,
  }));
  const parsed = parseMessages(many);
  assert.ok(parsed);
  assert.equal(parsed.length, MAX_MESSAGES_PER_REQUEST);
  assert.equal(parsed[0].text, 'msg-5');

  const huge = parseMessages([{ role: 'user', text: 'a'.repeat(MAX_MESSAGE_CHARS + 500) }]);
  assert.ok(huge);
  assert.equal(huge[0].text.length, MAX_MESSAGE_CHARS);
});

test('resolveEffectiveRules applies disables, edits, and sanitized custom rules', () => {
  const baseRules: EditorialRuleFile[] = [
    {
      id: 'r1',
      filename: '5.1_Policy.md',
      relativePath: '05_Legal/5.1_Policy.md',
      layerId: '05_legal',
      layerLabel: 'السيادية',
      priority: 1,
      title: 'Policy',
      content: 'original',
      enabled: true,
      isDefault: true,
      updatedAt: 1,
    },
  ];

  const resolved = resolveEffectiveRules(baseRules, {
    disabledRuleIds: ['r1'],
    editedRules: { r1: 'updated content', ignored: 42 },
    customRules: [
      { id: 'c1', filename: 'custom.md', content: 'custom text' },
      { id: 'bad', filename: 'empty.md', content: '   ' },
    ],
  });

  assert.equal(resolved.length, 2);
  assert.equal(resolved[0].id, 'c1');
  assert.equal(resolved[0].layerId, 'custom');
  assert.equal(resolved[0].enabled, true);
  assert.equal(resolved[1].id, 'r1');
  assert.equal(resolved[1].enabled, false);
  assert.equal(resolved[1].content, 'updated content');
});

test('parseEditorialSelection and parseRewriteRequestBody clamp and normalize inputs', () => {
  const sel = parseEditorialSelection(
    {
      mode: 'unknown_mode',
      angle: 'geo',
      provider: '  OpenAI ',
      model: ' gpt-4o ',
      compatiblePreset: ' DeepSeek ',
    },
    'article',
  );
  assert.equal(sel.mode, 'auto');
  assert.equal(sel.angle, 'geo');
  assert.equal(sel.requestedProvider, 'openai');
  assert.equal(sel.requestedModel, 'gpt-4o');
  assert.equal(sel.compatiblePreset, 'deepseek');

  assert.equal(parseRewriteRequestBody({ targetSegment: 'abc' }), null);
  const rw = parseRewriteRequestBody({
    targetSegment: '  فقرة اختبارية لإعادة الصياغة.  ',
    action: 'invalid_action',
    enableWebSearch: false,
  });
  assert.ok(rw);
  assert.equal(rw.action, 'diplomatic');
  assert.equal(rw.enableWebSearch, false);
  assert.equal(rw.selection.mode, 'auto');
});

test('decodeUploadFilename strips paths and control chars safely', () => {
  assert.equal(decodeUploadFilename(undefined), 'document.txt');
  assert.equal(
    decodeUploadFilename(encodeURIComponent('../../etc/تقرير.pdf')),
    'تقرير.pdf',
  );
  assert.equal(decodeUploadFilename('bad\u0000name\r\n.docx'), 'badname.docx');
  assert.equal(decodeUploadFilename('%E0%A4%A'), '%E0%A4%A');
});

test('parseProviderTestBody and parseImageSearchQuery sanitize safely', () => {
  assert.deepEqual(
    parseProviderTestBody({ provider: ' GEMINI ', model: '  ', compatiblePreset: ' Groq ' }),
    { provider: 'gemini', model: undefined, compatiblePreset: 'groq' },
  );
  assert.equal(parseImageSearchQuery('  ' + 'x'.repeat(300)), 'x'.repeat(200));
  assert.equal(parseImageSearchQuery(123), '');
});
