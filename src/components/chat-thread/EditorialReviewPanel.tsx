import React from 'react';
import {
  CheckCircle2,
  MessageSquarePlus,
  RotateCcw,
  Trash2,
} from 'lucide-react';
import {
  createReviewComment,
  deleteReviewComment,
  getCommentsForMessage,
  loadReviewComments,
  saveReviewComments,
  toggleReviewCommentStatus,
  type EditorialReviewComment,
  type EditorialReviewCommentKind,
} from '../../utils/reviewComments';

interface EditorialReviewPanelProps {
  messageId: string;
  onCountChange?: (openCount: number, totalCount: number) => void;
}

export function EditorialReviewPanel({
  messageId,
  onCountChange,
}: EditorialReviewPanelProps) {
  const [allComments, setAllComments] = React.useState<EditorialReviewComment[]>(
    () => loadReviewComments(),
  );
  const [kind, setKind] = React.useState<EditorialReviewCommentKind>('comment');
  const [authorLabel, setAuthorLabel] = React.useState('');
  const [body, setBody] = React.useState('');
  const [suggestedText, setSuggestedText] = React.useState('');
  const [confirmDeleteId, setConfirmDeleteId] = React.useState<string | null>(null);

  const items = React.useMemo(
    () => getCommentsForMessage(allComments, messageId),
    [allComments, messageId],
  );

  React.useEffect(() => {
    const openCount = items.filter((c) => c.status === 'open').length;
    onCountChange?.(openCount, items.length);
  }, [items, onCountChange]);

  const persist = (next: EditorialReviewComment[]) => {
    setAllComments(next);
    saveReviewComments(next);
  };

  const handleAdd = (e: React.FormEvent) => {
    e.preventDefault();
    if (!body.trim()) return;
    const next = createReviewComment(allComments, {
      messageId,
      kind,
      authorLabel,
      body,
      suggestedText: kind === 'suggestion' ? suggestedText : undefined,
    });
    persist(next);
    setBody('');
    setSuggestedText('');
  };

  return (
    <section
      dir="rtl"
      data-testid="editorial-review-panel"
      aria-label="تعليقات المراجعة وتتبع التعديلات"
      className="pt-4 border-t border-[#EAEAE6] dark:border-[#2C2C34] space-y-3"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-[13px] font-extrabold text-[#18181B] dark:text-white flex items-center gap-1.5">
          <MessageSquarePlus className="w-4 h-4 text-[#F40009]" aria-hidden="true" />
          <span>ملاحظات التحرير وتتبع التعديلات ({items.length})</span>
        </h3>
        <span className="text-[11px] text-[#71717A] dark:text-[#9CA3AF]">
          تُحفظ محلياً للمراجعة قبل النشر النهائي
        </span>
      </div>

      {/* Add form */}
      <form
        onSubmit={handleAdd}
        className="bg-[#FAFAF9] dark:bg-[#19191E] border border-[#E4E4E2] dark:border-[#2E2E36] p-3 space-y-2.5"
      >
        <div className="flex flex-wrap items-center gap-2">
          <div
            role="radiogroup"
            aria-label="نوع ملاحظة المراجعة"
            className="inline-flex items-center border border-[#D4D4D2] dark:border-[#34343D] bg-[#FFFFFF] dark:bg-[#141418]"
          >
            <button
              type="button"
              role="radio"
              aria-checked={kind === 'comment'}
              data-testid="review-kind-comment"
              onClick={() => setKind('comment')}
              className={`h-8 px-2.5 text-[11.5px] font-bold border-0 rounded-none cursor-pointer focus-visible:outline-2 focus-visible:outline-[#F40009] ${
                kind === 'comment'
                  ? 'bg-[#18181B] text-white dark:bg-white dark:text-[#18181B]'
                  : 'text-[#52525B] dark:text-[#A1A1AA]'
              }`}
            >
              تعليق مراجعة
            </button>
            <button
              type="button"
              role="radio"
              aria-checked={kind === 'suggestion'}
              data-testid="review-kind-suggestion"
              onClick={() => setKind('suggestion')}
              className={`h-8 px-2.5 text-[11.5px] font-bold border-0 rounded-none cursor-pointer focus-visible:outline-2 focus-visible:outline-[#F40009] ${
                kind === 'suggestion'
                  ? 'bg-[#18181B] text-white dark:bg-white dark:text-[#18181B]'
                  : 'text-[#52525B] dark:text-[#A1A1AA]'
              }`}
            >
              تعديل مقترح
            </button>
          </div>

          <input
            type="text"
            aria-label="اسم المحرر أو المراجع"
            value={authorLabel}
            onChange={(e) => setAuthorLabel(e.target.value)}
            maxLength={40}
            placeholder="المحرر (اختياري)"
            className="h-8 px-2.5 text-[12px] bg-[#FFFFFF] dark:bg-[#141418] border border-[#D4D4D2] dark:border-[#34343D] rounded-none text-[#18181B] dark:text-white placeholder:text-[#71717A] flex-1 min-w-[140px] max-w-[220px]"
          />
        </div>

        <textarea
          data-testid="review-comment-input"
          aria-label="نص ملاحظة التحرير"
          value={body}
          onChange={(e) => setBody(e.target.value)}
          rows={2}
          maxLength={600}
          placeholder={
            kind === 'suggestion'
              ? 'اشرح سبب التعديل المقترح أو الفقرة المستهدفة...'
              : 'أضف ملاحظة للمراجع أو رئيس التحرير...'
          }
          className="w-full p-2.5 text-[12.5px] bg-[#FFFFFF] dark:bg-[#141418] border border-[#D4D4D2] dark:border-[#34343D] rounded-none text-[#18181B] dark:text-white placeholder:text-[#71717A] focus:outline-none focus:border-[#18181B] dark:focus:border-white"
        />

        {kind === 'suggestion' && (
          <input
            type="text"
            data-testid="review-suggestion-text-input"
            aria-label="الصياغة البديلة المقترحة"
            value={suggestedText}
            onChange={(e) => setSuggestedText(e.target.value)}
            maxLength={400}
            placeholder="الصياغة البديلة المقترحة (اختياري)"
            className="w-full h-9 px-2.5 text-[12.5px] bg-[#FFFFFF] dark:bg-[#141418] border border-[#A7F3D0] dark:border-[#234A3B] rounded-none text-[#18181B] dark:text-white placeholder:text-[#71717A]"
          />
        )}

        <div className="flex justify-end">
          <button
            type="submit"
            data-testid="add-review-comment-btn"
            disabled={!body.trim()}
            className="post-press h-9 px-4 text-[12px] font-bold bg-[#18181B] dark:bg-white text-white dark:text-[#18181B] hover:bg-[#F40009] dark:hover:bg-[#F40009] dark:hover:text-white border-0 rounded-none cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed focus-visible:outline-2 focus-visible:outline-[#F40009]"
          >
            إضافة الملاحظة
          </button>
        </div>
      </form>

      {/* Comments list */}
      {items.length === 0 ? (
        <p className="text-[12px] text-[#71717A] dark:text-[#9CA3AF]">
          لا توجد ملاحظات مراجعة مسجلة على هذا التقرير بعد.
        </p>
      ) : (
        <ul className="divide-y divide-[#EAEAE6] dark:divide-[#2C2C34] border border-[#E4E4E2] dark:border-[#2E2E36]">
          {items.map((comment) => {
            const isResolved = comment.status === 'resolved';
            const confirming = confirmDeleteId === comment.id;
            return (
              <li
                key={comment.id}
                data-testid={`review-comment-${comment.id}`}
                className={`p-3 space-y-1.5 ${
                  isResolved
                    ? 'bg-[#FAFAF9]/60 dark:bg-[#19191E]/50 opacity-80'
                    : 'bg-[#FFFFFF] dark:bg-[#202024]'
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2 text-[11.5px]">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="font-bold text-[#18181B] dark:text-white">
                      {comment.authorLabel}
                    </span>
                    <span aria-hidden="true" className="text-[#A1A1AA]">·</span>
                    <span
                      className={
                        comment.kind === 'suggestion'
                          ? 'font-bold text-[#047857] dark:text-[#34D399]'
                          : 'font-semibold text-[#52525B] dark:text-[#A1A1AA]'
                      }
                    >
                      {comment.kind === 'suggestion' ? 'تعديل مقترح' : 'تعليق'}
                    </span>
                    <span aria-hidden="true" className="text-[#A1A1AA]">·</span>
                    <span
                      className={
                        isResolved
                          ? 'font-bold text-[#047857] dark:text-[#34D399]'
                          : 'font-semibold text-[#B45309] dark:text-[#FCD34D]'
                      }
                    >
                      {isResolved ? 'تم الحل' : 'مفتوح'}
                    </span>
                  </div>

                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      data-testid={`toggle-review-status-${comment.id}`}
                      onClick={() => persist(toggleReviewCommentStatus(allComments, comment.id))}
                      aria-label={isResolved ? 'إعادة فتح الملاحظة' : 'وسم الملاحظة كمحلولة'}
                      className="post-press inline-flex items-center gap-1 h-7 px-2 text-[11px] font-bold bg-[#F4F4F2] dark:bg-[#2A2A32] text-[#18181B] dark:text-white hover:bg-[#18181B] hover:text-white dark:hover:bg-white dark:hover:text-[#18181B] border-0 rounded-none cursor-pointer"
                    >
                      {isResolved ? (
                        <>
                          <RotateCcw className="w-3 h-3" aria-hidden="true" />
                          <span>إعادة فتح</span>
                        </>
                      ) : (
                        <>
                          <CheckCircle2 className="w-3 h-3" aria-hidden="true" />
                          <span>تم الحل</span>
                        </>
                      )}
                    </button>

                    {confirming ? (
                      <div role="alertdialog" aria-label="تأكيد حذف الملاحظة" className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => {
                            persist(deleteReviewComment(allComments, comment.id));
                            setConfirmDeleteId(null);
                          }}
                          className="h-7 px-2 text-[11px] font-bold bg-[#F40009] text-white border-0 rounded-none cursor-pointer"
                        >
                          حذف
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(null)}
                          className="h-7 px-1.5 text-[11px] font-semibold text-[#52525B] dark:text-[#A1A1AA] border-0 bg-transparent cursor-pointer"
                        >
                          إلغاء
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(comment.id)}
                        aria-label="حذف ملاحظة المراجعة"
                        className="w-7 h-7 inline-flex items-center justify-center text-[#71717A] hover:text-[#F40009] border-0 bg-transparent rounded-none cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                      </button>
                    )}
                  </div>
                </div>

                <p className="text-[13px] leading-[1.7] text-[#27272A] dark:text-[#E4E4E7]">
                  {comment.body}
                </p>

                {comment.suggestedText && (
                  <p className="text-[12.5px] px-2.5 py-1.5 bg-[#ECFDF5]/60 dark:bg-[#14251F]/60 border border-[#A7F3D0] dark:border-[#234A3B] text-[#065F46] dark:text-[#A7F3D0]">
                    <span className="font-bold">الصياغة المقترحة: </span>
                    {comment.suggestedText}
                  </p>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
