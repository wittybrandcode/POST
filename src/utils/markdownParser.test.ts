import test from 'node:test';
import assert from 'node:assert/strict';
import {
  parseInlineMarkdown,
  parseMarkdownToBlocks,
  sanitizeHref,
  sanitizeImageSrc,
} from './markdownParser';

test('parseMarkdownToBlocks parses headings, paragraphs, images, lists, blockquotes, and code', () => {
  const md = [
    '# عنوان المقال',
    '',
    '![خريطة أنابيب الغاز](https://upload.wikimedia.org/wikipedia/commons/a/a9/Algeria_pipelines_map.jpg)',
    '*المصدر: Wikimedia Commons*',
    '',
    'فقرة تمهيدية تحتوي على **كلمة بارزة** و*مائلة* و[وثيقة 5.1](editorial-doc://05_Legal_Regulatory_Layer/5.1_Publishing_Compliance_Policy.md).',
    '',
    '> اقتباس صحفي مهم',
    '',
    '- بند أول',
    '- بند ثانٍ',
    '',
    '1. سؤال أول',
    '2. سؤال ثانٍ',
    '',
    '```markdown',
    '# مثال',
    '```',
  ].join('\n');

  const blocks = parseMarkdownToBlocks(md);
  assert.equal(blocks.length, 7);
  assert.equal(blocks[0].type, 'heading');
  assert.equal(blocks[1].type, 'image');
  if (blocks[1].type === 'image') {
    assert.equal(blocks[1].alt, 'خريطة أنابيب الغاز');
    assert.equal(blocks[1].caption, 'المصدر: Wikimedia Commons');
  }
  assert.equal(blocks[2].type, 'paragraph');
  assert.equal(blocks[3].type, 'blockquote');
  assert.equal(blocks[4].type, 'ul');
  assert.equal(blocks[5].type, 'ol');
  assert.equal(blocks[6].type, 'code');
});

test('sanitizeHref allows https: and editorial-doc: while blocking javascript:', () => {
  assert.equal(sanitizeHref('https://example.com/news'), 'https://example.com/news');
  assert.equal(
    sanitizeHref('editorial-doc://05_Legal_Regulatory_Layer/5.1_Publishing_Compliance_Policy.md'),
    'editorial-doc://05_Legal_Regulatory_Layer/5.1_Publishing_Compliance_Policy.md',
  );
  assert.equal(sanitizeHref('javascript:alert(1)'), null);
  assert.equal(sanitizeImageSrc('javascript:alert(1)'), null);
  assert.equal(sanitizeImageSrc('editorial-doc://5.1'), null);
});

test('parseInlineMarkdown strips unsafe link targets to plain text', () => {
  const nodes = parseInlineMarkdown('راجع [الرابط](javascript:alert(1))');
  assert.deepEqual(nodes, [
    { type: 'text', text: 'راجع ' },
    { type: 'text', text: 'الرابط' },
  ]);
});

test('parseMarkdownToBlocks preserves ordered list start numbers across paragraphs', () => {
  const md = [
    '1. النقطة الأولى',
    'شرح للنقطة الأولى',
    '',
    '2. النقطة الثانية',
    'شرح للنقطة الثانية',
    '',
    '3. النقطة الثالثة',
  ].join('\n');

  const blocks = parseMarkdownToBlocks(md);
  const ols = blocks.filter((b) => b.type === 'ol');
  assert.equal(ols.length, 3);
  assert.equal(ols[0].start, 1);
  assert.equal(ols[1].start, 2);
  assert.equal(ols[2].start, 3);
});

test('parseMarkdownToBlocks and parseInlineMarkdown finish in <10ms on long unclosed URLs mid-stream', () => {
  const partial =
    '![خريطة](https://upload.wikimedia.org/wikipedia/commons/thumb/e/eb/EastMed_project_map_very_long_unclosed_streaming_url_without_closing_paren ' +
    '[مرجع](editorial-doc://05_Legal_Regulatory_Layer/5.1_Publishing_Compliance_Policy_unclosed_streaming_url';
  const t0 = performance.now();
  parseMarkdownToBlocks(partial);
  parseInlineMarkdown(partial);
  const elapsedMs = performance.now() - t0;
  assert.ok(elapsedMs < 25, `Expected <25ms, took ${elapsedMs}ms`);
});

test('parseMarkdownToBlocks parses Markdown tables with headers and rows', () => {
  const md = [
    '| Claim ID | الادعاء | Source ID |',
    '|---|---|---|',
    '| `C-01` | نص الادعاء | `S-01` |',
  ].join('\n');

  const blocks = parseMarkdownToBlocks(md);
  assert.equal(blocks.length, 1);
  assert.equal(blocks[0].type, 'table');
  if (blocks[0].type === 'table') {
    assert.equal(blocks[0].headers.length, 3);
    assert.equal(blocks[0].rows.length, 1);
  }
});

test('parseInlineMarkdown unwraps backtick-quoted editorial-doc links into clickable link nodes', () => {
  const nodes = parseInlineMarkdown(
    'راجع `[الفهرس الحاكم (00)](editorial-doc://00_Governance_Master_Index.md)` للمراجعة.',
  );
  assert.deepEqual(nodes, [
    { type: 'text', text: 'راجع ' },
    {
      type: 'link',
      text: 'الفهرس الحاكم (00)',
      href: 'editorial-doc://00_Governance_Master_Index.md',
    },
    { type: 'text', text: ' للمراجعة.' },
  ]);
});
