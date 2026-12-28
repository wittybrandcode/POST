import React from 'react';
import { BookOpen, Download, Edit3, FileCode2, Library, X } from 'lucide-react';
import { useWorkspaceUI } from '../context/WorkspaceUIContext';
import type { EditorialRuleFile } from '../types/editorial';
import { downloadSingleRuleFile } from '../utils/constitutionDownload';
import { MarkdownRenderer } from './MarkdownRenderer';

interface RuleDocumentModalProps {
  rule: EditorialRuleFile | null;
  requestedRef: string | null;
  onClose: () => void;
  onOpenDocLink: (docRef: string) => void;
  onEditInDrawer: (ruleId: string) => void;
}

export function RuleDocumentModal({
  rule,
  requestedRef,
  onClose,
  onOpenDocLink,
  onEditInDrawer,
}: RuleDocumentModalProps) {
  const { openConstitutionReader } = useWorkspaceUI();
  React.useEffect(() => {
    if (!rule && !requestedRef) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose, requestedRef, rule]);

  if (!rule && !requestedRef) {
    return null;
  }

  const isJson = rule?.filename.toLowerCase().endsWith('.json') ?? false;

  return (
    <div
      className="post-backdrop-in fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-[#18181B]/65 dark:bg-black/80"
      role="dialog"
      aria-modal="true"
      aria-labelledby="rule-document-modal-title"
      onClick={onClose}
    >
      <div
        className="post-modal-in w-full max-w-3xl max-h-[88vh] bg-[#F6F6F5] dark:bg-[#18181B] shadow-2xl flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-4 py-2.5 bg-white dark:bg-[#202024] border-b border-[#E4E4E2] dark:border-[#2C2C33] flex items-start justify-between gap-3 shrink-0">
          <div className="min-w-0 space-y-0.5">
            <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-[#52525B] dark:text-[#A1A1AA]">
              <BookOpen className="w-3 h-3 text-[#52525B] dark:text-[#A1A1AA] shrink-0" />
              <span className="font-bold text-[#18181B] dark:text-white">
                {rule ? rule.layerLabel : 'مرجع من الدستور التحريري'}
              </span>
              {rule && (
                <>
                  <span aria-hidden="true">·</span>
                  <span
                    className={
                      rule.enabled
                        ? 'text-[#047857] dark:text-[#34D399] font-bold'
                        : 'text-[#71717A] dark:text-[#A1A1AA] font-bold'
                    }
                  >
                    {rule.enabled ? 'وثيقة مفعّلة' : 'وثيقة معطّلة'}
                  </span>
                </>
              )}
            </div>

            <h2
              id="rule-document-modal-title"
              className="font-sans text-base sm:text-lg font-extrabold text-[#18181B] dark:text-white leading-snug"
            >
              {rule ? rule.title : `تعذر العثور على الوثيقة (${requestedRef})`}
            </h2>

            {rule && (
              <div className="inline-flex items-center gap-1 text-[10.5px] font-mono text-[#71717A] dark:text-[#A1A1AA]">
                <FileCode2 className="w-2.5 h-2.5 shrink-0" />
                <span dir="ltr" className="break-all">
                  {rule.relativePath}
                </span>
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق نافذة الوثيقة"
            className="post-press border-0 inline-flex items-center justify-center w-7 h-7 text-[#18181B] dark:text-white hover:text-white dark:hover:text-[#18181B] bg-[#EBEBEA] dark:bg-[#313138] hover:bg-[#18181B] dark:hover:bg-white shrink-0"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-4 sm:px-5 py-3.5 bg-[#F6F6F5] dark:bg-[#18181B]">
          {rule ? (
            isJson ? (
              <pre
                dir="ltr"
                className="p-3.5 bg-white dark:bg-[#202024] overflow-x-auto text-xs font-mono text-[#18181B] dark:text-white leading-relaxed"
              >
                <code>{rule.content}</code>
              </pre>
            ) : (
              <div className="bg-white dark:bg-[#202024] p-4 sm:p-5">
                <MarkdownRenderer
                  content={rule.content}
                  onOpenDocLink={onOpenDocLink}
                />
              </div>
            )
          ) : (
            <div className="bg-white dark:bg-[#202024] p-4 text-xs text-[#52525B] dark:text-[#D4D4D8] leading-relaxed">
              لم تتطابق الإشارة المرجعية (<span dir="ltr" className="font-mono">{requestedRef}</span>) مع أي وثيقة في مستودع الدستور التحريري الحالي. يمكنك تصفح جميع الوثائق من سجل الدستور.
            </div>
          )}
        </div>

        <div className="px-4 py-2.5 bg-white dark:bg-[#202024] border-t border-[#E4E4E2] dark:border-[#2C2C33] flex flex-wrap items-center justify-between gap-2 shrink-0">
          <div className="flex flex-wrap items-center gap-1.5">
            {rule && (
              <>
                <button
                  type="button"
                  onClick={() => downloadSingleRuleFile(rule)}
                  className="post-press border-0 inline-flex items-center gap-1 h-7 px-3 text-[11px] font-bold text-white bg-[#F40009] hover:bg-[#D60008] transition-colors cursor-pointer"
                >
                  <Download className="w-3 h-3" />
                  <span>تحميل الوثيقة</span>
                </button>
                <button
                  type="button"
                  onClick={() => openConstitutionReader(rule.id)}
                  className="border-0 inline-flex items-center gap-1 h-7 px-3 text-[11px] font-semibold text-[#18181B] dark:text-white bg-[#EBEBEA] dark:bg-[#313138] hover:bg-[#DCDCD9] dark:hover:bg-[#3D3D46] transition-colors cursor-pointer"
                >
                  <Library className="w-3 h-3" />
                  <span>فتح في الموسوعة</span>
                </button>
                <button
                  type="button"
                  onClick={() => onEditInDrawer(rule.id)}
                  className="border-0 inline-flex items-center gap-1 h-7 px-3 text-[11px] font-semibold text-[#18181B] dark:text-white bg-[#EBEBEA] dark:bg-[#313138] hover:bg-[#DCDCD9] dark:hover:bg-[#3D3D46] transition-colors cursor-pointer"
                >
                  <Edit3 className="w-3 h-3" />
                  <span>تحرير أو تبديل الحالة في الدستور</span>
                </button>
              </>
            )}
          </div>

          <button
            type="button"
            onClick={onClose}
            className="post-press border-0 h-7 px-4 text-[11px] font-bold text-white dark:text-[#18181B] bg-[#18181B] dark:bg-white hover:bg-[#313138] dark:hover:bg-[#E4E4E2]"
          >
            إغلاق
          </button>
        </div>
      </div>
    </div>
  );
}
