import assert from 'node:assert/strict';
import test from 'node:test';
import {
  appendRevisionSnapshot,
  computeInlineWordDiff,
  computeLineDiff,
} from './textDiff.ts';

test('4.2 computeLineDiff detects added, removed, and inline word changes in Arabic prose', () => {
  const oldText = [
    '# الطاقة في الجزائر',
    'تحقق انفراجة بعد ضغوط أوروبية في ملف الغاز عام 2026.',
    'الفقرة الأخيرة ثابتة.',
  ].join('\n');

  const newText = [
    '# الطاقة في الجزائر',
    'تحقق مراجعة حسابات المصالح الأوروبية في ملف الغاز عام 2026.',
    'الفقرة الأخيرة ثابتة.',
    'تمت إضافة خلاصة تنفيذية.',
  ].join('\n');

  const diff = computeLineDiff(oldText, newText);
  assert.equal(diff.hasChanges, true);
  assert.equal(diff.removedLines, 1);
  assert.equal(diff.addedLines, 2);
  assert.equal(diff.unchangedLines, 2);

  const removedEntry = diff.lines.find((l) => l.type === 'removed');
  const firstAddedEntry = diff.lines.find((l) => l.type === 'added');
  assert.ok(removedEntry?.wordSpans?.some((s) => s.type === 'removed'));
  assert.ok(firstAddedEntry?.wordSpans?.some((s) => s.type === 'added'));
});

test('4.2 computeInlineWordDiff cleanly marks unchanged and substituted Arabic tokens', () => {
  const { oldSpans, newSpans } = computeInlineWordDiff(
    'ارتفعت الصادرات بنسبة 12% فقط',
    'ارتفعت الصادرات بنسبة 18% سنوياً',
  );
  assert.ok(oldSpans.some((s) => s.type === 'removed' && s.text.includes('12%')));
  assert.ok(newSpans.some((s) => s.type === 'added' && s.text.includes('18%')));
  assert.ok(newSpans.some((s) => s.type === 'unchanged' && s.text.includes('الصادرات')));
});

test('4.2 appendRevisionSnapshot seeds initial draft automatically and preserves it beyond cap', () => {
  let revs = appendRevisionSnapshot(undefined, {
    previousText: 'المسودة الأولى للمقال',
    nextText: 'النسخة بعد الإصلاح الدبلوماسي',
    action: 'auto_fix',
    now: 1000,
  });

  assert.equal(revs.length, 2);
  assert.equal(revs[0].action, 'initial');
  assert.equal(revs[0].text, 'المسودة الأولى للمقال');
  assert.equal(revs[1].action, 'auto_fix');

  // Deduplicates identical text
  const sameRevs = appendRevisionSnapshot(revs, {
    nextText: 'النسخة بعد الإصلاح الدبلوماسي',
    action: 'manual_edit',
    now: 1010,
  });
  assert.equal(sameRevs.length, 2);

  // Preserves index 0 initial draft even past 20 edits
  for (let idx = 2; idx <= 24; idx += 1) {
    revs = appendRevisionSnapshot(revs, {
      nextText: `تعديل رقم ${idx}`,
      action: 'partial_rewrite',
      now: 1000 + idx * 10,
    });
  }
  assert.equal(revs.length, 20);
  assert.equal(revs[0].action, 'initial');
  assert.equal(revs[revs.length - 1].text, 'تعديل رقم 24');
});
