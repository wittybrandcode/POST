import React from 'react';
import {
  findByokPreset,
  isByokConfigActive,
  loadByokConfig,
} from '../../utils/byokStorage';
import type {
  AiProviderSelection,
  ArticleOutputFormat,
  AttachedEditorialDocument,
  ChatSession,
  EditorialRuleFile,
  EnginePreferences,
  Gate0OverrideRecord,
} from '../../types/editorial';
import {
  getAngleLabelAr,
  getModeLabelAr,
  normalizeEditorialSelection,
  resolveArticleViewState,
} from '../../utils/editorialRules';
import { computeArticleQaScore } from '../../utils/policyGuardrails';
import {
  countEditorialWords,
  splitArticleAndPublishPackage,
} from '../../utils/publishToolkit';
import {
  copyArticleAsWordRichFormat,
  downloadArticleAsDocx,
  type WordExportMetadata,
} from '../../utils/wordExport';
import type { useArticleSpeech } from '../../components/ArticleAudioPlayer';
import type { DockedArticleActions } from '../../components/ChatComposer';
import type { SidebarQaSnapshot } from '../../components/editorial-sidebar/SidebarConsoleTab';
import type { useWorkspacePersistence } from '../../hooks/useWorkspacePersistence';

interface UseSessionDerivationsParams {
  activeSession: ChatSession | null;
  isCurrentSessionStreaming: boolean;
  providers: ReturnType<typeof useWorkspacePersistence>['providers'];
  selectedProvider: AiProviderSelection;
  enginePrefs: EnginePreferences;
  defaultViewFormat: ArticleOutputFormat;
  hiddenAuditByMsg: Record<string, boolean>;
  gate0Overrides: Record<string, Gate0OverrideRecord>;
  effectiveRules: EditorialRuleFile[];
  articleSpeech: ReturnType<typeof useArticleSpeech>;
  handleSelectArticleViewMode: (
    messageId: string,
    viewMode: ArticleOutputFormat,
    sourceText: string,
    hasAudit: boolean,
  ) => void;
  onRegenerate: () => void;
  onConvertArticleMode: (sourceText: string, targetFormat: ArticleOutputFormat) => void;
}

export function useSessionDerivations({
  activeSession,
  isCurrentSessionStreaming,
  providers,
  selectedProvider,
  enginePrefs,
  defaultViewFormat,
  hiddenAuditByMsg,
  gate0Overrides,
  effectiveRules,
  articleSpeech,
  handleSelectArticleViewMode,
  onRegenerate,
  onConvertArticleMode,
}: UseSessionDerivationsParams) {
  const activeProviderOption = React.useMemo(() => {
    if (selectedProvider === 'auto') {
      return providers.find((p) => p.isDefault) ?? providers[0] ?? null;
    }
    return providers.find((p) => p.id === selectedProvider) ?? null;
  }, [providers, selectedProvider]);

  const activeModelOverride = React.useMemo(() => {
    const targetId =
      selectedProvider === 'auto' ? activeProviderOption?.id : selectedProvider;
    if (!targetId) return undefined;
    return enginePrefs.modelOverrides[targetId];
  }, [activeProviderOption?.id, enginePrefs.modelOverrides, selectedProvider]);

  const [byokVersion, setByokVersion] = React.useState(0);
  React.useEffect(() => {
    const onByokUpdated = () => setByokVersion((v) => v + 1);
    window.addEventListener('post:byok-updated', onByokUpdated);
    return () => window.removeEventListener('post:byok-updated', onByokUpdated);
  }, []);

  const activeEngineSummary = React.useMemo(() => {
    void byokVersion;
    const byokCfg = loadByokConfig();
    if (isByokConfigActive(byokCfg)) {
      const preset = findByokPreset(byokCfg.activeProvider, byokCfg.baseUrl);
      const label = preset?.shortLabel ?? byokCfg.activeProvider;
      const model = byokCfg.model.trim() || preset?.defaultModel || 'تلقائي';
      return `${label} (مفتاحك) · ${model}`;
    }
    if (!activeProviderOption) return 'Google Gemini';
    const model = activeModelOverride || activeProviderOption.model;
    return `${activeProviderOption.label} · ${model}`;
  }, [activeModelOverride, activeProviderOption, byokVersion]);

  const latestCompletedModelMsg = React.useMemo(() => {
    if (!activeSession || isCurrentSessionStreaming) return null;
    for (let i = activeSession.messages.length - 1; i >= 0; i -= 1) {
      const candidate = activeSession.messages[i];
      if (
        candidate.role === 'model' &&
        !candidate.error &&
        candidate.text.trim().length > 0
      ) {
        return candidate;
      }
    }
    return null;
  }, [activeSession, isCurrentSessionStreaming]);

  const sessionAttachments = React.useMemo(() => {
    if (!activeSession) return [];
    const collected: AttachedEditorialDocument[] = [];
    for (const msg of activeSession.messages) {
      if (msg.role === 'user' && msg.attachments?.length) {
        collected.push(...msg.attachments);
      }
    }
    return collected;
  }, [activeSession]);

  const dockedArticleActions = React.useMemo<DockedArticleActions | null>(() => {
    if (!latestCompletedModelMsg) return null;
    const viewState = resolveArticleViewState({
      rawText: latestCompletedModelMsg.text,
      explicitAuditHidden: hiddenAuditByMsg[latestCompletedModelMsg.id],
      defaultViewFormat,
    });
    const rawDisplayed = viewState.displayedMarkdown;
    const { articleMarkdown } = splitArticleAndPublishPackage(rawDisplayed);
    const exportable =
      viewState.activeViewMode === 'clean' ? articleMarkdown : rawDisplayed;
    const normalized = normalizeEditorialSelection(
      latestCompletedModelMsg.mode,
      latestCompletedModelMsg.articleFormat,
    );
    const qa = computeArticleQaScore(rawDisplayed, {
      mode: normalized.mode,
      isCleanView: viewState.activeViewMode === 'clean',
      rules: effectiveRules,
      webSourcesCount: latestCompletedModelMsg.sources?.length ?? 0,
    });
    const isPublishLocked = Boolean(
      (!qa.gate0Passed || qa.qa004Capped) &&
        !gate0Overrides[latestCompletedModelMsg.id],
    );

    const buildWordMeta = (): WordExportMetadata => ({
      sessionTitle: activeSession?.title,
      modeLabel: getModeLabelAr(normalized.mode),
      angleLabel:
        latestCompletedModelMsg.angle && latestCompletedModelMsg.angle !== 'auto'
          ? getAngleLabelAr(
              latestCompletedModelMsg.angle,
              latestCompletedModelMsg.customAngle,
            )
          : undefined,
      viewLabel:
        viewState.activeViewMode === 'clean' ? 'نشر صافي' : 'بتدقيق الوثائق',
      includePublishPackage: viewState.activeViewMode !== 'clean',
    });

    return {
      messageId: latestCompletedModelMsg.id,
      displayedText: exportable,
      hasAudit: viewState.hasAuditLayer,
      isAuditHidden: viewState.isAuditHidden,
      isPublishLocked,
      onSelectViewMode: (viewMode) =>
        handleSelectArticleViewMode(
          latestCompletedModelMsg.id,
          viewMode,
          latestCompletedModelMsg.text,
          viewState.hasAuditLayer,
        ),
      onRegenerate,
      onPolishForPublish: viewState.hasAuditLayer
        ? () => onConvertArticleMode(latestCompletedModelMsg.text, 'clean')
        : undefined,
      onCopyWord: () => copyArticleAsWordRichFormat(exportable, buildWordMeta()),
      onDownloadDocx: async () => {
        await downloadArticleAsDocx(exportable, buildWordMeta());
      },
      isAudioActive: articleSpeech.activeTrack?.id === latestCompletedModelMsg.id,
      isAudioPlaying:
        articleSpeech.activeTrack?.id === latestCompletedModelMsg.id &&
        articleSpeech.status === 'playing',
      onToggleAudioRead: () =>
        articleSpeech.playArticle({
          id: latestCompletedModelMsg.id,
          title: activeSession?.title || getModeLabelAr(normalized.mode),
          markdown: articleMarkdown,
        }),
    };
  }, [
    activeSession?.title,
    articleSpeech.activeTrack?.id,
    articleSpeech.playArticle,
    articleSpeech.status,
    defaultViewFormat,
    effectiveRules,
    gate0Overrides,
    handleSelectArticleViewMode,
    hiddenAuditByMsg,
    latestCompletedModelMsg,
    onConvertArticleMode,
    onRegenerate,
  ]);

  const latestQaSnapshot = React.useMemo<SidebarQaSnapshot | null>(() => {
    if (!latestCompletedModelMsg) return null;
    const viewState = resolveArticleViewState({
      rawText: latestCompletedModelMsg.text,
      explicitAuditHidden: hiddenAuditByMsg[latestCompletedModelMsg.id],
      defaultViewFormat,
    });
    const displayed = viewState.displayedMarkdown;
    const { articleMarkdown } = splitArticleAndPublishPackage(displayed);
    if (!articleMarkdown) return null;

    const normalized = normalizeEditorialSelection(
      latestCompletedModelMsg.mode,
      latestCompletedModelMsg.articleFormat,
    );
    const qa = computeArticleQaScore(displayed, {
      mode: normalized.mode,
      isCleanView: viewState.activeViewMode === 'clean',
      rules: effectiveRules,
      webSourcesCount: latestCompletedModelMsg.sources?.length ?? 0,
    });

    return {
      totalScore: qa.totalScore,
      verdictLabelAr: qa.verdictLabelAr,
      wordCount: countEditorialWords(articleMarkdown),
      findingsCount: qa.guardrailAudit.findings.length,
      advisoryCount: qa.guardrailAudit.advisoryFindings?.length ?? 0,
    };
  }, [defaultViewFormat, effectiveRules, hiddenAuditByMsg, latestCompletedModelMsg]);

  const headerModelTag = React.useMemo(() => {
    if (latestCompletedModelMsg?.model) return latestCompletedModelMsg.model;
    return activeModelOverride || activeProviderOption?.model || 'gemini';
  }, [activeModelOverride, activeProviderOption?.model, latestCompletedModelMsg?.model]);

  return {
    activeProviderOption,
    activeModelOverride,
    activeEngineSummary,
    headerModelTag,
    latestCompletedModelMsg,
    sessionAttachments,
    dockedArticleActions,
    latestQaSnapshot,
  };
}
