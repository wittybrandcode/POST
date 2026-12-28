import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createReviewComment,
  deleteReviewComment,
  getCommentsForMessage,
  toggleReviewCommentStatus,
} from './reviewComments';

test('createReviewComment adds comment and suggestion entries and ignores empty body', () => {
  const emptyResult = createReviewComment([], {
    messageId: 'msg-1',
    kind: 'comment',
    body: '   ',
  });
  assert.equal(emptyResult.length, 0);

  const afterComment = createReviewComment([], {
    messageId: 'msg-1',
    kind: 'comment',
    authorLabel: 'سارة',
    body: 'يرجى التحقق من تاريخ نشر القانون في الجريدة الرسمية.',
    suggestedText: 'لا ينبغي حفظه لتعليق عادي',
  });
  assert.equal(afterComment.length, 1);
  assert.equal(afterComment[0].authorLabel, 'سارة');
  assert.equal(afterComment[0].status, 'open');
  assert.equal(afterComment[0].suggestedText, undefined);

  const afterSuggestion = createReviewComment(afterComment, {
    messageId: 'msg-1',
    kind: 'suggestion',
    body: 'تحديث التسمية الدستورية.',
    suggestedText: 'المحكمة الدستورية',
  });
  assert.equal(afterSuggestion.length, 2);
  const suggestion = afterSuggestion.find((c) => c.kind === 'suggestion');
  assert.ok(suggestion);
  assert.equal(suggestion.suggestedText, 'المحكمة الدستورية');
});

test('getCommentsForMessage filters per message, toggleReviewCommentStatus resolves/reopens, and deleteReviewComment removes item', () => {
  let list = createReviewComment([], {
    messageId: 'msg-a',
    kind: 'comment',
    body: 'ملاحظة أولى',
  });
  list = createReviewComment(list, {
    messageId: 'msg-b',
    kind: 'suggestion',
    body: 'ملاحظة لرسالة أخرى',
    suggestedText: 'بديل',
  });

  const forA = getCommentsForMessage(list, 'msg-a');
  assert.equal(forA.length, 1);
  assert.equal(forA[0].body, 'ملاحظة أولى');

  const resolvedList = toggleReviewCommentStatus(list, forA[0].id);
  const resolvedItem = resolvedList.find((c) => c.id === forA[0].id);
  assert.equal(resolvedItem?.status, 'resolved');
  assert.ok(typeof resolvedItem?.resolvedAt === 'number');

  const reopenedList = toggleReviewCommentStatus(resolvedList, forA[0].id);
  const reopenedItem = reopenedList.find((c) => c.id === forA[0].id);
  assert.equal(reopenedItem?.status, 'open');
  assert.equal(reopenedItem?.resolvedAt, undefined);

  const deletedList = deleteReviewComment(reopenedList, forA[0].id);
  assert.equal(getCommentsForMessage(deletedList, 'msg-a').length, 0);
  assert.equal(getCommentsForMessage(deletedList, 'msg-b').length, 1);
});
