import assert from 'node:assert/strict';
import test from 'node:test';
import {
  extractVerifiableArticleClaims,
  verifyArticleClaimsAgainstSources,
} from './factVerifier.ts';

test('4.1 extracts Arabic-Indic and Latin numbers, percentages, years, and currency units', () => {
  const article = `
# تحول قطاع الطاقة

ارتفعت صادرات الغاز بنسبة ٣٢٪ خلال عام 2026 لتصل إلى 4.8 مليار دولار، مع خط إنتاج بطاقة 3,200 ميغاواط.
1. البند التنظيمي الأول لا ينبغي اعتباره مطالبة رقمية مستقلة.
`;
  const claims = extractVerifiableArticleClaims(article);
  const tokens = claims.map((c) => c.rawToken);

  assert.ok(tokens.some((t) => t.includes('32%')), 'Expected 32% extracted from ٣٢٪');
  assert.ok(tokens.some((t) => t === '2026'), 'Expected year 2026 extracted');
  assert.ok(tokens.some((t) => t.includes('4.8 مليار')), 'Expected 4.8 مليار extracted');
  assert.ok(tokens.some((t) => t.includes('3,200 ميغاواط')), 'Expected 3,200 ميغاواط extracted');
  assert.ok(!claims.some((c) => c.numericValue === 1), 'List bullet number 1 should be ignored');
});

test('4.1 verifies exact, scaled, approximate, and unverified claims across web sources and attachments', () => {
  const article = `
سجل المشروع طاقة إنتاجية تبلغ 3,200 ميغاواط بنسبة 19.8% عام 2026 وبتمويل قدره 1.5 مليار دولار، فيما بلغ العجز المتوقع 990 مليون يورو.
`;

  const report = verifyArticleClaimsAgainstSources({
    articleMarkdown: article,
    webSources: [
      {
        title: 'الجزائر تطلق برنامجاً لإنتاج 3200 ميغاواط من الطاقة الشمسية في 2026',
        url: 'https://example.org/solar-2026',
        tier: 'A',
      },
      {
        title: 'تغطية تمويل بقيمة 20% للمشروع الجديد',
        url: 'https://example.org/funding',
        tier: 'B',
      },
    ],
    attachments: [
      {
        id: 'att-1',
        name: 'official-report.pdf',
        kind: 'pdf',
        text: 'أكدت وزارة المالية تخصيص حزمة تمويلية تعادل ١٥٠٠ مليون دولار للمشروع في المرحلة الأولى.',
        charCount: 85,
      },
    ],
  });

  assert.equal(report.hasReferenceSources, true);
  assert.equal(report.webSourcesSearchedCount, 2);
  assert.equal(report.attachmentsSearchedCount, 1);

  const megawattClaim = report.items.find((i) => i.numericValue === 3200);
  assert.equal(megawattClaim?.status, 'matched');
  assert.equal(megawattClaim?.matchedSource?.kind, 'web_source');

  const fundingClaim = report.items.find((i) => i.numericValue === 1.5);
  assert.equal(
    fundingClaim?.status,
    'matched',
    '1.5 مليار should match ١٥٠٠ مليون in attachment via unit scaling',
  );
  assert.equal(fundingClaim?.matchedSource?.kind, 'attachment');

  const approxPctClaim = report.items.find((i) => i.numericValue === 19.8);
  assert.equal(
    approxPctClaim?.status,
    'approximate',
    '19.8% vs 20% (1% diff) should be flagged approximate',
  );

  const unverifiedClaim = report.items.find((i) => i.numericValue === 990);
  assert.equal(unverifiedClaim?.status, 'unverified');
  assert.equal(report.unverifiedCount, 1);
  assert.ok(report.matchedCount >= 3);
});

test('4.1 marks all claims unverified cleanly when no reference sources or attachment texts exist', () => {
  const report = verifyArticleClaimsAgainstSources({
    articleMarkdown: 'بلغ حجم الاستثمارات 450 مليون دولار في عام 2025.',
    webSources: [],
    attachments: [
      {
        id: 'att-stripped',
        name: 'stripped.pdf',
        kind: 'pdf',
        text: '',
        charCount: 1200,
      },
    ],
  });

  assert.equal(report.hasReferenceSources, false);
  assert.equal(report.totalClaims, 2);
  assert.equal(report.unverifiedCount, 2);
  assert.equal(report.matchedCount, 0);
  assert.equal(report.coveragePercent, 0);
});

test('Injection 1 matches numeric claims inside retrieved web source snippets with metadata', () => {
  const report = verifyArticleClaimsAgainstSources({
    articleMarkdown: 'ارتفعت إيرادات الغاز إلى 52.4 مليار دولار عام 2026.',
    webSources: [
      {
        title: 'بيان وزارة الطاقة حول الأداء السنوي',
        url: 'https://www.aps.dz/fr/economie/52',
        tier: 'A',
        lang: 'fr',
        pubDate: '2026-12-20',
        sourceLabel: 'APS',
        retractedOrCorrected: true,
        snippet: 'Les revenus gaziers ont atteint 52.4 مليار دولار en 2026 selon le communiqué officiel.',
      },
    ],
  });

  const claim = report.items.find((i) => i.numericValue === 52.4);
  assert.equal(claim?.status, 'matched');
  assert.equal(claim?.matchedSource?.lang, 'fr');
  assert.equal(claim?.matchedSource?.tier, 'A');
  assert.equal(claim?.matchedSource?.pubDate, '2026-12-20');
  assert.equal(claim?.matchedSource?.sourceLabel, 'APS');
  assert.equal(claim?.matchedSource?.retractedOrCorrected, true);
  assert.match(claim?.matchedSource?.snippet ?? '', /52\.4/);
});

