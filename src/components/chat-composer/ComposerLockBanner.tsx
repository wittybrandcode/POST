import React from 'react';
import { Loader2, Lock, Square } from 'lucide-react';
import {
  formatElapsedSeconds,
  type ActiveSessionJob,
} from '../../utils/sessionJob';

interface ComposerLockBannerProps {
  activeJob: ActiveSessionJob;
  isCurrentSessionBusy: boolean;
  isBlockedByOtherSession: boolean;
  elapsedSeconds: number;
  onStop: () => void;
  onJumpToActiveSession?: () => void;
}

export function ComposerLockBanner({
  activeJob,
  isCurrentSessionBusy,
  isBlockedByOtherSession,
  elapsedSeconds,
  onStop,
  onJumpToActiveSession,
}: ComposerLockBannerProps) {
  return (
    <div
      data-testid={
        isCurrentSessionBusy
          ? 'composer-session-lock-banner'
          : 'composer-global-lock-banner'
      }
      role="status"
      className="post-bar-slide px-2.5 py-1.5 bg-[#FFFBEB] dark:bg-[#261F12] border-b border-[#FDE68A] dark:border-[#4F3E1A] text-[#78350F] dark:text-[#FDE68A] flex flex-wrap items-center justify-between gap-2 text-[10.5px]"
    >
      <div className="flex items-center gap-1.5 min-w-0 font-bold">
        <Lock className="w-3 h-3 text-[#B45309] dark:text-[#FBBF24] shrink-0" />
        <Loader2 className="w-3 h-3 animate-spin text-[#B45309] dark:text-[#FBBF24] shrink-0" />
        <span className="truncate">
          {isCurrentSessionBusy
            ? `هذه الجلسة قيد التحليل (${activeJob.operationLabelAr}) — الإدخال والتعديل معلّقان مؤقتاً`
            : `جلسة «${activeJob.sessionTitle}» قيد التحليل — لا يمكن دفع أكثر من جلسة في وقت واحد`}
        </span>
      </div>

      <div className="flex items-center gap-1 shrink-0">
        <span
          dir="ltr"
          className="px-1.5 py-0.5 bg-[#FFFFFF] dark:bg-[#18181B] text-[#18181B] dark:text-white text-[9.5px] font-mono font-bold tabular-nums"
        >
          {formatElapsedSeconds(elapsedSeconds)}
        </span>
        {isBlockedByOtherSession && onJumpToActiveSession && (
          <button
            type="button"
            data-testid="composer-jump-active-session-btn"
            onClick={onJumpToActiveSession}
            className="post-btn-pop post-press inline-flex items-center gap-1 h-5 px-2 text-[10px] font-bold bg-[#18181B] dark:bg-white text-white dark:text-[#18181B] hover:bg-[#3F3F46] dark:hover:bg-[#E4E4E7] border-0 rounded-none whitespace-nowrap transition-colors"
          >
            <span>العودة للجلسة الجارية</span>
          </button>
        )}
        <button
          type="button"
          data-testid="composer-lock-stop-btn"
          onClick={onStop}
          className="post-btn-pop post-press inline-flex items-center gap-1 h-5 px-2 text-[10px] font-bold bg-[#F40009] hover:bg-[#D60008] text-white border-0 rounded-none whitespace-nowrap"
        >
          <Square className="w-2.5 h-2.5 fill-current" />
          <span>إيقاف</span>
        </button>
      </div>
    </div>
  );
}
