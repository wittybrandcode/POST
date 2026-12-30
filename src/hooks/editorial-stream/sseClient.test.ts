import assert from 'node:assert/strict';
import test from 'node:test';
import { parseSseBuffer } from './sseClient.ts';

test('parseSseBuffer parses chunk, reset, meta, and error events in order', () => {
  const raw = [
    'data: {"type":"chunk","text":"بداية"}',
    'data: {"type":"reset"}',
    'data: {"type":"chunk","text":"نص بديل نظيف"}',
    'data: {"type":"meta","provider":"gemini","model":"gemini-3-flash-preview"}',
    'data: {"type":"error","message":"خطأ"}',
    '',
  ].join('\n\n');

  const { events, remainder } = parseSseBuffer(raw);
  assert.equal(remainder, '');
  assert.deepEqual(events, [
    { type: 'chunk', text: 'بداية' },
    { type: 'reset' },
    { type: 'chunk', text: 'نص بديل نظيف' },
    { type: 'meta', provider: 'gemini', model: 'gemini-3-flash-preview' },
    { type: 'error', message: 'خطأ' },
  ]);
});
