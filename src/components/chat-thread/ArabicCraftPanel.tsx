import React from 'react';
import { RollingNumber } from '../ui/RollingNumber';
import {
  ChevronDown,
  ChevronUp,
  Feather,
  Loader2,
  ShieldCheck,
  Sparkles,
  Lock,
} from 'lucide-react';
import type {
  AttachedEditorialDocument,
  PartialRewriteAction,
  WebGroundingSource,
} from '../../types/editorial';
import { analyzeArabicNewsroomCraft } from '../../utils/arabicCraftAnalyzer';
import { buildSilentCritiqueTargets } from '../../utils/evidenceBlueprint';
import type { GuardrailAuditResult } from '../../utils/policyGuardrails';

interface ArabicCraftPanelProps {
  messageId: string;
  articleMarkdown: string;
  guardrailAudit: GuardrailAuditResult | null;
  sources?: WebGroundingSource[];
  attachments?: AttachedEditorialDocument[];
  isCurrentSessionBusy: boolean;
  hasGlobalActiveJob: boolean;
  isRewritingThisMessage: boolean;
  onPartialRewrite?: (
    messageId: string,
    segment: { raw: string; start: number; end: number },
    action: PartialRewriteAction,
    guidanceContext?: string,
  ) => void;
}

function findPrimaryProseSpan(
  articleMarkdown: string,
): { raw: string; start: number; end: number } | null {
  const regex = /[^\r\n]+(?:\r?\n(?!\s*\r?\n)[^\r\n]+)*/g;
  let match: RegExpExecArray | null;
  let best: { raw: string; start: number; end: number; len: number } | null = null;
  while ((match = regex.exec(articleMarkdown)) !== null) {
    const raw = match[0];
    const trimmed = raw.trim();
    if (
      trimmed.length < 50 ||
      /^#{1,6}\s/.test(trimmed) ||
      /^---+$/.test(trimmed) ||
      /^\|/.test(trimmed)
    ) {
      continue;
    }
    const start = match.index + Math.max(0, raw.indexOf(trimmed));
    const end = start + trimmed.length;
    if (!best || trimmed.length > best.len) {
      best = { raw: trimmed, start, end, len: trimmed.length };
    }
  }
  return best ? { raw: best.raw, start: best.start, end: best.end } : null;
}

export function ArabicCraftPanel({
  messageId,
  articleMarkdown,
  guardrailAudit,
  sources = [],
  attachments = [],
  isCurrentSessionBusy,
  hasGlobalActiveJob,
  isRewritingThisMessage,
  onPartialRewrite,
}: ArabicCraftPanelProps) {
  const [expanded, setExpanded] = React.useState<'craft' | 'critique' | null>(null);

  const report = React.useMemo(
    () => analyzeArabicNewsroomCraft(articleMarkdown),
    [articleMarkdown],
  );

  const critiqueTargets = React.useMemo(
    () =>
      buildSilentCritiqueTargets({
        articleMarkdown,
        guardrailAudit,
        sources,
        attachments,
      }),
    [articleMarkdown, attachments, guardrailAudit, sources],
  );

  const primarySpan = React.useMemo(
    () => findPrimaryProseSpan(articleMarkdown),
    [articleMarkdown],
  );

  if (report.wordCount < 15) return null;

  const scoreTone =
    report.craftScore >= 80
      ? 'text-[#047857] dark:text-[#34D399]'
      : report.craftScore >= 60
        ? 'text-[#B45309] dark:text-[#FBBF24]'
        : 'text-[#B91C1C] dark:text-[#FCA5A5]';

  const rewriteDisabled =
    !onPartialRewrite || isCurrentSessionBusy || hasGlobalActiveJob;

  return (
    <div
      data-testid="arabic-craft-strip"
      className="mt-2 bg-[#FFFFFF] dark:bg-[#1E1E23] border border-[#E4E4E2] dark:border-[#2C2C33] text-[10.5px]"
    >
      <div className="px-3 py-2 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            data-testid="arabic-craft-toggle-btn"
            aria-expanded={expanded === 'craft'}
            onClick={() => setExpanded((p) => (p === 'craft' ? null : 'craft'))}
            className="post-press inline-flex items-center gap-1.5 px-2 py-0.5 bg-[#F6F6F5] dark:bg-[#27272C] border border-[#D4D4D2] dark:border-[#3A3A44] font-bold text-[#18181B] dark:text-white hover:border-[#F40009] cursor-pointer rounded-none"
          >
            <Feather className="w-3 h-3 text-[#F40009] shrink-0" />
            <span>الصياغة الصحفية:</span>
            <span dir="ltr" className={`font-mono font-extrabold tabular-nums ${scoreTone}`}>
              <RollingNumber value={report.craftScore} durationMs={520} suffix="/100" />
            </span>
            {report.totalClicheHits > 0 && (
              <span className="text-[9.5px] text-[#B45309] dark:text-[#FBBF24]">
                ({report.totalClicheHits} كليشيه)
              </span>
            )}
            {expanded === 'craft' ? (
              <ChevronUp className="w-3 h-3" />
            ) : (
              <ChevronDown className="w-3 h-3" />
            )}
          </button>

          {critiqueTargets.length > 0 && (
            <button
              type="button"
              data-testid="silent-critique-toggle-btn"
              aria-expanded={expanded === 'critique'}
              onClick={() => setExpanded((p) => (p === 'critique' ? null : 'critique'))}
              className="post-press inline-flex items-center gap-1 px-2 py-0.5 bg-[#FFFBEB] dark:bg-[#261F12] border border-[#FDE68A] dark:border-[#4D3D1C] font-bold text-[#B45309] dark:text-[#FBBF24] hover:border-[#B45309] cursor-pointer rounded-none"
            >
              <ShieldCheck className="w-3 h-3 shrink-0" />
              <span>المدقق الداخلي ({critiqueTargets.length})</span>
              {expanded === 'critique' ? (
                <ChevronUp className="w-3 h-3" />
              ) : (
                <ChevronDown className="w-3 h-3" />
              )}
            </button>
          )}
        </div>

        {onPartialRewrite && primarySpan && (
          <button
            type="button"
            data-testid="humanize-newsroom-btn"
            disabled={rewriteDisabled}
            onClick={() =>
              onPartialRewrite(
                messageId,
                primarySpan,
                'humanize_newsroom',
                report.cliches.length > 0
                  ? `أزل هذه الكليشيهات تحديداً: ${report.cliches.map((c) => c.phrase).join('، ')}.`
                  : 'شدّ الإيقاع وارفع حدة الأسلوب الصحفي مع قفل كل الأرقام والمراجع حرفياً.',
              )
            }
            className="post-press inline-flex items-center gap-1 h-6 px-2.5 text-[10.5px] font-bold bg-[#18181B] dark:bg-white hover:bg-[#F40009] dark:hover:bg-[#F40009] text-white dark:text-[#18181B] dark:hover:text-white disabled:opacity-45 disabled:cursor-not-allowed border-0 rounded-none whitespace-nowrap transition-colors"
          >
            {isRewritingThisMessage ? (
              <Loader2 className="w-3 h-3 animate-spin" />
            ) : (
              <Sparkles className="w-3 h-3" />
            )}
            <span>تلميع صحفي بشري</span>
          </button>
        )}
      </div>

      {expanded === 'craft' && (
        <div
          data-testid="arabic-craft-panel"
          className="px-3 pb-2.5 pt-2 border-t border-[#E4E4E2] dark:border-[#2C2C33] space-y-2 bg-[#F6F6F5] dark:bg-[#18181B]"
        >
          <div className="flex flex-wrap items-center justify-between gap-1 text-[10.5px]">
            <span className={`font-bold ${scoreTone}`}>{report.verdictLabelAr}</span>
            <span className="text-[#52525B] dark:text-[#A1A1AA] tabular-nums">
              {report.wordCount} كلمة · {report.sentenceCount} جملة · {report.paragraphCount} فقرة
            </span>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 text-[10px]">
            <div className="p-2 bg-[#FFFFFF] dark:bg-[#202024] border border-[#E4E4E2] dark:border-[#2E2E35]">
              <div className="text-[#71717A] dark:text-[#A1A1AA]">حدة المقدمة</div>
              <div dir="ltr" className="font-mono font-bold text-right tabular-nums text-[#18181B] dark:text-white">
                {report.leadSharpness.score}/100
              </div>
            </div>
            <div className="p-2 bg-[#FFFFFF] dark:bg-[#202024] border border-[#E4E4E2] dark:border-[#2E2E35]">
              <div className="text-[#71717A] dark:text-[#A1A1AA]">إيقاع الجمل</div>
              <div dir="ltr" className="font-mono font-bold text-right tabular-nums text-[#18181B] dark:text-white">
                {report.cadence.burstinessScore}/100 ({report.cadence.avgSentenceWords}w)
              </div>
            </div>
            <div className="p-2 bg-[#FFFFFF] dark:bg-[#202024] border border-[#E4E4E2] dark:border-[#2E2E35]">
              <div className="text-[#71717A] dark:text-[#A1A1AA]">المبني للمجهول</div>
              <div dir="ltr" className="font-mono font-bold text-right tabular-nums text-[#18181B] dark:text-white">
                {report.passiveRatioPercent}%
              </div>
            </div>
            <div className="p-2 bg-[#FFFFFF] dark:bg-[#202024] border border-[#E4E4E2] dark:border-[#2E2E35]">
              <div className="text-[#71717A] dark:text-[#A1A1AA]">التكرار المعجمي</div>
              <div dir="ltr" className="font-mono font-bold text-right tabular-nums text-[#18181B] dark:text-white">
                {report.repetitionPercent}%
              </div>
            </div>
          </div>

          {report.cliches.length > 0 && (
            <div className="space-y-1">
              <div className="font-bold text-[#18181B] dark:text-white">
                كليشيهات آلية مرصودة:
              </div>
              <div className="flex flex-wrap gap-1">
                {report.cliches.map((c) => (
                  <span
                    key={c.phrase}
                    title={c.suggestionAr}
                    className="inline-flex items-center gap-1 px-1.5 py-0.5 bg-[#FFFBEB] dark:bg-[#261F12] border border-[#FDE68A] dark:border-[#4D3D1C] text-[#92400E] dark:text-[#FBBF24] text-[10px]"
                  >
                    <span className="font-bold">{c.phrase}</span>
                    <span dir="ltr" className="font-mono text-[9.5px]">×{c.count}</span>
                  </span>
                ))}
              </div>
            </div>
          )}

          {report.topSuggestionsAr.length > 0 && (
            <ul className="list-disc pr-4 space-y-0.5 text-[10px] text-[#3F3F46] dark:text-[#D4D4D8]">
              {report.topSuggestionsAr.slice(0, 3).map((tip) => (
                <li key={tip}>{tip}</li>
              ))}
            </ul>
          )}
        </div>
      )}

      {expanded === 'critique' && critiqueTargets.length > 0 && (
        <div
          data-testid="silent-critique-panel"
          className="px-3 pb-2.5 pt-2 border-t border-[#FDE68A] dark:border-[#4D3D1C] space-y-1.5 bg-[#FFFBEB]/60 dark:bg-[#1E1A12]"
        >
          <div className="text-[10px] text-[#78350F] dark:text-[#FCD34D] font-semibold">
            فحص صامت للفقرات التي تحتوي ادعاءات غير مسنودة أو ملاحظات دستورية فقط (بقية المقال لا يُمس).
          </div>
          {critiqueTargets.map((target) => (
            <div
              key={target.id}
              className="p-2 bg-[#FFFFFF] dark:bg-[#202024] border border-[#E4E4E2] dark:border-[#34343C] space-y-1.5"
            >
              <div className="flex flex-wrap items-center justify-between gap-1.5">
                <span className="font-bold text-[#18181B] dark:text-white text-[10px]">
                  فقرة #{target.paragraphIndex + 1} · {target.reasonAr}
                </span>
                {onPartialRewrite && (
                  <button
                    type="button"
                    data-testid={`silent-critique-apply-${target.paragraphIndex}`}
                    disabled={rewriteDisabled}
                    onClick={() =>
                      onPartialRewrite(
                        messageId,
                        {
                          raw: target.paragraphText,
                          start: target.startOffset,
                          end: target.endOffset,
                        },
                        'silent_chief_editor',
                        target.guidanceDirective,
                      )
                    }
                    className="post-press inline-flex items-center gap-1 h-5 px-2 text-[9.5px] font-bold bg-[#18181B] dark:bg-white hover:bg-[#F40009] text-white dark:text-[#18181B] hover:text-white disabled:opacity-45 border-0 rounded-none"
                  >
                    <span>تنقيح صامت (قبل/بعد)</span>
                  </button>
                )}
              </div>
              <p className="text-[10px] text-[#52525B] dark:text-[#A1A1AA] line-clamp-2 leading-relaxed">
                {target.paragraphText}
              </p>
              {target.lockedTokens.length > 0 && (
                <div className="flex flex-wrap items-center gap-1 text-[9.5px] text-[#047857] dark:text-[#34D399]">
                  <Lock className="w-2.5 h-2.5 shrink-0" />
                  <span>أرقام مقفولة حرفياً:</span>
                  {target.lockedTokens.map((tok) => (
                    <span
                      key={tok}
                      dir="ltr"
                      className="px-1 bg-[#ECFDF5] dark:bg-[#064E3B]/40 font-mono font-bold"
                    >
                      {tok}
                    </span>
                  ))}
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
