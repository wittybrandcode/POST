import assert from 'node:assert/strict';
import test from 'node:test';
import {
  TIER_A_RSS_REGISTRY,
  isRetractedOrCorrectedHeadline,
  selectRelevantTierAFeeds,
} from './tierAFeeds.ts';

test('TIER_A_RSS_REGISTRY contains Arabic, French, and English primary feeds', () => {
  const langs = new Set(TIER_A_RSS_REGISTRY.map((f) => f.lang));
  assert.ok(langs.has('ar'));
  assert.ok(langs.has('fr'));
  assert.ok(langs.has('en'));
  assert.ok(TIER_A_RSS_REGISTRY.length >= 9);
});

test('selectRelevantTierAFeeds matches French, health, trade, and energy topics accurately', () => {
  assert.ok(selectRelevantTierAFeeds('ONU climat').some((f) => f.id === 'un-news-fr'));
  assert.ok(selectRelevantTierAFeeds('WHO vaccine outbreak').some((f) => f.id === 'who-news'));
  assert.ok(selectRelevantTierAFeeds('WTO trade tariff').some((f) => f.id === 'wto-news'));
  assert.ok(selectRelevantTierAFeeds('أزمة الطاقة والغاز').some((f) => f.id === 'iea-news'));
});

test('isRetractedOrCorrectedHeadline flags retraction and correction notices across AR/FR/EN', () => {
  assert.equal(isRetractedOrCorrectedHeadline('CORRECTION: Updated GDP forecast'), true);
  assert.equal(isRetractedOrCorrectedHeadline('تصحيح: تحديث بيانات التضخم الفصلية'), true);
  assert.equal(isRetractedOrCorrectedHeadline('Rectificatif officiel sur le rapport'), true);
  assert.equal(isRetractedOrCorrectedHeadline('تقرير اقتصادي عادي حول النمو'), false);
});
