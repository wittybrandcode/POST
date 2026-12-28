import assert from 'node:assert/strict';
import test from 'node:test';
import { extractMainArticleText } from './articleExtractor.ts';

test('extractMainArticleText prioritizes <article> content and strips noise blocks', () => {
  const html = `
    <html>
      <head><title>تقرير الطاقة 2026</title></head>
      <body>
        <nav>القائمة الرئيسية تسجيل الدخول</nav>
        <div class="cookie-banner">نستخدم ملفات تعريف الارتباط للمتابعة</div>
        <article>
          <p>أعلنت المؤسسة الوطنية عن زيادة قدرات الإنتاج بنسبة 12 بالمئة خلال الربع الأخير من العام الجاري.</p>
          <p>وشملت التوسعة ثلاث محطات جديدة لتأمين الطلب الداخلي ودعم صادرات الكهرباء نحو الشبكات الإقليمية.</p>
        </article>
        <footer>جميع الحقوق محفوظة 2026</footer>
      </body>
    </html>
  `;
  const result = extractMainArticleText(html);
  assert.equal(result.title, 'تقرير الطاقة 2026');
  assert.equal(result.usedStructuredContainer, true);
  assert.ok(result.text.includes('زيادة قدرات الإنتاج'));
  assert.equal(result.text.includes('القائمة الرئيسية'), false);
  assert.equal(result.text.includes('ملفات تعريف الارتباط'), false);
  assert.ok(result.wordCount >= 18);
});
