import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BUILTIN_AR_VOICE_ID,
  BUILTIN_TTS_MAX_CHARS,
  stripMarkdownForSpeech,
  splitArticleIntoSpeechChunks,
  detectSpeechLanguage,
  getSpeechChunkMaxChars,
  isBuiltInVoiceId,
  pickPreferredVoice,
  resolveEffectiveVoiceValue,
  shouldUseBuiltInTts,
  sortVoicesForLanguage,
  formatSpeechDuration,
} from './articleSpeech.ts';

test('stripMarkdownForSpeech removes markdown syntax, urls, and citations cleanly', () => {
  const md = [
    '# عنوان رئيسي للمقال',
    '',
    'هذا **خبر عاجل** من [الجزيرة](https://example.com/news) حول [1] الاقتصاد.',
    '',
    '```ts',
    'const hidden = true;',
    '```',
    '',
    '| البند | القيمة |',
    '| --- | --- |',
    '| النمو | 4.2% |',
    '',
    'رابط إضافي https://example.org/report للمزيد.',
  ].join('\n');

  const cleaned = stripMarkdownForSpeech(md);
  assert.ok(cleaned.includes('عنوان رئيسي للمقال'));
  assert.ok(cleaned.includes('خبر عاجل'));
  assert.ok(cleaned.includes('الجزيرة'));
  assert.ok(!cleaned.includes('**'));
  assert.ok(!cleaned.includes('https://'));
  assert.ok(!cleaned.includes('const hidden'));
  assert.ok(!cleaned.includes('[1]'));
  assert.ok(!cleaned.includes('---'));
  assert.ok(!cleaned.includes('|'));
});

test('splitArticleIntoSpeechChunks keeps chunks under maxChars and flags headings', () => {
  const longPara =
    'شهدت الموانئ البحرية نمواً متسارعاً خلال السنة الجارية، مدعومةً باستثمارات واسعة في البنية التحتية والخدمات اللوجستية، مما عزز قدرة التبادل التجاري، وفتح آفاقاً جديدة أمام الصادرات الوطنية نحو الأسواق الإقليمية والدولية خلال المراحل المقبلة.';
  const md = `# مقدمة التقرير\n\n${longPara}\n\nخاتمة قصيرة.`;

  const chunks = splitArticleIntoSpeechChunks(md, 140);
  assert.ok(chunks.length >= 3);
  assert.equal(chunks[0]?.kind, 'heading');
  assert.equal(chunks[0]?.text, 'مقدمة التقرير');
  assert.equal(chunks.at(-1)?.text, 'خاتمة قصيرة.');
  for (const chunk of chunks) {
    assert.ok(
      chunk.text.length <= 140,
      `chunk too long (${chunk.text.length}): ${chunk.text}`,
    );
  }
  // Verify sequential zero-based indexes
  chunks.forEach((chunk, idx) => assert.equal(chunk.index, idx));
});

test('detectSpeechLanguage identifies Arabic, French, and English accurately', () => {
  assert.equal(
    detectSpeechLanguage('افتتاح الملتقى الاقتصادي الوطني بمشاركة خبراء.'),
    'ar',
  );
  assert.equal(
    detectSpeechLanguage(
      'Le nouveau rapport économique présente les données pour cette année avec une analyse détaillée.',
    ),
    'fr',
  );
  assert.equal(
    detectSpeechLanguage(
      'The quarterly report highlights strong export growth across major shipping terminals.',
    ),
    'en',
  );
});

test('pickPreferredVoice prioritizes matching language, localService, and manual choice', () => {
  const voices = [
    { name: 'English US', lang: 'en-US', localService: true, default: true },
    { name: 'Cloud Arabic', lang: 'ar-EG', localService: false },
    { name: 'Local Arabic DZ', lang: 'ar-DZ', localService: true },
    { name: 'Microsoft Salma Natural', lang: 'ar-EG', localService: true },
    { name: 'French Local', lang: 'fr-FR', localService: true },
  ];

  const autoAr = pickPreferredVoice(voices, 'ar');
  assert.ok(autoAr?.lang.startsWith('ar-'));
  assert.equal(autoAr?.localService, true);

  const manualAr = pickPreferredVoice(voices, 'ar', 'Cloud Arabic');
  assert.equal(manualAr?.name, 'Cloud Arabic');

  // If manual voice does not match article language, fallback to matching lang
  const mismatch = pickPreferredVoice(voices, 'fr', 'English US');
  assert.equal(mismatch?.name, 'French Local');

  // No matching voice returns null cleanly
  const noMatch = pickPreferredVoice(
    [{ name: 'German', lang: 'de-DE', localService: true }],
    'ar',
  );
  assert.equal(noMatch, null);
});

test('shouldUseBuiltInTts auto-activates Arabic built-in engine on French-only Windows systems', () => {
  const frenchOnlyWindowsVoices = [
    { name: 'Microsoft Hortense - French (France)', lang: 'fr-FR', localService: true },
    { name: 'Microsoft Julie - French (France)', lang: 'fr-FR', localService: true },
    { name: 'Microsoft Paul - French (France)', lang: 'fr-FR', localService: true },
  ];

  assert.equal(shouldUseBuiltInTts('ar', frenchOnlyWindowsVoices), true);
  assert.equal(shouldUseBuiltInTts('ar', []), true);
  assert.equal(
    shouldUseBuiltInTts('ar', frenchOnlyWindowsVoices, 'Microsoft Julie - French (France)'),
    true,
  );
  assert.equal(
    resolveEffectiveVoiceValue(frenchOnlyWindowsVoices, 'ar'),
    BUILTIN_AR_VOICE_ID,
  );
  assert.equal(isBuiltInVoiceId(BUILTIN_AR_VOICE_ID), true);
  assert.equal(shouldUseBuiltInTts('fr', frenchOnlyWindowsVoices), false);
  assert.equal(
    resolveEffectiveVoiceValue(frenchOnlyWindowsVoices, 'fr'),
    'Microsoft Hortense - French (France)',
  );

  // When a real local Arabic voice IS installed, respect it unless user chooses built-in
  const withLocalArabic = [
    ...frenchOnlyWindowsVoices,
    { name: 'Microsoft Hoda - Arabic (Egypt)', lang: 'ar-EG', localService: true },
  ];
  assert.equal(shouldUseBuiltInTts('ar', withLocalArabic), false);
  assert.equal(
    shouldUseBuiltInTts('ar', withLocalArabic, BUILTIN_AR_VOICE_ID),
    true,
  );
  assert.equal(
    resolveEffectiveVoiceValue(withLocalArabic, 'ar', 'Microsoft Hoda - Arabic (Egypt)'),
    'Microsoft Hoda - Arabic (Egypt)',
  );
  assert.equal(getSpeechChunkMaxChars('ar'), BUILTIN_TTS_MAX_CHARS);
  assert.equal(getSpeechChunkMaxChars('fr'), 220);
});

test('sortVoicesForLanguage separates matching voices before others', () => {
  const voices = [
    { name: 'English', lang: 'en-US', localService: true },
    { name: 'Arabic SA', lang: 'ar-SA', localService: true },
    { name: 'Arabic DZ', lang: 'ar-DZ', localService: true },
  ];
  const sorted = sortVoicesForLanguage(voices, 'ar');
  assert.equal(sorted.matching.length, 2);
  assert.equal(sorted.others.length, 1);
  assert.equal(sorted.matching[0]?.lang, 'ar-DZ');
});

test('formatSpeechDuration scales with playback rate', () => {
  const base = formatSpeechDuration(1350, 1);
  const fast = formatSpeechDuration(1350, 2);
  assert.equal(base, '01:40');
  assert.equal(fast, '00:50');
});
