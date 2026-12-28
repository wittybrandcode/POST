import React from 'react';
import { X } from 'lucide-react';
import type { LiveRuleImpactReport } from '../../utils/ruleImpactTester';

interface RuleImpactReportBoxProps {
  report: LiveRuleImpactReport;
  onClose: () => void;
}

export function RuleImpactReportBox({
  report,
  onClose,
}: RuleImpactReportBoxProps) {
  const allGreen =
    report.validSyntax &&
    report.regexErrors.length === 0 &&
    report.conflictWarnings.length === 0 &&
    report.passedCount === report.totalCount;

  return (
    <div
      data-testid="rule-impact-test-report"
      className={`post-bar-slide mb-2 p-2.5 text-[11px] space-y-1.5 rounded-none ${
        allGreen
          ? 'bg-[#ECFDF5] dark:bg-[#12261F] border border-[#A7F3D0] dark:border-[#1F4A3A]'
          : 'bg-[#FEF2F2] dark:bg-[#261618] border border-[#FECACA] dark:border-[#522328]'
      }`}
    >
      <div className="flex flex-wrap items-center justify-between gap-1.5 font-bold">
        <div className="flex items-center gap-1.5">
          <span
            dir="ltr"
            data-testid="rule-impact-score"
            className={`px-1.5 py-0.5 text-[10px] font-mono ${
              allGreen
                ? 'bg-[#047857] dark:bg-[#065F46] text-white'
                : 'bg-[#991B1B] dark:bg-[#7F1D1D] text-white'
            }`}
          >
            {report.passedCount}/{report.totalCount}
          </span>
          <span className="text-[#18181B] dark:text-white">
            نتيجة اختبار الحالات الذهبية (Golden Constitution Eval)
          </span>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="إغلاق تقرير اختبار الأثر"
          className="post-press border-0 inline-flex items-center justify-center w-5 h-5 bg-[#EBEBEA] dark:bg-[#313138] hover:bg-[#18181B] dark:hover:bg-white text-[#18181B] dark:text-white hover:text-white dark:hover:text-[#18181B] rounded-none transition-colors"
        >
          <X className="w-2.5 h-2.5" />
        </button>
      </div>

      {report.syntaxError && (
        <div className="text-[11px] font-bold text-[#991B1B] dark:text-[#FCA5A5]">
          {report.syntaxError}
        </div>
      )}
      {report.regexErrors.map((err, i) => (
        <div key={i} className="text-[11px] font-bold text-[#991B1B] dark:text-[#FCA5A5]">
          {err}
        </div>
      ))}
      {report.conflictWarnings.map((w, i) => (
        <div key={i} className="text-[11px] font-bold text-[#B45309] dark:text-[#FBBF24]">
          {w}
        </div>
      ))}

      {report.results.length > 0 && (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 max-h-48 overflow-y-auto pt-1">
          {report.results.map((tc) => (
            <div
              key={tc.id}
              className="p-2 bg-[#FFFFFF] dark:bg-[#202024] text-[10.5px] flex items-start justify-between gap-2"
            >
              <div className="min-w-0">
                <div className="font-bold text-[#18181B] dark:text-white">
                  {tc.id} · {tc.title}
                </div>
                <div
                  className={
                    tc.passed
                      ? 'text-[#52525B] dark:text-[#A1A1AA]'
                      : 'text-[#991B1B] dark:text-[#FCA5A5] font-bold'
                  }
                >
                  {tc.detail}
                </div>
              </div>
              <span
                dir="ltr"
                className={`px-1.5 py-0.5 text-[9.5px] font-mono font-bold shrink-0 ${
                  tc.passed
                    ? 'bg-[#ECFDF5] dark:bg-[#12261F] text-[#047857] dark:text-[#34D399]'
                    : 'bg-[#991B1B] dark:bg-[#7F1D1D] text-white'
                }`}
              >
                {tc.passed ? 'PASS' : 'FAIL'}
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
