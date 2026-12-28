import React from 'react';
import { X } from 'lucide-react';
import type {
  ArticleOutputFormat,
  AttachedEditorialDocument,
  CalibrationEventType,
  EditorialMode,
  EditorialRuleFile,
  EvidenceTelemetry,
  PartialRewriteAction,
  RevisionSourceAction,
  WebGroundingSource,
} from '../../types/editorial';
import type { ArticleQaScorecard } from '../../utils/policyGuardrails';
import {
  buildRepairBatchPlan,
  type BatchRepairScope,
} from '../../utils/repairPlanner';
import type { ActiveSessionJob } from '../../utils/sessionJob';
import { ArabicCraftPanel } from './ArabicCraftPanel';
import { ArticleIntegrityStrip } from './ArticleIntegrityStrip';
import { GuardrailAuditStrip } from './GuardrailAuditStrip';
import { QaScorecardBanner } from './QaScorecardBanner';

interface ArticleQualityPanelsProps {
  messageId: string;
  messageText: string;
  displayedText: string;
  articleMarkdown: string;
  mode: EditorialMode;
  activeViewMode: ArticleOutputFormat;
  rules?: EditorialRuleFile[];
  sources?: WebGroundingSource[];
  attachments?: AttachedEditorialDocument[];
  evidenceTelemetry?: EvidenceTelemetry;
  sessionId?: string;
  qaScorecard: ArticleQaScorecard | null;
  isQaExpanded: boolean;
  onToggleQa: () => void;
  isAdvExpanded: boolean;
  onToggleAdv: () => void;
  isCurrentlyStreaming: boolean;
  isCurrentSessionBusy: boolean;
  hasGlobalActiveJob: boolean;
  activeJob: ActiveSessionJob | null;
  rewritingTarget?: { messageId: string; segmentStart: number } | null;
  hasUndo: boolean;
  partialEditErrorMessage?: string | null;
  onDismissPartialEditError?: () => void;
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

export function ArticleQualityPanels({
  messageId,
  messageText,
  displayedText,
  articleMarkdown,
  mode,
  activeViewMode,
  rules,
  sources,
  attachments,
  evidenceTelemetry,
  sessionId,
  qaScorecard,
  isQaExpanded,
  onToggleQa,
  isAdvExpanded,
  onToggleAdv,
  isCurrentlyStreaming,
  isCurrentSessionBusy,
  hasGlobalActiveJob,
  activeJob,
  rewritingTarget,
  hasUndo,
  partialEditErrorMessage,
  onDismissPartialEditError,
  onUndoPartialEdit,
  onBatchRepair,
  onPartialRewrite,
  onUpdateMessageText,
  onLogCalibration,
}: ArticleQualityPanelsProps) {
  const guardrailAudit = qaScorecard?.guardrailAudit ?? null;
  const advisoryList = guardrailAudit?.advisoryFindings ?? [];
  const isRewritingThisMessage = rewritingTarget?.messageId === messageId;
  const isBatchRepairingThisMessage =
    activeJob?.kind === 'batch_repair' &&
    activeJob.sessionId === sessionId &&
    activeJob.messageId === messageId;

  const batchPlanAll = React.useMemo(
    () =>
      guardrailAudit && !isCurrentlyStreaming
        ? buildRepairBatchPlan(displayedText, {
            mode,
            isCleanView: activeViewMode === 'clean',
            rules,
            scope: 'all',
            existingAudit: guardrailAudit,
          })
        : null,
    [activeViewMode, displayedText, guardrailAudit, isCurrentlyStreaming, mode, rules],
  );

  const batchPlanAdvisories = React.useMemo(
    () =>
      guardrailAudit && !isCurrentlyStreaming && advisoryList.length > 0
        ? buildRepairBatchPlan(displayedText, {
            mode,
            isCleanView: activeViewMode === 'clean',
            rules,
            scope: 'advisories_only',
            existingAudit: guardrailAudit,
          })
        : null,
    [
      activeViewMode,
      advisoryList.length,
      displayedText,
      guardrailAudit,
      isCurrentlyStreaming,
      mode,
      rules,
    ],
  );

  return (
    <>
      {qaScorecard && (
        <QaScorecardBanner
          qaScorecard={qaScorecard}
          isQaExpanded={isQaExpanded}
          onToggleQa={onToggleQa}
        />
      )}

      {!isCurrentlyStreaming && articleMarkdown.trim().length > 0 && (
        <>
          <ArticleIntegrityStrip
            articleId={messageId}
            articleMarkdown={articleMarkdown}
            sources={sources}
            attachments={attachments}
            evidenceTelemetry={evidenceTelemetry}
          />
          <ArabicCraftPanel
            messageId={messageId}
            articleMarkdown={articleMarkdown}
            guardrailAudit={guardrailAudit}
            sources={sources}
            attachments={attachments}
            isCurrentSessionBusy={isCurrentSessionBusy}
            hasGlobalActiveJob={hasGlobalActiveJob}
            isRewritingThisMessage={isRewritingThisMessage}
            onPartialRewrite={onPartialRewrite}
          />
        </>
      )}

      {partialEditErrorMessage && (
        <div
          role="alert"
          data-testid="partial-edit-error"
          className="post-bar-slide mt-3 px-3.5 py-2.5 bg-[#FEF2F2] dark:bg-[#261618] border border-[#FECACA] dark:border-[#522328] text-xs font-semibold text-[#991B1B] dark:text-[#FCA5A5] flex items-center justify-between gap-2 rounded-none"
        >
          <span>{partialEditErrorMessage}</span>
          {onDismissPartialEditError && (
            <button
              type="button"
              onClick={onDismissPartialEditError}
              aria-label="إغلاق تنبيه التعديل الجزئي"
              className="post-press p-1 bg-transparent text-[#991B1B] dark:text-[#FCA5A5] hover:bg-[#991B1B] hover:text-white border-0 rounded-none"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      )}

      {guardrailAudit && (
        <GuardrailAuditStrip
          messageId={messageId}
          messageText={messageText}
          articleMarkdown={articleMarkdown}
          mode={mode}
          rules={rules}
          guardrailAudit={guardrailAudit}
          batchPlanAll={batchPlanAll}
          batchPlanAdvisories={batchPlanAdvisories}
          isAdvExpanded={isAdvExpanded}
          onToggleAdv={onToggleAdv}
          isCurrentlyStreaming={isCurrentlyStreaming}
          isCurrentSessionBusy={isCurrentSessionBusy}
          hasGlobalActiveJob={hasGlobalActiveJob}
          isRewritingThisMessage={isRewritingThisMessage}
          isBatchRepairingThisMessage={isBatchRepairingThisMessage}
          activeJob={activeJob}
          rewritingTarget={rewritingTarget}
          hasUndo={hasUndo}
          onUndoPartialEdit={onUndoPartialEdit}
          onBatchRepair={onBatchRepair}
          onPartialRewrite={onPartialRewrite}
          onUpdateMessageText={onUpdateMessageText}
          onLogCalibration={onLogCalibration}
        />
      )}
    </>
  );
}
