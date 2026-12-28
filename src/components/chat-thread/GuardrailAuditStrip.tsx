import React from 'react';
import {
  BarChart3,
  ChevronDown,
  Loader2,
  Scale,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Undo2,
} from 'lucide-react';
import type {
  CalibrationEventType,
  EditorialMode,
  EditorialRuleFile,
  PartialRewriteAction,
  RevisionSourceAction,
} from '../../types/editorial';
import { findSegmentContainingMatch } from '../../utils/partialEdit';
import {
  autoFixGuardrailBreaches,
  type GuardrailAuditResult,
} from '../../utils/policyGuardrails';
import {
  buildAdvisoryGuidanceText,
  buildFindingGuidanceText,
  pickDefaultActionForFinding,
  type BatchRepairScope,
  type RepairBatchPlan,
} from '../../utils/repairPlanner';
import type { ActiveSessionJob } from '../../utils/sessionJob';

interface GuardrailAuditStripProps {
  messageId: string;
  messageText: string;
  articleMarkdown: string;
  mode: EditorialMode;
  rules?: EditorialRuleFile[];
  guardrailAudit: GuardrailAuditResult;
  batchPlanAll: RepairBatchPlan | null;
  batchPlanAdvisories: RepairBatchPlan | null;
  isAdvExpanded: boolean;
  onToggleAdv: () => void;
  isCurrentlyStreaming: boolean;
  isCurrentSessionBusy: boolean;
  hasGlobalActiveJob: boolean;
  isRewritingThisMessage: boolean;
  isBatchRepairingThisMessage: boolean;
  activeJob: ActiveSessionJob | null;
  rewritingTarget?: { messageId: string; segmentStart: number } | null;
  hasUndo: boolean;
  onUndoPartialEdit?: (messageId: string) => void;
  onBatchRepair?: (messageId: string, scope?: BatchRepairScope) => void;
  onPartialRewrite?: (
    messageId: string,
    segment: { raw: string; start: number; end: number },
    action: PartialRewriteAction,
    guidanceContext?: string,
  ) => void;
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

export function GuardrailAuditStrip({
  messageId,
  messageText,
  articleMarkdown,
  mode,
  rules,
  guardrailAudit,
  batchPlanAll,
  batchPlanAdvisories,
  isAdvExpanded,
  onToggleAdv,
  isCurrentlyStreaming,
  isCurrentSessionBusy,
  hasGlobalActiveJob,
  isRewritingThisMessage,
  isBatchRepairingThisMessage,
  activeJob,
  rewritingTarget,
  hasUndo,
  onUndoPartialEdit,
  onBatchRepair,
  onPartialRewrite,
  onUpdateMessageText,
  onLogCalibration,
}: GuardrailAuditStripProps) {
  const advisoryList = guardrailAudit.advisoryFindings ?? [];
  const actionsDisabled =
    isRewritingThisMessage || isCurrentSessionBusy || hasGlobalActiveJob;

  return (
    <div
      data-testid="guardrail-audit-strip"
      className={`mt-1.5 rounded-none px-2.5 py-1.5 text-[11px] border transition-colors ${
        guardrailAudit.passed
          ? 'bg-[#FFFFFF] dark:bg-[#202024] border-[#E4E4E2] dark:border-[#2C2C33] text-[#18181B] dark:text-white'
          : 'bg-[#FEF2F2] dark:bg-[#261618] border-[#FECACA] dark:border-[#522328] text-[#18181B] dark:text-white'
      }`}
    >
      <div className="flex flex-wrap items-center justify-between gap-1.5 font-bold">
        <div className="flex items-center gap-1.5">
          {guardrailAudit.passed ? (
            <>
              <ShieldCheck className="w-3.5 h-3.5 text-[#047857] dark:text-[#34D399] shrink-0" />
              <span>فحص المعجم والحواجز الآلي (2.3A / 5.2): متوافق تماماً</span>
            </>
          ) : (
            <>
              <ShieldAlert className="w-3.5 h-3.5 text-[#B91C1C] dark:text-[#FCA5A5] shrink-0" />
              <span className="text-[#991B1B] dark:text-[#FCA5A5]">
                فحص المعجم والحواجز الآلي: رُصد {guardrailAudit.findings.length}{' '}
                تنبيه قبل النشر
              </span>
            </>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1">
          {hasUndo && onUndoPartialEdit && !isCurrentlyStreaming && (
            <button
              type="button"
              data-testid="undo-partial-edit-btn"
              onClick={() => onUndoPartialEdit(messageId)}
              disabled={
                isRewritingThisMessage ||
                isBatchRepairingThisMessage ||
                isCurrentSessionBusy
              }
              className="post-press inline-flex items-center gap-1 h-6 px-2 text-[10.5px] font-bold bg-[#EBEBEA] dark:bg-[#313138] hover:bg-[#18181B] dark:hover:bg-white text-[#18181B] dark:text-white hover:text-white dark:hover:text-[#18181B] border-0 disabled:opacity-50 rounded-none whitespace-nowrap"
            >
              <Undo2 className="w-2.5 h-2.5" />
              <span>تراجع عن التعديل الجزئي</span>
            </button>
          )}

          {advisoryList.length > 0 && (
            <button
              type="button"
              data-testid="toggle-advisory-details-btn"
              aria-expanded={isAdvExpanded}
              onClick={onToggleAdv}
              className="post-press inline-flex items-center gap-1 h-6 px-2 text-[10.5px] font-bold bg-[#EBEBEA] dark:bg-[#313138] hover:bg-[#DCDCD9] dark:hover:bg-[#3D3D46] text-[#18181B] dark:text-white border-0 rounded-none whitespace-nowrap"
            >
              <span>إرشادات السياق والمصطلح ({advisoryList.length})</span>
              <ChevronDown
                className={`post-chevron w-3 h-3 ${isAdvExpanded ? 'rotate-180' : ''}`}
              />
            </button>
          )}

          {onBatchRepair &&
            batchPlanAll &&
            batchPlanAll.totalActionsCount > 0 && (
              <button
                type="button"
                data-testid="batch-repair-all-btn"
                disabled={isCurrentSessionBusy || hasGlobalActiveJob}
                onClick={() => onBatchRepair(messageId, 'all')}
                title="معالجة التنبيهات والحواجز وإرشادات السياق معاً بترتيب آمن مع حفظ نسخة للتراجع"
                className="post-press inline-flex items-center gap-1 h-6 px-2 text-[10.5px] font-bold bg-[#991B1B] hover:bg-[#7F1D1D] dark:bg-[#DC2626] dark:hover:bg-[#B91C1C] disabled:opacity-50 disabled:cursor-not-allowed text-white border-0 rounded-none transition-colors whitespace-nowrap"
              >
                {isBatchRepairingThisMessage ? (
                  <Loader2 className="w-2.5 h-2.5 animate-spin" />
                ) : (
                  <Sparkles className="w-2.5 h-2.5" />
                )}
                <span>
                  {isBatchRepairingThisMessage && activeJob?.operationLabelAr
                    ? activeJob.operationLabelAr
                    : `إصلاح الكل دفعة واحدة (${batchPlanAll.totalActionsCount})`}
                </span>
              </button>
            )}

          {!guardrailAudit.passed &&
            onUpdateMessageText &&
            batchPlanAll &&
            batchPlanAll.deterministicSwapsCount > 0 &&
            batchPlanAll.segmentTasks.length > 0 && (
              <button
                type="button"
                data-testid="auto-fix-guardrails-btn"
                disabled={isCurrentSessionBusy || hasGlobalActiveJob}
                onClick={() => {
                  const { fixedMarkdown, replacementsApplied } =
                    autoFixGuardrailBreaches(messageText, rules);
                  if (replacementsApplied > 0) {
                    onUpdateMessageText(messageId, fixedMarkdown, {
                      action: 'auto_fix',
                      labelAr: `تبديل فوري (${replacementsApplied})`,
                    });
                    onLogCalibration?.({
                      type: 'guardrail_autofix',
                      ruleRef: '2.3A',
                      detail: `إصلاح آلي لـ ${replacementsApplied} عبارة من المعجم`,
                      mode,
                    });
                  }
                }}
                className="inline-flex items-center gap-1 h-6 px-2 text-[10.5px] font-bold bg-[#EBEBEA] dark:bg-[#313138] hover:bg-[#18181B] hover:text-white disabled:opacity-45 disabled:cursor-not-allowed text-[#18181B] dark:text-white border-0 rounded-none transition-colors whitespace-nowrap"
              >
                <Scale className="w-2.5 h-2.5" />
                <span>تبديل فوري ({batchPlanAll.deterministicSwapsCount})</span>
              </button>
            )}
        </div>
      </div>

      {!guardrailAudit.passed && (
        <ul className="mt-2 space-y-1.5 list-disc pr-4 text-[10.5px] leading-relaxed">
          {guardrailAudit.findings.map((finding) => {
            const matchedSeg =
              !isCurrentlyStreaming && onPartialRewrite && finding.matchedText
                ? findSegmentContainingMatch(articleMarkdown, finding.matchedText)
                : null;
            const isBusySegment =
              Boolean(matchedSeg) &&
              rewritingTarget?.messageId === messageId &&
              rewritingTarget?.segmentStart === matchedSeg?.start;
            const primaryActionLabel =
              finding.id === 'FRESH-001'
                ? 'تأريخ وتوثيق الفقرة'
                : finding.id === 'CLEAN-001'
                  ? 'تنظيف وإصلاح الفقرة'
                  : finding.id === 'COI-001'
                    ? 'تحرير وتوازن الفقرة (5.4)'
                    : 'تطبيق البديل الدبلوماسي على الفقرة';
            const primaryActionType =
              finding.id === 'FRESH-001' ||
              finding.id === 'CLEAN-001' ||
              finding.id === 'COI-001'
                ? 'apply_guidance'
                : pickDefaultActionForFinding(finding);

            return (
              <li key={`${finding.id}-${finding.matchedText ?? ''}`}>
                <span className="font-bold text-[#991B1B] dark:text-[#FCA5A5]">[{finding.ref}]</span>{' '}
                {finding.message}
                {finding.replacement && (
                  <span className="block text-[#52525B] dark:text-[#D4D4D8] mt-0.5">
                    البديل المعتمد: {finding.replacement}
                  </span>
                )}
                {matchedSeg && onPartialRewrite && (
                  <div
                    data-testid="guardrail-finding-actions"
                    className="mt-1 flex flex-wrap items-center gap-1"
                  >
                    <button
                      type="button"
                      disabled={actionsDisabled}
                      onClick={() =>
                        onPartialRewrite(
                          messageId,
                          matchedSeg,
                          primaryActionType,
                          buildFindingGuidanceText(finding),
                        )
                      }
                      className="post-press inline-flex items-center gap-1 h-5 px-2 text-[10px] font-bold bg-[#991B1B] hover:bg-[#7F1D1D] text-white border-0 disabled:opacity-50 disabled:cursor-not-allowed rounded-none whitespace-nowrap"
                    >
                      {isBusySegment ? (
                        <Loader2 className="w-2.5 h-2.5 animate-spin" />
                      ) : (
                        <Scale className="w-2.5 h-2.5" />
                      )}
                      <span>{primaryActionLabel}</span>
                    </button>
                    <button
                      type="button"
                      disabled={actionsDisabled}
                      onClick={() =>
                        onPartialRewrite(messageId, matchedSeg, 'deepen_numbers')
                      }
                      className="inline-flex items-center gap-1 h-5 px-2 text-[10px] font-bold bg-[#FFFFFF] dark:bg-[#313138] hover:bg-[#18181B] hover:text-white text-[#18181B] dark:text-white border-0 disabled:opacity-50 disabled:cursor-not-allowed rounded-none transition-colors whitespace-nowrap"
                    >
                      <BarChart3 className="w-2.5 h-2.5" />
                      <span>تعميق بالأرقام</span>
                    </button>
                    <button
                      type="button"
                      disabled={actionsDisabled}
                      onClick={() =>
                        onPartialRewrite(messageId, matchedSeg, 'simplify')
                      }
                      className="inline-flex items-center gap-1 h-5 px-2 text-[10px] font-bold bg-[#FFFFFF] dark:bg-[#313138] hover:bg-[#18181B] hover:text-white text-[#18181B] dark:text-white border-0 disabled:opacity-50 disabled:cursor-not-allowed rounded-none transition-colors whitespace-nowrap"
                    >
                      <Sparkles className="w-2.5 h-2.5" />
                      <span>تبسيط الصياغة</span>
                    </button>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}

      {advisoryList.length > 0 && (
        <div className="post-accordion" data-open={isAdvExpanded ? 'true' : 'false'}>
          <div className="post-accordion-inner">
            <div
              data-testid="advisory-details-list"
              className="mt-2 pt-2 border-t border-[#E4E4E2] dark:border-[#2C2C33] space-y-1.5 text-[#18181B] dark:text-white"
            >
              <div className="flex flex-wrap items-center justify-between gap-1.5">
                <span className="text-[10.5px] font-bold text-[#52525B] dark:text-[#A1A1AA]">
                  تدقيق المصطلح والسياق التخصصي (استئناسي للمراجعة البشرية — لا يعلّق
                  النشر):
                </span>
                {onBatchRepair &&
                  batchPlanAdvisories &&
                  batchPlanAdvisories.segmentTasks.length > 0 && (
                    <button
                      type="button"
                      data-testid="batch-repair-advisories-btn"
                      disabled={actionsDisabled}
                      onClick={() => onBatchRepair(messageId, 'advisories_only')}
                      className="post-press inline-flex items-center gap-1 h-5 px-2 text-[10px] font-bold bg-[#18181B] dark:bg-white hover:bg-[#313138] dark:hover:bg-[#E4E4E2] text-white dark:text-[#18181B] border-0 disabled:opacity-50 disabled:cursor-not-allowed rounded-none whitespace-nowrap"
                    >
                      {isBatchRepairingThisMessage ? (
                        <Loader2 className="w-2.5 h-2.5 animate-spin" />
                      ) : (
                        <Sparkles className="w-2.5 h-2.5" />
                      )}
                      <span>
                        إصلاح جميع إرشادات السياق (
                        {batchPlanAdvisories.advisoryTasksCount})
                      </span>
                    </button>
                  )}
              </div>
              <ul className="space-y-1.5 text-[10.5px] leading-relaxed">
                {advisoryList.map((adv) => {
                  const matchedSeg =
                    !isCurrentlyStreaming && onPartialRewrite
                      ? findSegmentContainingMatch(articleMarkdown, adv.matchedText)
                      : null;
                  const isBusySegment =
                    Boolean(matchedSeg) &&
                    rewritingTarget?.messageId === messageId &&
                    rewritingTarget?.segmentStart === matchedSeg?.start;

                  return (
                    <li
                      key={`${adv.id}-${adv.matchedText}`}
                      className="p-2 bg-[#F6F6F5] dark:bg-[#18181B] rounded-none"
                    >
                      <div className="flex flex-wrap items-center gap-1.5 font-bold">
                        <span className="px-1.5 py-0.5 bg-[#FFFBEB] dark:bg-[#261F12] text-[#B45309] dark:text-[#FBBF24] text-[9.5px]">
                          {adv.domain}
                        </span>
                        <span className="text-[#52525B] dark:text-[#A1A1AA]">
                          [{adv.ref}]
                        </span>
                        <span>العبارة: «{adv.matchedText}»</span>
                      </div>
                      <div className="mt-1 text-[#27272A] dark:text-[#E4E4E7]">
                        <span className="font-bold">التوجيه: </span>
                        {adv.guidance}
                      </div>
                      {adv.exception && (
                        <div className="mt-0.5 text-[#52525B] dark:text-[#A1A1AA]">
                          <span className="font-bold">الاستثناء: </span>
                          {adv.exception}
                        </div>
                      )}
                      {matchedSeg && onPartialRewrite && (
                        <div
                          data-testid="advisory-finding-actions"
                          className="mt-1.5 pt-1.5 flex flex-wrap items-center gap-1"
                        >
                          <button
                            type="button"
                            disabled={actionsDisabled}
                            onClick={() =>
                              onPartialRewrite(
                                messageId,
                                matchedSeg,
                                'apply_guidance',
                                buildAdvisoryGuidanceText(adv),
                              )
                            }
                            className="post-press inline-flex items-center gap-1 h-5 px-2 text-[10px] font-bold bg-[#18181B] dark:bg-white hover:bg-[#313138] dark:hover:bg-[#E4E4E2] text-white dark:text-[#18181B] border-0 disabled:opacity-50 disabled:cursor-not-allowed rounded-none whitespace-nowrap"
                          >
                            {isBusySegment ? (
                              <Loader2 className="w-2.5 h-2.5 animate-spin" />
                            ) : (
                              <Scale className="w-2.5 h-2.5" />
                            )}
                            <span>تطبيق التوجيه والدبلوماسي على الفقرة</span>
                          </button>
                          <button
                            type="button"
                            disabled={actionsDisabled}
                            onClick={() =>
                              onPartialRewrite(
                                messageId,
                                matchedSeg,
                                'deepen_numbers',
                              )
                            }
                            className="post-press inline-flex items-center gap-1 h-5 px-2 text-[10px] font-bold bg-[#EBEBEA] dark:bg-[#313138] hover:bg-[#18181B] dark:hover:bg-white hover:text-white dark:hover:text-[#18181B] text-[#18181B] dark:text-white border-0 disabled:opacity-50 disabled:cursor-not-allowed rounded-none whitespace-nowrap"
                          >
                            <BarChart3 className="w-2.5 h-2.5" />
                            <span>تعميق بالأرقام</span>
                          </button>
                          <button
                            type="button"
                            disabled={actionsDisabled}
                            onClick={() =>
                              onPartialRewrite(messageId, matchedSeg, 'simplify')
                            }
                            className="post-press inline-flex items-center gap-1 h-5 px-2 text-[10px] font-bold bg-[#EBEBEA] dark:bg-[#313138] hover:bg-[#18181B] dark:hover:bg-white hover:text-white dark:hover:text-[#18181B] text-[#18181B] dark:text-white border-0 disabled:opacity-50 disabled:cursor-not-allowed rounded-none whitespace-nowrap"
                          >
                            <Sparkles className="w-2.5 h-2.5" />
                            <span>تبسيط الصياغة</span>
                          </button>
                        </div>
                      )}
                    </li>
                  );
                })}
              </ul>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
