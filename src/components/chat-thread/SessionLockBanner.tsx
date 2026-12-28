import { Loader2, Lock, Square } from 'lucide-react';
import {
  formatElapsedSeconds,
  type ActiveSessionJob,
} from '../../utils/sessionJob';

interface SessionLockBannerProps {
  activeJob: ActiveSessionJob;
  elapsedSeconds: number;
  onStopActiveJob?: () => void;
}

export function SessionLockBanner({
  activeJob,
  elapsedSeconds,
  onStopActiveJob,
}: SessionLockBannerProps) {
  return (
    <div
      data-testid="session-processing-lock-banner"
      role="status"
      aria-live="polite"
      className="max-w-[960px] mx-auto mb-3 px-3 py-2 bg-[#18181B] dark:bg-white text-white dark:text-[#18181B] flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1.5 sm:gap-2 rounded-none sticky top-0 z-20"
    >
      <div className="flex items-start sm:items-center gap-2 min-w-0 flex-1 text-[11px]">
        <Loader2 className="w-3.5 h-3.5 animate-spin text-[#F40009] shrink-0 mt-0.5 sm:mt-0" />
        <Lock className="w-3 h-3 text-[#F40009] shrink-0 mt-0.5 sm:mt-0" />
        <div className="min-w-0 leading-snug">
          <span className="font-extrabold">
            العملية الجارية: {activeJob.operationLabelAr}
          </span>
          <span aria-hidden="true" className="mx-1.5 opacity-60">
            ·
          </span>
          <span className="opacity-90">
            التفاعل والتعديل معلّقان في هذه الجلسة لحين ظهور النتيجة — يمكنك تصفح باقي الجلسات بحرية
          </span>
        </div>
      </div>

      <div className="flex items-center justify-end gap-1.5 shrink-0">
        <span
          dir="ltr"
          data-testid="session-processing-elapsed"
          className="px-1.5 py-0.5 bg-white/15 dark:bg-[#18181B]/10 font-mono text-[10px] font-bold tabular-nums"
        >
          {formatElapsedSeconds(elapsedSeconds)}
        </span>
        {onStopActiveJob && (
          <button
            type="button"
            data-testid="lock-banner-stop-btn"
            onClick={onStopActiveJob}
            className="inline-flex items-center gap-1 h-6 px-2 text-[10.5px] font-bold bg-[#F40009] hover:bg-[#D60008] text-white border-0 rounded-none transition-colors whitespace-nowrap"
          >
            <Square className="w-2.5 h-2.5 fill-current" />
            <span>إيقاف العملية</span>
          </button>
        )}
      </div>
    </div>
  );
}
