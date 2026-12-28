import { BarChart3, BookOpen, Check, Scale, X } from 'lucide-react';
import type { PartialRewriteAction } from '../../types/editorial';
import { extractCleanDocCode } from './inlineFormatters';
import type {
  ActiveLintPopoverItem,
  PartialRewriteSegmentTarget,
} from './types';

interface InlineLintPopoverProps {
  item: ActiveLintPopoverItem;
  target: PartialRewriteSegmentTarget;
  interactionLocked: boolean;
  isRewriteLocked: boolean;
  onClose: () => void;
  onInstantFixLint?: (
    matchedText: string,
    replacement: string,
    findingId: string,
  ) => void;
  onPartialRewrite?: (
    segment: PartialRewriteSegmentTarget,
    action: PartialRewriteAction,
    guidanceContext?: string,
  ) => void;
  onOpenDocLink?: (docRef: string) => void;
}

export function InlineLintPopover({
  item,
  target,
  interactionLocked,
  isRewriteLocked,
  onClose,
  onInstantFixLint,
  onPartialRewrite,
  onOpenDocLink,
}: InlineLintPopoverProps) {
  return (
    <div
      data-testid="inline-lint-popover"
      role="region"
      aria-label="تفاصيل التدقيق الدستوري للفقرة"
      className="mt-1.5 p-2.5 bg-[#FFFFFF] dark:bg-[#18181B] text-[11px] space-y-1.5 rounded-none"
    >
      <div className="flex flex-wrap items-center justify-between gap-1.5">
        <div className="flex flex-wrap items-center gap-1.5 font-bold">
          <span
            dir="ltr"
            className={`px-1.5 py-0.5 text-[9.5px] font-mono ${
              item.severity === 'error'
                ? 'bg-[#F40009] text-white'
                : 'bg-[#18181B] dark:bg-white text-white dark:text-[#18181B]'
            }`}
          >
            {item.id} · {item.ref}
          </span>
          <span className="text-[#18181B] dark:text-white">«{item.label}»</span>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="إغلاق بطاقة التدقيق الدستوري"
          className="inline-flex items-center justify-center w-5 h-5 text-[#52525B] dark:text-[#A1A1AA] hover:text-white bg-[#EBEBEA] dark:bg-[#313138] hover:bg-[#F40009] border-0 rounded-none"
        >
          <X className="w-2.5 h-2.5" />
        </button>
      </div>

      <p className="text-[11px] text-[#27272A] dark:text-[#E4E4E7] leading-relaxed">
        {item.message}
      </p>
      {item.replacement && (
        <p className="text-[10.5px] text-[#52525B] dark:text-[#A1A1AA]">
          <span className="font-bold text-[#18181B] dark:text-white">
            البديل/التصويب المعتمد:{' '}
          </span>
          {item.replacement}
        </p>
      )}
      {item.guidance && (
        <p className="text-[10px] text-[#52525B] dark:text-[#A1A1AA]">
          {item.guidance}
        </p>
      )}

      <div className="flex flex-wrap items-center gap-1 pt-0.5">
        {onInstantFixLint &&
          item.replacement &&
          item.id !== 'FRESH-001' &&
          item.id !== 'LEX-043' &&
          !item.replacement.includes('أزل') && (
            <button
              type="button"
              data-testid="inline-lint-instant-fix-btn"
              disabled={interactionLocked}
              onClick={() => {
                onInstantFixLint(item.label, item.replacement!, item.id);
                onClose();
              }}
              className="inline-flex items-center gap-1 h-6 px-2 text-[10.5px] font-bold bg-[#18181B] dark:bg-white text-white dark:text-[#18181B] hover:bg-[#F40009] hover:text-white dark:hover:bg-[#F40009] dark:hover:text-white disabled:opacity-45 disabled:cursor-not-allowed border-0 rounded-none transition-colors"
            >
              <Check className="w-2.5 h-2.5" />
              <span>تطبيق البديل مباشرة</span>
            </button>
          )}

        {onPartialRewrite && (
          <button
            type="button"
            data-testid="inline-lint-rewrite-btn"
            disabled={isRewriteLocked}
            onClick={() => {
              const action: PartialRewriteAction =
                item.id === 'FRESH-001' ? 'deepen_numbers' : 'apply_guidance';
              onPartialRewrite(
                target,
                action,
                `[${item.ref}] ${item.message}${
                  item.replacement ? ` | البديل: ${item.replacement}` : ''
                }`,
              );
              onClose();
            }}
            className="inline-flex items-center gap-1 h-6 px-2 text-[10.5px] font-bold bg-[#F40009] hover:bg-[#D60008] text-white border-0 rounded-none transition-colors disabled:opacity-50"
          >
            {item.id === 'FRESH-001' ? (
              <>
                <BarChart3 className="w-2.5 h-2.5" />
                <span>إسناد الفقرة بالأرقام والمصدر</span>
              </>
            ) : (
              <>
                <Scale className="w-2.5 h-2.5" />
                <span>إعادة صياغة الفقرة بالبديل</span>
              </>
            )}
          </button>
        )}

        {onOpenDocLink && (
          <button
            type="button"
            onClick={() =>
              onOpenDocLink(`editorial-doc://${extractCleanDocCode(item.ref)}`)
            }
            className="inline-flex items-center gap-1 h-6 px-2 text-[10.5px] font-semibold bg-[#EBEBEA] dark:bg-[#313138] hover:bg-[#18181B] hover:text-white text-[#18181B] dark:text-white border-0 rounded-none transition-colors"
          >
            <BookOpen className="w-2.5 h-2.5" />
            <span>فتح {extractCleanDocCode(item.ref)} في الدستور</span>
          </button>
        )}
      </div>
    </div>
  );
}
