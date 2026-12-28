import React from 'react';
import {
  Check,
  Copy,
  Loader2,
  Lock,
  Maximize2,
  Pause,
  Square,
  Volume2,
} from 'lucide-react';
import {
  formatElapsedSeconds,
  type ActiveSessionJob,
} from '../../utils/sessionJob';
import type { DockedArticleActions } from '../ChatComposer';
import { WordDocIcon, WordDownloadIcon } from '../WordIcon';

interface ComposerCollapsedBarProps {
  isCurrentSessionBusy: boolean;
  isBlockedByOtherSession: boolean;
  activeJob: ActiveSessionJob | null;
  elapsedSeconds: number;
  copiedDocked: 'plain' | 'cms' | null;
  dockedArticleActions?: DockedArticleActions | null;
  onExpandFromCollapsed?: () => void;
  onJumpToActiveSession?: () => void;
  onStop: () => void;
  onCopyDocked: () => void;
  onCopyDockedWord: () => void;
  onDownloadDockedDocx: () => void;
}

export function ComposerCollapsedBar({
  isCurrentSessionBusy,
  isBlockedByOtherSession,
  activeJob,
  elapsedSeconds,
  copiedDocked,
  dockedArticleActions,
  onExpandFromCollapsed,
  onJumpToActiveSession,
  onStop,
  onCopyDocked,
  onCopyDockedWord,
  onDownloadDockedDocx,
}: ComposerCollapsedBarProps) {
  return (
    <div
      dir="rtl"
      data-testid="composer-collapsed-bar"
      className="post-bar-rise bg-[#FFFFFF] dark:bg-[#202024] px-3 sm:px-5 py-1 flex items-center justify-between gap-2 shrink-0"
    >
      <div className="flex items-center gap-2 min-w-0">
        <button
          type="button"
          data-testid="expand-composer-btn"
          disabled={isCurrentSessionBusy}
          onClick={onExpandFromCollapsed}
          className="post-btn-pop post-press inline-flex items-center gap-1 h-6 px-2 text-[10.5px] font-bold bg-[#F40009] hover:bg-[#D60008] disabled:bg-[#A1A1AA] dark:disabled:bg-[#313138] disabled:cursor-not-allowed text-white border-0 rounded-none whitespace-nowrap shrink-0"
        >
          {isCurrentSessionBusy ? (
            <Lock className="w-3 h-3 shrink-0" />
          ) : (
            <Maximize2 className="w-3 h-3 shrink-0" />
          )}
          <span>
            {isCurrentSessionBusy ? 'المحرر مقفل أثناء التحليل' : 'كتابة طلب جديد'}
          </span>
        </button>
        {activeJob ? (
          <span className="post-btn-pop inline-flex items-center gap-1.5 text-[10.5px] font-bold text-[#B45309] dark:text-[#FBBF24] truncate">
            <Loader2 className="w-3 h-3 animate-spin shrink-0" />
            <span className="truncate">
              {isCurrentSessionBusy
                ? `جارٍ: ${activeJob.operationLabelAr}`
                : `تعمل الآن: «${activeJob.sessionTitle}»`}
            </span>
            <span dir="ltr" className="font-mono text-[10px] tabular-nums">
              {formatElapsedSeconds(elapsedSeconds)}
            </span>
          </span>
        ) : (
          <span className="text-[10.5px] text-[#52525B] dark:text-[#A1A1AA] truncate">
            وضع القراءة الموسّع مفعّل
          </span>
        )}
      </div>

      <div className="flex items-center gap-1 shrink-0">
        {isBlockedByOtherSession && onJumpToActiveSession && (
          <button
            type="button"
            onClick={onJumpToActiveSession}
            className="post-btn-pop post-press inline-flex items-center gap-1 h-6 px-2 text-[10px] font-bold bg-[#18181B] dark:bg-white text-white dark:text-[#18181B] hover:bg-[#3F3F46] dark:hover:bg-[#E4E4E7] border-0 rounded-none whitespace-nowrap transition-colors"
          >
            <span>الانتقال للجلسة الجارية</span>
          </button>
        )}
        {activeJob && (
          <button
            type="button"
            onClick={onStop}
            className="post-btn-pop post-press inline-flex items-center gap-1 h-6 px-2 text-[10px] font-bold bg-[#F40009] hover:bg-[#D60008] text-white border-0 rounded-none whitespace-nowrap"
          >
            <Square className="w-2.5 h-2.5 fill-current" />
            <span>إيقاف</span>
          </button>
        )}
        {dockedArticleActions && (
          <>
            <div
              role="group"
              aria-label="وضع عرض المقال"
              className="post-btn-pop inline-flex items-center bg-[#EBEBEA] dark:bg-[#18181B] p-0.5 rounded-none shrink-0"
            >
              <button
                type="button"
                disabled={isCurrentSessionBusy}
                aria-pressed={
                  !dockedArticleActions.hasAudit ||
                  dockedArticleActions.isAuditHidden
                }
                onClick={() => dockedArticleActions.onSelectViewMode('clean')}
                className={`post-press h-5 px-2 text-[10px] font-bold border-0 rounded-none whitespace-nowrap disabled:opacity-45 disabled:cursor-not-allowed ${
                  !dockedArticleActions.hasAudit ||
                  dockedArticleActions.isAuditHidden
                    ? 'bg-[#18181B] dark:bg-white text-white dark:text-[#18181B]'
                    : 'bg-transparent text-[#52525B] dark:text-[#A1A1AA] hover:text-[#18181B] dark:hover:text-white'
                }`}
              >
                نشر صافي
              </button>
              <button
                type="button"
                disabled={
                  isCurrentSessionBusy ||
                  (isBlockedByOtherSession && !dockedArticleActions.hasAudit)
                }
                aria-pressed={
                  dockedArticleActions.hasAudit &&
                  !dockedArticleActions.isAuditHidden
                }
                onClick={() => dockedArticleActions.onSelectViewMode('audited')}
                className={`post-press h-5 px-2 text-[10px] font-bold border-0 rounded-none whitespace-nowrap disabled:opacity-45 disabled:cursor-not-allowed ${
                  dockedArticleActions.hasAudit &&
                  !dockedArticleActions.isAuditHidden
                    ? 'bg-[#18181B] dark:bg-white text-white dark:text-[#18181B]'
                    : 'bg-transparent text-[#52525B] dark:text-[#A1A1AA] hover:text-[#18181B] dark:hover:text-white'
                }`}
              >
                بتدقيق الوثائق
              </button>
            </div>
            <button
              type="button"
              onClick={onCopyDocked}
              style={{ animationDelay: '35ms' }}
              className="post-btn-pop post-press inline-flex items-center gap-1 h-6 px-2 text-[10.5px] font-semibold bg-[#EBEBEA] dark:bg-[#2E2E35] hover:bg-[#DCDCD9] dark:hover:bg-[#3C3C45] text-[#18181B] dark:text-white border-0 rounded-none whitespace-nowrap"
            >
              {copiedDocked === 'plain' ? (
                <>
                  <Check className="w-3 h-3 text-[#047857] dark:text-[#34D399]" />
                  <span className="text-[#047857] dark:text-[#34D399]">تم النسخ</span>
                </>
              ) : (
                <>
                  <Copy className="w-3 h-3" />
                  <span>نسخ المقال</span>
                </>
              )}
            </button>
            {dockedArticleActions.onCopyWord && (
              <button
                type="button"
                data-testid="composer-copy-word-btn"
                onClick={onCopyDockedWord}
                aria-label="نسخ المقال بتنسيق وورد"
                title="نسخ المقال منسقاً لوورد"
                style={{ animationDelay: '65ms' }}
                className="post-btn-pop post-press inline-flex items-center justify-center w-6 h-6 bg-[#EBEBEA] dark:bg-[#2E2E35] hover:bg-[#DCDCD9] dark:hover:bg-[#3C3C45] text-[#18181B] dark:text-white border-0 rounded-none shrink-0"
              >
                {copiedDocked === 'cms' ? (
                  <Check className="w-3 h-3 text-[#047857] dark:text-[#34D399]" />
                ) : (
                  <WordDocIcon className="w-3 h-3" />
                )}
              </button>
            )}
            {dockedArticleActions.onDownloadDocx && (
              <button
                type="button"
                data-testid="composer-export-docx-btn"
                onClick={onDownloadDockedDocx}
                aria-label="تحميل المقال بصيغة وورد (.docx)"
                title="تحميل ملف Word (.docx)"
                style={{ animationDelay: '95ms' }}
                className="post-btn-pop post-press inline-flex items-center justify-center w-6 h-6 bg-[#EBEBEA] dark:bg-[#2E2E35] hover:bg-[#18181B] dark:hover:bg-white text-[#18181B] dark:text-white hover:text-white dark:hover:text-[#18181B] border-0 rounded-none shrink-0 transition-colors"
              >
                <WordDownloadIcon className="w-3 h-3" />
              </button>
            )}
            {dockedArticleActions.onToggleAudioRead && (
              <button
                type="button"
                data-testid="composer-audio-read-btn"
                aria-pressed={Boolean(dockedArticleActions.isAudioActive)}
                onClick={dockedArticleActions.onToggleAudioRead}
                aria-label={
                  dockedArticleActions.isAudioPlaying
                    ? 'إيقاف القراءة الصوتية مؤقتاً'
                    : 'الاستماع للمقال محلياً'
                }
                title={
                  dockedArticleActions.isAudioPlaying
                    ? 'إيقاف القراءة الصوتية مؤقتاً'
                    : 'الاستماع للمقال صوتياً (محلي)'
                }
                style={{ animationDelay: '125ms' }}
                className={`post-btn-pop post-press inline-flex items-center justify-center w-6 h-6 border-0 rounded-none shrink-0 transition-colors ${
                  dockedArticleActions.isAudioActive
                    ? 'bg-[#F40009] text-white hover:bg-[#D60008]'
                    : 'bg-[#EBEBEA] dark:bg-[#2E2E35] hover:bg-[#18181B] dark:hover:bg-white text-[#18181B] dark:text-white hover:text-white dark:hover:text-[#18181B]'
                }`}
              >
                {dockedArticleActions.isAudioPlaying ? (
                  <Pause className="w-3 h-3 fill-current" />
                ) : (
                  <Volume2 className="w-3 h-3" />
                )}
              </button>
            )}
          </>
        )}
      </div>
    </div>
  );
}
