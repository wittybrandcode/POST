import assert from 'node:assert/strict';
import test from 'node:test';
import { computeSourceOverlap } from './overlapGuard.ts';

test('computeSourceOverlap flags long verbatim Arabic passage copied from source', () => {
  const shared =
    'ارتفع الإنتاج الوطني من الطاقة الكهربائية بنسبة ملحوظة خلال السنة الجارية مقارنة بالعام الماضي';
  const report = computeSourceOverlap(
    `وفي سياق متصل ${shared} بحسب التقرير الرسمي.`,
    [{ id: 'S1', label: 'المصدر الرسمي', text: `أشار البيان إلى أنه ${shared} وفق الأرقام الأولية.` }],
    10,
  );
  assert.equal(report.hasRisk, true);
  assert.equal(report.matchCount, 1);
  assert.equal(report.matches[0].sourceId, 'S1');
  assert.ok(report.matches[0].wordCount >= 10);
});

test('computeSourceOverlap stays clean for properly paraphrased drafts', () => {
  const report = computeSourceOverlap(
    'أفاد تقرير حديث بتحسن لافت في مستويات التوليد الكهربائي هذا العام.',
    [
      {
        id: 'S1',
        label: 'المصدر الرسمي',
        text: 'سجلت الشبكة الوطنية أرقاماً مرتفعة للغاية في ذروة الصيف نتيجة دخول محطات جديدة.',
      },
    ],
    10,
  );
  assert.equal(report.hasRisk, false);
  assert.equal(report.matchCount, 0);
});
