import test from 'node:test';
import assert from 'node:assert/strict';
import {
  formatReleaseDate,
  formatReleaseSize,
  parseDesktopUpdateNotes,
} from './desktopUpdateNotes';

test('parseDesktopUpdateNotes strips Markdown syntax and filters NSIS boilerplate', () => {
  const raw = [
    '## POST v1.0.2',
    '- Windows Installer (NSIS) `POST_1.0.2_x64-setup.exe`',
    '- Direct Self-Update via latest.json',
    '- **تحسين سرعة البحث** في المصادر الرسمية [التفاصيل](https://github.com/wittybrandcode/POST)',
    '- إصلاح حفظ المسودات المحلية قبل الإغلاق',
  ].join('\n');

  const parsed = parseDesktopUpdateNotes(raw, 'ar');
  assert.equal(parsed.usedFallback, false);
  assert.deepEqual(parsed.items, [
    'تحسين سرعة البحث في المصادر الرسمية التفاصيل',
    'إصلاح حفظ المسودات المحلية قبل الإغلاق',
  ]);
});

test('parseDesktopUpdateNotes selects matching locale from bilingual release notes', () => {
  const bilingual = [
    '- تحديثات داخل التطبيق مباشرة من GitHub Releases.',
    '- إغلاق آمن لنافذة سطح المكتب دون تعليق.',
    '- Direct in-app GitHub Releases updates with SHA-256 verification.',
    '- Safe native window closing with bounded autosave flush.',
  ].join('\n');

  const ar = parseDesktopUpdateNotes(bilingual, 'ar');
  assert.equal(ar.items.length, 2);
  assert.ok(ar.items.every((line) => /[\u0600-\u06FF]/.test(line)));

  const en = parseDesktopUpdateNotes(bilingual, 'en');
  assert.equal(en.items.length, 2);
  assert.ok(en.items.every((line) => !/[\u0600-\u06FF]/.test(line)));
});

test('parseDesktopUpdateNotes falls back cleanly and caps at 5 items', () => {
  const fallback = parseDesktopUpdateNotes('NSIS x64-setup.exe', 'ar');
  assert.equal(fallback.usedFallback, true);
  assert.equal(fallback.items.length, 1);

  const many = Array.from({ length: 8 }, (_, i) => `- ميزة جديدة رقم ${i + 1}`).join('\n');
  const capped = parseDesktopUpdateNotes(many, 'ar');
  assert.equal(capped.items.length, 5);
});

test('formatReleaseDate and formatReleaseSize format valid metadata succinctly', () => {
  assert.equal(formatReleaseDate('invalid-date', 'en'), null);
  const enDate = formatReleaseDate('2026-12-31T00:00:00Z', 'en');
  assert.ok(enDate && enDate.includes('2026'));

  assert.equal(formatReleaseSize(null), null);
  assert.equal(formatReleaseSize(0), null);
  assert.equal(formatReleaseSize(850 * 1024), '850 KB');
  assert.equal(formatReleaseSize(9 * 1024 * 1024), '9.0 MB');
});
