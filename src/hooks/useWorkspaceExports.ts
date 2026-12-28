import React from 'react';
import type {
  CalibrationEvent,
  ChatSession,
  EditorialRuleFile,
  EnginePreferences,
  Gate0OverrideRecord,
} from '../types/editorial';
import type { DockedArticleActions } from '../components/ChatComposer';
import {
  buildCalibrationReport62,
  formatCalibrationReportMarkdown,
  type CalibrationRuleSuggestion,
} from '../utils/calibrationLog';
import {
  parseAndValidateWorkspaceBackup,
  saveSessionsToIdb,
  serializeWorkspaceBackup,
} from '../utils/indexedDbStorage';

interface UseWorkspaceExportsOptions {
  activeSessionId: string | null;
  activeSessionIdRef: React.MutableRefObject<string | null>;
  sessions: ChatSession[];
  setSessions: React.Dispatch<React.SetStateAction<ChatSession[]>>;
  setActiveSessionId: React.Dispatch<React.SetStateAction<string | null>>;
  customRules: EditorialRuleFile[];
  setCustomRules: React.Dispatch<React.SetStateAction<EditorialRuleFile[]>>;
  disabledRuleIds: string[];
  setDisabledRuleIds: React.Dispatch<React.SetStateAction<string[]>>;
  editedRules: Record<string, string>;
  setEditedRules: React.Dispatch<React.SetStateAction<Record<string, string>>>;
  effectiveRules: EditorialRuleFile[];
  calibrationEvents: CalibrationEvent[];
  setCalibrationEvents: React.Dispatch<React.SetStateAction<CalibrationEvent[]>>;
  gate0Overrides: Record<string, Gate0OverrideRecord>;
  setGate0Overrides: React.Dispatch<React.SetStateAction<Record<string, Gate0OverrideRecord>>>;
  hiddenAuditByMsg: Record<string, boolean>;
  setHiddenAuditByMsg: React.Dispatch<React.SetStateAction<Record<string, boolean>>>;
  enginePrefs: EnginePreferences;
  handleSaveEnginePreferences: (prefs: EnginePreferences) => void;
  handleAddCustomRules: (added: EditorialRuleFile[]) => void;
  dockedArticleActions: DockedArticleActions | null;
  hasActiveJob: () => boolean;
}

export function useWorkspaceExports({
  activeSessionId,
  activeSessionIdRef,
  sessions,
  setSessions,
  setActiveSessionId,
  customRules,
  setCustomRules,
  disabledRuleIds,
  setDisabledRuleIds,
  editedRules,
  setEditedRules,
  effectiveRules,
  calibrationEvents,
  setCalibrationEvents,
  gate0Overrides,
  setGate0Overrides,
  hiddenAuditByMsg,
  setHiddenAuditByMsg,
  enginePrefs,
  handleSaveEnginePreferences,
  handleAddCustomRules,
  dockedArticleActions,
  hasActiveJob,
}: UseWorkspaceExportsOptions) {
  const [headerCopied, setHeaderCopied] = React.useState(false);
  const [headerWordCopied, setHeaderWordCopied] = React.useState(false);
  const [headerWordExporting, setHeaderWordExporting] = React.useState(false);

  const handleHeaderCopy = React.useCallback(async () => {
    if (!dockedArticleActions?.displayedText) return;
    try {
      await navigator.clipboard.writeText(dockedArticleActions.displayedText);
      setHeaderCopied(true);
      window.setTimeout(() => setHeaderCopied(false), 1800);
    } catch {
      // Ignore clipboard failures
    }
  }, [dockedArticleActions]);

  const handleHeaderExportMarkdown = React.useCallback(() => {
    if (!dockedArticleActions?.displayedText) return;
    const blob = new Blob([dockedArticleActions.displayedText], {
      type: 'text/markdown;charset=utf-8',
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `post-article-${Date.now()}.md`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  }, [dockedArticleActions]);

  const handleHeaderCopyWord = React.useCallback(async () => {
    if (!dockedArticleActions?.onCopyWord) return;
    const ok = await dockedArticleActions.onCopyWord();
    if (ok !== false) {
      setHeaderWordCopied(true);
      window.setTimeout(() => setHeaderWordCopied(false), 1800);
    }
  }, [dockedArticleActions]);

  const handleHeaderDownloadDocx = React.useCallback(async () => {
    if (!dockedArticleActions?.onDownloadDocx || headerWordExporting) return;
    setHeaderWordExporting(true);
    try {
      await dockedArticleActions.onDownloadDocx();
    } finally {
      setHeaderWordExporting(false);
    }
  }, [dockedArticleActions, headerWordExporting]);

  const handleExportCalibrationReport = React.useCallback(
    (format: 'json' | 'md') => {
      const report = buildCalibrationReport62({
        events: calibrationEvents,
        sessions,
        rules: effectiveRules,
      });
      const content =
        format === 'json'
          ? JSON.stringify(report, null, 2)
          : formatCalibrationReportMarkdown(report);
      const mime =
        format === 'json'
          ? 'application/json;charset=utf-8'
          : 'text/markdown;charset=utf-8';
      const blob = new Blob([content], { type: mime });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `post-calibration-6.2-${Date.now()}.${format}`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);
    },
    [calibrationEvents, effectiveRules, sessions],
  );

  const handleClearCalibrationLog = React.useCallback(() => {
    setCalibrationEvents([]);
  }, [setCalibrationEvents]);

  const handleApproveCalibrationSuggestion = React.useCallback(
    (suggestion: CalibrationRuleSuggestion) => {
      handleAddCustomRules([
        {
          ...suggestion.ruleDraft,
          updatedAt: Date.now(),
        },
      ]);
    },
    [handleAddCustomRules],
  );

  const handleExportWorkspaceBackup = React.useCallback(() => {
    const serialized = serializeWorkspaceBackup({
      activeSessionId,
      sessions,
      customRules,
      disabledRuleIds,
      editedRules,
      calibrationEvents,
      gate0Overrides,
      hiddenAuditByMsg,
      enginePrefs,
    });
    const blob = new Blob([serialized.jsonText], {
      type: 'application/json;charset=utf-8',
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = serialized.filename;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  }, [
    activeSessionId,
    calibrationEvents,
    customRules,
    disabledRuleIds,
    editedRules,
    enginePrefs,
    gate0Overrides,
    hiddenAuditByMsg,
    sessions,
  ]);

  const handleImportWorkspaceBackup = React.useCallback(
    (rawJson: string): { ok: boolean; messageAr: string } => {
      if (hasActiveJob()) {
        return {
          ok: false,
          messageAr: 'لا يمكن استيراد نسخة أثناء وجود عملية تحليل جارية.',
        };
      }
      const res = parseAndValidateWorkspaceBackup(rawJson);
      if (res.ok === false) {
        return { ok: false, messageAr: res.errorAr };
      }
      const payload = res.data;
      setSessions(payload.sessions);
      setActiveSessionId(payload.activeSessionId);
      activeSessionIdRef.current = payload.activeSessionId;
      setCustomRules(payload.customRules);
      setDisabledRuleIds(payload.disabledRuleIds);
      setEditedRules(payload.editedRules);
      setCalibrationEvents(payload.calibrationEvents);
      setGate0Overrides(payload.gate0Overrides);
      setHiddenAuditByMsg(payload.hiddenAuditByMsg);
      handleSaveEnginePreferences(payload.enginePrefs);
      void saveSessionsToIdb(payload.sessions);
      return {
        ok: true,
        messageAr: `تمت استعادة ${payload.sessions.length} جلسة و${payload.customRules.length} قاعدة مخصصة بنجاح.`,
      };
    },
    [
      activeSessionIdRef,
      handleSaveEnginePreferences,
      hasActiveJob,
      setActiveSessionId,
      setCalibrationEvents,
      setCustomRules,
      setDisabledRuleIds,
      setEditedRules,
      setGate0Overrides,
      setHiddenAuditByMsg,
      setSessions,
    ],
  );

  return {
    headerCopied,
    headerWordCopied,
    headerWordExporting,
    handleHeaderCopy,
    handleHeaderExportMarkdown,
    handleHeaderCopyWord,
    handleHeaderDownloadDocx,
    handleExportCalibrationReport,
    handleClearCalibrationLog,
    handleApproveCalibrationSuggestion,
    handleExportWorkspaceBackup,
    handleImportWorkspaceBackup,
  };
}
