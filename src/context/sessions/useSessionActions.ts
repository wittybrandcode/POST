import React from 'react';
import type {
  ArticleOutputFormat,
  AttachedEditorialDocument,
  CalibrationEventType,
  ChatMessage,
  ChatSession,
  ComposerIntent,
  EditorialAngle,
  EditorialMode,
  EditorialRuleFile,
  Gate0OverrideRecord,
} from '../../types/editorial';
import {
  buildExternalAuditSourceText,
  formatComplianceReportMarkdown,
  runExternalComplianceAudit,
  type ComplianceProfileDefinition,
} from '../../utils/complianceAuditor';
import {
  coerceAngleForMode,
  deriveSessionTitle,
  resolveEditorialDocFromCitation,
} from '../../utils/editorialRules';
import {
  dismissResearchOverlay,
  engageEntryComposer,
  resetToEntryStage,
  revealWorkspace,
  type EntryFlowState,
} from '../../utils/entryFlow';
import type { useCloudArchiveSync } from '../../hooks/useCloudArchiveSync';
import type { useEditorialStream } from '../../hooks/useEditorialStream';
import type { usePartialEditorialActions } from '../../hooks/usePartialEditorialActions';
import type { useWorkspaceUI } from '../WorkspaceUIContext';

function createEntityId(prefix: string): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}_${crypto.randomUUID().slice(0, 10)}`;
  }
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

interface UseSessionActionsParams {
  activeSessionId: string | null;
  activeSessionIdRef: React.MutableRefObject<string | null>;
  setActiveSessionId: React.Dispatch<React.SetStateAction<string | null>>;
  setSessions: React.Dispatch<React.SetStateAction<ChatSession[]>>;
  setEntryFlow: React.Dispatch<React.SetStateAction<EntryFlowState>>;
  setInput: React.Dispatch<React.SetStateAction<string>>;
  setAttachments: React.Dispatch<React.SetStateAction<AttachedEditorialDocument[]>>;
  setHiddenAuditByMsg: React.Dispatch<React.SetStateAction<Record<string, boolean>>>;
  setGate0Overrides: React.Dispatch<React.SetStateAction<Record<string, Gate0OverrideRecord>>>;
  gate0Overrides?: Record<string, Gate0OverrideRecord>;
  composerIntent: ComposerIntent;
  setComposerIntent: React.Dispatch<React.SetStateAction<ComposerIntent>>;
  activeComplianceProfile: ComplianceProfileDefinition;
  customComplianceProfiles: ComplianceProfileDefinition[];
  mode: EditorialMode;
  angle: EditorialAngle;
  customAngle: string;
  input: string;
  attachments: AttachedEditorialDocument[];
  setMode: React.Dispatch<React.SetStateAction<EditorialMode>>;
  setAngle: React.Dispatch<React.SetStateAction<EditorialAngle>>;
  setIncludeImages: React.Dispatch<React.SetStateAction<boolean>>;
  setEnableWebSearch: React.Dispatch<React.SetStateAction<boolean>>;
  effectiveRules: EditorialRuleFile[];
  recordCalibrationEvent: (event: {
    type: CalibrationEventType;
    ruleRef?: string;
    detail: string;
    mode?: EditorialMode;
  }) => void;
  stream: ReturnType<typeof useEditorialStream>;
  partial: ReturnType<typeof usePartialEditorialActions>;
  cloudSync: ReturnType<typeof useCloudArchiveSync>;
  ui: ReturnType<typeof useWorkspaceUI>;
}

export function useSessionActions({
  activeSessionId,
  activeSessionIdRef,
  setActiveSessionId,
  setSessions,
  setEntryFlow,
  setInput,
  setAttachments,
  setHiddenAuditByMsg,
  setGate0Overrides,
  composerIntent,
  setComposerIntent,
  activeComplianceProfile,
  customComplianceProfiles,
  mode,
  angle,
  customAngle,
  input,
  attachments,
  setMode,
  setAngle,
  setIncludeImages,
  setEnableWebSearch,
  effectiveRules,
  recordCalibrationEvent,
  stream,
  partial,
  cloudSync,
  ui,
}: UseSessionActionsParams) {
  const handleModeChange = React.useCallback(
    (nextMode: EditorialMode) => {
      setMode(nextMode);
      setAngle((prevAngle) => coerceAngleForMode(nextMode, prevAngle));
    },
    [setAngle, setMode],
  );

  const toggleIncludeImages = React.useCallback(
    () => setIncludeImages((prev) => !prev),
    [setIncludeImages],
  );

  const toggleEnableWebSearch = React.useCallback(
    () => setEnableWebSearch((prev) => !prev),
    [setEnableWebSearch],
  );

  const handleOpenDocLink = React.useCallback(
    (docRef: string) => {
      const matched = resolveEditorialDocFromCitation(docRef, effectiveRules);
      ui.setDocModalState({
        ruleId: matched?.id ?? null,
        requestedRef: docRef.replace(/^editorial-doc:\/\//i, ''),
      });
    },
    [effectiveRules, ui.setDocModalState],
  );

  const handleSignGate0Override = React.useCallback(
    (messageId: string, reason: string) => {
      const record: Gate0OverrideRecord = {
        messageId,
        approvedBy: 'رئيس التحرير',
        reason,
        approvedAt: Date.now(),
      };
      setGate0Overrides((prev) => ({ ...prev, [messageId]: record }));
      recordCalibrationEvent({
        type: 'gate0_override',
        ruleRef: 'Gate-0',
        detail: reason,
        mode,
      });
    },
    [mode, recordCalibrationEvent, setGate0Overrides],
  );

  const handleClearGate0Override = React.useCallback(
    (messageId: string) => {
      setGate0Overrides((prev) => {
        if (!(messageId in prev)) return prev;
        const copy = { ...prev };
        delete copy[messageId];
        return copy;
      });
    },
    [setGate0Overrides],
  );

  const handleGoHome = React.useCallback(() => {
    setActiveSessionId(null);
    activeSessionIdRef.current = null;
    partial.setPartialEditError(null);
    ui.resetArticleSearch();
    setEntryFlow(resetToEntryStage());
  }, [
    activeSessionIdRef,
    partial.setPartialEditError,
    setActiveSessionId,
    setEntryFlow,
    ui.resetArticleSearch,
  ]);

  const handleNewSession = React.useCallback(() => {
    if (stream.activeJobRef.current) return;
    setActiveSessionId(null);
    activeSessionIdRef.current = null;
    setInput('');
    setAttachments([]);
    partial.setPartialEditError(null);
    ui.resetArticleSearch();
    setEntryFlow(resetToEntryStage());
  }, [
    activeSessionIdRef,
    partial.setPartialEditError,
    setActiveSessionId,
    setAttachments,
    setEntryFlow,
    setInput,
    stream.activeJobRef,
    ui.resetArticleSearch,
  ]);

  const handleSelectSession = React.useCallback(
    (id: string, bodySearchQuery?: string) => {
      setActiveSessionId(id);
      activeSessionIdRef.current = id;
      setEntryFlow((prev) => revealWorkspace(prev));
      stream.setUnreadCompletedSessionIds((prev) =>
        prev.filter((item) => item !== id),
      );
      stream.setCompletionAlerts((prev) =>
        prev.filter((alert) => alert.sessionId !== id),
      );
      partial.setPartialEditError(null);
      if (bodySearchQuery?.trim()) {
        ui.setArticleSearchOpen(true);
        ui.setArticleSearchQuery(bodySearchQuery.trim());
        ui.setActiveMatchIndex(0);
      } else {
        ui.resetArticleSearch();
      }
      void cloudSync.hydrateCloudSessionMessages(id);
    },
    [
      activeSessionIdRef,
      cloudSync.hydrateCloudSessionMessages,
      partial.setPartialEditError,
      setActiveSessionId,
      setEntryFlow,
      stream.setCompletionAlerts,
      stream.setUnreadCompletedSessionIds,
      ui.resetArticleSearch,
      ui.setActiveMatchIndex,
      ui.setArticleSearchOpen,
      ui.setArticleSearchQuery,
    ],
  );

  const handleDeleteSession = React.useCallback(
    (id: string) => {
      if (id === stream.activeJobRef.current?.sessionId) {
        stream.stopActiveJob();
      }
      if (id === activeSessionId) {
        setActiveSessionId(null);
        activeSessionIdRef.current = null;
      }
      stream.setUnreadCompletedSessionIds((prev) =>
        prev.filter((item) => item !== id),
      );
      stream.setCompletionAlerts((prev) =>
        prev.filter((alert) => alert.sessionId !== id),
      );
      setSessions((prev) => prev.filter((s) => s.id !== id));
      void cloudSync.deleteCloudSession(id);
    },
    [
      activeSessionId,
      activeSessionIdRef,
      cloudSync.deleteCloudSession,
      setActiveSessionId,
      setSessions,
      stream.activeJobRef,
      stream.setCompletionAlerts,
      stream.setUnreadCompletedSessionIds,
      stream.stopActiveJob,
    ],
  );

  const handleSelectArticleViewMode = React.useCallback(
    (
      messageId: string,
      viewMode: ArticleOutputFormat,
      sourceText: string,
      hasAudit: boolean,
    ) => {
      if (
        stream.activeJobRef.current?.sessionId === activeSessionIdRef.current
      ) {
        return;
      }
      if (viewMode === 'clean') {
        setHiddenAuditByMsg((prev) => ({ ...prev, [messageId]: true }));
        return;
      }
      if (hasAudit) {
        setHiddenAuditByMsg((prev) => ({ ...prev, [messageId]: false }));
        return;
      }
      if (stream.activeJobRef.current) return;
      stream.handleConvertArticleMode(sourceText, 'audited');
    },
    [
      activeSessionIdRef,
      setHiddenAuditByMsg,
      stream.activeJobRef,
      stream.handleConvertArticleMode,
    ],
  );

  const runAiDeepAuditFromReport = React.useCallback(
    (sourceText: string) => {
      const trimmed = sourceText.trim();
      if (!trimmed) return;
      setComposerIntent('write');
      setMode('qa_audit');
      void stream.sendPrompt(
        trimmed,
        'qa_audit',
        'auto',
        'audited',
        '',
        [],
      );
    },
    [setComposerIntent, setMode, stream.sendPrompt],
  );

  const submitPrompt = React.useCallback(() => {
    if (composerIntent === 'audit') {
      const { combinedText, sourceLabel } = buildExternalAuditSourceText(
        input,
        attachments,
      );
      if (!combinedText.trim()) return;

      const report = runExternalComplianceAudit(combinedText, {
        rules: effectiveRules,
        sourceLabel,
        profile: activeComplianceProfile,
        customProfiles: customComplianceProfiles,
      });
      const now = Date.now();
      const userMsg: ChatMessage = {
        id: createEntityId('msg'),
        role: 'user',
        intent: 'audit',
        text: input.trim() || `تدقيق مرفق: ${sourceLabel}`,
        attachments: attachments.length > 0 ? attachments : undefined,
        createdAt: now,
      };
      const modelMsg: ChatMessage = {
        id: createEntityId('msg'),
        role: 'model',
        intent: 'audit',
        mode: 'qa_audit',
        text: formatComplianceReportMarkdown(report),
        complianceReport: report,
        provider: 'local-constitution',
        model: 'مدقّق الدستور المحلي',
        createdAt: now + 1,
      };

      const existingId = activeSessionIdRef.current;
      if (existingId) {
        setSessions((prev) =>
          prev.map((s) =>
            s.id === existingId
              ? {
                  ...s,
                  updatedAt: now + 1,
                  messages: [...s.messages, userMsg, modelMsg],
                }
              : s,
          ),
        );
      } else {
        const newId = createEntityId('session');
        const newSession: ChatSession = {
          id: newId,
          title: `تدقيق: ${deriveSessionTitle(combinedText)}`,
          mode: 'qa_audit',
          angle: 'auto',
          articleFormat: 'audited',
          messages: [userMsg, modelMsg],
          createdAt: now,
          updatedAt: now + 1,
        };
        setSessions((prev) => [newSession, ...prev]);
        setActiveSessionId(newId);
        activeSessionIdRef.current = newId;
      }

      setInput('');
      setAttachments([]);
      setEntryFlow((prev) => revealWorkspace(prev));
      return;
    }

    const coercedAngle = coerceAngleForMode(mode, angle);
    void stream.sendPrompt(
      input,
      mode,
      coercedAngle,
      'audited',
      coercedAngle === 'custom' ? customAngle : '',
      attachments,
    );
  }, [
    activeComplianceProfile,
    activeSessionIdRef,
    angle,
    attachments,
    composerIntent,
    customAngle,
    customComplianceProfiles,
    effectiveRules,
    input,
    mode,
    setActiveSessionId,
    setAttachments,
    setEntryFlow,
    setInput,
    setSessions,
    stream.sendPrompt,
  ]);

  const onEntryFocus = React.useCallback(
    () => setEntryFlow((prev) => engageEntryComposer(prev)),
    [setEntryFlow],
  );

  const dismissOverlay = React.useCallback(
    () =>
      setEntryFlow((prev) =>
        dismissResearchOverlay(prev, Boolean(stream.activeJobRef.current)),
      ),
    [setEntryFlow, stream.activeJobRef],
  );

  return {
    handleModeChange,
    toggleIncludeImages,
    toggleEnableWebSearch,
    handleOpenDocLink,
    handleSignGate0Override,
    handleClearGate0Override,
    handleGoHome,
    handleNewSession,
    handleSelectSession,
    handleDeleteSession,
    handleSelectArticleViewMode,
    runAiDeepAuditFromReport,
    submitPrompt,
    onEntryFocus,
    dismissOverlay,
  };
}
