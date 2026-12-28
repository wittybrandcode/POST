import React from 'react';
import { ChevronDown } from 'lucide-react';
import type { ArticleQaScorecard } from '../../utils/policyGuardrails';
import { RollingNumber } from '../ui/RollingNumber';

interface QaScorecardBannerProps {
  qaScorecard: ArticleQaScorecard;
  isQaExpanded: boolean;
  onToggleQa: () => void;
}

export function QaScorecardBanner({
  qaScorecard,
  isQaExpanded,
  onToggleQa,
}: QaScorecardBannerProps) {
  const isReady = qaScorecard.verdict === 'publish_ready';
  const isModerate = qaScorecard.totalScore >= 65 && !isReady;

  return (
    <div
      data-testid="qa-scorecard-banner"
      className={`mt-2 rounded-none px-2.5 py-1.5 text-[11px] border transition-colors ${
        isReady
          ? 'bg-[#FFFFFF] dark:bg-[#202024] border-[#E4E4E2] dark:border-[#2C2C33] text-[#18181B] dark:text-white'
          : isModerate
            ? 'bg-[#FFFBEB] dark:bg-[#261F12] border-[#FDE68A] dark:border-[#4D3D1C] text-[#18181B] dark:text-white'
            : 'bg-[#FEF2F2] dark:bg-[#261618] border-[#FECACA] dark:border-[#522328] text-[#18181B] dark:text-white'
      }`}
    >
      <div className="flex flex-wrap items-center justify-between gap-1.5">
        <div className="flex flex-wrap items-center gap-1.5 font-bold">
          <span
            data-testid="qa-score-value"
            dir="ltr"
            className={`px-1.5 py-0.5 text-[10px] font-mono tabular-nums ${
              isReady
                ? 'bg-[#047857] dark:bg-[#059669] text-white'
                : isModerate
                  ? 'bg-[#B45309] text-white'
                  : 'bg-[#991B1B] text-white'
            }`}
          >
            <RollingNumber value={qaScorecard.totalScore} durationMs={520} /> / 100
          </span>
          <span>بطاقة الجودة (2.10): {qaScorecard.verdictLabelAr}</span>
        </div>

        <button
          type="button"
          data-testid="toggle-qa-details-btn"
          aria-expanded={isQaExpanded}
          onClick={onToggleQa}
          className="post-press inline-flex items-center gap-1 h-6 px-2 text-[10.5px] font-bold bg-[#EBEBEA] dark:bg-[#313138] hover:bg-[#18181B] dark:hover:bg-white text-[#18181B] dark:text-white hover:text-white dark:hover:text-[#18181B] border-0 rounded-none"
        >
          <span>{isQaExpanded ? 'إخفاء التفصيل' : 'تفصيل المحاور'}</span>
          <ChevronDown
            className={`post-chevron w-3 h-3 ${isQaExpanded ? 'rotate-180' : ''}`}
          />
        </button>
      </div>

      <div className="post-accordion" data-open={isQaExpanded ? 'true' : 'false'}>
        <div className="post-accordion-inner">
          <div className="mt-3 pt-3 border-t border-[#E4E4E2] dark:border-[#2C2C33] space-y-2.5 text-[#18181B] dark:text-white">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
              {qaScorecard.criteria.map((c) => {
                const ratio = c.weight > 0 ? c.score / c.weight : 1;
                const scoreColor =
                  ratio >= 0.8
                    ? 'text-[#047857] dark:text-[#34D399]'
                    : ratio >= 0.6
                      ? 'text-[#B45309] dark:text-[#FBBF24]'
                      : 'text-[#B91C1C] dark:text-[#FCA5A5]';
                return (
                  <div
                    key={c.id}
                    className="p-2.5 bg-[#F6F6F5] dark:bg-[#18181B] rounded-none"
                  >
                    <div className="flex items-center justify-between gap-1 text-[11px] font-bold">
                      <span>
                        {c.id}: {c.label}
                      </span>
                      <span
                        dir="ltr"
                        className={`font-mono tabular-nums ${scoreColor}`}
                      >
                        {c.score}/{c.weight}
                      </span>
                    </div>
                    <div className="text-[10px] text-[#52525B] dark:text-[#A1A1AA] mt-0.5">
                      {c.note}
                    </div>
                  </div>
                );
              })}
            </div>
            {qaScorecard.metrics && (
              <div
                data-testid="qa-analytical-metrics"
                className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 text-[10.5px]"
              >
                <div className="p-2 bg-[#F6F6F5] dark:bg-[#18181B] rounded-none">
                  <div className="text-[#52525B] dark:text-[#A1A1AA]">
                    كثافة الحقائق الموثقة
                  </div>
                  <div className="font-bold text-[#18181B] dark:text-white mt-0.5">
                    <span dir="ltr" className="font-mono tabular-nums">
                      {qaScorecard.metrics.factDensityPer100Words}
                    </span>{' '}
                    لكل 100 كلمة
                  </div>
                </div>
                <div className="p-2 bg-[#F6F6F5] dark:bg-[#18181B] rounded-none">
                  <div className="text-[#52525B] dark:text-[#A1A1AA]">
                    اكتمال بنية 5W+3
                  </div>
                  <div className="font-bold text-[#18181B] dark:text-white mt-0.5">
                    <span
                      dir="ltr"
                      className="inline-block font-mono tabular-nums"
                    >
                      {`${qaScorecard.metrics.fiveWThreeSatisfied}/${qaScorecard.metrics.fiveWThreeTotal}`}
                    </span>
                  </div>
                </div>
                <div className="p-2 bg-[#F6F6F5] dark:bg-[#18181B] rounded-none">
                  <div className="text-[#52525B] dark:text-[#A1A1AA]">
                    حسم التكرار الإنشائي
                  </div>
                  <div
                    className={`font-bold mt-0.5 ${
                      qaScorecard.metrics.repetitionPenalty > 0
                        ? 'text-[#B45309] dark:text-[#FBBF24]'
                        : 'text-[#047857] dark:text-[#34D399]'
                    }`}
                  >
                    {qaScorecard.metrics.repetitionPenalty > 0 ? (
                      <span
                        dir="ltr"
                        className="inline-block font-mono tabular-nums"
                      >
                        {`-${qaScorecard.metrics.repetitionPenalty}`}
                      </span>
                    ) : (
                      '0 (سليم)'
                    )}
                  </div>
                </div>
                <div className="p-2 bg-[#F6F6F5] dark:bg-[#18181B] rounded-none">
                  <div className="text-[#52525B] dark:text-[#A1A1AA]">
                    حارس الاستقلالية (5.4)
                  </div>
                  <div
                    className={`font-bold mt-0.5 ${
                      qaScorecard.metrics.conflictOfInterestCount > 0
                        ? 'text-[#B91C1C] dark:text-[#FCA5A5]'
                        : 'text-[#047857] dark:text-[#34D399]'
                    }`}
                  >
                    {qaScorecard.metrics.conflictOfInterestCount > 0
                      ? `${qaScorecard.metrics.conflictOfInterestCount} تنبيه ترويجي`
                      : 'محايد ومنضبط'}
                  </div>
                </div>
              </div>
            )}
            {qaScorecard.topImprovements.length > 0 && (
              <div className="text-[11px] text-[#52525B] dark:text-[#D4D4D8]">
                <span className="font-bold text-[#B45309] dark:text-[#FBBF24]">
                  أولويات التحسين السريع:
                </span>{' '}
                {qaScorecard.topImprovements.join(' · ')}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
