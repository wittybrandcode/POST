import React from 'react';
import {
  AlertTriangle,
  ArrowUpLeft,
  CheckCircle2,
  ChevronDown,
} from 'lucide-react';
import type { ConstitutionConflictReport } from '../../utils/constitutionHealth';

interface ConstitutionConflictsPanelProps {
  report: ConstitutionConflictReport;
  onJumpToRule: (ruleId: string) => void;
}

export function ConstitutionConflictsPanel({
  report,
  onJumpToRule,
}: ConstitutionConflictsPanelProps) {
  const [expanded, setExpanded] = React.useState(false);
  const totalIssues = report.errorCount + report.warningCount;
  const isClean = totalIssues === 0;

  return (
    <div
      data-testid="constitution-conflicts-panel"
      className={`rounded-none transition-colors ${
        report.errorCount > 0
          ? 'bg-[#FEF2F2] dark:bg-[#261618] border border-[#FECACA] dark:border-[#522328]'
          : isClean
            ? 'bg-white dark:bg-[#202024]'
            : 'bg-[#FFFBEB] dark:bg-[#261F12] border border-[#FDE68A] dark:border-[#4F3E1A]'
      }`}
    >
      <button
        type="button"
        disabled={isClean}
        data-testid="constitution-conflicts-toggle"
        aria-expanded={expanded}
        onClick={() => setExpanded((prev) => !prev)}
        className="w-full px-3 py-2 flex items-center justify-between gap-2 text-right border-0 bg-transparent rounded-none disabled:cursor-default"
      >
        <div className="flex items-center gap-2 min-w-0">
          {isClean ? (
            <CheckCircle2
              className="w-3.5 h-3.5 text-[#047857] dark:text-[#34D399] shrink-0"
              aria-hidden="true"
            />
          ) : (
            <AlertTriangle
              className={`w-3.5 h-3.5 shrink-0 ${
                report.errorCount > 0
                  ? 'text-[#DC2626] dark:text-[#F87171]'
                  : 'text-[#B45309] dark:text-[#FBBF24]'
              }`}
              aria-hidden="true"
            />
          )}
          <span className="text-[11.5px] font-bold text-[#18181B] dark:text-white truncate">
            {isClean
              ? `فحص التعارضات الآلي: الدستور سليم (${report.scannedCount} وثيقة)`
              : `كاشف تعارضات الدستور: ${
                  report.errorCount > 0 ? `${report.errorCount} تعارض حرج` : ''
                }${
                  report.errorCount > 0 && report.warningCount > 0 ? ' · ' : ''
                }${
                  report.warningCount > 0 ? `${report.warningCount} تنبيه` : ''
                }`}
          </span>
        </div>

        {!isClean && (
          <span className="inline-flex items-center gap-1 text-[10.5px] font-bold text-[#18181B] dark:text-white shrink-0">
            <span>{expanded ? 'إخفاء' : 'عرض التفاصيل'}</span>
            <ChevronDown
              className="post-chevron w-3.5 h-3.5"
              data-open={expanded ? 'true' : 'false'}
              aria-hidden="true"
            />
          </span>
        )}
      </button>

      {!isClean && (
        <div
          className="post-accordion"
          data-open={expanded ? 'true' : 'false'}
        >
          <div className="post-accordion-inner">
            <ul
              data-testid="constitution-conflicts-list"
              className="px-3 pb-2.5 pt-1 space-y-1.5 border-t border-black/10 dark:border-white/10 max-h-56 overflow-y-auto"
            >
              {report.issues.map((issue) => (
                <li
                  key={issue.id}
                  className="p-2 bg-white dark:bg-[#202024] flex items-start justify-between gap-2 text-[11px]"
                >
                  <div className="min-w-0 space-y-0.5">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span
                        className={`px-1.5 py-0 text-[9.5px] font-bold shrink-0 ${
                          issue.severity === 'error'
                            ? 'bg-[#991B1B] text-white'
                            : 'bg-[#FFFBEB] dark:bg-[#261F12] text-[#B45309] dark:text-[#FBBF24] border border-[#FDE68A] dark:border-[#4F3E1A]'
                        }`}
                      >
                        {issue.severity === 'error' ? 'تعارض' : 'تنبيه'}
                      </span>
                      <span className="font-bold text-[#18181B] dark:text-white">
                        {issue.ruleTitle}
                      </span>
                    </div>
                    <p className="text-[#52525B] dark:text-[#D4D4D8] leading-snug">
                      {issue.message}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => onJumpToRule(issue.ruleId)}
                    className="post-press shrink-0 inline-flex items-center gap-1 h-6 px-2 text-[10.5px] font-bold bg-[#EBEBEA] dark:bg-[#313138] hover:bg-[#18181B] dark:hover:bg-white hover:text-white dark:hover:text-[#18181B] text-[#18181B] dark:text-white border-0 rounded-none transition-colors"
                  >
                    <span>فتح</span>
                    <ArrowUpLeft className="w-3 h-3" aria-hidden="true" />
                  </button>
                </li>
              ))}
            </ul>
          </div>
        </div>
      )}
    </div>
  );
}
