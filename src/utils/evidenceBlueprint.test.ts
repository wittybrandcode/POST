import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildEvidenceBlueprint,
  buildSilentCritiqueTargets,
} from './evidenceBlueprint.ts';

test('buildEvidenceBlueprint prioritizes Tier-A and active ledger facts and flags gaps', () => {
  const now = Date.UTC(2026, 11, 23);
  const bp = buildEvidenceBlueprint({
    prompt: 'تحليل معدل التضخم في الجزائر سنة 2026 ومقارنته بالميزانية',
    angle: 'money',
    mode: 'article',
    sources: [
      {
        title: 'خبر خلفية عام',
        url: 'https://example.org/bg',
        tier: 'BG',
        snippet: 'تحليل اقتصادي عام حول الأسواق الإقليمية.',
      },
      {
        title: 'بيان رسمي حول التضخم',
        url: 'https://www.aps.dz/eco/1',
        tier: 'A',
        snippet: 'بلغ معدل التضخم 4.1% خلال 2026 وفق بيانات رسمية.',
        pubDate: '2026-12-20',
      },
      {
        title: 'توضيح وتصحيح لاحق',
        url: 'https://www.aps.dz/eco/2',
        tier: 'A',
        retractedOrCorrected: true,
        snippet: 'rectificatif sur le chiffre',
      },
    ],
    ledgerMatches: [
      {
        id: 'fact-old',
        claimText: 'بلغ التضخم 5.2% عام 2025.',
        normalizedValue: '5.2%',
        unit: '%',
        topicTags: ['تضخم'],
        sourceTitle: 'تقرير قديم',
        tier: 'A',
        indicatorKind: 'volatile_market',
        verifiedAt: now - 60 * 86_400_000,
        expiresAt: now - 30 * 86_400_000,
        sha256: 'abc',
      },
    ],
    now,
  });

  assert.equal(bp.verifiedFacts[0].tier, 'A');
  assert.equal(bp.tierACount, 1);
  assert.equal(bp.hasSufficientGround, true);
  assert.ok(bp.knownGaps.some((g) => g.id === 'gap-retraction'));
  assert.ok(bp.knownGaps.some((g) => g.id === 'gap-expired-ledger'));
  assert.ok(bp.activeConstraints.some((c) => c.code === '2.1/FIN'));
});

test('buildSilentCritiqueTargets flags paragraphs with unverified claims and locks matched tokens', () => {
  const article = [
    '# عنوان المقال',
    'أظهرت البيانات الرسمية ارتفاع المؤشر إلى 4.1% خلال سنة 2026 مع توقعات غير مسنودة بالوصول إلى 19.8% قريباً.',
    'وفي فقرة أخرى متزنة لم ترد أرقام إضافية أو مخالفات معجمية واضحة داخل النص.',
  ].join('\n\n');

  const targets = buildSilentCritiqueTargets({
    articleMarkdown: article,
    sources: [
      {
        title: 'تقرير التضخم 2026',
        url: 'https://www.aps.dz/1',
        tier: 'A',
        snippet: 'سجل المؤشر 4.1% خلال سنة 2026.',
      },
    ],
  });

  assert.equal(targets.length, 1);
  assert.equal(targets[0].severity, 'unverified_claim');
  assert.ok(targets[0].lockedTokens.some((t) => t.includes('4.1')));
  assert.ok(targets[0].reasonAr.includes('19.8%'));
});
