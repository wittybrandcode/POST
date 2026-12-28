import React from 'react';
import { FileText, Link2, Loader2, ShieldCheck, X } from 'lucide-react';
import type { AttachedEditorialDocument } from '../../types/editorial';

interface ComposerAttachmentChipsProps {
  visibleChips: AttachedEditorialDocument[];
  uploadingFiles: boolean;
  attachmentError: string | null;
  composerLocked: boolean;
  extractUrlFromDoc: (doc: AttachedEditorialDocument) => string;
  onOpenLinkForEdit: (doc: AttachedEditorialDocument) => void;
  onRemoveAttachment: (id: string) => void;
  onRedactAttachment?: (id: string) => void;
  onClearError: () => void;
}

export function ComposerAttachmentChips({
  visibleChips,
  uploadingFiles,
  attachmentError,
  composerLocked,
  extractUrlFromDoc,
  onOpenLinkForEdit,
  onRemoveAttachment,
  onRedactAttachment,
  onClearError,
}: ComposerAttachmentChipsProps) {
  if (visibleChips.length === 0 && !uploadingFiles && !attachmentError) {
    return null;
  }

  return (
    <div
      data-testid="composer-attachments-bar"
      className="post-bar-slide px-2.5 py-1.5 bg-[#EBEBEA] dark:bg-[#27272C] space-y-1"
    >
      {visibleChips.length > 0 && (
        <div
          data-testid="composer-attachments-list"
          className="flex flex-wrap items-center gap-1"
        >
          {visibleChips.map((doc, idx) => {
            const isUrlDoc = doc.id.startsWith('url-');
            const shield = doc.shieldSummary;
            const hasSensitivePii = Boolean(
              shield &&
                !shield.redacted &&
                (shield.emailCount > 0 ||
                  shield.phoneCount > 0 ||
                  shield.idWarningCount > 0),
            );
            const hasStrippedMeta = Boolean(
              shield &&
                (shield.strippedMetadataCount > 0 ||
                  shield.pathLeaksStripped > 0 ||
                  shield.redacted),
            );
            return (
              <div
                key={doc.id}
                data-testid="composer-attachment-chip"
                onClick={isUrlDoc ? () => onOpenLinkForEdit(doc) : undefined}
                title={isUrlDoc ? `انقر لتعديل الرابط: ${extractUrlFromDoc(doc)}` : doc.name}
                style={{ animationDelay: `${Math.min(idx * 40, 160)}ms` }}
                className={`post-chip-in inline-flex flex-wrap items-center gap-1 px-2 py-0.5 bg-[#FFFFFF] dark:bg-[#18181B] text-[10.5px] text-[#18181B] dark:text-white rounded-none max-w-full transition-colors ${
                  isUrlDoc ? 'cursor-pointer hover:bg-[#EBEBEA] dark:hover:bg-[#2A2A32]' : ''
                }`}
              >
                {isUrlDoc ? (
                  <Link2 className="w-3 h-3 text-[#52525B] dark:text-[#D4D4D8] shrink-0" />
                ) : (
                  <FileText className="w-3 h-3 text-[#52525B] dark:text-[#D4D4D8] shrink-0" />
                )}
                <span
                  dir="ltr"
                  className="px-1 bg-[#EBEBEA] dark:bg-[#27272C] text-[9.5px] font-mono font-bold uppercase shrink-0"
                >
                  {isUrlDoc ? 'URL' : doc.kind}
                </span>
                <span className="font-semibold truncate max-w-[10rem]">
                  {doc.name}
                </span>
                <span className="text-[9.5px] font-mono text-[#52525B] dark:text-[#A1A1AA] whitespace-nowrap">
                  {doc.pageCount ? `${doc.pageCount} ص · ` : ''}
                  {doc.charCount.toLocaleString('en-US')} حرف
                </span>
                {(hasStrippedMeta || shield?.redacted) && (
                  <span
                    data-testid="attachment-shield-badge"
                    title={
                      shield?.warnings.join(' | ') ||
                      'حماية المصادر 5.5 مفعلة'
                    }
                    className="post-btn-pop inline-flex items-center gap-1 px-1 py-0.5 bg-[#ECFDF5] dark:bg-[#12261F] text-[9.5px] font-bold text-[#047857] dark:text-[#34D399] rounded-none"
                  >
                    <ShieldCheck className="w-2.5 h-2.5 text-[#047857] dark:text-[#34D399]" />
                    <span>
                      {shield?.redacted
                        ? 'حُجبت المعرفات (5.5)'
                        : 'جُرّد من الميتاداتا (5.5)'}
                    </span>
                  </span>
                )}
                {hasSensitivePii && onRedactAttachment && (
                  <button
                    type="button"
                    data-testid="redact-attachment-pii-btn"
                    disabled={composerLocked}
                    onClick={() => onRedactAttachment(doc.id)}
                    title={shield?.warnings.join(' | ')}
                    className="post-btn-pop post-press inline-flex items-center gap-1 h-5 px-1.5 text-[9.5px] font-bold bg-[#FFFBEB] dark:bg-[#261F12] text-[#B45309] dark:text-[#FBBF24] border border-[#FDE68A] dark:border-[#4F3E1A] hover:bg-[#B45309] hover:text-white dark:hover:bg-[#F59E0B] dark:hover:text-[#18181B] disabled:opacity-45 disabled:cursor-not-allowed rounded-none whitespace-nowrap transition-colors"
                  >
                    <ShieldCheck className="w-2.5 h-2.5" />
                    <span>حجب المعرفات (5.5)</span>
                  </button>
                )}
                <button
                  type="button"
                  disabled={composerLocked}
                  onClick={() => onRemoveAttachment(doc.id)}
                  aria-label={`إزالة المرفق ${doc.name}`}
                  className="post-press inline-flex items-center justify-center w-4 h-4 bg-transparent text-[#52525B] dark:text-[#A1A1AA] hover:bg-[#18181B] dark:hover:bg-white hover:text-white dark:hover:text-[#18181B] disabled:opacity-40 disabled:cursor-not-allowed border-0 shrink-0 transition-colors"
                >
                  <X className="w-2.5 h-2.5" />
                </button>
              </div>
            );
          })}
        </div>
      )}

      {uploadingFiles && (
        <div className="post-bar-slide flex items-center gap-1.5 text-[10.5px] font-semibold text-[#18181B] dark:text-white">
          <Loader2 className="w-3 h-3 animate-spin text-[#F40009]" />
          <span>جارٍ قراءة واستخراج نص الوثيقة المرفقة…</span>
        </div>
      )}

      {attachmentError && (
        <div
          role="alert"
          className="post-bar-slide flex items-center justify-between gap-2 px-2 py-1 bg-[#FEF2F2] dark:bg-[#261618] border border-[#FECACA] dark:border-[#522328] text-[10.5px] text-[#991B1B] dark:text-[#FCA5A5]"
        >
          <span>{attachmentError}</span>
          <button
            type="button"
            onClick={onClearError}
            aria-label="إغلاق تنبيه الملف"
            className="post-press bg-transparent text-[#991B1B] dark:text-[#FCA5A5] hover:opacity-75 border-0"
          >
            <X className="w-2.5 h-2.5" />
          </button>
        </div>
      )}
    </div>
  );
}
