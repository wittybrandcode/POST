import React from 'react';
import type {
  AiProviderSelection,
  ArticleOutputFormat,
  AttachedEditorialDocument,
  ChatMessage,
  ChatSession,
  EditorialAngle,
  EditorialMode,
  EditorialRuleFile,
  EditorialSurgicalAction,
  EnginePreferences,
} from '../types/editorial';
import {
  buildSurgicalActionPrompt,
  coerceAngleForMode,
  deriveSessionTitle,
  sanitizeCustomAngle,
} from '../utils/editorialRules';
import { appendRevisionSnapshot } from '../utils/textDiff';
import { formatDiagnosticArabic } from '../utils/errorDiagnostics';
import { estimateTokens, recordTokenUsage } from '../utils/tokenMeter';
import {
  buildCompletionAlert,
  deriveSessionInteractionLock,
  getOperationLabelAr,
  type ActiveOperationKind,
  type ActiveSessionJob,
  type SessionCompletionAlert,
} from '../utils/sessionJob';
import {
  finishResearchJob,
  revealWorkspace,
  startEntryResearch,
  type EntryFlowState,
} from '../utils/entryFlow';
import {
  parseSseBuffer,
  postEditorialChatRequest,
} from './editorial-stream/sseClient';
import { useJobElapsedAndTitle } from './editorial-stream/useJobTimers';

interface UseEditorialStreamArgs {
  activeSession: ChatSession | null;
  activeSessionId: string | null;
  activeSessionIdRef: React.MutableRefObject<string | null>;
  setActiveSessionId: React.Dispatch<React.SetStateAction<string | null>>;
  setSessions: React.Dispatch<React.SetStateAction<ChatSession[]>>;
  setEntryFlow: React.Dispatch<React.SetStateAction<EntryFlowState>>;
  setInput: React.Dispatch<React.SetStateAction<string>>;
  setAttachments: React.Dispatch<
    React.SetStateAction<AttachedEditorialDocument[]>
  >;
  setHiddenAuditByMsg: React.Dispatch<
    React.SetStateAction<Record<string, boolean>>
  >;
  mode: EditorialMode;
  angle: EditorialAngle;
  customAngle: string;
  selectedProvider: AiProviderSelection;
  activeModelOverride: string | undefined;
  enginePrefs: EnginePreferences;
  includeImages: boolean;
  enableWebSearch: boolean;
  disabledRuleIds: string[];
  editedRules: Record<string, string>;
  customRules: EditorialRuleFile[];
}

export function useEditorialStream({
  activeSession,
  activeSessionId,
  activeSessionIdRef,
  setActiveSessionId,
  setSessions,
  setEntryFlow,
  setInput,
  setAttachments,
  setHiddenAuditByMsg,
  mode,
  angle,
  customAngle,
  selectedProvider,
  activeModelOverride,
  enginePrefs,
  includeImages,
  enableWebSearch,
  disabledRuleIds,
  editedRules,
  customRules,
}: UseEditorialStreamArgs) {
  const [activeJob, setActiveJob] = React.useState<ActiveSessionJob | null>(
    null,
  );
  const activeJobRef = React.useRef<ActiveSessionJob | null>(null);
  const abortControllerRef = React.useRef<AbortController | null>(null);
  const [completionAlerts, setCompletionAlerts] = React.useState<
    SessionCompletionAlert[]
  >([]);
  const [unreadCompletedSessionIds, setUnreadCompletedSessionIds] =
    React.useState<string[]>([]);

  const elapsedSeconds = useJobElapsedAndTitle(
    activeJob,
    unreadCompletedSessionIds.length,
  );

  const sessionLock = React.useMemo(
    () => deriveSessionInteractionLock(activeJob, activeSessionId),
    [activeJob, activeSessionId],
  );

  const isCurrentSessionStreaming = Boolean(
    activeJob &&
      activeSessionId &&
      activeJob.sessionId === activeSessionId &&
      activeJob.kind !== 'partial_rewrite' &&
      activeJob.kind !== 'batch_repair',
  );

  const finalizeJob = React.useCallback(
    (
      controller: AbortController,
      job: ActiveSessionJob,
      status: 'completed' | 'error',
      errorMessage?: string,
      revealEntry = false,
    ) => {
      if (abortControllerRef.current !== controller) return;
      abortControllerRef.current = null;
      activeJobRef.current = null;
      setActiveJob(null);
      if (revealEntry) {
        setEntryFlow((prev) => finishResearchJob(prev).nextState);
      }
      if (!controller.signal.aborted) {
        const alert = buildCompletionAlert({
          job,
          status,
          errorMessage,
        });
        setCompletionAlerts((prev) =>
          [alert, ...prev.filter((a) => a.sessionId !== job.sessionId)].slice(
            0,
            4,
          ),
        );
        if (activeSessionIdRef.current !== job.sessionId) {
          setUnreadCompletedSessionIds((prev) =>
            prev.includes(job.sessionId) ? prev : [...prev, job.sessionId],
          );
        }
      }
    },
    [activeSessionIdRef, setEntryFlow],
  );

  const stopActiveJob = React.useCallback(() => {
    abortControllerRef.current?.abort();
    abortControllerRef.current = null;
    activeJobRef.current = null;
    setActiveJob(null);
    setEntryFlow((prev) => finishResearchJob(prev).nextState);
  }, [setEntryFlow]);

  const streamAssistantReply = React.useCallback(
    async (
      sessionId: string,
      sessionTitle: string,
      operationKind: ActiveOperationKind,
      historyMessages: ChatMessage[],
      assistantMessageId: string,
      sessionMode: EditorialMode,
      sessionAngle: EditorialAngle,
      sessionArticleFormat: ArticleOutputFormat,
      withImages: boolean,
      withWebSearch: boolean,
      sessionCustomAngle = '',
      requestAttachments: AttachedEditorialDocument[] = [],
    ) => {
      if (activeJobRef.current) return;
      const controller = new AbortController();
      abortControllerRef.current = controller;
      const job: ActiveSessionJob = {
        sessionId,
        sessionTitle,
        kind: operationKind,
        operationLabelAr: getOperationLabelAr(operationKind),
        startedAt: Date.now(),
        messageId: assistantMessageId,
      };
      activeJobRef.current = job;
      setActiveJob(job);
      let finalErrorText: string | undefined;

      const apiMessages = historyMessages
        .filter((m) => !m.error && m.text.trim().length > 0)
        .map((m) => ({ role: m.role, text: m.text }));

      const updateAssistantMessage = (
        updater: (msg: ChatMessage) => ChatMessage,
      ) => {
        setSessions((prev) =>
          prev.map((session) =>
            session.id === sessionId
              ? {
                  ...session,
                  updatedAt: Date.now(),
                  messages: session.messages.map((m) =>
                    m.id === assistantMessageId ? updater(m) : m,
                  ),
                }
              : session,
          ),
        );
      };

      try {
        const cleanCustomAngle =
          sessionAngle === 'custom'
            ? sanitizeCustomAngle(sessionCustomAngle)
            : '';
        const response = await postEditorialChatRequest({
          apiMessages,
          attachments: requestAttachments,
          mode: sessionMode,
          angle: sessionAngle,
          customAngle: cleanCustomAngle,
          articleFormat: sessionArticleFormat,
          provider: selectedProvider,
          model: activeModelOverride,
          compatiblePreset: enginePrefs.openaiPreset,
          includeImages: withImages,
          enableWebSearch: withWebSearch,
          disabledRuleIds,
          editedRules,
          customRules,
          signal: controller.signal,
        });

        if (!response.ok) {
          let rawErrorText = '';
          try {
            const errJson = (await response.json()) as { error?: string };
            if (errJson.error) {
              rawErrorText = errJson.error;
            }
          } catch {
            // Keep default diagnostic
          }
          finalErrorText = formatDiagnosticArabic(rawErrorText, response.status);
          updateAssistantMessage((m) => ({ ...m, error: finalErrorText }));
          return;
        }

        const reader = response.body?.getReader();
        if (!reader) {
          finalErrorText = 'تعذر قراءة تدفق الاستجابة من الخادم.';
          updateAssistantMessage((m) => ({
            ...m,
            error: finalErrorText,
          }));
          return;
        }

        const decoder = new TextDecoder();
        let buffer = '';
        let receivedContent = false;
        let receivedError = false;
        let accumulatedOutputText = '';
        let resolvedModelName = activeModelOverride || selectedProvider;
        let lastCachedTokens = 0;

        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });

          const { events, remainder } = parseSseBuffer(buffer);
          buffer = remainder;

          for (const parsed of events) {
            if (parsed.type === 'chunk') {
              receivedContent = true;
              accumulatedOutputText += parsed.text;
              updateAssistantMessage((m) => ({
                ...m,
                text: m.text + parsed.text,
              }));
            } else if (parsed.type === 'evidence') {
              updateAssistantMessage((m) => ({
                ...m,
                sources: parsed.sources,
                evidenceTelemetry: parsed.telemetry,
              }));
            } else if (parsed.type === 'sources') {
              updateAssistantMessage((m) => ({
                ...m,
                sources: parsed.sources,
              }));
            } else if (parsed.type === 'meta') {
              resolvedModelName = parsed.model || resolvedModelName;
              if (typeof parsed.cachedTokens === 'number' && parsed.cachedTokens > 0) {
                lastCachedTokens = Math.max(lastCachedTokens, parsed.cachedTokens);
              }
              updateAssistantMessage((m) => ({
                ...m,
                provider: parsed.provider,
                model: parsed.model,
              }));
            } else if (parsed.type === 'reset') {
              receivedContent = false;
              accumulatedOutputText = '';
              updateAssistantMessage((m) => ({
                ...m,
                text: '',
                error: undefined,
              }));
            } else if (parsed.type === 'error') {
              receivedError = true;
              finalErrorText = formatDiagnosticArabic(parsed.message);
              updateAssistantMessage((m) => ({
                ...m,
                error: finalErrorText,
              }));
            }
          }
        }

        if (receivedContent && !receivedError && !controller.signal.aborted) {
          const inputText = apiMessages.map((m) => m.text).join('\n');
          recordTokenUsage(
            resolvedModelName,
            estimateTokens(inputText),
            estimateTokens(accumulatedOutputText),
            lastCachedTokens,
          );
          if (typeof window !== 'undefined') {
            window.dispatchEvent(new Event('post:token-usage-updated'));
          }
          updateAssistantMessage((m) =>
            m.text.trim().length > 0 && !(m.revisions && m.revisions.length > 0)
              ? {
                  ...m,
                  revisions: appendRevisionSnapshot(m.revisions, {
                    nextText: m.text,
                    action: 'initial',
                  }),
                }
              : m,
          );
        }

        if (!receivedContent && !receivedError && !controller.signal.aborted) {
          finalErrorText = 'لم يصل رد من الخادم. يرجى المحاولة مرة أخرى.';
          updateAssistantMessage((m) => ({
            ...m,
            error: finalErrorText,
          }));
        }
      } catch (err) {
        if ((err as Error).name !== 'AbortError') {
          finalErrorText = formatDiagnosticArabic(
            err instanceof Error ? err.message : 'Failed to fetch',
          );
          updateAssistantMessage((m) => ({
            ...m,
            error: finalErrorText,
          }));
        }
      } finally {
        finalizeJob(
          controller,
          job,
          finalErrorText ? 'error' : 'completed',
          finalErrorText,
          true,
        );
      }
    },
    [
      activeModelOverride,
      customRules,
      disabledRuleIds,
      editedRules,
      enginePrefs.openaiPreset,
      finalizeJob,
      selectedProvider,
      setSessions,
    ],
  );

  const sendPrompt = React.useCallback(
    async (
      promptText: string,
      selectedMode: EditorialMode,
      selectedAngle: EditorialAngle,
      selectedArticleFormat: ArticleOutputFormat,
      selectedCustomAngle = '',
      promptAttachments: AttachedEditorialDocument[] = [],
      initialAuditHidden?: boolean,
      operationKind: ActiveOperationKind = 'generate',
    ) => {
      const trimmed = promptText.trim();
      const effectiveAttachments = promptAttachments.slice(0, 5);
      if (
        (!trimmed && effectiveAttachments.length === 0) ||
        activeJobRef.current
      ) {
        return;
      }

      const effectivePrompt =
        trimmed ||
        'حلّل الوثائق المرفقة واستخرج أبرز المعطيات والأرقام وفق الدستور التحريري المعتمد.';

      const cleanCustomAngle =
        selectedAngle === 'custom'
          ? sanitizeCustomAngle(selectedCustomAngle)
          : undefined;
      const storedCustomAngle = cleanCustomAngle || undefined;

      const now = Date.now();
      const userMsg: ChatMessage = {
        id: `msg-u-${now}`,
        role: 'user',
        text: effectivePrompt,
        attachments:
          effectiveAttachments.length > 0 ? effectiveAttachments : undefined,
        mode: selectedMode,
        angle: selectedAngle,
        customAngle: storedCustomAngle,
        articleFormat: selectedArticleFormat,
        createdAt: now,
      };
      const assistantMsg: ChatMessage = {
        id: `msg-m-${now + 1}`,
        role: 'model',
        text: '',
        mode: selectedMode,
        angle: selectedAngle,
        customAngle: storedCustomAngle,
        articleFormat: selectedArticleFormat,
        webSearchEnabled: enableWebSearch,
        createdAt: now + 1,
      };
      if (typeof initialAuditHidden === 'boolean') {
        setHiddenAuditByMsg((prev) => ({
          ...prev,
          [assistantMsg.id]: initialAuditHidden,
        }));
      }

      const titleSeed =
        trimmed || effectiveAttachments[0]?.name || effectivePrompt;

      let targetSessionId = activeSession?.id ?? null;
      let targetSessionTitle = activeSession?.title ?? '';
      let historyForRequest: ChatMessage[] = [];

      if (!targetSessionId) {
        targetSessionId = `session-${now}`;
        targetSessionTitle = deriveSessionTitle(titleSeed);
        const newSession: ChatSession = {
          id: targetSessionId,
          title: targetSessionTitle,
          mode: selectedMode,
          angle: selectedAngle,
          customAngle: storedCustomAngle,
          articleFormat: selectedArticleFormat,
          messages: [userMsg, assistantMsg],
          createdAt: now,
          updatedAt: now,
        };
        historyForRequest = [userMsg];
        setSessions((prev) => [newSession, ...prev]);
        setActiveSessionId(targetSessionId);
        activeSessionIdRef.current = targetSessionId;
      } else {
        const existingMessages = activeSession?.messages ?? [];
        historyForRequest = [...existingMessages, userMsg];
        setSessions((prev) =>
          prev.map((session) =>
            session.id === targetSessionId
              ? {
                  ...session,
                  mode: selectedMode,
                  angle: selectedAngle,
                  customAngle: storedCustomAngle,
                  articleFormat: selectedArticleFormat,
                  updatedAt: now,
                  messages: [...session.messages, userMsg, assistantMsg],
                }
              : session,
          ),
        );
      }

      setInput('');
      setAttachments([]);
      if (!activeSession) {
        setEntryFlow((prev) => startEntryResearch(prev, targetSessionId, true));
      } else {
        setEntryFlow((prev) => revealWorkspace(prev));
      }
      await streamAssistantReply(
        targetSessionId,
        targetSessionTitle,
        operationKind,
        historyForRequest,
        assistantMsg.id,
        selectedMode,
        selectedAngle,
        selectedArticleFormat,
        includeImages,
        enableWebSearch,
        cleanCustomAngle ?? '',
        effectiveAttachments,
      );
    },
    [
      activeSession,
      activeSessionIdRef,
      enableWebSearch,
      includeImages,
      setActiveSessionId,
      setAttachments,
      setEntryFlow,
      setHiddenAuditByMsg,
      setInput,
      setSessions,
      streamAssistantReply,
    ],
  );

  const handleConvertArticleMode = React.useCallback(
    (sourceText: string, targetFormat: ArticleOutputFormat) => {
      if (activeJobRef.current) return;
      const instruction =
        targetFormat === 'clean'
          ? 'أعد صياغة هذه المادة كـ «مقال نقي جاهز للنشر الفوري» بعناوين قوية وفق نظام 2.2، وأزل جميع العبارات الوصفية والتوجيهية والرموز الداخلية، مع تضمين «حزمة النشر الجاهزة» (3 عناوين بديلة، عنوان SEO، وصف ميتا، منشور ترويجي، ووسوم) في النهاية.'
          : 'أعد صياغة المخرج أعلاه بصيغة «نسخة غرفة الأخبار» مع الحفاظ على نقاء المتن الصحفي وفصل بطاقة التوجيه التحريري ومصفوفة Evidence Trace وروابط editorial-doc:// وروابط الاستدلال خارج فقرات المقال.';
      void sendPrompt(
        `${instruction}\n\n---\n${sourceText.slice(0, 6500)}`,
        mode,
        angle,
        targetFormat,
        customAngle,
        [],
        targetFormat === 'clean',
        'convert',
      );
    },
    [angle, customAngle, mode, sendPrompt],
  );

  const handleSurgicalAction = React.useCallback(
    (sourceText: string, action: EditorialSurgicalAction) => {
      if (activeJobRef.current) return;
      const plan = buildSurgicalActionPrompt(sourceText, action);
      const nextMode = plan.targetModeOverride ?? mode;
      const nextAngle = coerceAngleForMode(nextMode, angle);
      void sendPrompt(
        plan.prompt,
        nextMode,
        nextAngle,
        plan.targetFormat,
        nextAngle === 'custom' ? customAngle : '',
        [],
        undefined,
        'surgical',
      );
    },
    [angle, customAngle, mode, sendPrompt],
  );

  const handleRegenerate = React.useCallback(async () => {
    if (!activeSession || activeJobRef.current) return;
    const msgs = activeSession.messages;
    if (msgs.length === 0) return;

    const lastMsg = msgs[msgs.length - 1];
    const baseHistory = lastMsg.role === 'model' ? msgs.slice(0, -1) : msgs;
    if (baseHistory.length === 0) return;

    const storedCustomAngle =
      angle === 'custom'
        ? sanitizeCustomAngle(customAngle) || undefined
        : undefined;

    const freshAssistantMsg: ChatMessage = {
      id: `msg-m-${Date.now()}`,
      role: 'model',
      text: '',
      mode,
      angle,
      customAngle: storedCustomAngle,
      articleFormat: 'audited',
      webSearchEnabled: enableWebSearch,
      createdAt: Date.now(),
    };

    setSessions((prev) =>
      prev.map((s) =>
        s.id === activeSession.id
          ? {
              ...s,
              updatedAt: Date.now(),
              messages: [...baseHistory, freshAssistantMsg],
            }
          : s,
      ),
    );

    const lastUserWithAttachments = [...baseHistory]
      .reverse()
      .find((m) => m.role === 'user');

    await streamAssistantReply(
      activeSession.id,
      activeSession.title,
      'regenerate',
      baseHistory,
      freshAssistantMsg.id,
      mode,
      angle,
      'audited',
      includeImages,
      enableWebSearch,
      storedCustomAngle ?? '',
      lastUserWithAttachments?.attachments ?? [],
    );
  }, [
    activeSession,
    angle,
    customAngle,
    enableWebSearch,
    includeImages,
    mode,
    setSessions,
    streamAssistantReply,
  ]);

  return {
    activeJob,
    setActiveJob,
    activeJobRef,
    abortControllerRef,
    elapsedSeconds,
    completionAlerts,
    setCompletionAlerts,
    unreadCompletedSessionIds,
    setUnreadCompletedSessionIds,
    sessionLock,
    isCurrentSessionStreaming,
    finalizeJob,
    stopActiveJob,
    sendPrompt,
    handleConvertArticleMode,
    handleSurgicalAction,
    handleRegenerate,
  };
}
