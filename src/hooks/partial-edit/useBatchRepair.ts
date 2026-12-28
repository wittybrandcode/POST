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
} from '../../types/editorial';
import {
  normalizeEditorialSelection,
  resolveArticleViewState,
} from '../../utils/editorialRules';
import { appendRevisionSnapshot } from '../../utils/textDiff';
import {
  applySegmentReplacementPreservingAudit,
  findSegmentContainingMatch,
  getSurroundingSegmentsContext,
} from '../../utils/partialEdit';
import { autoFixGuardrailBreaches } from '../../utils/policyGuardrails';
import {
  buildRepairBatchPlan,
  type BatchRepairScope,
} from '../../utils/repairPlanner';
import { splitArticleAndPublishPackage } from '../../utils/publishToolkit';
import {
  getOperationLabelAr,
  type ActiveSessionJob,
} from '../../utils/sessionJob';
import {
  mapSessionMessage,
  mergeGroundingSources,
  requestSegmentRewrite,
} from './rewriteApi';

interface UseBatchRepairArgs {
  activeSession: ChatSession | null;
  setSessions: React.Dispatch<React.SetStateAction<ChatSession[]>>;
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
  setPartialUndoMap: React.Dispatch<
    React.SetStateAction<Record<string, string[]>>
  >;
  setPartialEditError: React.Dispatch<
    React.SetStateAction<{ messageId: string; message: string } | null>
  >;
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

export function useBatchRepair({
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
}: UseBatchRepairArgs) {
  return React.useCallback(
    async (messageId: string, scope: BatchRepairScope = 'all') => {
      if (!activeSession || activeJobRef.current) return;
      const targetMsg = activeSession.messages.find((m) => m.id === messageId);
      if (!targetMsg || targetMsg.role !== 'model' || !targetMsg.text) return;

      const targetSessionId = activeSession.id;
      const targetSessionTitle = activeSession.title;
      const normalized = normalizeEditorialSelection(
        targetMsg.mode ?? mode,
        targetMsg.articleFormat,
      );
      const viewState = resolveArticleViewState({
        rawText: targetMsg.text,
        explicitAuditHidden: hiddenAuditByMsg[messageId],
        defaultViewFormat,
      });

      const plan = buildRepairBatchPlan(viewState.displayedMarkdown, {
        mode: normalized.mode,
        isCleanView: viewState.activeViewMode === 'clean',
        rules: effectiveRules,
        scope,
      });

      if (
        plan.deterministicSwapsCount === 0 &&
        plan.segmentTasks.length === 0
      ) {
        return;
      }

      setPartialEditError(null);
      const preBatchText = targetMsg.text;
      let workingFullText = preBatchText;

      if (plan.deterministicSwapsCount > 0) {
        workingFullText = autoFixGuardrailBreaches(
          preBatchText,
          effectiveRules,
        ).fixedMarkdown;
      }

      setPartialUndoMap((prev) => ({
        ...prev,
        [messageId]: [...(prev[messageId] ?? []).slice(-9), preBatchText],
      }));

      if (workingFullText !== preBatchText) {
        const committedSwapText = workingFullText;
        setSessions((prev) =>
          mapSessionMessage(prev, targetSessionId, messageId, (m) => ({
            ...m,
            text: committedSwapText,
            revisions: appendRevisionSnapshot(m.revisions, {
              previousText: m.text,
              nextText: committedSwapText,
              action: 'auto_fix',
              labelAr: `تبديل معجمي جماعي (${plan.deterministicSwapsCount})`,
            }),
          })),
        );
        recordCalibrationEvent({
          type: 'guardrail_autofix',
          ruleRef: '2.3A',
          detail: `تبديل معجمي فوري لـ ${plan.deterministicSwapsCount} عبارة ضمن الإصلاح الجماعي`,
          mode: normalized.mode,
        });
      }

      if (plan.segmentTasks.length === 0) {
        return;
      }

      const controller = new AbortController();
      abortControllerRef.current = controller;
      const totalTasks = plan.segmentTasks.length;
      const initialJob: ActiveSessionJob = {
        sessionId: targetSessionId,
        sessionTitle: targetSessionTitle,
        kind: 'batch_repair',
        operationLabelAr: `إصلاح الملاحظات (1 من ${totalTasks})`,
        startedAt: Date.now(),
        messageId,
        segmentStart: plan.segmentTasks[0].segment.start,
      };
      activeJobRef.current = initialJob;
      setActiveJob(initialJob);

      let repairedSegmentsCount = 0;
      let failedSegmentsCount = 0;
      let lastErrorMessage = '';

      try {
        for (let idx = 0; idx < totalTasks; idx += 1) {
          if (controller.signal.aborted) break;
          const task = plan.segmentTasks[idx];

          const curView = resolveArticleViewState({
            rawText: workingFullText,
            explicitAuditHidden: hiddenAuditByMsg[messageId],
            defaultViewFormat,
          });
          const { articleMarkdown: curArticle } = splitArticleAndPublishPackage(
            curView.displayedMarkdown,
          );
          const resolvedSeg =
            findSegmentContainingMatch(curArticle, task.segment.raw) ??
            task.segment;

          const progressJob: ActiveSessionJob = {
            ...initialJob,
            operationLabelAr: `إصلاح الملاحظات (${idx + 1} من ${totalTasks})`,
            segmentStart: resolvedSeg.start,
          };
          activeJobRef.current = progressJob;
          setActiveJob(progressJob);

          const { before, after } = getSurroundingSegmentsContext(
            curArticle,
            resolvedSeg.start,
            resolvedSeg.end,
          );

          try {
            const result = await requestSegmentRewrite({
              targetSegment: resolvedSeg.raw,
              surroundingBefore: before,
              surroundingAfter: after,
              action: task.action,
              guidanceContext: task.guidanceContext,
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
              failedSegmentsCount += 1;
              lastErrorMessage =
                result.error ??
                'تعذر إعادة صياغة إحدى الفقرات أثناء الإصلاح الجماعي.';
              continue;
            }

            const nextFullText = applySegmentReplacementPreservingAudit({
              rawFullText: workingFullText,
              displayBaseText: curView.displayedMarkdown,
              segmentStart: resolvedSeg.start,
              segmentEnd: resolvedSeg.end,
              replacementRaw: result.rewrittenText,
              expectedSegmentRaw: resolvedSeg.raw,
            });

            if (nextFullText === workingFullText) {
              failedSegmentsCount += 1;
              lastErrorMessage = 'تعذر مطابقة موضع إحدى الفقرات بعد تعديلها.';
              continue;
            }

            workingFullText = nextFullText;
            repairedSegmentsCount += 1;
            const committedText = workingFullText;

            setSessions((prev) =>
              mapSessionMessage(prev, targetSessionId, messageId, (m) =>
                result.sources.length === 0
                  ? { ...m, text: committedText }
                  : {
                      ...m,
                      text: committedText,
                      sources: mergeGroundingSources(m.sources, result.sources),
                    },
              ),
            );
          } catch (err) {
            if ((err as Error).name === 'AbortError') {
              break;
            }
            failedSegmentsCount += 1;
            lastErrorMessage = 'تعذر الاتصال بالخادم أثناء إصلاح إحدى الفقرات.';
          }
        }

        if (!controller.signal.aborted && repairedSegmentsCount > 0) {
          const finalCommittedText = workingFullText;
          setSessions((prev) =>
            mapSessionMessage(prev, targetSessionId, messageId, (m) => ({
              ...m,
              revisions: appendRevisionSnapshot(m.revisions, {
                previousText: preBatchText,
                nextText: finalCommittedText,
                action: 'batch_repair',
                labelAr: `إصلاح دفعي (${repairedSegmentsCount} فقرة)`,
              }),
            })),
          );
          recordCalibrationEvent({
            type: 'partial_rewrite',
            ruleRef: scope === 'advisories_only' ? '2.19' : '5.2/2.3A',
            detail: `إصلاح جماعي لـ ${repairedSegmentsCount} فقرة (${scope === 'advisories_only' ? 'إرشادات السياق' : 'الحواجز والسياق'})`,
            mode: normalized.mode,
          });
        }

        if (!controller.signal.aborted && failedSegmentsCount > 0) {
          setPartialEditError({
            messageId,
            message:
              repairedSegmentsCount > 0
                ? `تم إصلاح ${repairedSegmentsCount} فقرة وتعذر إصلاح ${failedSegmentsCount} فقرة: ${lastErrorMessage}`
                : lastErrorMessage || 'تعذر تنفيذ الإصلاح الجماعي.',
          });
        }
      } finally {
        const hasFatalError =
          repairedSegmentsCount === 0 && failedSegmentsCount > 0;
        finalizeJob(
          controller,
          {
            ...initialJob,
            operationLabelAr: getOperationLabelAr('batch_repair'),
          },
          hasFatalError ? 'error' : 'completed',
          hasFatalError ? lastErrorMessage : undefined,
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
      effectiveRules,
      enableWebSearch,
      enginePrefs.openaiPreset,
      finalizeJob,
      hiddenAuditByMsg,
      mode,
      recordCalibrationEvent,
      selectedProvider,
      setActiveJob,
      setPartialEditError,
      setPartialUndoMap,
      setSessions,
    ],
  );
}
