import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildWebSearchQueries,
  classifySourceTier,
  extractDirectPublisherUrl,
  extractUrlsFromText,
  parseRssItems,
} from './webResearch';

test('extractDirectPublisherUrl unwraps Bing News apiclick url query parameter cleanly', () => {
  const bingUrl =
    'http://www.bing.com/news/apiclick.aspx?ref=FexRss&amp;url=https%3a%2f%2fwww.alaraby.co.uk%2feconomy%2falgeria-gas&amp;c=123';
  assert.equal(
    extractDirectPublisherUrl(bingUrl),
    'https://www.alaraby.co.uk/economy/algeria-gas',
  );
  assert.equal(
    extractDirectPublisherUrl('https://www.aps.dz/economie/1234'),
    'https://www.aps.dz/economie/1234',
  );
});

test('parseRssItems extracts clean Arabic titles, sources, dates, descriptions, and direct links', () => {
  const sampleXml = `<?xml version="1.0" encoding="utf-8" ?>
    <rss version="2.0">
      <channel>
        <item>
          <title>الجزائر والنيجر تدفعان بمشروع أنبوب الغاز العابر للصحراء</title>
          <link>http://www.bing.com/news/apiclick.aspx?ref=FexRss&amp;url=https%3a%2f%2felmanshar.com%2f2026%2f12%2f07%2fts-gas</link>
          <description><![CDATA[اتفق وزيرا الطاقة على تسريع استثمار <b>13 مليار دولار</b> لنقل 30 مليار متر مكعب سنوياً.]]></description>
          <pubDate>Mon, 07 Dec 2026 09:00:00 GMT</pubDate>
          <News:Source>المنشار</News:Source>
        </item>
      </channel>
    </rss>`;

  const items = parseRssItems(sampleXml, 5);
  assert.equal(items.length, 1);
  assert.equal(items[0].source, 'المنشار');
  assert.equal(items[0].url, 'https://elmanshar.com/2026/12/07/ts-gas');
  assert.match(items[0].snippet, /13 مليار دولار/);
  assert.equal(items[0].pubDate, 'Mon, 07 Dec 2026 09:00:00 GMT');
});

test('buildWebSearchQueries and extractUrlsFromText strip instructional filler and keep topic entities', () => {
  const q = buildWebSearchQueries(
    'اكتب لي مقال تحليلي معمق حول الجزائر وأنبوب الغاز العابر للصحراء وفق الدستور التحريري',
    'money',
  );
  assert.doesNotMatch(q.arabicPrimary, /اكتب|الدستور التحريري/);
  assert.match(q.arabicPrimary, /الجزائر/);
  assert.match(q.arabicContext, /أرقام عقود استثمار/);
  assert.match(q.tierAQuery, /aps\.dz|وكالة الأنباء الجزائرية/);
  assert.match(q.englishQuery, /Algeria/);

  const customQ = buildWebSearchQueries(
    'اتفاقية السكك الحديدية في غرب إفريقيا',
    'custom',
    'سلاسل التوريد اللوجستية',
  );
  assert.match(customQ.arabicContext, /سلاسل التوريد اللوجستية/);

  const urls = extractUrlsFromText(
    'اقرأ هذا التقرير https://www.aps.dz/economie/test. وأيضاً https://sonatrach.com/en/news)',
  );
  assert.deepEqual(urls, [
    'https://www.aps.dz/economie/test',
    'https://sonatrach.com/en/news',
  ]);
});

test('classifySourceTier separates Tier-A sovereign sources from Tier-B media and Wikipedia background', () => {
  assert.equal(classifySourceTier('https://www.aps.dz/economie/1234', 'APS'), 'A');
  assert.equal(classifySourceTier('https://www.bank-of-algeria.dz/reports', 'بنك الجزائر'), 'A');
  assert.equal(classifySourceTier('https://www.reuters.com/world/africa/algeria', 'Reuters'), 'B');
  assert.equal(classifySourceTier('https://ar.wikipedia.org/wiki/الجزائر', 'Wikipedia'), 'BG');
});
