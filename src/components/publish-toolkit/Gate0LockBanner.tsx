import React from 'react';
import { Lock, ShieldAlert, ShieldCheck, Sparkles } from 'lucide-react';
import type { Gate0OverrideRecord } from '../../types/editorial';

interface Gate0LockBannerProps {
  gate0NeedsAttention: boolean;
  isPublishLocked: boolean;
  hasAutoFixable: boolean;
  interactionLocked: boolean;
  gate0Override?: Gate0OverrideRecord | null;
  onAutoFixGuardrails?: () => void;
  onSignGate0Override?: (reason: string) => void;
  onClearGate0Override?: () => void;
}

export function Gate0LockBanner({
  gate0NeedsAttention,
  isPublishLocked,
  hasAutoFixable,
  interactionLocked,
  gate0Override,
  onAutoFixGuardrails,
  onSignGate0Override,
  onClearGate0Override,
}: Gate0LockBannerProps) {
  const [overrideFormOpen, setOverrideFormOpen] = React.useState(false);
  const [overrideReason, setOverrideReason] = React.useState('');

  const handleOverrideSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = overrideReason.trim();
    if (trimmed.length < 8 || !onSignGate0Override) return;
    onSignGate0Override(trimmed);
    setOverrideReason('');
    setOverrideFormOpen(false);
  };

  return (
    <>
      {isPublishLocked && (
        <div
          data-testid="gate0-publish-lock-banner"
          role="alert"
          className="post-bar-slide px-3 py-2 bg-[#FEF2F2] dark:bg-[#261618] border border-[#FECACA] dark:border-[#522328] text-[11px] space-y-1.5"
        >
          <div className="flex flex-wrap items-center justify-between gap-1.5">
            <div className="flex items-center gap-1.5 font-bold text-[#991B1B] dark:text-[#FCA5A5]">
              <ShieldAlert className="w-3.5 h-3.5 shrink-0" />
              <span>
                قفل النشر الدستوري مفعّل (Gate-0 / QA-004): رُصدت مخالفات حرجة أو شبهة 5.5 تعلّق التصدير والنسخ للـ CMS.
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-1 shrink-0">
              {hasAutoFixable && onAutoFixGuardrails && (
                <button
                  type="button"
                  data-testid="gate0-autofix-btn"
                  disabled={interactionLocked}
                  onClick={onAutoFixGuardrails}
                  className="post-press inline-flex items-center gap-1 h-6 px-2 text-[10.5px] font-bold bg-[#18181B] dark:bg-white text-white dark:text-[#18181B] hover:bg-[#313138] dark:hover:bg-[#E4E4E2] disabled:opacity-45 disabled:cursor-not-allowed border-0 rounded-none"
                >
                  <Sparkles className="w-2.5 h-2.5" />
                  <span>إصلاح المخالفات تلقائياً</span>
                </button>
              )}
              {onSignGate0Override && (
                <button
                  type="button"
                  data-testid="gate0-open-override-btn"
                  disabled={interactionLocked}
                  onClick={() => setOverrideFormOpen((prev) => !prev)}
                  className="post-press inline-flex items-center gap-1 h-6 px-2 text-[10.5px] font-bold bg-[#FFFFFF] dark:bg-[#18181B] text-[#18181B] dark:text-white hover:bg-[#18181B] dark:hover:bg-white hover:text-white dark:hover:text-[#18181B] disabled:opacity-45 disabled:cursor-not-allowed border-0 rounded-none"
                >
                  <Lock className="w-2.5 h-2.5" />
                  <span>تجاوز بتوقيع رئيس التحرير</span>
                </button>
              )}
            </div>
          </div>

          {onSignGate0Override && (
            <div className="post-accordion" data-open={overrideFormOpen ? 'true' : 'false'}>
              <div className="post-accordion-inner">
                <form
                  onSubmit={handleOverrideSubmit}
                  data-testid="gate0-override-form"
                  className="flex flex-col sm:flex-row items-stretch sm:items-center gap-1.5 pt-1"
                >
                  <input
                    type="text"
                    data-testid="gate0-override-reason-input"
                    dir="rtl"
                    value={overrideReason}
                    onChange={(e) => setOverrideReason(e.target.value)}
                    placeholder="أدخل المسوّغ التحريري والقانوني الموقّع (8 أحرف على الأقل)…"
                    className="flex-1 h-7 px-2.5 text-[11px] bg-[#FFFFFF] dark:bg-[#18181B] text-[#18181B] dark:text-white placeholder:text-[#71717A] focus:outline-none rounded-none"
                  />
                  <button
                    type="submit"
                    data-testid="gate0-confirm-override-btn"
                    disabled={overrideReason.trim().length < 8}
                    className="post-press inline-flex items-center justify-center gap-1 h-7 px-2.5 text-[10.5px] font-bold bg-[#991B1B] hover:bg-[#7F1D1D] text-white border-0 disabled:opacity-45 rounded-none whitespace-nowrap"
                  >
                    <ShieldCheck className="w-2.5 h-2.5" />
                    <span>اعتماد التجاوز وتوقيعه</span>
                  </button>
                </form>
              </div>
            </div>
          )}
        </div>
      )}

      {gate0NeedsAttention && gate0Override && (
        <div
          data-testid="gate0-override-signed-banner"
          className="post-bar-slide px-3 py-1.5 bg-[#18181B] dark:bg-white text-white dark:text-[#18181B] text-[10.5px] flex flex-wrap items-center justify-between gap-1.5"
        >
          <div className="flex items-center gap-1.5 font-bold">
            <ShieldCheck className="w-3 h-3 text-[#34D399] dark:text-[#047857] shrink-0" />
            <span>
              فُكّ القفل بتوقيع {gate0Override.approvedBy} · المسوّغ: {gate0Override.reason}
            </span>
          </div>
          {onClearGate0Override && (
            <button
              type="button"
              data-testid="gate0-revoke-override-btn"
              onClick={onClearGate0Override}
              className="post-press h-5 px-2 text-[10px] font-bold bg-[#313138] dark:bg-[#EBEBEA] hover:bg-[#52525B] dark:hover:bg-[#DCDCD9] text-white dark:text-[#18181B] border-0 rounded-none"
            >
              إعادة القفل
            </button>
          )}
        </div>
      )}
    </>
  );
}
