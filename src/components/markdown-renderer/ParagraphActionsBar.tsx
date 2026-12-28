import { BarChart3, Loader2, Scale, Sparkles, X } from 'lucide-react';
import type { PartialRewriteAction } from '../../types/editorial';
import type { PartialRewriteSegmentTarget } from './types';

interface ParagraphActionsBarProps {
  target: PartialRewriteSegmentTarget;
  isRewritingThis: boolean;
  isRewriteLocked: boolean;
  onPartialRewrite: (
    segment: PartialRewriteSegmentTarget,
    action: PartialRewriteAction,
    guidanceContext?: string,
  ) => void;
  onClose: () => void;
}

export function ParagraphActionsBar({
  target,
  isRewritingThis,
  isRewriteLocked,
  onPartialRewrite,
  onClose,
}: ParagraphActionsBarProps) {
  return (
    <div
      data-testid="paragraph-actions-bar"
      className="mt-1.5 pt-1.5 flex flex-wrap items-center justify-between gap-1"
    >
      {isRewritingThis ? (
        <div className="flex items-center gap-1.5 text-[10.5px] font-bold text-[#F40009]">
          <Loader2 className="w-3 h-3 animate-spin" />
          <span>جارٍ إعادة صياغة هذه الفقرة وفق الدستور التحريري…</span>
        </div>
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-1">
            <button
              type="button"
              data-testid="paragraph-action-deepen"
              disabled={isRewriteLocked}
              onClick={() => onPartialRewrite(target, 'deepen_numbers')}
              className="inline-flex items-center gap-1 h-6 px-2 text-[10.5px] font-bold text-[#18181B] dark:text-white bg-[#FFFFFF] dark:bg-[#313138] hover:bg-[#F40009] hover:text-white border-0 rounded-none transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
            >
              <BarChart3 className="w-2.5 h-2.5" />
              <span>تعميق بالأرقام</span>
            </button>
            <button
              type="button"
              data-testid="paragraph-action-simplify"
              disabled={isRewriteLocked}
              onClick={() => onPartialRewrite(target, 'simplify')}
              className="inline-flex items-center gap-1 h-6 px-2 text-[10.5px] font-bold text-[#18181B] dark:text-white bg-[#FFFFFF] dark:bg-[#313138] hover:bg-[#F40009] hover:text-white border-0 rounded-none transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
            >
              <Sparkles className="w-2.5 h-2.5" />
              <span>تبسيط الصياغة</span>
            </button>
            <button
              type="button"
              data-testid="paragraph-action-diplomatic"
              disabled={isRewriteLocked}
              onClick={() => onPartialRewrite(target, 'diplomatic')}
              className="inline-flex items-center gap-1 h-6 px-2 text-[10.5px] font-bold text-white bg-[#F40009] hover:bg-[#D60008] border-0 rounded-none transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
            >
              <Scale className="w-2.5 h-2.5" />
              <span>البديل الدبلوماسي</span>
            </button>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق أدوات تعديل الفقرة"
            className="inline-flex items-center justify-center w-5 h-5 text-[#52525B] dark:text-[#A1A1AA] hover:text-white bg-[#FFFFFF] dark:bg-[#313138] hover:bg-[#F40009] border-0 rounded-none"
          >
            <X className="w-2.5 h-2.5" />
          </button>
        </>
      )}
    </div>
  );
}
