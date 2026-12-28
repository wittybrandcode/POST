import assert from 'node:assert/strict';
import test from 'node:test';
import {
  classifyIndicatorKind,
  computeExpiryTimestamp,
  createLivingFactEntryFromClaim,
  exportFactLedgerEnvelope,
  getLedgerFreshnessStatus,
  parseAndVerifyFactLedgerImport,
  recallFactsForPrompt,
} from './livingFactLedger.ts';

test('classifyIndicatorKind assigns appropriate TTL for volatile vs historical facts', () => {
  const base = Date.UTC(2026, 0, 1);
  assert.equal(classifyIndicatorKind('معدل التضخم 4.1%'), 'volatile_market');
  assert.equal(classifyIndicatorKind('معاهدة إيفيان الموقعة عام 1962'), 'permanent_historical');
  assert.equal(computeExpiryTimestamp('permanent_historical', base), null);
  assert.equal(
    computeExpiryTimestamp('volatile_market', base),
    base + 30 * 86_400_000,
  );
});

test('living fact ledger creates SHA-256 sealed entry, recalls by topic, and detects expiration', async () => {
  const t0 = Date.UTC(2026, 10, 1);
  const entry = await createLivingFactEntryFromClaim(
    {
      id: 'c1',
      rawToken: '4.1%',
      normalizedToken: '4.1%',
      numericValue: 4.1,
      kind: 'percent',
      unitScale: 1,
      unitHint: '%',
      contextSentence: 'بلغ معدل التضخم في الجزائر 4.1% وفق بيان بنك الجزائر.',
      status: 'matched',
      statusLabelAr: 'مطابق للمصدر',
      matchedSource: {
        kind: 'web_source',
        label: 'بيان بنك الجزائر',
        sourceLabel: 'بنك الجزائر',
        url: 'https://www.bank-of-algeria.dz/report',
        snippet: 'تراجع التضخم إلى 4.1%.',
        tier: 'A',
      },
    },
    t0,
  );

  assert.equal(entry.sha256.length, 64);
  assert.equal(getLedgerFreshnessStatus(entry, t0 + 5 * 86_400_000), 'fresh');
  assert.equal(getLedgerFreshnessStatus(entry, t0 + 40 * 86_400_000), 'expired');

  const recalls = recallFactsForPrompt(
    'ما آخر تطورات التضخم وبنك الجزائر؟',
    [entry],
    t0 + 40 * 86_400_000,
  );
  assert.equal(recalls.length, 1);
  assert.equal(recalls[0].status, 'expired');
});

test('fact ledger JSON envelope export/import verifies SHA-256 and rejects tampering', async () => {
  const entry = await createLivingFactEntryFromClaim(
    {
      id: 'c2',
      rawToken: '2026',
      normalizedToken: '2026',
      numericValue: 2026,
      kind: 'year',
      unitScale: 1,
      contextSentence: 'توقيع معاهدة استراتيجية سنة 2026.',
      status: 'matched',
      statusLabelAr: 'مطابق للمصدر',
      matchedSource: {
        kind: 'web_source',
        label: 'APS',
        url: 'https://www.aps.dz/1',
        snippet: '2026',
        tier: 'A',
      },
    },
    Date.UTC(2026, 11, 1),
  );

  const exported = await exportFactLedgerEnvelope([entry]);
  const valid = await parseAndVerifyFactLedgerImport(exported.jsonText);
  assert.equal(valid.ok, true);
  if (valid.ok) {
    assert.equal(valid.entries.length, 1);
    assert.equal(valid.entries[0].id, entry.id);
  }

  // Tamper with claimText without updating envelope sha256
  const tampered = exported.jsonText.replace('سنة 2026', 'سنة 2099');
  const rejected = await parseAndVerifyFactLedgerImport(tampered);
  assert.equal(rejected.ok, false);
});
