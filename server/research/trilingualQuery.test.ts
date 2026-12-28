import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildTrilingualResearchQueries,
  detectSourceLanguage,
  shouldRunSecondHop,
} from './trilingualQuery';

test('buildTrilingualResearchQueries expands Algerian energy prompt to AR/FR/EN and Tier-A queries', () => {
  const q = buildTrilingualResearchQueries(
    'اكتب مقالاً عن صادرات الغاز الجزائري وسوناطراك في 2026',
    'money',
  );
  assert.match(q.arabicPrimary, /الغاز/);
  assert.match(q.arabicContext, /اقتصاد/);
  assert.match(q.frenchQuery, /Algérie/);
  assert.match(q.frenchQuery, /Sonatrach/);
  assert.match(q.frenchQuery, /gaz naturel GNL/);
  assert.match(q.frenchQuery, /2026/);
  assert.match(q.tierAFrenchQuery, /site:aps\.dz/);
  assert.match(q.englishQuery, /Algeria/);
  assert.match(q.englishQuery, /Sonatrach/);
  assert.match(q.retractionCheckQuery, /démenti|correction|تصحيح/);
});

test('detectSourceLanguage accurately identifies Arabic, French, and English sources', () => {
  assert.equal(detectSourceLanguage('ارتفاع صادرات الغاز الجزائرية بنسبة 5%'), 'ar');
  assert.equal(
    detectSourceLanguage(
      "L'économie de l'Algérie enregistre une hausse des exportations",
      'https://www.aps.dz/fr/economie/123',
    ),
    'fr',
  );
  assert.equal(
    detectSourceLanguage('Algeria natural gas exports rose in 2026', 'https://www.reuters.com/world/africa'),
    'en',
  );
});

test('shouldRunSecondHop triggers when Tier-A or dated evidence is thin', () => {
  assert.equal(shouldRunSecondHop([]), true);
  assert.equal(
    shouldRunSecondHop([
      { tier: 'A', pubDate: '2026-12-20' },
      { tier: 'B', pubDate: '2026-12-21' },
      { tier: 'B', pubDate: '2026-12-22' },
    ]),
    true,
  );
  assert.equal(
    shouldRunSecondHop([
      { tier: 'A', pubDate: '2026-12-20' },
      { tier: 'A', pubDate: '2026-12-21' },
      { tier: 'B', pubDate: '2026-12-22' },
    ]),
    false,
  );
});
