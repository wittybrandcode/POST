import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildConstitutionIndexMarkdown,
  buildStoredZipBytes,
  crc32,
  deduplicateArchivePaths,
  getRuleExtensionBadge,
  getRuleMimeType,
  sanitizeArchivePath,
} from './constitutionDownload';
import type { EditorialRuleFile } from '../types/editorial';

test('crc32 matches standard IEEE 802.3 test vector', () => {
  const bytes = new TextEncoder().encode('123456789');
  assert.equal(crc32(bytes), 0xcbf43926);
});

test('getRuleMimeType and getRuleExtensionBadge handle known extensions', () => {
  assert.equal(getRuleMimeType('guide.md'), 'text/markdown;charset=utf-8');
  assert.equal(getRuleMimeType('terms.JSON'), 'application/json;charset=utf-8');
  assert.equal(getRuleMimeType('matrix.csv'), 'text/csv;charset=utf-8');
  assert.equal(getRuleMimeType('notes.txt'), 'text/plain;charset=utf-8');
  assert.equal(getRuleExtensionBadge('policy.md'), 'MD');
  assert.equal(getRuleExtensionBadge('lexicon.json'), 'JSON');
  assert.equal(getRuleExtensionBadge('noext'), 'TXT');
});

test('sanitizeArchivePath prevents traversal and deduplicates colliding names', () => {
  assert.equal(
    sanitizeArchivePath('../secret/..\\guide.md', 'guide.md', '05_legal'),
    'secret/guide.md',
  );
  assert.equal(
    sanitizeArchivePath('', 'rules.md', '02_editorial'),
    '02_editorial/rules.md',
  );

  const deduped = deduplicateArchivePaths([
    { path: '02_editorial/rule.md', content: 'a' },
    { path: '02_editorial/RULE.md', content: 'b' },
    { path: '02_editorial/rule.md', content: 'c' },
  ]);
  assert.deepEqual(
    deduped.map((e) => e.path),
    [
      '02_editorial/rule.md',
      '02_editorial/RULE-2.md',
      '02_editorial/rule-3.md',
    ],
  );
});

test('buildStoredZipBytes emits valid ZIP structure with UTF-8 flag', () => {
  const zip = buildStoredZipBytes([
    { path: '05_legal/دستور.md', content: 'محتوى عربي تجريبي' },
    { path: 'README_INDEX.md', content: '# Index\n' },
  ]);
  const view = new DataView(zip.buffer, zip.byteOffset, zip.byteLength);

  // Local file header signature PK\x03\x04
  assert.equal(view.getUint32(0, true), 0x04034b50);
  // UTF-8 general purpose bit flag (bit 11)
  assert.equal(view.getUint16(6, true) & 0x0800, 0x0800);

  // End of central directory record sits at zip.length - 22
  const eocdOffset = zip.length - 22;
  assert.equal(view.getUint32(eocdOffset, true), 0x06054b50);
  assert.equal(view.getUint16(eocdOffset + 8, true), 2);
  assert.equal(view.getUint16(eocdOffset + 10, true), 2);
});

test('buildConstitutionIndexMarkdown lists rules and status', () => {
  const sample: EditorialRuleFile[] = [
    {
      id: 'r1',
      filename: 'sovereignty.md',
      relativePath: '05_legal/sovereignty.md',
      layerId: '05_legal',
      layerLabel: '05 - الطبقة القانونية',
      priority: 1,
      title: 'السيادة الوطنية',
      content: 'نص',
      enabled: true,
      isDefault: true,
      updatedAt: 1,
    },
    {
      id: 'r2',
      filename: 'disabled.json',
      relativePath: '02_editorial/disabled.json',
      layerId: '02_editorial',
      layerLabel: '02 - الطبقة التحريرية',
      priority: 2,
      title: 'معجم | فرعي',
      content: '{}',
      enabled: false,
      isDefault: true,
      updatedAt: 1,
    },
  ];
  const md = buildConstitutionIndexMarkdown(sample);
  assert.match(md, /إجمالي الوثائق: 2/);
  assert.match(md, /الوثائق المفعّلة: 1/);
  assert.match(md, /السيادة الوطنية/);
  assert.match(md, /معجم \\\| فرعي/);
  assert.match(md, /معطّلة/);
});
