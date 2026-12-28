import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildNewsArticleJsonLd,
  countEditorialWords,
  extractFirstImageFromMarkdown,
  markdownToPublishHtml,
  markdownToStandaloneHtmlPage,
  rebuildArticleWithPublishPackage,
  replaceArticleHeadline,
  splitArticleAndPublishPackage,
} from './publishToolkit';

test('splitArticleAndPublishPackage separates pure article body from publish package tools', () => {
  const full = [
    '# كيف تعيد خطوط الغاز الجزائرية رسم خريطة المتوسط؟',
    '> قراءة في تحولات الإمداد نحو جنوب أوروبا وتنافسية العقود طويلة الأجل.',
    '',
    'تحول الممر البحري نحو إيطاليا إلى ركيزة مركزية في أمن الطاقة الإقليمي خلال الربع الأول من العام الجاري.',
    '',
    '## معادلة العقود الآجلة والأسعار',
    'تستفيد الأسواق الأوروبية من استقرار التدفقات عبر أنبوب ترانسميد بنسبة تفوق التوقعات الفصلية.',
    '',
    '---',
    '',
    '## حزمة النشر الجاهزة',
    '- **عناوين بديلة مقترحة:**',
    '  1. [تفكيكي] لماذا يراهن جنوب أوروبا على الغاز الجزائري في شتاء التقلبات؟',
    '  2. [أرقام ومفارقة] 30 مليار متر مكعب.. معادلة التوازن الصامت في المتوسط',
    '  3. [تضاد أو سيناريو] بين السوق الفورية والعقود الآجلة: لمن الغلبة في المتوسط؟',
    '- **عنوان SEO:** الغاز الجزائري وأمن الطاقة في جنوب أوروبا 2026',
    '- **وصف الميتا:** تحليل معمق حول دور ممرات الغاز الجزائرية في استقرار إمدادات جنوب أوروبا وتوازنات الأسعار.',
    '- **منشور ترويجي:** ما الذي يتغير في خريطة الغاز المتوسطية؟ قراءة بالأرقام في العقود والممرات البديلة.',
    '- **الوسوم:** #الجزائر #الطاقة #المتوسط #الغاز',
  ].join('\n');

  const { articleMarkdown, publishPackage } =
    splitArticleAndPublishPackage(full);

  assert.doesNotMatch(articleMarkdown, /حزمة النشر الجاهزة/);
  assert.doesNotMatch(articleMarkdown, /عناوين بديلة مقترحة/);
  assert.match(articleMarkdown, /## معادلة العقود الآجلة والأسعار/);
  assert.equal(
    publishPackage.headline,
    'كيف تعيد خطوط الغاز الجزائرية رسم خريطة المتوسط؟',
  );
  assert.equal(publishPackage.hasPackageBlock, true);
  assert.equal(publishPackage.alternativeHeadlines.length, 3);
  assert.equal(publishPackage.alternativeHeadlines[0].styleLabel, 'تفكيكي');
  assert.match(
    publishPackage.alternativeHeadlines[1].text,
    /30 مليار متر مكعب/,
  );
  assert.equal(
    publishPackage.seoTitle,
    'الغاز الجزائري وأمن الطاقة في جنوب أوروبا 2026',
  );
  assert.match(publishPackage.metaDescription ?? '', /تحليل معمق/);
  assert.match(publishPackage.socialPost ?? '', /خريطة الغاز/);
  assert.deepEqual(publishPackage.tags, [
    '#الجزائر',
    '#الطاقة',
    '#المتوسط',
    '#الغاز',
  ]);
  assert.ok(countEditorialWords(articleMarkdown) > 30);
});

test('replaceArticleHeadline swaps primary H1 cleanly and markdownToPublishHtml emits CMS-ready HTML', () => {
  const sample = [
    '# عنوان أولي مؤقت',
    '> مقدمة مركزة للمقال.',
    '',
    'فقرة تحليلية تحتوي **توكيداً** و[رابطاً](https://example.com).',
  ].join('\n');

  const swapped = replaceArticleHeadline(
    sample,
    '30 مليار متر مكعب.. كيف تتغير معادلة الطاقة في المتوسط؟',
  );
  assert.match(
    swapped,
    /^# 30 مليار متر مكعب\.\. كيف تتغير معادلة الطاقة في المتوسط؟/m,
  );
  assert.doesNotMatch(swapped, /عنوان أولي مؤقت/);

  const html = markdownToPublishHtml(swapped);
  assert.match(html, /^<article dir="rtl"><h1>30 مليار متر مكعب/);
  assert.match(html, /<blockquote><p>مقدمة مركزة للمقال\.<\/p><\/blockquote>/);
  assert.match(html, /<strong>توكيداً<\/strong>/);
  assert.match(html, /<a href="https:\/\/example\.com">رابطاً<\/a>/);
});

test('buildNewsArticleJsonLd and markdownToStandaloneHtmlPage generate valid SEO schema and standalone HTML', () => {
  const sample = [
    '# ممر الغاز العابر للمتوسط في حسابات 2026',
    '',
    '![خريطة الأنابيب](https://upload.wikimedia.org/wikipedia/commons/a/a9/Algeria_pipelines_map.jpg)',
    '',
    'نص تحليلي رصين.',
    '',
    '---',
    '## حزمة النشر الجاهزة',
    '- **عنوان SEO:** الغاز العابر للمتوسط 2026',
    '- **وصف الميتا:** قراءة رقمية في تحولات الطاقة الأوروبية.',
    '- **الوسوم:** #الغاز #المتوسط',
  ].join('\n');

  const { articleMarkdown, publishPackage } = splitArticleAndPublishPackage(sample);
  const firstImg = extractFirstImageFromMarkdown(articleMarkdown);
  assert.equal(
    firstImg?.url,
    'https://upload.wikimedia.org/wikipedia/commons/a/a9/Algeria_pipelines_map.jpg',
  );

  const jsonLdStr = buildNewsArticleJsonLd(articleMarkdown, publishPackage, '2026-12-13');
  const parsed = JSON.parse(jsonLdStr) as Record<string, unknown>;
  assert.equal(parsed['@type'], 'NewsArticle');
  assert.equal(parsed.headline, 'الغاز العابر للمتوسط 2026');
  assert.deepEqual(parsed.image, [firstImg!.url]);
  assert.equal(parsed.keywords, 'الغاز, المتوسط');

  const fullHtml = markdownToStandaloneHtmlPage(articleMarkdown, publishPackage);
  assert.match(fullHtml, /^<!doctype html>/i);
  assert.match(fullHtml, /<title>الغاز العابر للمتوسط 2026<\/title>/);
  assert.match(fullHtml, /<article dir="rtl">/);
});

test('rebuildArticleWithPublishPackage preserves edited prose and metadata fields cleanly in roundtrip', () => {
  const rebuilt = rebuildArticleWithPublishPackage('# عنوان محدّث للمقال\n\nنص محرر منقح.', {
    alternativeHeadlines: [{ styleLabel: 'تفكيكي', text: 'لماذا تتغير خريطة التوريد؟' }],
    seoTitle: 'الغاز الجزائري 2026',
    metaDescription: 'تحليل محدث لإمدادات الطاقة المتوسطية.',
    socialPost: 'منشور محدث للمشاركة.',
    tags: ['#الجزائر', '#الطاقة'],
  });
  const parsedBack = splitArticleAndPublishPackage(rebuilt);
  assert.match(parsedBack.articleMarkdown, /^# عنوان محدّث للمقال/);
  assert.equal(parsedBack.publishPackage.seoTitle, 'الغاز الجزائري 2026');
  assert.equal(parsedBack.publishPackage.metaDescription, 'تحليل محدث لإمدادات الطاقة المتوسطية.');
  assert.equal(parsedBack.publishPackage.socialPost, 'منشور محدث للمشاركة.');
  assert.deepEqual(parsedBack.publishPackage.tags, ['#الجزائر', '#الطاقة']);
  assert.equal(parsedBack.publishPackage.alternativeHeadlines[0].text, 'لماذا تتغير خريطة التوريد؟');
});
