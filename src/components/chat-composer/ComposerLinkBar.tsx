import React from 'react';
import { Check, Link2, Trash2, X } from 'lucide-react';
import type { AttachedEditorialDocument } from '../../types/editorial';

interface ComposerLinkBarProps {
  urlAttachments: AttachedEditorialDocument[];
  totalAttachmentsCount: number;
  maxAttachments: number;
  editingLinkId: string | null;
  linkDraft: string;
  composerLocked: boolean;
  linkInputRef: React.RefObject<HTMLInputElement | null>;
  extractUrlFromDoc: (doc: AttachedEditorialDocument) => string;
  onOpenLinkForEdit: (doc: AttachedEditorialDocument) => void;
  onLinkDraftChange: (value: string) => void;
  onConfirmLink: () => void;
  onStartNewLink: () => void;
  onDeleteEditingLink: (id: string) => void;
  onEscapeEditing: () => void;
  onCloseBar: () => void;
}

export function ComposerLinkBar({
  urlAttachments,
  totalAttachmentsCount,
  maxAttachments,
  editingLinkId,
  linkDraft,
  composerLocked,
  linkInputRef,
  extractUrlFromDoc,
  onOpenLinkForEdit,
  onLinkDraftChange,
  onConfirmLink,
  onStartNewLink,
  onDeleteEditingLink,
  onEscapeEditing,
  onCloseBar,
}: ComposerLinkBarProps) {
  return (
    <div
      data-testid="attach-link-bar"
      className="flex flex-wrap sm:flex-nowrap items-center gap-1.5 px-3 py-2 bg-[#EBEBEA] dark:bg-[#27272C] border-t border-[#D4D4D2] dark:border-[#34343D] post-bar-expand"
    >
      <div className="flex items-center gap-0 shrink-0" data-testid="attached-links-strip">
        {urlAttachments.map((doc, index) => {
          const isEditingThis = editingLinkId === doc.id;
          const fullUrl = extractUrlFromDoc(doc);
          return (
            <button
              key={doc.id}
              type="button"
              data-testid="attached-link-icon"
              onClick={() => onOpenLinkForEdit(doc)}
              aria-pressed={isEditingThis}
              aria-label={`تعديل الرابط ${index + 1}: ${doc.name}`}
              title={`الرابط ${index + 1}: ${fullUrl} (انقر للتعديل)`}
              className={`post-btn-pop post-press relative inline-flex items-center justify-center w-8 h-8 rounded-none border-0 shrink-0 ${
                isEditingThis
                  ? 'bg-[#F40009] text-white hover:bg-[#D60008]'
                  : 'bg-transparent text-[#18181B] dark:text-white hover:bg-[#FFFFFF] dark:hover:bg-[#313138] hover:text-[#18181B] dark:hover:text-white'
              }`}
            >
              <Link2 className="w-4 h-4 shrink-0" strokeWidth={2} aria-hidden="true" />
              <span
                aria-hidden="true"
                className={`absolute top-0.5 left-0.5 text-[8.5px] font-bold leading-none tabular-nums ${
                  isEditingThis ? 'text-white' : 'text-[#F40009]'
                }`}
              >
                {index + 1}
              </span>
            </button>
          );
        })}
        {totalAttachmentsCount < maxAttachments && (
          <button
            type="button"
            disabled={!editingLinkId}
            onClick={onStartNewLink}
            aria-label="إضافة رابط جديد"
            title={editingLinkId ? 'العودة لإضافة رابط جديد' : 'الرابط التالي'}
            className={`post-btn-pop post-press inline-flex items-center justify-center w-8 h-8 rounded-none border-0 shrink-0 ${
              !editingLinkId
                ? 'text-[#F40009] cursor-default'
                : 'text-[#18181B] dark:text-white hover:bg-[#FFFFFF] dark:hover:bg-[#313138] hover:text-[#18181B] dark:hover:text-white'
            }`}
          >
            <Link2 className="w-4 h-4 shrink-0" strokeWidth={2.2} aria-hidden="true" />
          </button>
        )}
      </div>

      {(totalAttachmentsCount < maxAttachments || editingLinkId) ? (
        <>
          <label htmlFor="attach-link-input" className="sr-only">
            {editingLinkId ? 'تعديل الرابط المرفق' : 'إرفاق رابط ويب'}
          </label>
          <input
            ref={linkInputRef}
            id="attach-link-input"
            data-testid="attach-link-input"
            type="url"
            dir="ltr"
            disabled={composerLocked}
            value={linkDraft}
            onChange={(e) => onLinkDraftChange(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                onConfirmLink();
              } else if (e.key === 'Escape') {
                e.preventDefault();
                onEscapeEditing();
              }
            }}
            placeholder={
              editingLinkId
                ? 'https://example.com/updated-article'
                : `https://example.com/article (${Math.min(urlAttachments.length + 1, maxAttachments)}/${maxAttachments})`
            }
            className="w-full min-w-[8rem] flex-1 h-8 px-2.5 text-[12.5px] text-left bg-[#FFFFFF] dark:bg-[#18181B] text-[#18181B] dark:text-white placeholder:text-[#71717A] rounded-none focus:outline-none transition-colors disabled:opacity-55"
          />
          <button
            type="button"
            data-testid="attach-link-confirm-btn"
            disabled={!linkDraft.trim() || composerLocked}
            onClick={onConfirmLink}
            aria-label={editingLinkId ? 'حفظ تعديل الرابط' : 'إضافة الرابط'}
            title={editingLinkId ? 'حفظ تعديل الرابط' : 'إضافة الرابط'}
            className="post-btn-pop post-press inline-flex items-center justify-center w-8 h-8 bg-[#F40009] hover:bg-[#D60008] disabled:bg-[#DCDCD9] dark:disabled:bg-[#313138] text-white disabled:text-[#71717A] border-0 rounded-none shrink-0"
          >
            <Check className="w-4 h-4" strokeWidth={2.2} aria-hidden="true" />
          </button>
          {editingLinkId && (
            <button
              type="button"
              data-testid="attach-link-delete-btn"
              onClick={() => onDeleteEditingLink(editingLinkId)}
              aria-label="حذف هذا الرابط"
              title="حذف الرابط"
              className="post-btn-pop post-press inline-flex items-center justify-center w-8 h-8 bg-transparent text-[#18181B] dark:text-white hover:bg-[#F40009] hover:text-white border-0 rounded-none shrink-0"
            >
              <Trash2 className="w-4 h-4" strokeWidth={2} aria-hidden="true" />
            </button>
          )}
        </>
      ) : (
        <span className="flex-1 text-[11.5px] font-semibold text-[#52525B] dark:text-[#A1A1AA] px-1">
          تم بلوغ الحد الأقصى ({maxAttachments}) — انقر أي أيقونة رابط للتعديل أو الحذف
        </span>
      )}

      <button
        type="button"
        data-testid="attach-link-cancel-btn"
        onClick={onCloseBar}
        aria-label="إغلاق شريط الروابط"
        title="إغلاق"
        className="post-btn-pop post-press inline-flex items-center justify-center w-8 h-8 bg-transparent text-[#18181B] dark:text-white hover:bg-[#FFFFFF] dark:hover:bg-[#313138] hover:text-[#18181B] dark:hover:text-white border-0 rounded-none shrink-0"
      >
        <X className="w-4 h-4" strokeWidth={2} aria-hidden="true" />
      </button>
    </div>
  );
}
