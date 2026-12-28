import React from 'react';
import {
  AlertOctagon,
  AlertTriangle,
  BookmarkCheck,
  BookmarkPlus,
  BookText,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  Fingerprint,
  Quote,
} from 'lucide-react';
import type {
  AttachedEditorialDocument,
  EvidenceTelemetry,
  WebGroundingSource,
} from '../../types/editorial';
import {
  createEvidenceSnapshotRecord,
  type EvidenceSnapshotRecord,
} from '../../utils/evidenceHash';
import { verifyArticleClaimsAgainstSources } from '../../utils/factVerifier';
import { addClaimToLivingFactLedger } from '../../hooks/useLivingFactLedger';
import { computeSourceOverlap } from '../../utils/overlapGuard';
import { checkMultilingualGlossary } from '../../utils/multilingualGlossary';

interface ArticleIntegrityStripProps {
  articleId: string;
  articleMarkdown: string;
  sources?: WebGroundingSource[];
  attachments?: AttachedEditorialDocument[];
  evidenceTelemetry?: EvidenceTelemetry;
}

export function ArticleIntegrityStrip({
  articleId,
  articleMarkdown,
  sources = [],
  attachments = [],
  evidenceTelemetry,
}: ArticleIntegrityStripProps) {
  const [snapshot, setSnapshot] = React.useState<EvidenceSnapshotRecord | null>(
    null,
  );
  const [expandedPanel, setExpandedPanel] = React.useState<
    'claims' | 'contradictions' | null
  >(null);
  const [savedClaimIds, setSavedClaimIds] = React.useState<Record<string, boolean>>({});

  React.useEffect(() => {
    let active = true;
    const trimmed = articleMarkdown.trim();
    if (!trimmed) {
      setSnapshot(null);
      return;
    }
    void createEvidenceSnapshotRecord(
      articleId,
      trimmed,
      sources.map((src, idx) => ({
        id: `S${idx + 1}`,
        url: src.url,
        title: src.title,
        tier: src.tier,
      })),
    ).then((record) => {
      if (active) setSnapshot(record);
    });
    return () => {
      active = false;
    };
  }, [articleId, articleMarkdown, sources]);

  const claimReport = React.useMemo(
    () =>
      sources.length > 0 || attachments.length > 0
        ? verifyArticleClaimsAgainstSources({
            articleMarkdown,
            webSources: sources,
            attachments,
          })
        : null,
    [articleMarkdown, attachments, sources],
  );

  const overlapReport = React.useMemo(
    () =>
      computeSourceOverlap(
        articleMarkdown,
        sources
          .filter((s) => Boolean((s.snippet || s.title || '').trim().length > 20))
          .map((s, idx) => ({
            id: `S${idx + 1}`,
            label: s.title || s.url,
            text: `${s.title ?? ''} ${s.snippet ?? ''}`.trim(),
          })),
        10,
      ),
    [articleMarkdown, sources],
  );

  const glossaryIssues = React.useMemo(
    () => checkMultilingualGlossary(articleMarkdown),
    [articleMarkdown],
  );

  const contradictions = evidenceTelemetry?.contradictions ?? [];
  const retractedSources = sources.filter((s) => s.retractedOrCorrected);
  const langsUsed = evidenceTelemetry?.languagesUsed ?? [];
  const researchTimedOut = Boolean(evidenceTelemetry?.researchTimedOut);
  const matchedQuoteClaims =
    claimReport?.items.filter((i) => i.matchedSource?.snippet) ?? [];

  if (
    !snapshot &&
    !overlapReport.hasRisk &&
    glossaryIssues.length === 0 &&
    contradictions.length === 0 &&
    retractedSources.length === 0 &&
    !researchTimedOut &&
    matchedQuoteClaims.length === 0
  ) {
    return null;
  }

  return (
    <div
      data-testid="article-integrity-strip"
      className="mt-2 bg-[#F6F6F5] dark:bg-[#18181B] border border-[#E4E4E2] dark:border-[#2C2C33] text-[10.5px]"
    >
      <div className="px-3 py-2 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
          {snapshot && (
            <span
              key={snapshot.combinedHash}
              data-testid="article-sha256-seal"
              title={`بصمة المحتوى والأدلة: ${snapshot.combinedHash}`}
              className="post-seal-stamp inline-flex items-center gap-1 font-bold text-[#047857] dark:text-[#34D399]"
            >
              <Fingerprint className="w-3.5 h-3.5 shrink-0" />
              <span>SHA-256:</span>
              <code dir="ltr" className="font-mono text-[10px]">
                {snapshot.combinedHash.slice(0, 12)}
              </code>
            </span>
          )}

          {claimReport && claimReport.totalClaims > 0 && (
            <button
              type="button"
              data-testid="article-claim-quotes-btn"
              onClick={() =>
                setExpandedPanel((p) => (p === 'claims' ? null : 'claims'))
              }
              className="post-press inline-flex items-center gap-1 px-1.5 py-0.5 bg-[#FFFFFF] dark:bg-[#24242A] border border-[#D4D4D2] dark:border-[#34343C] font-bold text-[#18181B] dark:text-white hover:border-[#F40009] cursor-pointer rounded-none"
            >
              <Quote className="w-3 h-3 text-[#047857] dark:text-[#34D399] shrink-0" />
              <span>
                مؤكّد باقتباس: {claimReport.matchedCount}/{claimReport.totalClaims}
              </span>
              {expandedPanel === 'claims' ? (
                <ChevronUp className="w-3 h-3" />
              ) : (
                <ChevronDown className="w-3 h-3" />
              )}
            </button>
          )}

          {contradictions.length > 0 && (
            <button
              type="button"
              data-testid="article-contradictions-btn"
              onClick={() =>
                setExpandedPanel((p) =>
                  p === 'contradictions' ? null : 'contradictions',
                )
              }
              className="post-press inline-flex items-center gap-1 px-1.5 py-0.5 bg-[#FEF2F2] dark:bg-[#33181A] border border-[#FECACA] dark:border-[#7F1D1D] font-bold text-[#B91C1C] dark:text-[#FCA5A5] cursor-pointer rounded-none"
            >
              <AlertOctagon className="w-3 h-3 shrink-0" />
              <span>تعارض بين مصدرين ({contradictions.length})</span>
              {expandedPanel === 'contradictions' ? (
                <ChevronUp className="w-3 h-3" />
              ) : (
                <ChevronDown className="w-3 h-3" />
              )}
            </button>
          )}

          {retractedSources.length > 0 && (
            <span
              data-testid="article-retraction-warning"
              className="inline-flex items-center gap-1 font-bold text-[#B91C1C] dark:text-[#FCA5A5]"
              title={retractedSources.map((s) => s.title).join('\n')}
            >
              <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
              <span>تنبيه تصحيح/سحب ({retractedSources.length})</span>
            </span>
          )}

          {researchTimedOut && (
            <span
              data-testid="article-research-timeout-warning"
              className="inline-flex items-center gap-1 font-bold text-[#B45309] dark:text-[#FBBF24]"
              title="تجاوز البحث الحي في الويب المهلة الزمنية (6.5 ثانية) وتم التوليد دون انتظار مصادر إضافية."
            >
              <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
              <span>انتهت مهلة البحث الحي</span>
            </span>
          )}

          {overlapReport.hasRisk ? (
            <span
              data-testid="article-overlap-warning"
              className="inline-flex items-center gap-1 font-bold text-[#B45309] dark:text-[#FBBF24]"
              title={overlapReport.matches
                .map((m) => `${m.sourceId}: ${m.phrase}`)
                .join('\n')}
            >
              <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
              <span>
                تطابق حرفي محتمل ({overlapReport.matchCount})
              </span>
            </span>
          ) : (
            sources.length > 0 && (
              <span className="inline-flex items-center gap-1 text-[#52525B] dark:text-[#A1A1AA]">
                <CheckCircle2 className="w-3 h-3 text-[#047857] dark:text-[#34D399] shrink-0" />
                <span>لا يوجد تطابق حرفي طويل</span>
              </span>
            )
          )}

          {glossaryIssues.length > 0 && (
            <span
              data-testid="article-glossary-warning"
              className="inline-flex items-center gap-1 font-bold text-[#B45309] dark:text-[#FBBF24]"
              title={glossaryIssues
                .map((v) => `«${v.matchedVariant}» → «${v.preferredTerm}»`)
                .join(' | ')}
            >
              <BookText className="w-3.5 h-3.5 shrink-0" />
              <span>مصطلحات موحّدة ({glossaryIssues.length})</span>
            </span>
          )}
        </div>

        {langsUsed.length > 0 && (
          <div className="flex items-center gap-1 shrink-0" dir="ltr">
            {langsUsed.map((lang) => (
              <span
                key={lang}
                className="px-1 py-px text-[9px] font-mono font-bold bg-[#E4E4E2] dark:bg-[#2E2E35] text-[#18181B] dark:text-[#D4D4D8]"
              >
                {lang.toUpperCase()}
              </span>
            ))}
          </div>
        )}
      </div>

      {/* Expandable Claim-to-Quote Evidence Panel */}
      {expandedPanel === 'claims' && claimReport && (
        <div
          data-testid="article-claim-quotes-panel"
          className="px-3 pb-2.5 pt-2 border-t border-[#E4E4E2] dark:border-[#2C2C33] space-y-1.5 max-h-60 overflow-y-auto"
        >
          {claimReport.items.slice(0, 12).map((item) => {
            const ms = item.matchedSource;
            const statusStyle =
              item.status === 'matched'
                ? 'border-[#10B981]/40 bg-[#ECFDF5] dark:bg-[#064E3B]/25'
                : item.status === 'approximate'
                  ? 'border-[#F59E0B]/40 bg-[#FFFBEB] dark:bg-[#78350F]/20'
                  : 'border-[#E4E4E2] dark:border-[#34343C] bg-[#FFFFFF] dark:bg-[#202024]';
            return (
              <div
                key={item.id}
                className={`p-2 border ${statusStyle} space-y-1`}
              >
                <div className="flex flex-wrap items-center justify-between gap-1.5">
                  <div className="flex items-center gap-1.5">
                    <span className="font-mono font-extrabold text-[#18181B] dark:text-white">
                      {item.rawToken}
                    </span>
                    <span className="text-[10px] font-bold text-[#52525B] dark:text-[#D4D4D8]">
                      {item.statusLabelAr}
                    </span>
                  </div>
                  {ms && (
                    <div className="flex items-center gap-1 text-[9.5px] font-mono">
                      {ms.tier && (
                        <span className="px-1 bg-[#18181B] dark:bg-white text-white dark:text-[#18181B] font-bold">
                          Tier-{ms.tier}
                        </span>
                      )}
                      {ms.lang && (
                        <span className="px-1 bg-[#E4E4E2] dark:bg-[#313138] text-[#18181B] dark:text-[#D4D4D8]">
                          {ms.lang.toUpperCase()}
                        </span>
                      )}
                      {ms.pubDate && (
                        <span className="text-[#71717A] dark:text-[#A1A1AA]">
                          {ms.pubDate}
                        </span>
                      )}
                      {item.status !== 'unverified' && (
                        <button
                          type="button"
                          data-testid={`save-claim-ledger-${item.id}`}
                          onClick={() => {
                            void addClaimToLivingFactLedger(item).then(() => {
                              setSavedClaimIds((prev) => ({ ...prev, [item.id]: true }));
                            });
                          }}
                          className={`post-press inline-flex items-center gap-0.5 px-1.5 py-0.5 font-sans font-bold text-[9.5px] border rounded-none cursor-pointer ${
                            savedClaimIds[item.id]
                              ? 'bg-[#047857] text-white border-[#047857]'
                              : 'bg-[#FFFFFF] dark:bg-[#27272C] text-[#18181B] dark:text-white border-[#D4D4D2] dark:border-[#3F3F46] hover:border-[#F40009]'
                          }`}
                        >
                          {savedClaimIds[item.id] ? (
                            <>
                              <BookmarkCheck className="w-2.5 h-2.5" />
                              <span>محفوظة</span>
                            </>
                          ) : (
                            <>
                              <BookmarkPlus className="w-2.5 h-2.5" />
                              <span>حفظ في السجل</span>
                            </>
                          )}
                        </button>
                      )}
                    </div>
                  )}
                </div>

                {ms ? (
                  <div className="text-[10px] text-[#3F3F46] dark:text-[#D4D4D8] leading-relaxed">
                    <div className="italic">«{ms.snippet}»</div>
                    <div className="mt-0.5 flex items-center gap-1.5 text-[9.5px] text-[#52525B] dark:text-[#A1A1AA]">
                      <span>{ms.sourceLabel || ms.label}</span>
                      {ms.retractedOrCorrected && (
                        <span className="font-bold text-[#B91C1C] dark:text-[#FCA5A5]">
                          (تصحيح/سحب لاحق)
                        </span>
                      )}
                      {ms.url && (
                        <a
                          href={ms.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-0.5 text-[#F40009] hover:underline"
                        >
                          <span>المصدر</span>
                          <ExternalLink className="w-2.5 h-2.5" />
                        </a>
                      )}
                    </div>
                  </div>
                ) : (
                  <div className="text-[10px] text-[#71717A] dark:text-[#A1A1AA] line-clamp-1">
                    {item.contextSentence}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Expandable Contradictions Panel */}
      {expandedPanel === 'contradictions' && contradictions.length > 0 && (
        <div
          data-testid="article-contradictions-panel"
          className="px-3 pb-2.5 pt-2 border-t border-[#FECACA] dark:border-[#7F1D1D] space-y-1.5"
        >
          {contradictions.map((c) => (
            <div
              key={c.id}
              className="p-2 bg-[#FEF2F2] dark:bg-[#2A1618] border border-[#FECACA] dark:border-[#522328] space-y-1"
            >
              <div className="font-bold text-[#991B1B] dark:text-[#FCA5A5]">
                تباين محتمل حول «{c.topicHint}»{c.year ? ` (${c.year})` : ''}
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 text-[10px]">
                <div className="p-1.5 bg-white dark:bg-[#1E1E22] border border-[#E4E4E2] dark:border-[#34343C]">
                  <div className="font-bold text-[#18181B] dark:text-white">
                    {c.claimA.token}{' '}
                    <span className="font-mono text-[9.5px] text-[#71717A]">
                      ({c.claimA.domain})
                    </span>
                  </div>
                  <div className="text-[#52525B] dark:text-[#A1A1AA] line-clamp-2">
                    «{c.claimA.excerpt}»
                  </div>
                </div>
                <div className="p-1.5 bg-white dark:bg-[#1E1E22] border border-[#E4E4E2] dark:border-[#34343C]">
                  <div className="font-bold text-[#18181B] dark:text-white">
                    {c.claimB.token}{' '}
                    <span className="font-mono text-[9.5px] text-[#71717A]">
                      ({c.claimB.domain})
                    </span>
                  </div>
                  <div className="text-[#52525B] dark:text-[#A1A1AA] line-clamp-2">
                    «{c.claimB.excerpt}»
                  </div>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
