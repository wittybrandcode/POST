import React from 'react';
import {
  AlertTriangle,
  ArrowDownToLine,
  CheckCircle2,
  Loader2,
  RefreshCw,
  ShieldCheck,
} from 'lucide-react';
import { useAppUpdater } from '../hooks/useAppUpdater';

interface UpdateCheckerCardProps {
  variant?: 'card' | 'compact';
}

function formatCheckTimeAr(ts: number | null): string | null {
  if (!ts) return null;
  try {
    return new Date(ts).toLocaleTimeString('ar', {
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return null;
  }
}

/**
 * Manual update checker control for Tauri desktop builds.
 * Renders nothing in standard web browser sessions to avoid dead desktop controls.
 */
export function UpdateCheckerCard({
  variant = 'card',
}: UpdateCheckerCardProps) {
  const { state, checkForUpdates, openPrompt } = useAppUpdater();

  if (!state.isSupported) return null;

  const isBusy =
    state.status === 'checking' ||
    state.status === 'downloading' ||
    state.status === 'installing' ||
    state.status === 'restarting';
  const lastCheckedLabel = formatCheckTimeAr(state.lastCheckedAt);

  if (variant === 'compact') {
    return (
      <div
        data-testid="about-update-checker"
        className="flex flex-wrap items-center gap-2"
      >
        {state.availableUpdate ? (
          <button
            type="button"
            data-testid="about-open-update-btn"
            onClick={openPrompt}
            className="post-press h-7 px-2.5 inline-flex items-center gap-1.5 bg-[#F40009] hover:bg-[#D60008] text-white text-[10.5px] font-bold border-0 rounded-none whitespace-nowrap"
          >
            <ArrowDownToLine className="w-3 h-3 shrink-0" />
            <span>تحديث متاح: v{state.availableUpdate.version}</span>
          </button>
        ) : (
          <button
            type="button"
            data-testid="about-check-updates-btn"
            disabled={isBusy}
            onClick={() => void checkForUpdates({ silent: false })}
            className="post-press h-7 px-2.5 inline-flex items-center gap-1.5 bg-[#EBEBEA] dark:bg-[#313138] hover:bg-[#DCDCD9] dark:hover:bg-[#3F3F46] text-[#18181B] dark:text-white text-[10.5px] font-bold border-0 rounded-none disabled:opacity-50 whitespace-nowrap"
          >
            {isBusy ? (
              <Loader2 className="w-3 h-3 animate-spin shrink-0" />
            ) : (
              <RefreshCw className="w-3 h-3 shrink-0" />
            )}
            <span>التحقق من التحديثات</span>
          </button>
        )}

        {state.status === 'up_to_date' && (
          <span className="inline-flex items-center gap-1 text-[10.5px] font-semibold text-[#047857] dark:text-[#34D399]">
            <CheckCircle2 className="w-3 h-3 shrink-0" />
            <span>أحدث إصدار</span>
          </span>
        )}
        {state.status === 'unconfigured' && (
          <span className="text-[10px] font-semibold text-[#92400E] dark:text-[#FDE68A]">
            التوقيع غير مُعدّ بعد
          </span>
        )}
        {state.status === 'error' && state.errorMessageAr && (
          <span className="text-[10px] font-semibold text-[#991B1B] dark:text-[#FCA5A5]">
            {state.errorMessageAr}
          </span>
        )}
      </div>
    );
  }

  return (
    <div
      data-testid="update-checker-card"
      className="p-3 bg-white dark:bg-[#202024] border border-[#E4E4E2] dark:border-[#2C2C33] space-y-2"
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="flex items-center gap-1.5">
            <ShieldCheck className="w-3.5 h-3.5 text-[#F40009] shrink-0" />
            <span className="text-[11.5px] font-extrabold text-[#18181B] dark:text-white">
              تحديثات تطبيق سطح المكتب
            </span>
          </div>
          <p className="mt-0.5 text-[10.5px] text-[#52525B] dark:text-[#A1A1AA] tabular-nums">
            الإصدار الحالي:{' '}
            <span dir="ltr" className="font-mono font-bold text-[#18181B] dark:text-white">
              v{state.currentVersion}
            </span>
            {lastCheckedLabel ? ` · آخر فحص: ${lastCheckedLabel}` : ''}
          </p>
        </div>

        <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-[#047857] dark:text-[#34D399] shrink-0">
          {state.canAutoInstall ? 'تحديث مباشر' : 'GitHub Releases'}
        </span>
      </div>

      <div className="flex flex-wrap items-center gap-1.5">
        <button
          type="button"
          data-testid="check-updates-btn"
          disabled={isBusy}
          onClick={() => void checkForUpdates({ silent: false })}
          className="post-press h-7 px-2.5 inline-flex items-center gap-1.5 bg-[#18181B] dark:bg-white text-white dark:text-[#18181B] text-[10.5px] font-bold border-0 rounded-none disabled:opacity-50"
        >
          {state.status === 'checking' ? (
            <Loader2 className="w-3 h-3 animate-spin" />
          ) : (
            <RefreshCw className="w-3 h-3" />
          )}
          <span>
            {state.status === 'checking'
              ? 'جارٍ التحقق...'
              : 'التحقق من التحديثات'}
          </span>
        </button>

        {state.availableUpdate && (
          <button
            type="button"
            data-testid="open-update-prompt-btn"
            onClick={openPrompt}
            className="post-press h-7 px-2.5 inline-flex items-center gap-1.5 bg-[#F40009] hover:bg-[#D60008] text-white text-[10.5px] font-bold border-0 rounded-none"
          >
            <ArrowDownToLine className="w-3 h-3" />
            <span>
              عرض التحديث <span dir="ltr" className="font-mono">v{state.availableUpdate.version}</span>
            </span>
          </button>
        )}
      </div>

      {state.status === 'up_to_date' && (
        <div
          data-testid="update-status-up-to-date"
          className="px-2.5 py-1.5 text-[10.5px] flex items-center gap-1.5 bg-[#ECFDF5] dark:bg-[#12261F] text-[#047857] dark:text-[#34D399] border border-[#A7F3D0] dark:border-[#1E4738]"
        >
          <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
          <span>
            {state.canAutoInstall
              ? 'أنت تستخدم أحدث إصدار موقّع من POST.'
              : 'أنت تستخدم أحدث إصدار متاح من POST.'}
          </span>
        </div>
      )}

      {state.status === 'unconfigured' && (
        <div
          data-testid="update-status-unconfigured"
          className="px-2.5 py-1.5 text-[10.5px] flex items-center gap-1.5 bg-[#FFFBEB] dark:bg-[#261F12] text-[#92400E] dark:text-[#FDE68A] border border-[#FDE68A] dark:border-[#4D3D1C]"
        >
          <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
          <span>
            التوقيع الرقمي للتحديثات غير مُعدّ بعد. راجع ملف{' '}
            <span dir="ltr" className="font-mono font-bold">
              RELEASE.md
            </span>{' '}
            لتفعيل التحديث الآلي.
          </span>
        </div>
      )}

      {state.status === 'available' && state.availableUpdate && (
        <div
          data-testid="update-status-available"
          className="px-2.5 py-1.5 text-[10.5px] flex items-center gap-1.5 bg-[#FEF2F2] dark:bg-[#261618] text-[#991B1B] dark:text-[#FCA5A5] border border-[#FECACA] dark:border-[#522328]"
        >
          <ArrowDownToLine className="w-3.5 h-3.5 shrink-0" />
          <span>
            يتوفر الإصدار الجديد{' '}
            <span dir="ltr" className="font-mono font-bold">
              v{state.availableUpdate.version}
            </span>{' '}
            — لن يُثبّت إلا بعد موافقتك وحفظ جلساتك تلقائياً.
          </span>
        </div>
      )}

      {state.status === 'error' && state.errorMessageAr && (
        <div
          data-testid="update-status-error"
          className="px-2.5 py-1.5 text-[10.5px] flex items-center gap-1.5 bg-[#FEF2F2] dark:bg-[#261618] text-[#991B1B] dark:text-[#FCA5A5] border border-[#FECACA] dark:border-[#522328]"
        >
          <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
          <span>{state.errorMessageAr}</span>
        </div>
      )}
    </div>
  );
}
