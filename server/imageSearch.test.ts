import test from 'node:test';
import assert from 'node:assert/strict';
import { buildImageSearchQueries, isCleanEditorialImage } from './imageSearch';

test('buildImageSearchQueries maps Arabic geopolitical topics to focused English queries', () => {
  const { englishQueries, arabicQuery } = buildImageSearchQueries(
    'اكتب مقالاً تحليلياً حول تحولات خطوط إمداد الغاز في حوض المتوسط والجزائر',
  );
  assert.ok(englishQueries.some((q) => q.includes('natural gas pipeline')));
  assert.ok(englishQueries.some((q) => q.includes('Mediterranean')));
  assert.ok(arabicQuery.length > 0);
});

test('isCleanEditorialImage filters out SVGs, PDFs, and logos while keeping clean photos', () => {
  assert.equal(
    isCleanEditorialImage(
      'Algeria pipelines map',
      'https://upload.wikimedia.org/wikipedia/commons/a/a9/Algeria_pipelines_map.jpg',
    ),
    true,
  );
  assert.equal(
    isCleanEditorialImage(
      'Company logo',
      'https://upload.wikimedia.org/wikipedia/commons/thumb/d/d3/Bp_textlogo.svg/1280px-Bp_textlogo.svg.png',
    ),
    false,
  );
  assert.equal(
    isCleanEditorialImage('Document', 'https://example.com/report.pdf'),
    false,
  );
  assert.equal(
    isCleanEditorialImage('Unsafe', 'http://example.com/photo.jpg'),
    false,
  );
});
