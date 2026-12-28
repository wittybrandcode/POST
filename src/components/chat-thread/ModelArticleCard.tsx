import React from 'react';
import { RotateCcw } from 'lucide-react';
import type {
  ArticleOutputFormat,
  AttachedEditorialDocument,
  CalibrationEventType,
  ChatMessage,
  EditorialAngle,
  EditorialMode,
  EditorialRuleFile,
  EditorialSurgicalAction,
  Gate0OverrideRecord,
  PartialRewriteAction,
  RevisionSourceAction,
} from '../../types/editorial';
import {
  mergeCleanedEditIntoRawMessage,
  replaceMatchedTextInArticleBody,
} from '../../utils/partialEdit';
import {
  autoFixGuardrailBreaches,
  computeArticleQaScore,
  isQuantitativeCheckEnabledForMode,
} from '../../utils/policyGuardrails';
import {
  replaceArticleHeadline,
  splitArticleAndPublishPackage,
} from '../../utils/publishToolkit';
import { type BatchRepairScope } from '../../utils/repairPlanner';
import { type ActiveSessionJob } from '../../utils/sessionJob';
import type { WordExportMetadata } from '../../utils/wordExport';
import {
  MarkdownRenderer,
  type PartialRewriteSegmentTarget,
} from '../MarkdownRenderer';
import { PublishToolkitPanel } from '../PublishToolkitPanel';
import { ArticleExportActions } from './ArticleExportActions';
import { ArticleQualityPanels } from './ArticleQualityPanels';
import { ArticleSourcesPanels } from './ArticleSourcesPanels';
import { ArticleSurgicalPanel } from './ArticleSurgicalPanel';
import { ModelArticleHeader } from './ModelArticleHeader';

interface ModelArticleCardProps {
  message: ChatMessage;
  messageIndex: number;
  normalizedMode: EditorialMode;
  activeViewMode: ArticleOutputFormat;
  messageHasAudit: boolean;
  displayedText: string;
  isDockedMessage: boolean;
  isCurrentlyStreaming: boolean;
  isCurrentSessionBusy: boolean;
  hasGlobalActiveJob: boolean;
  rules?: EditorialRuleFile[];
  sessionId?: string;
  gate0Override: Gate0OverrideRecord | null;
  searchQuery?: string;
  sessionAttachments: AttachedEditorialDocument[];
  activeJob: ActiveSessionJob | null;
  rewritingTarget?: { messageId: string; segmentStart: number } | null;
  hasUndo: boolean;
  partialEditErrorMessage: string | null;
  audioActiveMessageId: string | null;
  isAudioPlaying: boolean;
  copiedId: string | null;
  wordCopiedId: string | null;
  wordExportingId: string | null;
  isSourcesExpanded: boolean;
  isFactExpanded: boolean;
  isQaExpanded: boolean;
  isAdvExpanded: boolean;
  onToggleSources: () => void;
  onToggleFact: () => void;
  onToggleQa: () => void;
  onToggleAdv: () => void;
  onToggleAudioMessage?: (track: {
    id: string;
    title: string;
    markdown: string;
  }) => void;
  onSelectArticleViewMode: (
    messageId: string,
    viewMode: ArticleOutputFormat,
    sourceText: string,
    hasAudit: boolean,
  ) => void;
  onOpenDocLink: (docRef: string) => void;
  onUpdateMessageText?: (
    messageId: string,
    nextText: string,
    options?: {
      recordUndo?: boolean;
      action?: RevisionSourceAction;
      labelAr?: string;
    },
  ) => void;
  onOpenRevisionDiff?: (messageId: string) => void;
  onSignGate0Override?: (messageId: string, reason: string) => void;
  onClearGate0Override?: (messageId: string) => void;
  onLogCalibration?: (event: {
    type: CalibrationEventType;
    ruleRef?: string;
    detail: string;
    mode?: EditorialMode;
  }) => void;
  onConvertArticleMode: (
    sourceText: string,
    targetFormat: ArticleOutputFormat,
  ) => void;
  onSurgicalAction?: (
    sourceText: string,
    action: EditorialSurgicalAction,
  ) => void;
  onPartialRewrite?: (
    messageId: string,
    segment: { raw: string; start: number; end: number },
    action: PartialRewriteAction,
    guidanceContext?: string,
  ) => void;
  onBatchRepair?: (messageId: string, scope?: BatchRepairScope) => void;
  onUndoPartialEdit?: (messageId: string) => void;
  onDismissPartialEditError?: () => void;
  onRegenerate: () => void;
  onCopy: (id: string, text: string) => void;
  onCopyWord: (id: string, text: string, meta: WordExportMetadata) => void;
  onDownloadMarkdown: (text: string, index: number, suffix: string) => void;
  onDownloadDocx: (id: string, text: string, meta: WordExportMetadata) => void;
}

export function ModelArticleCard({
  message,
  messageIndex,
  normalizedMode,
  activeViewMode,
  messageHasAudit,
  displayedText,
  isDockedMessage,
  isCurrentlyStreaming,
  isCurrentSessionBusy,
  hasGlobalActiveJob,
  rules,
  sessionId,
  gate0Override,
  searchQuery,
  sessionAttachments,
  activeJob,
  rewritingTarget,
  hasUndo,
  partialEditErrorMessage,
  audioActiveMessageId,
  isAudioPlaying,
  copiedId,
  wordCopiedId,
  wordExportingId,
  isSourcesExpanded,
  isFactExpanded,
  isQaExpanded,
  isAdvExpanded,
  onToggleSources,
  onToggleFact,
  onToggleQa,
  onToggleAdv,
  onToggleAudioMessage,
  onSelectArticleViewMode,
  onOpenDocLink,
  onUpdateMessageText,
  onOpenRevisionDiff,
  onSignGate0Override,
  onClearGate0Override,
  onLogCalibration,
  onConvertArticleMode,
  onSurgicalAction,
  onPartialRewrite,
  onBatchRepair,
  onUndoPartialEdit,
  onDismissPartialEditError,
  onRegenerate,
  onCopy,
  onCopyWord,
  onDownloadMarkdown,
  onDownloadDocx,
}: ModelArticleCardProps) {
  const { articleMarkdown, publishPackage } =
    splitArticleAndPublishPackage(displayedText);
  const exportableText =
    activeViewMode === 'clean' ? articleMarkdown : displayedText;

  const qaScorecard =
    !isCurrentlyStreaming && !message.error && articleMarkdown
      ? computeArticleQaScore(displayedText, {
          mode: normalizedMode,
          isCleanView: activeViewMode === 'clean',
          rules,
          webSourcesCount: message.sources?.length ?? 0,
        })
      : null;

  const guardrailAudit = qaScorecard?.guardrailAudit ?? null;
  const lastBodyRef = React.useRef<string>(articleMarkdown);
  const wasStreamingRef = React.useRef<boolean>(isCurrentlyStreaming);
  const [diffSweepKey, setDiffSweepKey] = React.useState<number>(0);

  React.useEffect(() => {
    const justFinishedStream = wasStreamingRef.current && !isCurrentlyStreaming;
    wasStreamingRef.current = isCurrentlyStreaming;
    if (isCurrentlyStreaming || justFinishedStream) {
      lastBodyRef.current = articleMarkdown;
      return;
    }
    if (
      articleMarkdown &&
      lastBodyRef.current &&
      articleMarkdown !== lastBodyRef.current
    ) {
      lastBodyRef.current = articleMarkdown;
      setDiffSweepKey((k) => k + 1);
    } else {
      lastBodyRef.current = articleMarkdown;
    }
  }, [articleMarkdown, isCurrentlyStreaming]);

  return (
    <article className="post-ink-in pb-5 border-b border-[#E4E4E2] dark:border-[#2A2A32] last:border-b-0">
      <ModelArticleHeader
        message={message}
        normalizedMode={normalizedMode}
        articleMarkdown={articleMarkdown}
        activeViewMode={activeViewMode}
        messageHasAudit={messageHasAudit}
        isCurrentlyStreaming={isCurrentlyStreaming}
        isCurrentSessionBusy={isCurrentSessionBusy}
        hasGlobalActiveJob={hasGlobalActiveJob}
        audioActiveMessageId={audioActiveMessageId}
        isAudioPlaying={isAudioPlaying}
        onToggleAudioMessage={onToggleAudioMessage}
        onSelectArticleViewMode={onSelectArticleViewMode}
      />

      {message.error ? (
        <div className="post-bar-slide p-3 bg-[#FEF2F2] dark:bg-[#261618] border border-[#FECACA] dark:border-[#522328] rounded-none text-xs text-[#991B1B] dark:text-[#FCA5A5] space-y-2">
          <p>{message.error}</p>
          <button
            type="button"
            disabled={isCurrentSessionBusy || hasGlobalActiveJob}
            onClick={onRegenerate}
            className="post-press inline-flex items-center gap-1 h-6 px-2.5 text-[11px] font-bold bg-[#991B1B] hover:bg-[#7F1D1D] dark:bg-[#FCA5A5] dark:hover:bg-[#F87171] disabled:opacity-45 disabled:cursor-not-allowed text-white dark:text-[#18181B] border-0 rounded-none transition-colors whitespace-nowrap"
          >
            <RotateCcw className="w-3 h-3" />
            <span>إعادة المحاولة</span>
          </button>
        </div>
      ) : articleMarkdown ? (
        <div
          key={diffSweepKey > 0 ? `sweep-${diffSweepKey}` : 'base'}
          data-diff-sweep={diffSweepKey > 0 ? 'true' : undefined}
          className={diffSweepKey > 0 ? 'post-diff-sweep' : undefined}
        >
        <MarkdownRenderer
          content={articleMarkdown}
          onOpenDocLink={onOpenDocLink}
          searchQuery={searchQuery}
          lintFindings={guardrailAudit?.findings ?? []}
          lintAdvisories={guardrailAudit?.advisoryFindings ?? []}
          checkQuantitativeLint={
            !isCurrentlyStreaming &&
            !message.error &&
            isQuantitativeCheckEnabledForMode(normalizedMode)
          }
          onInstantFixLint={
            !isCurrentlyStreaming && !message.error && onUpdateMessageText
              ? (matchedText, replacement, findingId) => {
                  const auto = autoFixGuardrailBreaches(message.text, rules);
                  let updated = auto.fixedMarkdown;
                  if (updated === message.text && matchedText && replacement) {
                    const primaryRepl = replacement
                      .split('/')[0]
                      .replace(/\([^)]*\)/g, '')
                      .trim();
                    if (primaryRepl) {
                      updated = replaceMatchedTextInArticleBody(
                        message.text,
                        matchedText,
                        primaryRepl,
                      );
                    }
                  }
                  if (updated !== message.text) {
                    onUpdateMessageText(message.id, updated, {
                      action: 'inline_lint',
                      labelAr: `تصويب مباشر: ${matchedText.slice(0, 28)}`,
                    });
                    onLogCalibration?.({
                      type: 'inline_lint_fix',
                      ruleRef: findingId,
                      detail: `تصويب مباشر للعبارة «${matchedText}»`,
                      mode: normalizedMode,
                    });
                  }
                }
              : undefined
          }
          onPartialRewrite={
            !isCurrentlyStreaming && !message.error && onPartialRewrite
              ? (
                  segment: PartialRewriteSegmentTarget,
                  action: PartialRewriteAction,
                  guidanceContext?: string,
                ) =>
                  onPartialRewrite(
                    message.id,
                    {
                      raw: segment.raw,
                      start: segment.start,
                      end: segment.end,
                    },
                    action,
                    guidanceContext,
                  )
              : undefined
          }
          rewritingSegmentStart={
            rewritingTarget?.messageId === message.id
              ? rewritingTarget.segmentStart
              : null
          }
          interactionLocked={isCurrentSessionBusy}
          globalJobLocked={hasGlobalActiveJob}
        />
        </div>
      ) : (
        <div className="py-2 text-sm text-[#52525B] dark:text-[#A1A1AA]">
          جارٍ فحص الامتثال السيادي وبناء التحليل وفق الدستور التحريري…
        </div>
      )}

      {!isCurrentlyStreaming && !message.error && articleMarkdown && (
        <PublishToolkitPanel
          articleMarkdown={articleMarkdown}
          publishPackage={publishPackage}
          hasAudit={messageHasAudit}
          qaScorecard={qaScorecard}
          sources={message.sources}
          mode={normalizedMode}
          angle={message.angle as EditorialAngle}
          sessionId={sessionId}
          messageId={message.id}
          gate0Override={gate0Override}
          onSignGate0Override={
            onSignGate0Override
              ? (reason) => onSignGate0Override(message.id, reason)
              : undefined
          }
          onClearGate0Override={
            onClearGate0Override
              ? () => onClearGate0Override(message.id)
              : undefined
          }
          onAutoFixGuardrails={
            onUpdateMessageText
              ? () => {
                  const { fixedMarkdown, replacementsApplied } =
                    autoFixGuardrailBreaches(message.text, rules);
                  if (replacementsApplied > 0) {
                    onUpdateMessageText(message.id, fixedMarkdown, {
                      action: 'auto_fix',
                      labelAr: `إصلاح معجمي آلي (${replacementsApplied})`,
                    });
                    onLogCalibration?.({
                      type: 'guardrail_autofix',
                      ruleRef: '2.3A',
                      detail: `إصلاح ${replacementsApplied} مخالفة معجمية لفتح النشر`,
                      mode: normalizedMode,
                    });
                  }
                }
              : undefined
          }
          onSelectHeadline={
            onUpdateMessageText
              ? (newHeadline) =>
                  onUpdateMessageText(
                    message.id,
                    replaceArticleHeadline(message.text, newHeadline),
                    {
                      action: 'headline_swap',
                      labelAr: 'اعتماد عنوان بديل (2.2)',
                    },
                  )
              : undefined
          }
          onApplyEditedArticle={
            onUpdateMessageText
              ? (rebuiltFullMarkdown) =>
                  onUpdateMessageText(
                    message.id,
                    mergeCleanedEditIntoRawMessage(
                      message.text,
                      rebuiltFullMarkdown,
                    ),
                    {
                      action: 'manual_edit',
                      labelAr: 'تعديل يدوي في المحرر',
                    },
                  )
              : undefined
          }
          onGenerateCleanPackage={() =>
            onConvertArticleMode(message.text, 'clean')
          }
          interactionLocked={isCurrentSessionBusy}
          globalJobLocked={hasGlobalActiveJob}
        />
      )}

      {!isCurrentlyStreaming && !message.error && articleMarkdown && (
        <ArticleSurgicalPanel
          messageId={message.id}
          messageText={message.text}
          mode={normalizedMode}
          headline={publishPackage.headline ?? ''}
          revisionsCount={message.revisions?.length ?? 1}
          isCurrentSessionBusy={isCurrentSessionBusy}
          hasGlobalActiveJob={hasGlobalActiveJob}
          onSurgicalAction={onSurgicalAction}
          onOpenRevisionDiff={onOpenRevisionDiff}
          onUpdateMessageText={onUpdateMessageText}
          onLogCalibration={onLogCalibration}
        />
      )}

      {!isCurrentlyStreaming && !message.error && articleMarkdown && (
        <ArticleSourcesPanels
          messageId={message.id}
          articleMarkdown={articleMarkdown}
          sources={message.sources}
          sessionAttachments={sessionAttachments}
          isSourcesExpanded={isSourcesExpanded}
          onToggleSources={onToggleSources}
          isFactExpanded={isFactExpanded}
          onToggleFact={onToggleFact}
        />
      )}

      <ArticleQualityPanels
        messageId={message.id}
        messageText={message.text}
        displayedText={displayedText}
        articleMarkdown={articleMarkdown}
        mode={normalizedMode}
        activeViewMode={activeViewMode}
        rules={rules}
        sources={message.sources}
        attachments={sessionAttachments}
        evidenceTelemetry={message.evidenceTelemetry}
        sessionId={sessionId}
        qaScorecard={qaScorecard}
        isQaExpanded={isQaExpanded}
        onToggleQa={onToggleQa}
        isAdvExpanded={isAdvExpanded}
        onToggleAdv={onToggleAdv}
        isCurrentlyStreaming={isCurrentlyStreaming}
        isCurrentSessionBusy={isCurrentSessionBusy}
        hasGlobalActiveJob={hasGlobalActiveJob}
        activeJob={activeJob}
        rewritingTarget={rewritingTarget}
        hasUndo={hasUndo}
        partialEditErrorMessage={partialEditErrorMessage}
        onDismissPartialEditError={onDismissPartialEditError}
        onUndoPartialEdit={onUndoPartialEdit}
        onBatchRepair={onBatchRepair}
        onPartialRewrite={onPartialRewrite}
        onUpdateMessageText={onUpdateMessageText}
        onLogCalibration={onLogCalibration}
      />

      {!isCurrentlyStreaming &&
        !message.error &&
        displayedText &&
        !isDockedMessage && (
          <ArticleExportActions
            messageId={message.id}
            messageText={message.text}
            messageIndex={messageIndex}
            exportableText={exportableText}
            mode={normalizedMode}
            angle={message.angle}
            customAngle={message.customAngle}
            activeViewMode={activeViewMode}
            messageHasAudit={messageHasAudit}
            hasAlternativeHeadlines={
              publishPackage.alternativeHeadlines.length > 0
            }
            copiedId={copiedId}
            wordCopiedId={wordCopiedId}
            wordExportingId={wordExportingId}
            isCurrentSessionBusy={isCurrentSessionBusy}
            hasGlobalActiveJob={hasGlobalActiveJob}
            onCopy={onCopy}
            onCopyWord={onCopyWord}
            onDownloadMarkdown={onDownloadMarkdown}
            onDownloadDocx={onDownloadDocx}
            onConvertArticleMode={onConvertArticleMode}
          />
        )}
    </article>
  );
}
