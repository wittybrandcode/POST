import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildStructuredEvidenceDossier,
  detectSourceContradictions,
  findCorroboratedNumbers,
  type ResearchItemLike,
} from './freeSearchEngines';

test('findCorroboratedNumbers normalizes Arabic/French/English digits and scale words', () => {
  const items: ResearchItemLike[] = [
    {
      title: 'صادرات الغاز ترتفع إلى ٥٢ مليار متر مكعب',
      url: 'https://www.aps.dz/ar/1',
      source: 'APS',
      pubDate: '2026-12-20',
      snippet: 'بنسبة ٤,٢٪',
      tier: 'A',
    },
    {
      title: 'Algeria exports reach 52 billion cubic meters',
      url: 'https://www.reuters.com/energy/2',
      source: 'Reuters',
      pubDate: '2026-12-21',
      snippet: 'growth of 4.2%',
      tier: 'B',
    },
  ];
  const corroborated = findCorroboratedNumbers(items);
  assert.ok(corroborated.some((c) => c.unitKind === 'percent' && c.domainCount === 2));
  assert.ok(corroborated.some((c) => c.unitKind === 'currency_scale' && c.domainCount === 2));
});

test('detectSourceContradictions flags diverging percentages for same topic across domains', () => {
  const items: ResearchItemLike[] = [
    {
      title: 'توقعات التضخم في الجزائر 2026',
      url: 'https://www.aps.dz/ar/10',
      source: 'APS',
      pubDate: '2026-12-20',
      snippet: 'بلغ معدل التضخم 4.1% في 2026.',
      tier: 'A',
    },
    {
      title: 'Algeria inflation outlook 2026',
      url: 'https://www.imf.org/en/20',
      source: 'IMF',
      pubDate: '2026-12-21',
      snippet: 'IMF projects inflation at 3.5% in 2026.',
      tier: 'A',
    },
  ];
  const contradictions = detectSourceContradictions(items);
  assert.equal(contradictions.length, 1);
  assert.equal(contradictions[0].unitKind, 'percent');
  assert.equal(contradictions[0].claimA.domain, 'aps.dz');
  assert.equal(contradictions[0].claimB.domain, 'imf.org');
});

test('buildStructuredEvidenceDossier includes corroboration, contradiction, and retraction blocks', () => {
  const items: ResearchItemLike[] = [
    {
      title: 'تصحيح رسمي حول معدل التضخم 2026',
      url: 'https://www.aps.dz/ar/11',
      source: 'APS',
      pubDate: '2026-12-22',
      snippet: 'استدراك: معدل التضخم 4.1%',
      tier: 'A',
      lang: 'ar',
      retractedOrCorrected: true,
    },
    {
      title: 'Algeria inflation forecast 2026',
      url: 'https://www.imf.org/en/21',
      source: 'IMF',
      pubDate: '2026-12-21',
      snippet: 'inflation at 3.5% in 2026',
      tier: 'A',
      lang: 'en',
    },
  ];
  const md = buildStructuredEvidenceDossier({
    items,
    sources: items.map((i) => ({ title: i.title, url: i.url, tier: i.tier })),
    activeEngines: ['Tier-A RSS'],
  });
  assert.match(md, /تعارضات رقمية محتملة/);
  assert.match(md, /تنبيهات تصحيح أو سحب لاحق/);
  assert.match(md, /AR/);
  assert.match(md, /EN/);
});
