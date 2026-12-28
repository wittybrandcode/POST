import React from 'react';
import {
  AlertTriangle,
  ArrowDownToLine,
  Loader2,
  ShieldCheck,
  X,
} from 'lucide-react';
import { useAppUpdater } from '../hooks/useAppUpdater';
import { formatBytesCompact } from '../utils/appUpdater';

/**
 * Quiet, unobtrusive bar alerting desktop users when a newer signed POST release
 * is available on GitHub Releases. Never renders in web browser mode.
 */
export function UpdateNotificationBar() {
  const { state, openPrompt, dismissBanner } = useAppUpdater();

  if (
    !state.isSupported ||
    !state.availableUpdate ||
    state.promptOpen ||
    state.bannerDismissedVersion === state.availableUpdate.version
  ) {
    return null;
  }

  return (
    <div
      dir="rtl"
      role="status"
      aria-live="polite"
      data-testid="update-notification-bar"
      className="post-bar-slide px-3 sm:px-5 py-1.5 bg-[#18181B] dark:bg-white text-white dark:text-[#18181B] flex flex-wrap items-center justify-between gap-2 text-[11px] shrink-0 border-b border-[#2C2C33] dark:border-[#E4E4E2]"
    >
      <div className="flex items-center gap-2 min-w-0">
        <ArrowDownToLine className="w-3.5 h-3.5 text-[#F40009] shrink-0" />
        <span className="font-bold leading-snug">
          يتوفر إصدار جديد من POST (
          <span dir="ltr" className="font-mono">
            v{state.availableUpdate.version}
          </span>
          ) — تم التحقق من توفره عبر GitHub Releases.
        </span>
      </div>

      <div className="flex items-center gap-1.5 shrink-0">
        <button
          type="button"
          data-testid="update-bar-details-btn"
          onClick={openPrompt}
          className="post-press h-6 px-2.5 text-[10.5px] font-bold bg-[#F40009] hover:bg-[#D60008] text-white border-0 rounded-none whitespace-nowrap"
        >
          عرض التفاصيل
        </button>
        <button
          type="button"
          data-testid="update-bar-dismiss-btn"
          onClick={dismissBanner}
          aria-label="إخفاء تنبيه التحديث مؤقتاً"
          className="post-press h-6 w-6 inline-flex items-center justify-center bg-transparent hover:bg-white/15 dark:hover:bg-[#18181B]/10 text-white dark:text-[#18181B] border-0 rounded-none"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  );
}

/**
 * Explicit-consent update installation dialog (`role="alertdialog"`).
 * Shows release notes, pre-restart flush protection notice, and live download progress.
 */
export function UpdatePromptDialog() {
  const { state, installUpdate, closePrompt } = useAppUpdater();

  React.useEffect(() => {
    if (!state.promptOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') closePrompt();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [closePrompt, state.promptOpen]);

  if (!state.isSupported || !state.promptOpen || !state.availableUpdate) {
    return null;
  }

  const update = state.availableUpdate;
  const isInstallingPhase =
    state.status === 'downloading' ||
    state.status === 'installing' ||
    state.status === 'restarting';
  const downloadedLabel = formatBytesCompact(state.downloadedBytes);
  const totalLabel = formatBytesCompact(state.totalBytes);
  const percent = state.progressPercent ?? 0;

  return (
    <div
      className="post-backdrop-in fixed inset-0 z-[80] flex items-center justify-center bg-[#18181B]/75 dark:bg-black/80 p-3 sm:p-5"
      onClick={closePrompt}
    >
      <div
        dir="rtl"
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="update-prompt-title"
        data-testid="update-prompt-dialog"
        onClick={(e) => e.stopPropagation()}
        className="post-modal-in w-full max-w-[460px] max-h-[90vh] flex flex-col bg-white dark:bg-[#202024] border border-[#E4E4E2] dark:border-[#2C2C33] shadow-2xl overflow-hidden"
      >
        {/* Header */}
        <div className="px-4 py-3 border-b border-[#E4E4E2] dark:border-[#2C2C33] flex items-center justify-between gap-2 bg-[#F6F6F5] dark:bg-[#18181B] shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <ArrowDownToLine className="w-4 h-4 text-[#F40009] shrink-0" />
            <h2
              id="update-prompt-title"
              className="text-[13.5px] font-extrabold text-[#18181B] dark:text-white truncate"
            >
              تحديث POST متاح الآن
            </h2>
          </div>

          {!isInstallingPhase && (
            <button
              type="button"
              onClick={closePrompt}
              aria-label="إغلاق نافذة التحديث"
              className="post-press w-7 h-7 inline-flex items-center justify-center bg-[#EBEBEA] dark:bg-[#313138] hover:bg-[#18181B] dark:hover:bg-white text-[#18181B] dark:text-white hover:text-white dark:hover:text-[#18181B] border-0 rounded-none shrink-0"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 bg-[#F6F6F5] dark:bg-[#18181B] border border-[#E4E4E2] dark:border-[#2C2C33]">
            <div className="text-[11.5px] font-bold text-[#18181B] dark:text-white tabular-nums">
              <span dir="ltr" className="font-mono text-[#52525B] dark:text-[#A1A1AA]">
                v{update.currentVersion}
              </span>
              <span className="mx-2 text-[#F40009]">←</span>
              <span dir="ltr" className="font-mono">
                v{update.version}
              </span>
            </div>
            <span className="inline-flex items-center gap-1 text-[10px] font-bold text-[#047857] dark:text-[#34D399]">
              <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
              <span>محمي بالتوقيع الرقمي</span>
            </span>
          </div>

          {/* Release Notes */}
          <div className="space-y-1">
            <div className="text-[11px] font-extrabold text-[#18181B] dark:text-white">
              ملخص التغييرات
            </div>
            <div
              data-testid="update-release-notes"
              className="max-h-40 overflow-y-auto px-3 py-2 bg-[#F6F6F5] dark:bg-[#18181B] border border-[#E4E4E2] dark:border-[#2C2C33] text-[11px] leading-relaxed text-[#3F3F46] dark:text-[#D4D4D8] whitespace-pre-wrap"
            >
              {update.body || 'تحسينات عامة واستقرار وأمان في نسخة سطح المكتب.'}
            </div>
          </div>

          {/* Data-safety guarantee */}
          <div className="px-3 py-2 bg-[#ECFDF5] dark:bg-[#12261F] border border-[#A7F3D0] dark:border-[#1E4738] flex items-start gap-2 text-[10.5px] font-semibold text-[#047857] dark:text-[#34D399]">
            <ShieldCheck className="w-3.5 h-3.5 shrink-0 mt-0.5" />
            <span>
              سيتم حفظ جميع الجلسات وملف العمل المحلي تلقائياً قبل التثبيت وإعادة
              التشغيل لضمان سلامة بياناتك بالكامل.
            </span>
          </div>

          {/* Download / install progress */}
          {isInstallingPhase && (
            <div
              data-testid="update-progress-section"
              className="space-y-1.5 pt-1"
            >
              <div className="flex items-center justify-between text-[10.5px] font-bold text-[#18181B] dark:text-white tabular-nums">
                <span className="inline-flex items-center gap-1.5">
                  <Loader2 className="w-3 h-3 animate-spin text-[#F40009]" />
                  <span>
                    {state.status === 'downloading'
                      ? 'جارٍ تنزيل حزمة التحديث والتحقق من التوقيع...'
                      : state.status === 'installing'
                        ? 'جارٍ تثبيت الإصدار الجديد...'
                        : 'جارٍ إعادة تشغيل POST...'}
                  </span>
                </span>
                <span dir="ltr" className="font-mono">
                  {state.progressPercent !== null ? `${percent}%` : ''}
                </span>
              </div>

              <div
                role="progressbar"
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={percent}
                className="w-full h-2 bg-[#E4E4E2] dark:bg-[#2C2C33] overflow-hidden"
              >
                <div
                  className="h-full bg-[#F40009] transition-[width] duration-200 ease-out"
                  style={{
                    width: `${state.progressPercent !== null ? percent : 100}%`,
                  }}
                />
              </div>

              {(downloadedLabel || totalLabel) && state.status === 'downloading' && (
                <div
                  dir="ltr"
                  className="text-[10px] font-mono text-[#52525B] dark:text-[#A1A1AA] tabular-nums text-left"
                >
                  {downloadedLabel ?? '0 B'}
                  {totalLabel ? ` / ${totalLabel}` : ''}
                </div>
              )}
            </div>
          )}

          {/* Error state */}
          {state.status === 'error' && state.errorMessageAr && (
            <div
              data-testid="update-dialog-error"
              className="px-3 py-2 bg-[#FEF2F2] dark:bg-[#261618] border border-[#FECACA] dark:border-[#522328] flex items-start gap-2 text-[10.5px] font-semibold text-[#991B1B] dark:text-[#FCA5A5]"
            >
              <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
              <span>{state.errorMessageAr}</span>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-4 py-2.5 bg-[#F6F6F5] dark:bg-[#18181B] border-t border-[#E4E4E2] dark:border-[#2C2C33] flex flex-wrap items-center justify-end gap-1.5 shrink-0">
          <button
            type="button"
            data-testid="update-later-btn"
            disabled={isInstallingPhase}
            onClick={closePrompt}
            className="post-press h-8 px-3 text-[11px] font-bold bg-[#EBEBEA] dark:bg-[#313138] hover:bg-[#DCDCD9] dark:hover:bg-[#3F3F46] text-[#18181B] dark:text-white border-0 rounded-none disabled:opacity-45"
          >
            لاحقاً
          </button>

          <button
            type="button"
            data-testid="update-install-now-btn"
            disabled={isInstallingPhase}
            onClick={() => void installUpdate()}
            className="post-press h-8 px-3.5 inline-flex items-center gap-1.5 text-[11px] font-bold bg-[#F40009] hover:bg-[#D60008] text-white border-0 rounded-none disabled:opacity-55"
          >
            {isInstallingPhase ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <ArrowDownToLine className="w-3.5 h-3.5" />
            )}
            <span>تثبيت وإعادة التشغيل الآن</span>
          </button>
        </div>
      </div>
    </div>
  );
}
