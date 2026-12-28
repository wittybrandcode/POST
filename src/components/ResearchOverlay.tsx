import React from 'react';
import { formatElapsedSeconds } from '../utils/sessionJob';
import { PostLogo } from './PostLogo';

interface ResearchOverlayProps {
  open: boolean;
  elapsedSeconds: number;
  sessionTitle?: string;
  onDismiss: () => void;
}

const DISMISS_GUARD_MS = 300;

export function ResearchOverlay({
  open,
  elapsedSeconds,
  sessionTitle,
  onDismiss,
}: ResearchOverlayProps) {
  const openedAtRef = React.useRef<number>(0);

  React.useEffect(() => {
    if (!open) return;
    openedAtRef.current = Date.now();
    const handleKey = (e: KeyboardEvent) => {
      if (e.repeat) return;
      if (Date.now() - openedAtRef.current < DISMISS_GUARD_MS) return;
      if (e.key === 'Escape') {
        e.preventDefault();
        onDismiss();
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [open, onDismiss]);

  if (!open) return null;

  const handleOverlayClick = () => {
    if (Date.now() - openedAtRef.current < DISMISS_GUARD_MS) return;
    onDismiss();
  };

  return (
    <button
      type="button"
      data-testid="research-red-overlay"
      aria-label="جارٍ البحث وإعداد المقال — انقر في أي مكان للدخول إلى الواجهة ومتابعة المراقبة دون إيقاف البحث"
      onClick={handleOverlayClick}
      className="post-surface-theme fixed inset-0 z-[70] w-full h-full bg-white dark:bg-[#18181B] text-[#18181B] dark:text-white border-0 rounded-none flex flex-col items-center justify-center px-6 cursor-pointer post-overlay-in focus:outline-none focus-visible:outline-2 focus-visible:outline-[#F40009] focus-visible:outline-offset-[-8px] select-none"
    >
      {/* Top editorial scanline rail */}
      <span
        aria-hidden="true"
        data-testid="research-scanline-rail"
        className="post-scan-track pointer-events-none fixed top-0 left-0 right-0 h-[2.5px] bg-[#E4E4E2]/70 dark:bg-[#2E2E36]/80"
      >
        <span className="post-scanline" />
      </span>

      <div className="flex flex-col items-center text-center max-w-xl">
        <PostLogo
          size="lg"
          testId="research-blinking-square"
          className="post-square-blink mb-5"
        />

        <span
          aria-hidden="true"
          className="post-scan-track w-44 h-[2px] bg-[#E4E4E2] dark:bg-[#2E2E36] mb-6"
        >
          <span className="post-scanline" />
        </span>

        <p
          role="status"
          aria-live="polite"
          className="post-ink-in text-base sm:text-lg font-bold text-[#18181B] dark:text-white leading-snug mb-1.5"
        >
          جارٍ البحث وإعداد المقال…
        </p>

        <div className="post-ink-in post-stagger-2 flex items-center justify-center gap-2 text-xs text-[#52525B] dark:text-[#A1A1AA] tabular-nums mb-6">
          {sessionTitle && (
            <>
              <span className="max-w-[260px] truncate">{sessionTitle}</span>
              <span aria-hidden="true">·</span>
            </>
          )}
          <span dir="ltr" className="font-mono font-semibold">
            {formatElapsedSeconds(elapsedSeconds)}
          </span>
        </div>

        <span className="post-ink-in post-stagger-4 text-xs sm:text-[13px] font-medium text-[#52525B] dark:text-[#A1A1AA] leading-relaxed border-t border-[#E4E4E2] dark:border-[#2E2E36] pt-4 text-balance">
          انقر في أي مكان للدخول إلى الواجهة ومتابعة المراقبة — سيستمر البحث ويصلك تنبيه فور الاكتمال
        </span>
      </div>
    </button>
  );
}
