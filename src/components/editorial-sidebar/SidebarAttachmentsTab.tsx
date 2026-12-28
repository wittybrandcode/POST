import React from 'react';
import { X } from 'lucide-react';
import type { AttachedEditorialDocument } from '../../types/editorial';

interface SidebarAttachmentsTabProps {
  composerAttachments: AttachedEditorialDocument[];
  sessionAttachments: AttachedEditorialDocument[];
  onRemoveComposerAttachment?: (id: string) => void;
}

export function SidebarAttachmentsTab({
  composerAttachments,
  sessionAttachments,
  onRemoveComposerAttachment,
}: SidebarAttachmentsTabProps) {
  return (
    <div className="space-y-2.5">
      <section className="rounded-none bg-[#FFFFFF] dark:bg-[#27272C]">
        <header className="px-2.5 py-2 bg-[#E4E4E2] dark:bg-[#2E2E35] flex items-center justify-between text-[11px] font-bold">
          <span>مرفقات الطلب الحالي</span>
          <span dir="ltr" className="font-mono text-[9.5px] text-[#F40009]">
            {composerAttachments.length}/5
          </span>
        </header>
        <div className="p-2 space-y-1.5">
          {composerAttachments.length === 0 ? (
            <p className="text-[10.5px] text-[#52525B] dark:text-[#A1A1AA] leading-relaxed">
              لا توجد ملفات مرفقة حالياً. استخدم زر «إرفاق» أسفل الشاشة لإضافة رابط أو PDF أو Word.
            </p>
          ) : (
            composerAttachments.map((doc) => (
              <div
                key={doc.id}
                className="flex items-center justify-between gap-1.5 p-1.5 bg-[#F6F6F5] dark:bg-[#202024] text-[10.5px]"
              >
                <div className="min-w-0 flex-1">
                  <div className="font-bold truncate">{doc.name}</div>
                  <div
                    dir="ltr"
                    className="text-[9.5px] font-mono text-[#52525B] dark:text-[#A1A1AA] text-right"
                  >
                    {doc.kind.toUpperCase()} · {doc.charCount} chars
                  </div>
                </div>
                {onRemoveComposerAttachment && (
                  <button
                    type="button"
                    onClick={() => onRemoveComposerAttachment(doc.id)}
                    aria-label={`إزالة ${doc.name}`}
                    className="w-5 h-5 inline-flex items-center justify-center bg-[#EBEBEA] dark:bg-[#313138] text-[#52525B] dark:text-[#A1A1AA] hover:bg-[#F40009] hover:text-white border-0"
                  >
                    <X className="w-2.5 h-2.5" />
                  </button>
                )}
              </div>
            ))
          )}
        </div>
      </section>

      <section className="rounded-none bg-[#FFFFFF] dark:bg-[#27272C]">
        <header className="px-2.5 py-2 bg-[#E4E4E2] dark:bg-[#2E2E35] flex items-center justify-between text-[11px] font-bold">
          <span>وثائق الجلسة النشطة</span>
          <span
            dir="ltr"
            className="font-mono text-[9.5px] text-[#18181B] dark:text-white"
          >
            {sessionAttachments.length}
          </span>
        </header>
        <div className="p-2 space-y-1.5">
          {sessionAttachments.length === 0 ? (
            <p className="text-[10.5px] text-[#52525B] dark:text-[#A1A1AA]">
              لا توجد وثائق مرفوعة ضمن رسائل هذه الجلسة.
            </p>
          ) : (
            sessionAttachments.map((doc) => (
              <div
                key={doc.id}
                className="p-1.5 bg-[#F6F6F5] dark:bg-[#202024] text-[10.5px]"
              >
                <div className="font-bold truncate">{doc.name}</div>
                <div
                  dir="ltr"
                  className="text-[9.5px] font-mono text-[#52525B] dark:text-[#A1A1AA] text-right"
                >
                  {doc.kind.toUpperCase()} ·{' '}
                  {doc.pageCount ? `${doc.pageCount}p` : `${doc.charCount}ch`}
                </div>
              </div>
            ))
          )}
        </div>
      </section>
    </div>
  );
}
