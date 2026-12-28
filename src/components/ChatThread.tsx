import React from 'react';
import type { ActiveSessionJob } from '../utils/sessionJob';
import {
  copyArticleAsWordRichFormat,
  downloadArticleAsDocx,
  type WordExportMetadata,
} from '../utils/wordExport';
import type {
  ArticleOutputFormat,
  AttachedEditorialDocument,
  CalibrationEventType,
  ChatMessage,
  EditorialMode,
  EditorialRuleFile,
  EditorialSurgicalAction,
  Gate0OverrideRecord,
  PartialRewriteAction,
  RevisionSourceAction,
} from '../types/editorial';
import {
  normalizeEditorialSelection,
  resolveArticleViewState,
} from '../utils/editorialRules';
import type { ComplianceProfileDefinition } from '../utils/complianceAuditor';
import { type BatchRepairScope } from '../utils/repairPlanner';
import { ComplianceAuditCard } from './chat-thread/ComplianceAuditCard';
import { ModelArticleCard } from './chat-thread/ModelArticleCard';
import { SessionLockBanner } from './chat-thread/SessionLockBanner';
import { ThreadEmptyState } from './chat-thread/ThreadEmptyState';
import { UserMessageBubble } from './chat-thread/UserMessageBubble';

interface ChatThreadProps {
  messages: ChatMessage[];
  rules?: EditorialRuleFile[];
  sessionId?: string;
  gate0Overrides?: Record<string, Gate0OverrideRecord>;
  onSignGate0Override?: (messageId: string, reason: string) => void;
  onClearGate0Override?: (messageId: string) => void;
  onLogCalibration?: (event: {
    type: CalibrationEventType;
    ruleRef?: string;
    detail: string;
    mode?: EditorialMode;
  }) => void;
  isStreaming: boolean;
  rulesLoading: boolean;
  activeRulesCount: number;
  totalRulesCount: number;
  hiddenAuditByMsg: Record<string, boolean>;
  defaultViewFormat?: ArticleOutputFormat;
  latestCompletedModelId?: string | null;
  searchQuery?: string;
  activeMatchIndex?: number;
  onMatchCountChange?: (count: number) => void;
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
  sessionAttachments?: AttachedEditorialDocument[];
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
  rewritingTarget?: { messageId: string; segmentStart: number } | null;
  canUndoPartialEdit?: (messageId: string) => boolean;
  onUndoPartialEdit?: (messageId: string) => void;
  partialEditError?: { messageId: string; message: string } | null;
  onDismissPartialEditError?: () => void;
  onRegenerate: () => void;
  activeJob?: ActiveSessionJob | null;
  isCurrentSessionBusy?: boolean;
  hasGlobalActiveJob?: boolean;
  elapsedSeconds?: number;
  onStopActiveJob?: () => void;
  isEntryIdle?: boolean;
  audioActiveMessageId?: string | null;
  isAudioPlaying?: boolean;
  onToggleAudioMessage?: (track: {
    id: string;
    title: string;
    markdown: string;
  }) => void;
  onDeepAuditWithAi?: (sourceText: string) => void;
  complianceProfiles?: readonly ComplianceProfileDefinition[];
  customComplianceProfiles?: readonly ComplianceProfileDefinition[];
  onSaveCustomComplianceProfile?: (profile: ComplianceProfileDefinition) => void;
  onDeleteCustomComplianceProfile?: (id: string) => void;
}

export function ChatThread({
  messages,
  rules,
  sessionId,
  gate0Overrides,
  onSignGate0Override,
  onClearGate0Override,
  onLogCalibration,
  isStreaming,
  hiddenAuditByMsg,
  defaultViewFormat = 'clean',
  latestCompletedModelId,
  searchQuery,
  activeMatchIndex = 0,
  onMatchCountChange,
  onSelectArticleViewMode,
  onOpenDocLink,
  onUpdateMessageText,
  onOpenRevisionDiff,
  sessionAttachments = [],
  onConvertArticleMode,
  onSurgicalAction,
  onPartialRewrite,
  onBatchRepair,
  rewritingTarget,
  canUndoPartialEdit,
  onUndoPartialEdit,
  partialEditError,
  onDismissPartialEditError,
  onRegenerate,
  activeJob = null,
  isCurrentSessionBusy = false,
  hasGlobalActiveJob = false,
  elapsedSeconds = 0,
  onStopActiveJob,
  isEntryIdle = false,
  audioActiveMessageId = null,
  isAudioPlaying = false,
  onToggleAudioMessage,
  onDeepAuditWithAi,
  complianceProfiles,
  customComplianceProfiles,
  onSaveCustomComplianceProfile,
  onDeleteCustomComplianceProfile,
}: ChatThreadProps) {
  const scrollContainerRef = React.useRef<HTMLDivElement | null>(null);
  const bottomRef = React.useRef<HTMLDivElement | null>(null);
  const [copiedId, setCopiedId] = React.useState<string | null>(null);
  const [wordCopiedId, setWordCopiedId] = React.useState<string | null>(null);
  const [wordExportingId, setWordExportingId] = React.useState<string | null>(
    null,
  );
  const [expandedQaByMsg, setExpandedQaByMsg] = React.useState<
    Record<string, boolean>
  >({});
  const [expandedAdvByMsg, setExpandedAdvByMsg] = React.useState<
    Record<string, boolean>
  >({});
  const [expandedSourcesByMsg, setExpandedSourcesByMsg] = React.useState<
    Record<string, boolean>
  >({});
  const [expandedFactVerifierByMsg, setExpandedFactVerifierByMsg] =
    React.useState<Record<string, boolean>>({});
  const lastScrolledKeyRef = React.useRef<string>('');
  const readingBarRef = React.useRef<HTMLSpanElement | null>(null);

  React.useEffect(() => {
    const container = scrollContainerRef.current;
    const bar = readingBarRef.current;
    if (!container || !bar) return;

    let rafId = 0;
    const updateProgress = () => {
      rafId = 0;
      const maxScroll = container.scrollHeight - container.clientHeight;
      const ratio =
        maxScroll > 24 ? Math.min(1, Math.max(0, container.scrollTop / maxScroll)) : 0;
      bar.style.transform = `scaleX(${ratio.toFixed(4)})`;
      bar.style.opacity = maxScroll > 24 && ratio > 0.005 ? '1' : '0';
    };

    const onScroll = () => {
      if (!rafId) rafId = window.requestAnimationFrame(updateProgress);
    };

    updateProgress();
    container.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll, { passive: true });
    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
      container.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onScroll);
    };
  }, [messages.length, messages[messages.length - 1]?.text]);

  React.useEffect(() => {
    if (searchQuery?.trim()) {
      return;
    }
    const lastMsg = messages[messages.length - 1];
    if (lastMsg?.complianceReport) {
      return;
    }
    bottomRef.current?.scrollIntoView({
      behavior: isStreaming ? 'auto' : 'smooth',
      block: 'end',
    });
  }, [
    isStreaming,
    messages.length,
    messages[messages.length - 1]?.text,
    searchQuery,
  ]);

  React.useEffect(() => {
    const container = scrollContainerRef.current;
    if (!container) {
      onMatchCountChange?.(0);
      return;
    }

    const marks = Array.from(
      container.querySelectorAll<HTMLElement>('mark[data-search-match="true"]'),
    );
    onMatchCountChange?.(marks.length);

    for (const el of marks) {
      el.classList.remove('bg-[#F40009]', 'text-white', 'font-bold');
      el.classList.add('bg-[#F40009]/25', 'text-[#18181B]', 'dark:text-white');
      el.removeAttribute('data-search-active');
    }

    const trimmedQuery = searchQuery?.trim() ?? '';
    if (!trimmedQuery || marks.length === 0) {
      lastScrolledKeyRef.current = '';
      return;
    }

    const safeIdx =
      ((activeMatchIndex % marks.length) + marks.length) % marks.length;
    const activeEl = marks[safeIdx];
    activeEl.classList.remove(
      'bg-[#F40009]/25',
      'text-[#18181B]',
      'dark:text-white',
    );
    activeEl.classList.add('bg-[#F40009]', 'text-white', 'font-bold');
    activeEl.setAttribute('data-search-active', 'true');

    const scrollKey = `${trimmedQuery}::${safeIdx}::${marks.length}`;
    if (lastScrolledKeyRef.current !== scrollKey) {
      lastScrolledKeyRef.current = scrollKey;
      activeEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  }, [
    searchQuery,
    activeMatchIndex,
    messages,
    hiddenAuditByMsg,
    onMatchCountChange,
  ]);

  const handleCopy = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      window.setTimeout(() => {
        setCopiedId((prev) => (prev === id ? null : prev));
      }, 2000);
    } catch {
      // Clipboard might be restricted
    }
  };

  const handleDownloadMarkdown = (
    text: string,
    index: number,
    suffix: string,
  ) => {
    const blob = new Blob([text], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `post-${suffix}-${index + 1}.md`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const handleCopyWord = async (
    id: string,
    text: string,
    meta: WordExportMetadata,
  ) => {
    const ok = await copyArticleAsWordRichFormat(text, meta);
    if (ok) {
      setWordCopiedId(id);
      window.setTimeout(() => {
        setWordCopiedId((prev) => (prev === id ? null : prev));
      }, 2000);
    }
  };

  const handleDownloadDocx = async (
    id: string,
    text: string,
    meta: WordExportMetadata,
  ) => {
    if (wordExportingId === id) return;
    setWordExportingId(id);
    try {
      await downloadArticleAsDocx(text, meta);
    } finally {
      setWordExportingId((prev) => (prev === id ? null : prev));
    }
  };

  if (messages.length === 0) {
    return <ThreadEmptyState isEntryIdle={isEntryIdle} />;
  }

  return (
    <div className="relative flex-1 min-h-0 flex flex-col">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute top-0 left-0 right-0 z-20 h-[2px] bg-transparent"
      >
        <span
          ref={readingBarRef}
          data-testid="article-reading-progress"
          className="post-reading-progress block w-full h-full bg-[#F40009] opacity-0 transition-opacity duration-200"
        />
      </div>
      <div
        ref={scrollContainerRef}
        className="flex-1 min-h-0 overflow-y-auto studio-stage-grid px-3 sm:px-6 lg:px-8 py-4 sm:py-5"
      >
      {isCurrentSessionBusy && activeJob && (
        <SessionLockBanner
          activeJob={activeJob}
          elapsedSeconds={elapsedSeconds}
          onStopActiveJob={onStopActiveJob}
        />
      )}

      <div
        className="max-w-[960px] mx-auto space-y-5"
        data-testid="chat-messages"
        aria-busy={isCurrentSessionBusy}
      >
        {messages.map((message, idx) => {
          const isLastModel =
            message.role === 'model' && idx === messages.length - 1;
          const isCurrentlyStreaming = isLastModel && isStreaming;
          const normalized = normalizeEditorialSelection(
            message.mode,
            message.articleFormat,
          );

          if (message.role === 'user') {
            return (
              <UserMessageBubble
                key={message.id}
                message={message}
                normalizedMode={normalized.mode}
                searchQuery={searchQuery}
              />
            );
          }

          if (message.complianceReport) {
            const prevUserMsg = idx > 0 && messages[idx - 1].role === 'user' ? messages[idx - 1] : null;
            return (
              <ComplianceAuditCard
                key={message.id}
                messageId={message.id}
                report={message.complianceReport}
                sourceText={prevUserMsg?.text}
                rules={rules}
                complianceProfiles={complianceProfiles}
                customComplianceProfiles={customComplianceProfiles}
                onSaveCustomComplianceProfile={onSaveCustomComplianceProfile}
                onDeleteCustomComplianceProfile={onDeleteCustomComplianceProfile}
                onOpenDocLink={onOpenDocLink}
                onDeepAuditWithAi={onDeepAuditWithAi}
                disableAiAction={hasGlobalActiveJob || isCurrentSessionBusy}
              />
            );
          }

          const viewState = resolveArticleViewState({
            rawText: message.text,
            explicitAuditHidden: hiddenAuditByMsg[message.id],
            defaultViewFormat,
          });
          const isDockedMessage =
            message.id === latestCompletedModelId &&
            !isCurrentlyStreaming &&
            !message.error &&
            Boolean(message.text);

          return (
            <ModelArticleCard
              key={message.id}
              message={message}
              messageIndex={idx}
              normalizedMode={normalized.mode}
              activeViewMode={viewState.activeViewMode}
              messageHasAudit={viewState.hasAuditLayer}
              displayedText={viewState.displayedMarkdown}
              isDockedMessage={isDockedMessage}
              isCurrentlyStreaming={isCurrentlyStreaming}
              isCurrentSessionBusy={isCurrentSessionBusy}
              hasGlobalActiveJob={hasGlobalActiveJob}
              rules={rules}
              sessionId={sessionId}
              gate0Override={gate0Overrides?.[message.id] ?? null}
              searchQuery={searchQuery}
              sessionAttachments={sessionAttachments}
              activeJob={activeJob}
              rewritingTarget={rewritingTarget}
              hasUndo={Boolean(canUndoPartialEdit?.(message.id))}
              partialEditErrorMessage={
                partialEditError?.messageId === message.id
                  ? partialEditError.message
                  : null
              }
              audioActiveMessageId={audioActiveMessageId}
              isAudioPlaying={isAudioPlaying}
              copiedId={copiedId}
              wordCopiedId={wordCopiedId}
              wordExportingId={wordExportingId}
              isSourcesExpanded={Boolean(expandedSourcesByMsg[message.id])}
              isFactExpanded={Boolean(expandedFactVerifierByMsg[message.id])}
              isQaExpanded={Boolean(expandedQaByMsg[message.id])}
              isAdvExpanded={Boolean(expandedAdvByMsg[message.id])}
              onToggleSources={() =>
                setExpandedSourcesByMsg((prev) => ({
                  ...prev,
                  [message.id]: !prev[message.id],
                }))
              }
              onToggleFact={() =>
                setExpandedFactVerifierByMsg((prev) => ({
                  ...prev,
                  [message.id]: !prev[message.id],
                }))
              }
              onToggleQa={() =>
                setExpandedQaByMsg((prev) => ({
                  ...prev,
                  [message.id]: !prev[message.id],
                }))
              }
              onToggleAdv={() =>
                setExpandedAdvByMsg((prev) => ({
                  ...prev,
                  [message.id]: !prev[message.id],
                }))
              }
              onToggleAudioMessage={onToggleAudioMessage}
              onSelectArticleViewMode={onSelectArticleViewMode}
              onOpenDocLink={onOpenDocLink}
              onUpdateMessageText={onUpdateMessageText}
              onOpenRevisionDiff={onOpenRevisionDiff}
              onSignGate0Override={onSignGate0Override}
              onClearGate0Override={onClearGate0Override}
              onLogCalibration={onLogCalibration}
              onConvertArticleMode={onConvertArticleMode}
              onSurgicalAction={onSurgicalAction}
              onPartialRewrite={onPartialRewrite}
              onBatchRepair={onBatchRepair}
              onUndoPartialEdit={onUndoPartialEdit}
              onDismissPartialEditError={onDismissPartialEditError}
              onRegenerate={onRegenerate}
              onCopy={(id, text) => void handleCopy(id, text)}
              onCopyWord={(id, text, meta) =>
                void handleCopyWord(id, text, meta)
              }
              onDownloadMarkdown={handleDownloadMarkdown}
              onDownloadDocx={(id, text, meta) =>
                void handleDownloadDocx(id, text, meta)
              }
            />
          );
        })}
        <div ref={bottomRef} />
      </div>
      </div>
    </div>
  );
}
