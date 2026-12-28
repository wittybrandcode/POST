import test from 'node:test';
import assert from 'node:assert/strict';
import { parseSseBuffer } from '../hooks/editorial-stream/sseClient';
import { mergeGroundingSources } from '../hooks/partial-edit/rewriteApi';

test('parseSseBuffer extracts valid events and retains incomplete trailing chunk', () => {
  const raw = [
    'data: {"type":"meta","provider":"gemini","model":"gemini-2.5-flash"}',
    'data: {"type":"chunk","text":"مرحباً"}',
    'data: {"type":"sources","sources":[{"title":"موسوعة","url":"https://example.com/a"},{"title":"خطأ","url":"javascript:alert(1)"}]}',
    'data: {"type":"error","message":"فشل مؤقت"}',
    'data: {"type":"chunk","text":"ناقص',
  ].join('\n\n');

  const { events, remainder } = parseSseBuffer(raw);
  assert.equal(events.length, 4);
  assert.deepEqual(events[0], {
    type: 'meta',
    provider: 'gemini',
    model: 'gemini-2.5-flash',
  });
  assert.deepEqual(events[1], { type: 'chunk', text: 'مرحباً' });
  assert.deepEqual(events[2], {
    type: 'sources',
    sources: [{ title: 'موسوعة', url: 'https://example.com/a' }],
  });
  assert.deepEqual(events[3], { type: 'error', message: 'فشل مؤقت' });
  assert.equal(remainder, 'data: {"type":"chunk","text":"ناقص');
});

test('mergeGroundingSources deduplicates by URL and caps result length', () => {
  const existing = [
    { title: 'One', url: 'https://example.com/1' },
    { title: 'Two', url: 'https://example.com/2' },
  ];
  const incoming = [
    { title: 'Dup', url: 'https://example.com/2' },
    { title: 'Three', url: 'https://example.com/3' },
    { title: 'Four', url: 'https://example.com/4' },
  ];

  const merged = mergeGroundingSources(existing, incoming, 3);
  assert.deepEqual(merged.map((s) => s.url), [
    'https://example.com/1',
    'https://example.com/2',
    'https://example.com/3',
  ]);
});

test('parseSseBuffer parses evidence events with telemetry and filters unsafe URLs', () => {
  const raw = [
    'data: {"type":"evidence","sources":[{"title":"APS","url":"https://www.aps.dz/1","tier":"A","lang":"fr","snippet":"52%"},{"title":"Bad","url":"javascript:alert(1)"}],"corroborated":[{"token":"52%","domainCount":2,"domains":["aps.dz","imf.org"]}],"contradictions":[],"activeEngines":["Tier-A RSS"],"durationMs":1420,"cacheHit":false,"retractedCount":0,"secondHopTriggered":true,"languagesUsed":["ar","fr"]}',
    '',
  ].join('\n\n');

  const { events } = parseSseBuffer(raw);
  assert.equal(events.length, 1);
  assert.equal(events[0].type, 'evidence');
  if (events[0].type === 'evidence') {
    assert.equal(events[0].sources.length, 1);
    assert.equal(events[0].sources[0].snippet, '52%');
    assert.equal(events[0].telemetry.durationMs, 1420);
    assert.equal(events[0].telemetry.secondHopTriggered, true);
    assert.deepEqual(events[0].telemetry.languagesUsed, ['ar', 'fr']);
    assert.equal(events[0].telemetry.corroborated[0].token, '52%');
  }
});

test('parseSseBuffer parses meta cachedTokens and researchTimedOut evidence with empty sources', () => {
  const raw = [
    'data: {"type":"evidence","sources":[],"durationMs":6500,"researchTimedOut":true}',
    'data: {"type":"meta","provider":"gemini","model":"gemini-2.5-flash","cachedTokens":6400}',
    '',
  ].join('\n\n');

  const { events } = parseSseBuffer(raw);
  assert.equal(events.length, 2);
  assert.equal(events[0].type, 'evidence');
  if (events[0].type === 'evidence') {
    assert.equal(events[0].sources.length, 0);
    assert.equal(events[0].telemetry.researchTimedOut, true);
    assert.equal(events[0].telemetry.durationMs, 6500);
  }
  assert.deepEqual(events[1], {
    type: 'meta',
    provider: 'gemini',
    model: 'gemini-2.5-flash',
    cachedTokens: 6400,
  });
});
