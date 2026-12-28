import React from 'react';
import { Maximize2, Minimize2 } from 'lucide-react';

interface ComposerResizerProps {
  isResizing: boolean;
  isCollapsed: boolean;
  onStartResize: () => void;
  onToggleCollapse: () => void;
}

export function ComposerResizer({
  isResizing,
  isCollapsed,
  onStartResize,
  onToggleCollapse,
}: ComposerResizerProps) {
  return (
    <div
      role="separator"
      aria-orientation="horizontal"
      aria-label="تغيير ارتفاع نافذة الطلب أو طيّها لتوسيع مساحة المقال"
      data-testid="composer-resizer"
      onDoubleClick={onToggleCollapse}
      onMouseDown={(e) => {
        if ((e.target as HTMLElement).closest('button')) return;
        e.preventDefault();
        onStartResize();
      }}
      title="اسحب للأعلى أو للأسفل لتعديل مساحة قراءة المقال، أو انقر مرتين للطي"
      className={`relative h-3.5 w-full cursor-row-resize flex items-center justify-center transition-colors shrink-0 group ${
        isResizing
          ? 'bg-[#F40009]'
          : 'bg-[#EBEBEA] dark:bg-[#242429] hover:bg-[#F40009]/85'
      }`}
    >
      <span
        aria-hidden="true"
        className={`h-0.5 w-12 transition-colors ${
          isResizing
            ? 'bg-white'
            : 'bg-[#A1A1AA] dark:bg-[#52525B] group-hover:bg-white'
        }`}
      />
      <button
        type="button"
        data-testid="toggle-composer-collapse-btn"
        onClick={onToggleCollapse}
        aria-label={
          isCollapsed
            ? 'توسيع محرر الطلب'
            : 'طي محرر الطلب لرؤية المقال كاملاً'
        }
        title={
          isCollapsed
            ? 'توسيع محرر الطلب'
            : 'تصغير محرر الطلب لتوسيع رؤية المقال'
        }
        className="absolute left-0 top-0 bottom-0 px-2 inline-flex items-center gap-1 bg-[#DCDCD9] dark:bg-[#313138] hover:bg-[#F40009] text-[#18181B] dark:text-white hover:text-white border-0 text-[9.5px] font-bold rounded-none transition-colors z-10"
      >
        {isCollapsed ? (
          <>
            <Maximize2 className="w-2.5 h-2.5" />
            <span>فتح المحرر</span>
          </>
        ) : (
          <>
            <Minimize2 className="w-2.5 h-2.5" />
            <span>توسيع القراءة</span>
          </>
        )}
      </button>
    </div>
  );
}
