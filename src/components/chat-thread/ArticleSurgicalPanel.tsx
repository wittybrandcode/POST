import React from 'react';
import {
  BarChart3,
  Copy,
  FileText,
  Film,
  GitCompare,
  Heading,
  LayoutGrid,
  MessageSquareText,
  Mic,
  ShieldAlert,
  X,
} from 'lucide-react';
import type {
  CalibrationEventType,
  EditorialMode,
  EditorialSurgicalAction,
  RevisionSourceAction,
} from '../../types/editorial';
import {
  buildCorrectionNotice53,
  type CorrectionSeverity53,
} from '../../utils/correctionBuilder';

interface ArticleSurgicalPanelProps {
  messageId: string;
  messageText: string;
  mode: EditorialMode;
  headline: string;
  revisionsCount: number;
  isCurrentSessionBusy: boolean;
  hasGlobalActiveJob: boolean;
  onSurgicalAction?: (
    sourceText: string,
    action: EditorialSurgicalAction,
  ) => void;
  onOpenRevisionDiff?: (messageId: string) => void;
  onUpdateMessageText?: (
    messageId: string,
    nextText: string,
    options?: {
      recordUndo?: boolean;
      action?: RevisionSourceAction;
      labelAr?: string;
    },
  ) => void;
  onLogCalibration?: (event: {
    type: CalibrationEventType;
    ruleRef?: string;
    detail: string;
    mode?: EditorialMode;
  }) => void;
}

export function ArticleSurgicalPanel({
  messageId,
  messageText,
  mode,
  headline,
  revisionsCount,
  isCurrentSessionBusy,
  hasGlobalActiveJob,
  onSurgicalAction,
  onOpenRevisionDiff,
  onUpdateMessageText,
  onLogCalibration,
}: ArticleSurgicalPanelProps) {
  const [correctionOpen, setCorrectionOpen] = React.useState(false);
  const [correctionSeverity, setCorrectionSeverity] =
    React.useState<CorrectionSeverity53>('material');
  const [correctionWhatChanged, setCorrectionWhatChanged] = React.useState('');
  const [correctionVerifiedSource, setCorrectionVerifiedSource] =
    React.useState('');
  const [correctionCopied, setCorrectionCopied] = React.useState(false);

  const notice = React.useMemo(
    () =>
      correctionOpen
        ? buildCorrectionNotice53({
            severity: correctionSeverity,
            originalHeadline: headline || 'المادة المنشورة',
            whatChanged: correctionWhatChanged,
            verifiedSource: correctionVerifiedSource,
          })
        : null,
    [
      correctionOpen,
      correctionSeverity,
      correctionVerifiedSource,
      correctionWhatChanged,
      headline,
    ],
  );

  return (
    <div className="mt-2.5 space-y-1.5">
      <div
        data-testid="surgical-actions-bar"
        className="p-2 bg-[#FFFFFF] dark:bg-[#202024] rounded-none flex flex-wrap items-center justify-between gap-1.5"
      >
        <span className="text-[10.5px] font-bold text-[#52525B] dark:text-[#A1A1AA]">
          إجراءات التحرير السريع:
        </span>
        <div className="flex flex-wrap items-center gap-1">
          {onSurgicalAction && (
            <>
              <button
                type="button"
                data-testid="surgical-deepen-btn"
                disabled={isCurrentSessionBusy || hasGlobalActiveJob}
                onClick={() => onSurgicalAction(messageText, 'deepen_numbers')}
                className="post-press inline-flex items-center gap-1 h-6 px-2 text-[10.5px] font-bold bg-[#EBEBEA] dark:bg-[#2E2E35] hover:bg-[#18181B] dark:hover:bg-white text-[#18181B] dark:text-white hover:text-white dark:hover:text-[#18181B] disabled:opacity-45 disabled:cursor-not-allowed border-0 rounded-none whitespace-nowrap"
              >
                <BarChart3 className="w-2.5 h-2.5" />
                <span>تعميق بالأرقام والوقائع</span>
              </button>

              <button
                type="button"
                data-testid="surgical-headlines-btn"
                disabled={isCurrentSessionBusy || hasGlobalActiveJob}
                onClick={() => onSurgicalAction(messageText, 'five_headlines')}
                className="post-press inline-flex items-center gap-1 h-6 px-2 text-[10.5px] font-bold bg-[#EBEBEA] dark:bg-[#2E2E35] hover:bg-[#18181B] dark:hover:bg-white text-[#18181B] dark:text-white hover:text-white dark:hover:text-[#18181B] disabled:opacity-45 disabled:cursor-not-allowed border-0 rounded-none whitespace-nowrap"
              >
                <Heading className="w-2.5 h-2.5" />
                <span>5 بدائل عناوين (2.2)</span>
              </button>

              <button
                type="button"
                data-testid="surgical-video-btn"
                disabled={isCurrentSessionBusy || hasGlobalActiveJob}
                onClick={() => onSurgicalAction(messageText, 'to_short_video')}
                className="post-press inline-flex items-center gap-1 h-6 px-2 text-[10.5px] font-bold bg-[#EBEBEA] dark:bg-[#2E2E35] hover:bg-[#18181B] dark:hover:bg-white text-[#18181B] dark:text-white hover:text-white dark:hover:text-[#18181B] disabled:opacity-45 disabled:cursor-not-allowed border-0 rounded-none whitespace-nowrap"
              >
                <Film className="w-2.5 h-2.5" />
                <span>تحويل لفيديو قصير</span>
              </button>

              <button
                type="button"
                data-testid="surgical-carousel-btn"
                disabled={isCurrentSessionBusy || hasGlobalActiveJob}
                onClick={() => onSurgicalAction(messageText, 'to_carousel')}
                className="post-press inline-flex items-center gap-1 h-6 px-2 text-[10.5px] font-bold bg-[#EBEBEA] dark:bg-[#2E2E35] hover:bg-[#18181B] dark:hover:bg-white text-[#18181B] dark:text-white hover:text-white dark:hover:text-[#18181B] disabled:opacity-45 disabled:cursor-not-allowed border-0 rounded-none whitespace-nowrap"
              >
                <LayoutGrid className="w-2.5 h-2.5" />
                <span>تحويل لكاروسيل</span>
              </button>

              <button
                type="button"
                data-testid="surgical-thread-btn"
                disabled={isCurrentSessionBusy || hasGlobalActiveJob}
                onClick={() => onSurgicalAction(messageText, 'to_social_thread')}
                className="post-press inline-flex items-center gap-1 h-6 px-2 text-[10.5px] font-bold bg-[#EBEBEA] dark:bg-[#2E2E35] hover:bg-[#18181B] dark:hover:bg-white text-[#18181B] dark:text-white hover:text-white dark:hover:text-[#18181B] disabled:opacity-45 disabled:cursor-not-allowed border-0 rounded-none whitespace-nowrap"
              >
                <MessageSquareText className="w-2.5 h-2.5" />
                <span>تحويل لخيط منشورات</span>
              </button>

              <button
                type="button"
                data-testid="surgical-podcast-btn"
                disabled={isCurrentSessionBusy || hasGlobalActiveJob}
                onClick={() => onSurgicalAction(messageText, 'to_podcast_script')}
                className="post-press inline-flex items-center gap-1 h-6 px-2 text-[10.5px] font-bold bg-[#EBEBEA] dark:bg-[#2E2E35] hover:bg-[#18181B] dark:hover:bg-white text-[#18181B] dark:text-white hover:text-white dark:hover:text-[#18181B] disabled:opacity-45 disabled:cursor-not-allowed border-0 rounded-none whitespace-nowrap"
              >
                <Mic className="w-2.5 h-2.5" />
                <span>تحويل لبودكاست</span>
              </button>

              <button
                type="button"
                data-testid="surgical-memo-btn"
                disabled={isCurrentSessionBusy || hasGlobalActiveJob}
                onClick={() => onSurgicalAction(messageText, 'to_executive_memo')}
                className="post-press inline-flex items-center gap-1 h-6 px-2 text-[10.5px] font-bold bg-[#EBEBEA] dark:bg-[#2E2E35] hover:bg-[#18181B] dark:hover:bg-white text-[#18181B] dark:text-white hover:text-white dark:hover:text-[#18181B] disabled:opacity-45 disabled:cursor-not-allowed border-0 rounded-none whitespace-nowrap"
              >
                <FileText className="w-2.5 h-2.5" />
                <span>ملخص تنفيذي</span>
              </button>
            </>
          )}

          <button
            type="button"
            data-testid="open-correction-53-btn"
            disabled={isCurrentSessionBusy}
            aria-expanded={correctionOpen}
            onClick={() => setCorrectionOpen((prev) => !prev)}
            className={`post-press inline-flex items-center gap-1 h-6 px-2 text-[10.5px] font-bold rounded-none whitespace-nowrap disabled:opacity-45 disabled:cursor-not-allowed ${
              correctionOpen
                ? 'bg-[#18181B] dark:bg-white text-white dark:text-[#18181B] border border-transparent'
                : 'bg-[#FFFBEB] dark:bg-[#261F12] text-[#B45309] dark:text-[#FBBF24] border border-[#FDE68A] dark:border-[#4D3D1C] hover:bg-[#B45309] hover:text-white'
            }`}
          >
            <ShieldAlert className="w-2.5 h-2.5" />
            <span>بيان تصحيح (5.3)</span>
          </button>

          {onOpenRevisionDiff && (
            <button
              type="button"
              data-testid="open-revision-diff-btn"
              onClick={() => onOpenRevisionDiff(messageId)}
              title="استعراض سجل النسخ والمقارنة البصرية بين التعديلات"
              className="post-press inline-flex items-center gap-1 h-6 px-2 text-[10.5px] font-bold text-[#18181B] dark:text-white bg-[#EBEBEA] dark:bg-[#2E2E35] hover:bg-[#18181B] hover:text-white dark:hover:bg-white dark:hover:text-[#18181B] border-0 rounded-none whitespace-nowrap"
            >
              <GitCompare className="w-2.5 h-2.5 text-[#52525B] dark:text-[#A1A1AA]" />
              <span>سجل النسخ ({Math.max(1, revisionsCount)})</span>
            </button>
          )}
        </div>
      </div>

      <div className="post-accordion" data-open={correctionOpen && notice ? 'true' : 'false'}>
        <div className="post-accordion-inner">
          {correctionOpen && notice && (
            <div
              data-testid="correction-53-panel"
              className="p-2.5 bg-[#FFFFFF] dark:bg-[#202024] border border-[#E4E4E2] dark:border-[#2C2C33] rounded-none space-y-2 text-[11px]"
            >
              <div className="flex flex-wrap items-center justify-between gap-1.5">
                <div className="font-bold text-[#18181B] dark:text-white flex items-center gap-1.5">
                  <ShieldAlert className="w-3 h-3 text-[#B45309] dark:text-[#FBBF24]" />
                  <span>منشئ بيان التصحيح والشفافية (5.3)</span>
                </div>
                <button
                  type="button"
                  onClick={() => setCorrectionOpen(false)}
                  aria-label="إغلاق منشئ بيان التصحيح"
                  className="post-press inline-flex items-center justify-center w-5 h-5 bg-[#EBEBEA] dark:bg-[#313138] hover:bg-[#18181B] dark:hover:bg-white text-[#18181B] dark:text-white hover:text-white dark:hover:text-[#18181B] border-0 rounded-none"
                >
                  <X className="w-2.5 h-2.5" />
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-1">
                {(['minor', 'material', 'critical'] as const).map((sev) => (
                  <button
                    key={sev}
                    type="button"
                    data-testid={`correction-sev-${sev}`}
                    onClick={() => setCorrectionSeverity(sev)}
                    className={`post-press h-6 px-2 text-[10.5px] font-bold border-0 rounded-none ${
                      correctionSeverity === sev
                        ? sev === 'critical'
                          ? 'bg-[#991B1B] text-white'
                          : 'bg-[#18181B] dark:bg-white text-white dark:text-[#18181B]'
                        : 'bg-[#EBEBEA] dark:bg-[#313138] text-[#18181B] dark:text-white hover:bg-[#DCDCD9] dark:hover:bg-[#3D3D46]'
                    }`}
                  >
                {sev === 'minor'
                  ? 'Minor (طفيف)'
                  : sev === 'material'
                    ? 'Material (رقمي/إسنادي)'
                    : 'Critical (عاجل ≤15د)'}
              </button>
            ))}
          </div>

          <div className="text-[10.5px] text-[#52525B] dark:text-[#A1A1AA]">
            <span className="font-bold text-[#18181B] dark:text-white">
              البروتوكول الملزم:{' '}
            </span>
            {notice.actionProtocolAr}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
            <input
              type="text"
              data-testid="correction-what-changed-input"
              dir="rtl"
              value={correctionWhatChanged}
              onChange={(e) => setCorrectionWhatChanged(e.target.value)}
              placeholder="ما الذي تم تصحيحه؟ (مثال: تعديل رقم الصادرات إلى 4.8 مليار دولار)"
              className="h-7 px-2.5 text-[11px] bg-[#F6F6F5] dark:bg-[#18181B] text-[#18181B] dark:text-white placeholder:text-[#71717A] focus:outline-none rounded-none"
            />
            <input
              type="text"
              data-testid="correction-verified-source-input"
              dir="rtl"
              value={correctionVerifiedSource}
              onChange={(e) => setCorrectionVerifiedSource(e.target.value)}
              placeholder="المصدر الرسمي المعتمد (مثال: التقرير السنوي الرسمي 2026)"
              className="h-7 px-2.5 text-[11px] bg-[#F6F6F5] dark:bg-[#18181B] text-[#18181B] dark:text-white placeholder:text-[#71717A] focus:outline-none rounded-none"
            />
          </div>

          <pre
            data-testid="correction-53-preview"
            dir="rtl"
            className="p-2.5 bg-[#F6F6F5] dark:bg-[#18181B] text-[10.5px] leading-relaxed whitespace-pre-wrap text-[#18181B] dark:text-white font-sans rounded-none"
          >
            {notice.articleCalloutMarkdown}
          </pre>

          <div className="flex flex-wrap items-center gap-1">
            <button
              type="button"
              data-testid="copy-correction-53-btn"
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(
                    `${notice.articleCalloutMarkdown}\n\n---\n${notice.socialPostText}`,
                  );
                  setCorrectionCopied(true);
                  window.setTimeout(() => setCorrectionCopied(false), 2000);
                  onLogCalibration?.({
                    type: 'correction_53_generated',
                    ruleRef: '5.3',
                    detail: `إنشاء بيان تصحيح (${correctionSeverity})`,
                    mode,
                  });
                } catch {
                  // Clipboard restricted
                }
              }}
              className="post-press inline-flex items-center gap-1 h-6 px-2.5 text-[10.5px] font-bold bg-[#18181B] dark:bg-white text-white dark:text-[#18181B] hover:bg-[#313138] dark:hover:bg-[#E4E4E2] border-0 rounded-none"
            >
              <Copy className="w-2.5 h-2.5" />
              <span>
                {correctionCopied
                  ? 'نُسخ التنويه والمنشور'
                  : 'نسخ التنويه + منشور التوضيح'}
              </span>
            </button>

            {onUpdateMessageText && (
              <button
                type="button"
                data-testid="insert-correction-53-btn"
                onClick={() => {
                  onUpdateMessageText(
                    messageId,
                    `${notice.articleCalloutMarkdown}\n\n${messageText}`,
                    {
                      action: 'correction_53',
                      labelAr: `إدراج بيان تصحيح (${correctionSeverity})`,
                    },
                  );
                  onLogCalibration?.({
                    type: 'correction_53_generated',
                    ruleRef: '5.3',
                    detail: `إدراج تنويه تصحيح (${correctionSeverity}) في صدر المقال`,
                    mode,
                  });
                  setCorrectionOpen(false);
                }}
                className="post-press inline-flex items-center gap-1 h-6 px-2.5 text-[10.5px] font-bold bg-[#991B1B] hover:bg-[#7F1D1D] text-white border-0 rounded-none"
              >
                <span>إدراج في صدر المقال</span>
              </button>
            )}
          </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
