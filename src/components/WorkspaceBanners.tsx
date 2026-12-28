import React from 'react';
import { Check, ChevronDown, ChevronUp, Loader2, Search, ShieldAlert, Square, X } from 'lucide-react';
import { setInMemoryAccessKey } from '../utils/accessGate';
import {
  formatElapsedSeconds,
  type ActiveSessionJob,
  type SessionCompletionAlert,
} from '../utils/sessionJob';

interface WorkspaceBannersProps {
  isBlockedByOtherSession: boolean;
  activeJob: ActiveSessionJob | null;
  elapsedSeconds: number;
  onJumpToActiveSession: (sessionId: string) => void;
  onStopActiveJob: () => void;
  completionAlerts: SessionCompletionAlert[];
  activeSessionId: string | null;
  onOpenCompletionAlert: (alert: SessionCompletionAlert) => void;
  onDismissCompletionAlert: (alertId: string) => void;
  storageQuotaWarning: string | null;
  onDismissStorageWarning: () => void;
  accessGatePromptOpen: boolean;
  accessKeyActive: boolean;
  accessKeyDraft: string;
  onAccessKeyDraftChange: (value: string) => void;
  onAccessKeyActivated: () => void;
  onCloseAccessGate: () => void;
  articleSearchOpen: boolean;
  hasSessionMessages: boolean;
  articleSearchInputRef: React.RefObject<HTMLInputElement | null>;
  articleSearchQuery: string;
  activeMatchIndex: number;
  totalArticleMatches: number;
  onArticleSearchQueryChange: (query: string) => void;
  onStepMatch: (delta: number) => void;
  onCloseArticleSearch: () => void;
}

export function WorkspaceBanners({
  isBlockedByOtherSession,
  activeJob,
  elapsedSeconds,
  onJumpToActiveSession,
  onStopActiveJob,
  completionAlerts,
  activeSessionId,
  onOpenCompletionAlert,
  onDismissCompletionAlert,
  storageQuotaWarning,
  onDismissStorageWarning,
  accessGatePromptOpen,
  accessKeyActive,
  accessKeyDraft,
  onAccessKeyDraftChange,
  onAccessKeyActivated,
  onCloseAccessGate,
  articleSearchOpen,
  hasSessionMessages,
  articleSearchInputRef,
  articleSearchQuery,
  activeMatchIndex,
  totalArticleMatches,
  onArticleSearchQueryChange,
  onStepMatch,
  onCloseArticleSearch,
}: WorkspaceBannersProps) {
  return (
    <>
      {isBlockedByOtherSession && activeJob && (
        <div
          data-testid="global-active-job-bar"
          role="status"
          aria-live="polite"
          className="post-bar-slide px-3 sm:px-5 py-1.5 bg-[#18181B] dark:bg-white text-white dark:text-[#18181B] flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1.5 sm:gap-2 text-[11px] shrink-0"
        >
          <div className="flex items-start sm:items-center gap-2 min-w-0 flex-1">
            <Loader2 className="w-3.5 h-3.5 animate-spin text-[#F40009] shrink-0 mt-0.5 sm:mt-0" />
            <span className="font-bold leading-snug">
              تتم معالجة جلسة «{activeJob.sessionTitle}» ({activeJob.operationLabelAr}) — يمكنك التجول في باقي الجلسات ولا يمكن دفع جلسة أخرى في وقت واحد
            </span>
          </div>
          <div className="flex items-center justify-end gap-1.5 shrink-0">
            <span
              dir="ltr"
              className="px-1.5 py-0.5 bg-white/15 dark:bg-[#18181B]/10 font-mono text-[10px] font-bold tabular-nums"
            >
              {formatElapsedSeconds(elapsedSeconds)}
            </span>
            <button
              type="button"
              data-testid="global-job-jump-btn"
              onClick={() => onJumpToActiveSession(activeJob.sessionId)}
              className="post-press inline-flex items-center gap-1 h-6 px-2 text-[10.5px] font-bold bg-[#FFFFFF] dark:bg-[#18181B] text-[#18181B] dark:text-white hover:bg-[#E4E4E2] dark:hover:bg-[#313138] border-0 rounded-none whitespace-nowrap"
            >
              <span>الانتقال للجلسة الجارية</span>
            </button>
            <button
              type="button"
              data-testid="global-job-stop-btn"
              onClick={onStopActiveJob}
              className="post-press inline-flex items-center gap-1 h-6 px-2 text-[10.5px] font-bold bg-[#F40009] hover:bg-[#D60008] text-white border-0 rounded-none whitespace-nowrap"
            >
              <Square className="w-2.5 h-2.5 fill-current" />
              <span>إيقاف العملية</span>
            </button>
          </div>
        </div>
      )}

      {completionAlerts.length > 0 && (
        <div
          data-testid="session-completion-alerts-container"
          className="post-bar-slide px-3 sm:px-5 py-1.5 bg-[#EBEBEA] dark:bg-[#1B1B1E] space-y-1 shrink-0"
        >
          {completionAlerts.slice(0, 2).map((alert) => {
            const isViewingCompletedSession = activeSessionId === alert.sessionId;
            return (
              <div
                key={alert.id}
                data-testid="session-completion-alert"
                role="status"
                aria-live="polite"
                className={`post-reveal-up px-3 py-1.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1.5 sm:gap-2 text-[11px] rounded-none border ${
                  alert.status === 'completed'
                    ? 'bg-[#FFFFFF] dark:bg-[#202024] border-[#A7F3D0] dark:border-[#1F4D3C] text-[#18181B] dark:text-white'
                    : 'bg-[#FEF2F2] dark:bg-[#261618] border-[#FECACA] dark:border-[#522328] text-[#991B1B] dark:text-[#FCA5A5]'
                }`}
              >
                <div className="flex items-start sm:items-center gap-2 min-w-0 flex-1">
                  {alert.status === 'completed' ? (
                    <Check className="w-3.5 h-3.5 text-[#047857] dark:text-[#34D399] shrink-0 mt-0.5 sm:mt-0" />
                  ) : (
                    <ShieldAlert className="w-3.5 h-3.5 text-[#B91C1C] dark:text-[#FCA5A5] shrink-0 mt-0.5 sm:mt-0" />
                  )}
                  <div className="min-w-0 leading-snug">
                    <span className="font-extrabold">
                      {alert.status === 'completed'
                        ? 'تنبيه اكتمال البحث:'
                        : 'تنبيه تعذّر البحث:'}
                    </span>{' '}
                    <span className="font-semibold">{alert.message}</span>
                    <span className="mx-1.5 text-[#71717A] dark:text-[#A1A1AA]">
                      ·
                    </span>
                    <span className="text-[10px] opacity-80">
                      {alert.operationLabelAr}
                    </span>
                  </div>
                </div>

                <div className="flex items-center justify-end gap-1 shrink-0">
                  <button
                    type="button"
                    data-testid="completion-alert-open-btn"
                    onClick={() => onOpenCompletionAlert(alert)}
                    className={`post-press inline-flex items-center gap-1 h-6 px-2.5 text-[10.5px] font-bold border-0 rounded-none whitespace-nowrap ${
                      alert.status === 'completed'
                        ? 'bg-[#18181B] hover:bg-[#313138] dark:bg-white dark:hover:bg-[#E4E4E2] text-white dark:text-[#18181B]'
                        : 'bg-[#991B1B] hover:bg-[#7F1D1D] text-white'
                    }`}
                  >
                    <span>
                      {isViewingCompletedSession
                        ? 'عرض النتيجة'
                        : 'الانتقال وعرض النتيجة'}
                    </span>
                  </button>
                  <button
                    type="button"
                    data-testid="completion-alert-dismiss-btn"
                    onClick={() => onDismissCompletionAlert(alert.id)}
                    aria-label="إغلاق التنبيه"
                    className="post-press inline-flex items-center justify-center w-6 h-6 bg-[#EBEBEA] dark:bg-[#2E2E35] hover:bg-[#DCDCD9] dark:hover:bg-[#3C3C45] text-[#52525B] dark:text-[#D4D4D8] border-0 rounded-none"
                  >
                    <X className="w-3 h-3" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {storageQuotaWarning && (
        <div
          data-testid="storage-quota-warning"
          role="alert"
          className="post-bar-slide px-3 sm:px-5 py-1.5 bg-[#FEF2F2] dark:bg-[#261618] border-b border-[#FECACA] dark:border-[#522328] text-[#991B1B] dark:text-[#FCA5A5] flex items-center justify-between gap-2 text-[11px] shrink-0"
        >
          <div className="flex items-center gap-1.5 min-w-0">
            <ShieldAlert className="w-3.5 h-3.5 shrink-0" />
            <span className="font-bold truncate">{storageQuotaWarning}</span>
          </div>
          <button
            type="button"
            data-testid="dismiss-storage-warning-btn"
            onClick={onDismissStorageWarning}
            aria-label="إغلاق تحذير التخزين"
            className="post-press w-5 h-5 flex items-center justify-center bg-[#FFFFFF] dark:bg-[#202024] text-[#991B1B] dark:text-[#FCA5A5] hover:bg-[#991B1B] hover:text-white border-0 rounded-none shrink-0"
          >
            <X className="w-3 h-3" />
          </button>
        </div>
      )}

      {accessGatePromptOpen && !accessKeyActive && (
        <form
          data-testid="access-gate-bar"
          onSubmit={(e) => {
            e.preventDefault();
            const trimmed = accessKeyDraft.trim();
            if (!trimmed) return;
            setInMemoryAccessKey(trimmed);
            onAccessKeyActivated();
          }}
          className="post-bar-slide px-3 sm:px-5 py-1.5 bg-[#EBEBEA] dark:bg-[#27272C] text-[#18181B] dark:text-white flex flex-wrap items-center justify-between gap-2 text-[11px] shrink-0"
        >
          <div className="flex items-center gap-2 min-w-0 flex-1">
            <span className="font-bold whitespace-nowrap">
              بوابة الوصول النشطة — أدخل مفتاح الجلسة:
            </span>
            <input
              type="password"
              data-testid="access-gate-input"
              value={accessKeyDraft}
              onChange={(e) => onAccessKeyDraftChange(e.target.value)}
              placeholder="مفتاح الوصول…"
              className="h-6 px-2 min-w-[160px] max-w-[240px] flex-1 bg-[#FFFFFF] dark:bg-[#18181B] text-[#18181B] dark:text-white text-[11px] border-0 rounded-none outline-none"
            />
          </div>
          <div className="flex items-center gap-1 shrink-0">
            <button
              type="submit"
              data-testid="access-gate-submit-btn"
              className="post-press h-6 px-2.5 text-[10.5px] font-bold bg-[#18181B] hover:bg-[#313138] dark:bg-white dark:hover:bg-[#E4E4E2] text-white dark:text-[#18181B] border-0 rounded-none"
            >
              تفعيل في الذاكرة
            </button>
            <button
              type="button"
              onClick={onCloseAccessGate}
              aria-label="إغلاق شريط مفتاح الوصول"
              className="post-press w-6 h-6 flex items-center justify-center bg-[#FFFFFF] dark:bg-[#18181B] text-[#52525B] dark:text-[#A1A1AA] hover:text-[#18181B] dark:hover:text-white border-0 rounded-none"
            >
              <X className="w-3 h-3" />
            </button>
          </div>
        </form>
      )}

      {articleSearchOpen && hasSessionMessages && (
        <div
          role="search"
          aria-label="محرك البحث داخل المقال"
          data-testid="article-search-bar"
          className="post-bar-slide bg-[#EBEBEA] dark:bg-[#202024] px-3 sm:px-5 py-1.5 flex flex-wrap items-center justify-between gap-2 shrink-0"
        >
          <div className="flex items-center gap-1.5 flex-1 min-w-[200px] max-w-lg bg-[#FFFFFF] dark:bg-[#18181B] rounded-none px-2.5 h-7">
            <Search
              aria-hidden="true"
              className="w-3 h-3 text-[#71717A] dark:text-[#A1A1AA] shrink-0"
            />
            <input
              ref={articleSearchInputRef}
              type="text"
              value={articleSearchQuery}
              onChange={(e) => onArticleSearchQueryChange(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  onStepMatch(e.shiftKey ? -1 : 1);
                } else if (e.key === 'Escape') {
                  e.preventDefault();
                  onCloseArticleSearch();
                }
              }}
              aria-label="ابحث داخل المقال الحالي"
              data-testid="article-search-input"
              placeholder="ابحث عن كلمة أو عبارة داخل المقال…"
              className="w-full text-[11.5px] bg-transparent text-[#18181B] dark:text-white placeholder-[#71717A] dark:placeholder-[#71717A] focus:outline-none rounded-none"
            />
            {articleSearchQuery && (
              <button
                type="button"
                onClick={() => {
                  onArticleSearchQueryChange('');
                  articleSearchInputRef.current?.focus();
                }}
                aria-label="مسح عبارة البحث"
                className="inline-flex items-center justify-center w-5 h-5 bg-transparent hover:bg-[#E4E4E2] dark:hover:bg-[#2E2E35] text-[#52525B] dark:text-[#A1A1AA] hover:text-[#18181B] dark:hover:text-white border-0 rounded-none"
              >
                <X className="w-3 h-3" />
              </button>
            )}
          </div>

          <div className="flex items-center gap-1 shrink-0">
            <span
              data-testid="article-search-counter"
              dir={articleSearchQuery.trim() ? 'ltr' : 'rtl'}
              className="px-1.5 text-[11px] font-bold font-mono text-[#52525B] dark:text-[#A1A1AA] tabular-nums whitespace-nowrap"
            >
              {articleSearchQuery.trim()
                ? totalArticleMatches > 0
                  ? `${activeMatchIndex + 1} / ${totalArticleMatches}`
                  : '0 / 0'
                : 'اكتب للبحث'}
            </span>

            <button
              type="button"
              disabled={totalArticleMatches === 0}
              onClick={() => onStepMatch(-1)}
              aria-label="النتيجة السابقة"
              data-testid="article-search-prev"
              className="post-press inline-flex items-center justify-center w-6 h-6 bg-[#FFFFFF] dark:bg-[#2E2E35] hover:bg-[#18181B] dark:hover:bg-white hover:text-white dark:hover:text-[#18181B] disabled:opacity-40 disabled:cursor-not-allowed text-[#18181B] dark:text-white border-0 rounded-none"
            >
              <ChevronUp className="w-3.5 h-3.5" />
            </button>

            <button
              type="button"
              disabled={totalArticleMatches === 0}
              onClick={() => onStepMatch(1)}
              aria-label="النتيجة التالية"
              data-testid="article-search-next"
              className="post-press inline-flex items-center justify-center w-6 h-6 bg-[#FFFFFF] dark:bg-[#2E2E35] hover:bg-[#18181B] dark:hover:bg-white hover:text-white dark:hover:text-[#18181B] disabled:opacity-40 disabled:cursor-not-allowed text-[#18181B] dark:text-white border-0 rounded-none"
            >
              <ChevronDown className="w-3.5 h-3.5" />
            </button>

            <button
              type="button"
              onClick={onCloseArticleSearch}
              aria-label="إغلاق البحث داخل المقال"
              className="post-press inline-flex items-center justify-center w-6 h-6 bg-[#FFFFFF] dark:bg-[#2E2E35] hover:bg-[#18181B] dark:hover:bg-white hover:text-white dark:hover:text-[#18181B] text-[#52525B] dark:text-[#A1A1AA] border-0 rounded-none"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}
    </>
  );
}
