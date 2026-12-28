import assert from 'node:assert/strict';
import test from 'node:test';
import { analyzeArabicNewsroomCraft } from './arabicCraftAnalyzer.ts';

test('analyzeArabicNewsroomCraft penalizes cliché-heavy robotic Arabic prose', () => {
  const robotic = [
    '# عنوان عادي',
    'في ظل التطورات الراهنة، يُعدّ هذا الملف مما لا شك فيه من أبرز الملفات التي تُشكّل خطوة هامة بشكل كبير.',
    'تجدر الإشارة إلى أنه لا يزال يُذكر في سياق متصل أن هذا الأمر يعكس ذلك بشكل ملحوظ، وفي نهاية المطاف من جهة أخرى يسلط الضوء على أهمية التطورات الراهنة.',
  ].join('\n\n');

  const report = analyzeArabicNewsroomCraft(robotic);
  assert.ok(report.totalClicheHits >= 6);
  assert.ok(report.craftScore < 65, `expected low craftScore, got ${report.craftScore}`);
  assert.ok(report.cliches.length >= 4);
  assert.ok(report.topSuggestionsAr.length >= 2);
});

test('analyzeArabicNewsroomCraft rewards crisp factual Arabic newsroom lead and varied cadence', () => {
  const crisp = [
    '# صادرات الغاز الجزائري تتجاوز 4.8 مليار دولار',
    'أعلنت سوناطراك يوم الاثنين ارتفاع قيمة صادراتها خلال الربع الرابع من 2026 إلى 4.8 مليار دولار. وجاء النمو بدفع من عقود توريد أوروبية جديدة.',
    'الرقم يفوق تقديرات المحللين. وبالمقابل، أبقت الشركة سقف استثمارات الاستكشاف عند مستواه المقرر للحفاظ على توازن السيولة في الميزانية.',
  ].join('\n\n');

  const report = analyzeArabicNewsroomCraft(crisp);
  assert.equal(report.totalClicheHits, 0);
  assert.equal(report.leadSharpness.hasConcreteAnchor, true);
  assert.equal(report.leadSharpness.hasTimeOrNumber, true);
  assert.ok(report.leadSharpness.score >= 90);
  assert.ok(report.craftScore >= 80, `expected high craftScore, got ${report.craftScore}`);
  assert.equal(report.verdictLabelAr, 'صياغة غرفة أخبار رفيعة');
});
