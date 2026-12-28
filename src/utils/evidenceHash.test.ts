import assert from 'node:assert/strict';
import test from 'node:test';
import {
  computeSha256Hex,
  createEvidenceSnapshotRecord,
  verifyEvidenceSnapshotContent,
} from './evidenceHash.ts';

test('computeSha256Hex returns stable lowercase 64-char hex digest', async () => {
  const hashA = await computeSha256Hex('POST editorial check');
  const hashB = await computeSha256Hex('POST editorial check');
  assert.equal(hashA, hashB);
  assert.equal(hashA.length, 64);
});

test('createEvidenceSnapshotRecord seals article and sources stably regardless of source order', async () => {
  const snapA = await createEvidenceSnapshotRecord(
    'art-1',
    'تقرير صحفي موثّق بالأرقام.',
    [
      { id: 'S2', url: 'https://example.org/b', tier: 'Tier-B' },
      { id: 'S1', url: 'https://example.org/a', tier: 'Tier-A' },
    ],
    '2026-12-22T00:00:00.000Z',
  );
  const snapB = await createEvidenceSnapshotRecord(
    'art-1',
    'تقرير صحفي   موثّق بالأرقام.',
    [
      { id: 'S1', url: 'https://example.org/a', tier: 'Tier-A' },
      { id: 'S2', url: 'https://example.org/b', tier: 'Tier-B' },
    ],
    '2026-12-22T00:00:00.000Z',
  );
  assert.equal(snapA.combinedHash, snapB.combinedHash);
  assert.equal(
    await verifyEvidenceSnapshotContent(snapA, 'تقرير صحفي موثّق بالأرقام.'),
    true,
  );
  assert.equal(
    await verifyEvidenceSnapshotContent(snapA, 'تقرير صحفي معدّل.'),
    false,
  );
});
