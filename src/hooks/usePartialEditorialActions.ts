import React from 'react';
import type {
  AiProviderSelection,
  ArticleOutputFormat,
  CalibrationEventType,
  ChatSession,
  EditorialAngle,
  EditorialMode,
  EditorialRuleFile,
  EnginePreferences,
  MessageRevision,
  PartialRewriteAction,
  RevisionSourceAction,
} from '../types/editorial';
import { resolveArticleViewState } from '../utils/editorialRules';
import { appendRevisionSnapshot } from '../utils/textDiff';
import {
  applySegmentReplacementPreservingAudit,
  getSurroundingSegmentsContext,
} from '../utils/partialEdit';
import { splitArticleAndPublishPackage } from '../utils/publishToolkit';
import {
  getOperationLabelAr,
  type ActiveSessionJob,
} from '../utils/sessionJob';
import {
  mapSessionMessage,
  mergeGroundingSources,
  requestSegmentRewrite,
} from './partial-edit/rewriteApi';
import { useBatchRepair } from './partial-edit/useBatchRepair';

interface UsePartialEditorialActionsArgs {
  activeSession: ChatSession | null;
  activeSessionId: string | null;
  setSessions: React.Dispatch<React.SetStateAction<ChatSession[]>>;
  activeJob: ActiveSessionJob | null;
  setActiveJob: React.Dispatch<React.SetStateAction<ActiveSessionJob | null>>;
  activeJobRef: React.MutableRefObject<ActiveSessionJob | null>;
  abortControllerRef: React.MutableRefObject<AbortController | null>;
  finalizeJob: (
    controller: AbortController,
    job: ActiveSessionJob,
    status: 'completed' | 'error',
    errorMessage?: string,
    revealEntry?: boolean,
  ) => void;
  mode: EditorialMode;
  angle: EditorialAngle;
  customAngle: string;
  defaultViewFormat: ArticleOutputFormat;
  hiddenAuditByMsg: Record<string, boolean>;
  selectedProvider: AiProviderSelection;
  activeModelOverride: string | undefined;
  enginePrefs: EnginePreferences;
  enableWebSearch: boolean;
  disabledRuleIds: string[];
  editedRules: Record<string, string>;
  customRules: EditorialRuleFile[];
  effectiveRules: EditorialRuleFile[];
  recordCalibrationEvent: (event: {
    type: CalibrationEventType;
    ruleRef?: string;
    detail: string;
    mode?: EditorialMode;
  }) => void;
}

export function usePartialEditorialActions({
  activeSession,
  activeSessionId,
  setSessions,
  activeJob,
  setActiveJob,
  activeJobRef,
  abortControllerRef,
  finalizeJob,
  mode,
  angle,
  customAngle,
  defaultViewFormat,
  hiddenAuditByMsg,
  selectedProvider,
  activeModelOverride,
  enginePrefs,
  enableWebSearch,
  disabledRuleIds,
  editedRules,
  customRules,
  effectiveRules,
  recordCalibrationEvent,
}: UsePartialEditorialActionsArgs) {
  const [partialUndoMap, setPartialUndoMap] = React.useState<
    Record<string, string[]>
  >({});
  const [partialEditError, setPartialEditError] = React.useState<{
    messageId: string;
    message: string;
  } | null>(null);

  const rewritingTarget = React.useMemo(() => {
    if (
      activeJob &&
      (activeJob.kind === 'partial_rewrite' ||
        activeJob.kind === 'batch_repair') &&
      activeJob.sessionId === activeSessionId &&
      activeJob.messageId
    ) {
      return {
        messageId: activeJob.messageId,
        segmentStart: activeJob.segmentStart ?? 0,
      };
    }
    return null;
  }, [activeJob, activeSessionId]);

  const handleUpdateMessageText = React.useCallback(
    (
      messageId: string,
      nextText: string,
      options?: {
        recordUndo?: boolean;
        action?: RevisionSourceAction;
        labelAr?: string;
      },
    ) => {
      if (
        !activeSession ||
        activeJobRef.current?.sessionId === activeSession.id
      ) {
        return;
      }
      const targetMsg = activeSession.messages.find((m) => m.id === messageId);
      if (
        options?.recordUndo !== false &&
        targetMsg &&
        targetMsg.role === 'model' &&
        targetMsg.text &&
        targetMsg.text !== nextText
      ) {
        const previousSnapshot = targetMsg.text;
        setPartialUndoMap((prev) => ({
          ...prev,
          [messageId]: [...(prev[messageId] ?? []).slice(-9), previousSnapshot],
        }));
      }
      setSessions((prev) =>
        mapSessionMessage(prev, activeSession.id, messageId, (m) => {
          const nextRevisions =
            m.role === 'model' && m.text !== nextText
              ? appendRevisionSnapshot(m.revisions, {
                  previousText: m.text,
                  nextText,
                  action: options?.action ?? 'manual_edit',
                  labelAr: options?.labelAr,
                })
              : m.revisions;
          return { ...m, text: nextText, revisions: nextRevisions };
        }),
      );
    },
    [activeJobRef, activeSession, setSessions],
  );

  const handlePartialRewrite = React.useCallback(
    async (
      messageId: string,
      segment: { raw: string; start: number; end: number },
      action: PartialRewriteAction,
      guidanceContext?: string,
    ) => {
      if (!activeSession || activeJobRef.current) return;
      const targetMsg = activeSession.messages.find((m) => m.id === messageId);
      if (!targetMsg || targetMsg.role !== 'model' || !targetMsg.text) return;

      const targetSessionId = activeSession.id;
      const targetSessionTitle = activeSession.title;

      setPartialEditError(null);
      const controller = new AbortController();
      abortControllerRef.current = controller;
      const job: ActiveSessionJob = {
        sessionId: targetSessionId,
        sessionTitle: targetSessionTitle,
        kind: 'partial_rewrite',
        operationLabelAr: getOperationLabelAr('partial_rewrite'),
        startedAt: Date.now(),
        messageId,
        segmentStart: segment.start,
      };
      activeJobRef.current = job;
      setActiveJob(job);

      const viewState = resolveArticleViewState({
        rawText: targetMsg.text,
        explicitAuditHidden: hiddenAuditByMsg[messageId],
        defaultViewFormat,
      });
      const displayBase = viewState.displayedMarkdown;
      const { articleMarkdown } = splitArticleAndPublishPackage(displayBase);
      const { before, after } = getSurroundingSegmentsContext(
        articleMarkdown,
        segment.start,
        segment.end,
      );

      let partialErrorText: string | undefined;
      try {
        const result = await requestSegmentRewrite({
          targetSegment: segment.raw,
          surroundingBefore: before,
          surroundingAfter: after,
          action,
          guidanceContext,
          mode: targetMsg.mode ?? mode,
          angle: targetMsg.angle ?? angle,
          customAngle: targetMsg.customAngle ?? customAngle,
          provider: selectedProvider,
          model: activeModelOverride,
          compatiblePreset: enginePrefs.openaiPreset,
          enableWebSearch,
          disabledRuleIds,
          editedRules,
          customRules,
          signal: controller.signal,
        });

        if (!result.ok || !result.rewrittenText) {
          partialErrorText =
            result.error ??
            'تعذر إعادة صياغة الفقرة المحددة. يرجى المحاولة مجدداً.';
          setPartialEditError({ messageId, message: partialErrorText });
          return;
        }

        const nextFullText = applySegmentReplacementPreservingAudit({
          rawFullText: targetMsg.text,
          displayBaseText: displayBase,
          segmentStart: segment.start,
          segmentEnd: segment.end,
          replacementRaw: result.rewrittenText,
          expectedSegmentRaw: segment.raw,
        });

        if (nextFullText === targetMsg.text) {
          partialErrorText = 'تعذر مطابقة موضع الفقرة لتحديثها داخل المقال.';
          setPartialEditError({ messageId, message: partialErrorText });
          return;
        }

        setPartialUndoMap((prev) => ({
          ...prev,
          [messageId]: [...(prev[messageId] ?? []).slice(-9), targetMsg.text],
        }));

        recordCalibrationEvent({
          type: 'partial_rewrite',
          ruleRef: action,
          detail: guidanceContext
            ? guidanceContext.slice(0, 140)
            : `إعادة صياغة فقرة (${action})`,
          mode: targetMsg.mode ?? mode,
        });

        setSessions((prev) =>
          mapSessionMessage(prev, targetSessionId, messageId, (m) => {
            const nextRevisions = appendRevisionSnapshot(m.revisions, {
              previousText: m.text,
              nextText: nextFullText,
              action: 'partial_rewrite',
              labelAr: `تعديل جزئي (${action})`,
            });
            return result.sources.length === 0
              ? { ...m, text: nextFullText, revisions: nextRevisions }
              : {
                  ...m,
                  text: nextFullText,
                  sources: mergeGroundingSources(m.sources, result.sources),
                  revisions: nextRevisions,
                };
          }),
        );
      } catch (err) {
        if ((err as Error).name !== 'AbortError') {
          partialErrorText = 'تعذر الاتصال بالخادم لتنفيذ التعديل الجزئي.';
          setPartialEditError({ messageId, message: partialErrorText });
        }
      } finally {
        finalizeJob(
          controller,
          job,
          partialErrorText ? 'error' : 'completed',
          partialErrorText,
        );
      }
    },
    [
      abortControllerRef,
      activeJobRef,
      activeModelOverride,
      activeSession,
      angle,
      customAngle,
      customRules,
      defaultViewFormat,
      disabledRuleIds,
      editedRules,
      enableWebSearch,
      enginePrefs.openaiPreset,
      finalizeJob,
      hiddenAuditByMsg,
      mode,
      recordCalibrationEvent,
      selectedProvider,
      setActiveJob,
      setSessions,
    ],
  );

  const handleBatchRepair = useBatchRepair({
    activeSession,
    setSessions,
    setActiveJob,
    activeJobRef,
    abortControllerRef,
    finalizeJob,
    setPartialUndoMap,
    setPartialEditError,
    mode,
    angle,
    customAngle,
    defaultViewFormat,
    hiddenAuditByMsg,
    selectedProvider,
    activeModelOverride,
    enginePrefs,
    enableWebSearch,
    disabledRuleIds,
    editedRules,
    customRules,
    effectiveRules,
    recordCalibrationEvent,
  });

  const canUndoPartialEdit = React.useCallback(
    (messageId: string) => (partialUndoMap[messageId]?.length ?? 0) > 0,
    [partialUndoMap],
  );

  const handleUndoPartialEdit = React.useCallback(
    (messageId: string) => {
      if (
        !activeSession ||
        activeJobRef.current?.sessionId === activeSession.id
      ) {
        return;
      }
      const stack = partialUndoMap[messageId];
      if (!stack || stack.length === 0) return;
      const previousText = stack[stack.length - 1];
      setPartialUndoMap((prev) => {
        const nextStack = (prev[messageId] ?? []).slice(0, -1);
        if (nextStack.length === 0) {
          const copy = { ...prev };
          delete copy[messageId];
          return copy;
        }
        return { ...prev, [messageId]: nextStack };
      });
      setPartialEditError(null);
      handleUpdateMessageText(messageId, previousText, {
        recordUndo: false,
        action: 'restore',
        labelAr: 'تراجع عن التعديل الأخير',
      });
    },
    [activeJobRef, activeSession, handleUpdateMessageText, partialUndoMap],
  );

  const handleRestoreRevision = React.useCallback(
    (messageId: string, revision: MessageRevision) => {
      handleUpdateMessageText(messageId, revision.text, {
        action: 'restore',
        labelAr: `استعادة: ${revision.labelAr}`,
      });
    },
    [handleUpdateMessageText],
  );

  return {
    partialEditError,
    setPartialEditError,
    rewritingTarget,
    handleUpdateMessageText,
    handlePartialRewrite,
    handleBatchRepair,
    canUndoPartialEdit,
    handleUndoPartialEdit,
    handleRestoreRevision,
  };
}
