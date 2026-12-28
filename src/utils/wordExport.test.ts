import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildWordClipboardHtml,
  buildWordFileName,
  buildWordPlainText,
} from './wordExport';
import { generateEditorialDocxBuffer } from './word-export/docxBuilder';

const SAMPLE_ARTICLE = [
  '# تحولات الشحن البحري في البحر الأحمر 2026',
  '',
  'أشار تقرير [منظمة التجارة العالمية](https://www.wto.org/example) الصادر في مارس 2026 إلى ارتفاع كلفة التأمين البحري بنسبة **18%**، وفق مرجع [القاعدة 2.3](editorial-doc://rules/2.3) المعتمدة.',
  '',
  '## البدائل اللوجستية',
  '',
  '> تشير التقديرات التشغيلية إلى إعادة توجيه جزء من التدفقات نحو الممرات متعددة الوسائط.',
  '',
  '- توسيع العقود الآجلة.',
  '- تقليص زمن العبور البري.',
  '',
  '| الممر | التغير السنوي |',
  '| --- | --- |',
  '| البحر الأحمر | +18% |',
  '',
  '---',
  '',
  '## حزمة النشر الجاهزة',
  '- **عنوان SEO:** تحولات الشحن البحري 2026',
  '- **وصف الميتا:** قراءة تحليلية في كلفة التأمين البحري ومسارات الإمداد البديلة.',
].join('\n');

test('buildWordFileName derives a clean .docx filename from the primary headline', () => {
  const filename = buildWordFileName(SAMPLE_ARTICLE);
  assert.ok(filename.endsWith('.docx'));
  assert.ok(filename.includes('تحولات-الشحن-البحري'));
  assert.equal(
    buildWordFileName('نص بلا عنوان رئيسي').startsWith('post-article-'),
    true,
  );
});

test('buildWordClipboardHtml outputs styled RTL Word HTML without editorial-doc links', () => {
  const html = buildWordClipboardHtml(SAMPLE_ARTICLE, {
    modeLabel: 'مقال تحليلي معمق',
    angleLabel: 'جغرافيا الحدث',
    exportedAt: new Date('2026-04-01T10:00:00Z'),
  });

  assert.ok(html.includes('dir="rtl"'));
  assert.ok(html.includes('border-bottom:2pt solid #F40009'));
  assert.ok(html.includes('https://www.wto.org/example'));
  assert.equal(html.includes('editorial-doc://'), false);
  assert.ok(html.includes('القاعدة 2.3'));
  assert.ok(html.includes('حزمة النشر الجاهزة'));
  assert.ok(html.includes('مقال تحليلي معمق'));
});

test('buildWordPlainText strips raw Markdown markers while preserving clean readable structure', () => {
  const plain = buildWordPlainText(SAMPLE_ARTICLE);
  assert.equal(plain.includes('# '), false);
  assert.equal(plain.includes('**18%**'), false);
  assert.ok(plain.includes('تحولات الشحن البحري في البحر الأحمر 2026'));
  assert.ok(plain.includes('• توسيع العقود الآجلة.'));
  assert.ok(plain.includes('عنوان SEO: تحولات الشحن البحري 2026'));
});

test('generateEditorialDocxBuffer produces a valid .docx ZIP archive containing word/document.xml', async () => {
  const buf = await generateEditorialDocxBuffer(SAMPLE_ARTICLE, {
    sessionTitle: 'ملف البحر الأحمر',
    modeLabel: 'مقال تحليلي معمق',
    angleLabel: 'جغرافيا الحدث',
    viewLabel: 'نشر صافي',
    exportedAt: new Date('2026-04-01T10:00:00Z'),
  });

  assert.ok(Buffer.isBuffer(buf));
  assert.ok(buf.length > 2000);
  // DOCX is a ZIP archive starting with PK\x03\x04
  assert.equal(buf[0], 0x50);
  assert.equal(buf[1], 0x4b);
  assert.equal(buf[2], 0x03);
  assert.equal(buf[3], 0x04);
  assert.ok(buf.toString('latin1').includes('word/document.xml'));
});
