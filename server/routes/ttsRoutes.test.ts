import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildTranslateTtsUrl,
  isValidMpegAudioBuffer,
  MAX_TTS_AUDIO_BYTES,
  MAX_TTS_TEXT_LENGTH,
  parseTtsRequestBody,
  sanitizeTtsText,
} from './ttsRoutes.ts';

test('sanitizeTtsText removes control chars and collapses whitespace', () => {
  assert.equal(
    sanitizeTtsText('  مرحباً\u0000\u0007   بكم\nفي\tالجزائر  '),
    'مرحباً بكم في الجزائر',
  );
});

test('parseTtsRequestBody validates text length, defaults lang to ar, and rejects unsupported langs', () => {
  const valid = parseTtsRequestBody({ text: '  نشرة الأخبار المسائية.  ' });
  assert.equal(valid.ok, true);
  if (valid.ok) {
    assert.equal(valid.value.lang, 'ar');
    assert.equal(valid.value.text, 'نشرة الأخبار المسائية.');
  }

  const frValid = parseTtsRequestBody({ text: 'Bonjour', lang: 'FR' });
  assert.equal(frValid.ok, true);
  if (frValid.ok) {
    assert.equal(frValid.value.lang, 'fr');
  }

  assert.equal(parseTtsRequestBody(null).ok, false);
  assert.equal(parseTtsRequestBody({ text: '   ' }).ok, false);
  assert.equal(
    parseTtsRequestBody({ text: 'أ'.repeat(MAX_TTS_TEXT_LENGTH + 1), lang: 'ar' }).ok,
    false,
  );
  assert.equal(parseTtsRequestBody({ text: 'hello', lang: 'de' }).ok, false);
});

test('buildTranslateTtsUrl always targets fixed HTTPS Google Translate TTS host', () => {
  const url = buildTranslateTtsUrl('السلام عليكم', 'ar');
  const parsed = new URL(url);
  assert.equal(parsed.protocol, 'https:');
  assert.equal(parsed.hostname, 'translate.google.com');
  assert.equal(parsed.pathname, '/translate_tts');
  assert.equal(parsed.searchParams.get('tl'), 'ar');
  assert.equal(parsed.searchParams.get('client'), 'tw-ob');
  assert.equal(parsed.searchParams.get('q'), 'السلام عليكم');
});

test('isValidMpegAudioBuffer verifies content type, MPEG sync/ID3 signature, and size bounds', () => {
  const validMp3 = new Uint8Array(256);
  validMp3[0] = 0xff;
  validMp3[1] = 0xf3;
  assert.equal(isValidMpegAudioBuffer('audio/mpeg', validMp3), true);
  assert.equal(isValidMpegAudioBuffer('application/octet-stream', validMp3), true);

  const id3 = new Uint8Array(256);
  id3[0] = 0x49;
  id3[1] = 0x44;
  id3[2] = 0x33;
  assert.equal(isValidMpegAudioBuffer(null, id3), true);

  const htmlError = new TextEncoder().encode('<html>'.repeat(40));
  assert.equal(isValidMpegAudioBuffer('text/html', htmlError), false);
  assert.equal(isValidMpegAudioBuffer('audio/mpeg', new Uint8Array(32)), false);
  assert.equal(
    isValidMpegAudioBuffer('audio/mpeg', new Uint8Array(MAX_TTS_AUDIO_BYTES + 1)),
    false,
  );
});
