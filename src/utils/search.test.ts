import test from 'node:test';
import assert from 'node:assert/strict';
import type { ChatSession } from '../types/editorial';
import {
  findHighlightRanges,
  markdownToSearchablePlainText,
  searchEditorialSessions,
} from './search';

test('findHighlightRanges handles Arabic hamza/alef/taa normalization and diacritics with exact offsets', () => {
  const text = 'تُعزِّز الجَزَائر إستراتيجية الحِمَاية في الإقليم.';
  const ranges = findHighlightRanges(text, 'استراتيجيه');
  assert.equal(ranges.length, 1);
  assert.equal(text.slice(ranges[0].start, ranges[0].end), 'إستراتيجية');

  const dzRanges = findHighlightRanges(text, 'الجزائر');
  assert.equal(dzRanges.length, 1);
  assert.equal(text.slice(dzRanges[0].start, dzRanges[0].end), 'الجَزَائر');
});

test('markdownToSearchablePlainText strips markdown & audit links cleanly', () => {
  const md = [
    '# الطاقة في المتوسط',
    'تعتمد المقاربة على [إعادة تموضع استراتيجي](editorial-doc://2.15) لحماية الإمدادات.',
  ].join('\n');

  const plain = markdownToSearchablePlainText(md);
  assert.equal(
    plain,
    'الطاقة في المتوسط تعتمد المقاربة على إعادة تموضع استراتيجي لحماية الإمدادات.',
  );
  assert.doesNotMatch(plain, /editorial-doc:\/\//);
});

test('searchEditorialSessions matches both session titles and deep article bodies with snippets', () => {
  const sessions: ChatSession[] = [
    {
      id: 's1',
      title: 'ملف الطاقة في المتوسط',
      mode: 'article',
      angle: 'auto',
      articleFormat: 'audited',
      createdAt: 1000,
      updatedAt: 2000,
      messages: [
        {
          id: 'm1',
          role: 'user',
          text: 'اكتب تقريراً عن إمدادات الغاز نحو أوروبا',
          createdAt: 1000,
        },
        {
          id: 'm2',
          role: 'model',
          text: [
            '## بطاقة التوجيه التحريري',
            '- القالب: مقال تحليلي',
            '',
            '---',
            '',
            '# أزمة الممرات البحرية',
            'يمثل ممر سوناطراك العابر للبحر الأبيض المتوسط [إعادة تموضع استراتيجي](editorial-doc://2.15) في معادلة الأمن الطاقوي.',
          ].join('\n'),
          createdAt: 1500,
        },
      ],
    },
    {
      id: 's2',
      title: 'قراءة في الساحل الإفريقي',
      mode: 'debunk',
      angle: 'geo',
      articleFormat: 'audited',
      createdAt: 500,
      updatedAt: 3000,
      messages: [
        {
          id: 'm3',
          role: 'model',
          text: 'تتطلب منطقة النيجر ومالي مقاربة أمنية شاملة ترفض التضليل الإعلامي.',
          createdAt: 600,
        },
      ],
    },
  ];

  // 1. Search matching inside article body ("سوناطراك") even though title doesn't have it
  const bodyResults = searchEditorialSessions(sessions, 'سوناطراك');
  assert.equal(bodyResults.length, 1);
  assert.equal(bodyResults[0].session.id, 's1');
  assert.equal(bodyResults[0].titleRanges.length, 0);
  assert.equal(bodyResults[0].bodyMatchCount, 1);
  assert.ok(bodyResults[0].snippet);
  assert.equal(bodyResults[0].snippet.match, 'سوناطراك');
  assert.doesNotMatch(bodyResults[0].snippet.after, /editorial-doc:\/\//);

  // 2. Search matching session title ("الساحل")
  const titleResults = searchEditorialSessions(sessions, 'الساحل');
  assert.equal(titleResults.length, 1);
  assert.equal(titleResults[0].session.id, 's2');
  assert.equal(titleResults[0].titleRanges.length, 1);

  // 3. Search matching Arabic alef/taa variation inside model message ("اقليميه" / "مقاربه")
  const normResults = searchEditorialSessions(sessions, 'مقاربه امنيه');
  assert.equal(normResults.length, 1);
  assert.equal(normResults[0].session.id, 's2');
  assert.equal(normResults[0].snippet?.match, 'مقاربة أمنية');
});
