import React from 'react';
import {
  ChevronDown,
  ExternalLink,
  FileSearch,
  Globe,
} from 'lucide-react';
import type {
  AttachedEditorialDocument,
  WebGroundingSource,
} from '../../types/editorial';
import { verifyArticleClaimsAgainstSources } from '../../utils/factVerifier';

function getSourceHostLabel(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./i, '');
  } catch {
    return url;
  }
}

interface ArticleSourcesPanelsProps {
  messageId: string;
  articleMarkdown: string;
  sources?: WebGroundingSource[];
  sessionAttachments: AttachedEditorialDocument[];
  isSourcesExpanded: boolean;
  onToggleSources: () => void;
  isFactExpanded: boolean;
  onToggleFact: () => void;
}

export function ArticleSourcesPanels({
  articleMarkdown,
  sources = [],
  sessionAttachments,
  isSourcesExpanded,
  onToggleSources,
  isFactExpanded,
  onToggleFact,
}: ArticleSourcesPanelsProps) {
  const factReport = React.useMemo(
    () =>
      articleMarkdown
        ? verifyArticleClaimsAgainstSources({
            articleMarkdown,
            webSources: sources,
            attachments: sessionAttachments,
          })
        : null,
    [articleMarkdown, sessionAttachments, sources],
  );

  return (
    <>
      {sources.length > 0 && (
        <section
          data-testid="web-grounding-sources"
          aria-label="المصادر الحية المستخرجة من الويب"
          className="mt-2 bg-[#FFFFFF] dark:bg-[#202024] rounded-none px-2.5 py-1.5"
        >
          <div
            className={`flex flex-wrap items-center justify-between gap-2 ${
              isSourcesExpanded ? 'pb-1.5 mb-2' : ''
            }`}
          >
            <div className="flex items-center gap-1.5 text-[11px] font-bold text-[#18181B] dark:text-white">
              <Globe className="w-3 h-3 text-[#52525B] dark:text-[#A1A1AA] shrink-0" />
              <span>المصادر الحية المستخرجة من الويب</span>
              <span aria-hidden="true" className="text-[#71717A]">
                ·
              </span>
              <span className="text-[10.5px] font-semibold text-[#52525B] dark:text-[#A1A1AA] tabular-nums">
                {sources.length} رابط موثّق
              </span>
            </div>
            <button
              type="button"
              data-testid="toggle-sources-details-btn"
              aria-expanded={isSourcesExpanded}
              onClick={onToggleSources}
              className="post-press inline-flex items-center gap-1 h-6 px-2 text-[10.5px] font-bold bg-[#EBEBEA] dark:bg-[#313138] hover:bg-[#18181B] dark:hover:bg-white text-[#18181B] dark:text-white hover:text-white dark:hover:text-[#18181B] border-0 rounded-none transition-colors whitespace-nowrap"
            >
              <span>
                {isSourcesExpanded ? 'إخفاء المصادر' : 'عرض المصادر'}
              </span>
              <ChevronDown
                className="post-chevron w-2.5 h-2.5"
                data-open={isSourcesExpanded ? 'true' : 'false'}
              />
            </button>
          </div>
          <div
            className="post-accordion"
            data-open={isSourcesExpanded ? 'true' : 'false'}
          >
            <div className="post-accordion-inner">
              <div
                data-testid="web-grounding-sources-list"
                className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 pb-1 pt-0.5"
              >
                {sources.map((src) => (
                  <a
                    key={src.url}
                    href={src.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="group flex items-start justify-between gap-2 p-2 bg-[#F6F6F5] dark:bg-[#27272C] hover:bg-[#EBEBEA] dark:hover:bg-[#313138] rounded-none transition-colors"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5">
                        {src.tier && (
                          <span
                            className={`px-1 py-0 text-[9.5px] font-bold rounded-none shrink-0 ${
                              src.tier === 'A'
                                ? 'bg-[#18181B] dark:bg-white text-white dark:text-[#18181B]'
                                : 'bg-[#DFDFDC] dark:bg-[#313138] text-[#18181B] dark:text-[#D4D4D8]'
                            }`}
                          >
                            {src.tier === 'A'
                              ? 'Tier-A'
                              : src.tier === 'B'
                                ? 'Tier-B'
                                : 'خلفية'}
                          </span>
                        )}
                        <div className="text-[11px] font-bold text-[#18181B] dark:text-white group-hover:underline line-clamp-1">
                          {src.title}
                        </div>
                      </div>
                      <div
                        dir="ltr"
                        className="text-[10px] text-[#52525B] dark:text-[#A1A1AA] truncate text-right mt-0.5"
                      >
                        {getSourceHostLabel(src.url)}
                      </div>
                    </div>
                    <ExternalLink className="w-3 h-3 text-[#71717A] dark:text-[#A1A1AA] group-hover:text-[#18181B] dark:group-hover:text-white shrink-0 mt-0.5 transition-colors" />
                  </a>
                ))}
              </div>
            </div>
          </div>
        </section>
      )}

      {factReport && factReport.totalClaims > 0 && (
        <section
          data-testid="cross-source-fact-verifier"
          aria-label="مدقق مطابقة الأرقام والتواريخ عبر المصادر"
          className="mt-2 bg-[#FFFFFF] dark:bg-[#202024] rounded-none px-2.5 py-1.5"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-bold text-[#18181B] dark:text-white">
              <FileSearch className="w-3 h-3 text-[#52525B] dark:text-[#A1A1AA] shrink-0" />
              <span>مدقق الأرقام والتواريخ عبر المصادر (4.1 / 5.2)</span>
              <span aria-hidden="true" className="text-[#71717A]">
                ·
              </span>
              <span
                dir="ltr"
                data-testid="fact-verifier-ratio"
                className="inline-block font-mono text-[10px] px-1.5 py-0.5 bg-[#EBEBEA] dark:bg-[#313138] tabular-nums"
              >
                {factReport.matchedCount + factReport.approximateCount}/{factReport.totalClaims}
              </span>
              {factReport.unverifiedCount > 0 && (
                <span className="text-[10px] font-bold text-[#B45309] dark:text-[#FBBF24]">
                  {factReport.unverifiedCount} يتطلب تدقيقاً بشرياً
                </span>
              )}
            </div>

            <button
              type="button"
              data-testid="toggle-fact-verifier-btn"
              aria-expanded={isFactExpanded}
              onClick={onToggleFact}
              className="post-press inline-flex items-center gap-1 h-6 px-2 text-[10.5px] font-bold bg-[#EBEBEA] dark:bg-[#313138] hover:bg-[#18181B] dark:hover:bg-white text-[#18181B] dark:text-white hover:text-white dark:hover:text-[#18181B] border-0 rounded-none transition-colors whitespace-nowrap"
            >
              <span>
                {isFactExpanded ? 'إخفاء المطابقة' : 'فحص المطابقة'}
              </span>
              <ChevronDown
                className="post-chevron w-2.5 h-2.5"
                data-open={isFactExpanded ? 'true' : 'false'}
              />
            </button>
          </div>

          <div
            className="post-accordion"
            data-open={isFactExpanded ? 'true' : 'false'}
          >
            <div className="post-accordion-inner">
              <div
                data-testid="fact-verifier-list"
                className="mt-2 pt-2 border-t border-[#E4E4E2] dark:border-[#2C2C33] space-y-1.5 text-[10.5px]"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 text-[#52525B] dark:text-[#A1A1AA]">
                  <span>
                    نطاق الفحص: {factReport.webSourcesSearchedCount} مصدر ويب ·{' '}
                    {factReport.attachmentsSearchedCount} وثيقة مرفقة
                  </span>
                  <span className="font-bold text-[#18181B] dark:text-white">
                    <span dir="ltr" className="inline-block font-mono tabular-nums">
                      {factReport.coveragePercent}%
                    </span>{' '}
                    تغطية مصدرية
                  </span>
                </div>

                <ul className="space-y-1.5">
                  {factReport.items.map((item) => (
                    <li
                      key={item.id}
                      data-fact-status={item.status}
                      className="p-2 bg-[#F6F6F5] dark:bg-[#18181B] rounded-none space-y-1"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-1.5">
                        <div className="flex items-center gap-1.5 font-bold text-[#18181B] dark:text-white">
                          <span
                            dir="auto"
                            className={`inline-block px-1.5 py-0.5 bg-[#FFFFFF] dark:bg-[#27272C] text-[10px] tabular-nums ${
                              /[\u0600-\u06FF]/.test(item.rawToken) ? 'font-sans' : 'font-mono'
                            }`}
                          >
                            {item.rawToken}
                          </span>
                          <span
                            className={`px-1.5 py-0.5 text-[9.5px] font-bold ${
                              item.status === 'matched'
                                ? 'bg-[#ECFDF5] dark:bg-[#12261F] text-[#047857] dark:text-[#34D399]'
                                : item.status === 'approximate'
                                  ? 'bg-[#EBEBEA] dark:bg-[#313138] text-[#18181B] dark:text-white'
                                  : 'bg-[#FFFBEB] dark:bg-[#261F12] text-[#B45309] dark:text-[#FBBF24] border border-[#FDE68A] dark:border-[#4F3E1A]'
                            }`}
                          >
                            {item.statusLabelAr}
                          </span>
                        </div>
                        {item.matchedSource && (
                          <span className="text-[10px] text-[#52525B] dark:text-[#A1A1AA] truncate max-w-[260px]">
                            {item.matchedSource.kind === 'attachment'
                              ? `وثيقة: ${item.matchedSource.label}`
                              : `مصدر: ${item.matchedSource.label}`}
                          </span>
                        )}
                      </div>

                      <div className="text-[#27272A] dark:text-[#E4E4E7] leading-relaxed">
                        {item.contextSentence}
                      </div>

                      {item.matchedSource?.snippet && (
                        <div className="text-[10px] text-[#52525B] dark:text-[#A1A1AA] bg-[#FFFFFF] dark:bg-[#202024] px-2 py-1">
                          <span className="font-bold">المقتطف المطابق: </span>
                          {item.matchedSource.snippet}
                        </div>
                      )}
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          </div>
        </section>
      )}
    </>
  );
}
