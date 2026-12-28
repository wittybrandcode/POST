import React from 'react';
import { Feather, Lock, Paperclip, ShieldCheck, Square } from 'lucide-react';
import type { ArticleOutputFormat } from '../types/editorial';
import {
  getEditorialModeOption,
  getSecondaryControlConfig,
} from '../utils/editorialRules';
import { detectStrategicDossiers } from '../utils/policyGuardrails';
import { ComposerBlueprintPanel } from './chat-composer/ComposerBlueprintPanel';
import { ComposerCollapsedBar } from './chat-composer/ComposerCollapsedBar';
import { ComposerAttachmentChips } from './chat-composer/ComposerAttachmentChips';
import { ComposerLinkBar } from './chat-composer/ComposerLinkBar';
import { ComposerLockBanner } from './chat-composer/ComposerLockBanner';
import { ComposerSecondaryBars } from './chat-composer/ComposerSecondaryBars';
import { ComposerToolbar } from './chat-composer/ComposerToolbar';
import {
  MAX_COMPOSER_ATTACHMENTS,
  extractUrlFromAttachmentDoc,
  useComposerAttachments,
} from './chat-composer/useComposerAttachments';
import { useRules } from '../context/RulesContext';
import { useSessions } from '../context/SessionsContext';
import { useWorkspaceUI } from '../context/WorkspaceUIContext';

export interface DockedArticleActions {
  messageId: string;
  displayedText: string;
  hasAudit: boolean;
  isAuditHidden: boolean;
  isPublishLocked?: boolean;
  onSelectViewMode: (viewMode: ArticleOutputFormat) => void;
  onRegenerate: () => void;
  onPolishForPublish?: () => void;
  onCopyWord?: () => Promise<boolean> | boolean;
  onDownloadDocx?: () => Promise<void>;
  isAudioActive?: boolean;
  isAudioPlaying?: boolean;
  onToggleAudioRead?: () => void;
}

export function ChatComposer() {
  const ui = useWorkspaceUI();
  const rulesCtx = useRules();
  const sessionsCtx = useSessions();

  const composerIntent = sessionsCtx.composerIntent;
  const setComposerIntent = sessionsCtx.setComposerIntent;
  const isAuditMode = composerIntent === 'audit';
  const activeComplianceProfileId = sessionsCtx.activeComplianceProfileId;
  const activeComplianceProfile = sessionsCtx.activeComplianceProfile;
  const allComplianceProfiles = sessionsCtx.allComplianceProfiles;
  const setActiveComplianceProfileId = sessionsCtx.setActiveComplianceProfileId;
  const handleSaveCustomComplianceProfile = sessionsCtx.handleSaveCustomComplianceProfile;
  const handleDeleteCustomComplianceProfile = sessionsCtx.handleDeleteCustomComplianceProfile;
  const input = sessionsCtx.input;
  const mode = sessionsCtx.mode;
  const angle = sessionsCtx.angle;
  const customAngle = sessionsCtx.customAngle;
  const attachments = sessionsCtx.attachments;
  const rules = rulesCtx.effectiveRules;
  const providers = sessionsCtx.providers;
  const selectedProvider = sessionsCtx.selectedProvider;
  const includeImages = sessionsCtx.includeImages;
  const enableWebSearch = sessionsCtx.enableWebSearch;
  const isStreaming = sessionsCtx.stream.isCurrentSessionStreaming;
  const dockedArticleActions = sessionsCtx.dockedArticleActions;
  const centeredEntryMode = sessionsCtx.isEntryChromeHidden;
  const minimalEntryMode = sessionsCtx.isEntryIdle;
  const panelHeight = centeredEntryMode ? undefined : ui.composerHeight;
  const isCollapsed = centeredEntryMode ? false : ui.composerCollapsed;
  const onExpandFromCollapsed = () => ui.setComposerCollapsed(false);
  const onInputChange = sessionsCtx.setInput;
  const onModeChange = sessionsCtx.handleModeChange;
  const onAngleChange = sessionsCtx.setAngle;
  const onCustomAngleChange = sessionsCtx.setCustomAngle;
  const onAddAttachments = sessionsCtx.handleAddAttachments;
  const onRemoveAttachment = sessionsCtx.handleRemoveAttachment;
  const onUpdateAttachment = sessionsCtx.handleUpdateAttachment;
  const onRedactAttachment = sessionsCtx.handleRedactAttachment;
  const onProviderChange = sessionsCtx.setSelectedProvider;
  const onToggleIncludeImages = sessionsCtx.toggleIncludeImages;
  const onToggleWebSearch = sessionsCtx.toggleEnableWebSearch;
  const onSubmit = sessionsCtx.submitPrompt;
  const onStop = sessionsCtx.stream.stopActiveJob;
  const activeJob = sessionsCtx.stream.activeJob;
  const isCurrentSessionBusy =
    sessionsCtx.stream.sessionLock.isCurrentSessionBusy;
  const isBlockedByOtherSession =
    sessionsCtx.stream.sessionLock.isBlockedByOtherSession;
  const elapsedSeconds = sessionsCtx.stream.elapsedSeconds;
  const onJumpToActiveSession = activeJob
    ? () => sessionsCtx.handleSelectSession(activeJob.sessionId)
    : undefined;
  const onEntryFocus = sessionsCtx.onEntryFocus;
  const submitLabel = centeredEntryMode ? 'ابدأ' : undefined;
  const textareaRef = React.useRef<HTMLTextAreaElement | null>(null);
  const customAngleInputRef = React.useRef<HTMLInputElement | null>(null);
  const [copiedDocked, setCopiedDocked] = React.useState<'plain' | 'cms' | null>(
    null,
  );

  const attach = useComposerAttachments({
    attachments,
    onAddAttachments,
    onRemoveAttachment,
    onUpdateAttachment,
  });

  React.useEffect(() => {
    const el = textareaRef.current;
    if (!el || panelHeight) return;
    if (minimalEntryMode && !input) {
      el.style.height = '';
      return;
    }
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 200)}px`;
  }, [input, panelHeight, minimalEntryMode]);

  React.useEffect(() => {
    setCopiedDocked(null);
  }, [dockedArticleActions?.messageId, dockedArticleActions?.isAuditHidden]);

  const activeModeOption = getEditorialModeOption(mode);
  const secondaryConfig = getSecondaryControlConfig(mode);
  const detectedDossiers = React.useMemo(() => {
    const seed = [
      input,
      customAngle,
      ...attachments.map((d) => `${d.name}\n${d.text.slice(0, 1200)}`),
    ]
      .filter(Boolean)
      .join('\n');
    return detectStrategicDossiers(seed, rules, 2);
  }, [attachments, customAngle, input, rules]);

  const latestSessionSources = React.useMemo(() => {
    const msgs = sessionsCtx.activeSession?.messages ?? [];
    for (let i = msgs.length - 1; i >= 0; i -= 1) {
      if (msgs[i].role === 'model' && msgs[i].sources && msgs[i].sources!.length > 0) {
        return msgs[i].sources!;
      }
    }
    return [];
  }, [sessionsCtx.activeSession?.messages]);

  const composerLocked =
    isStreaming || isCurrentSessionBusy || isBlockedByOtherSession;
  const canSubmit =
    !composerLocked &&
    !attach.uploadingFiles &&
    (input.trim().length > 0 || attachments.length > 0);

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      if (canSubmit) {
        onSubmit();
      }
    }
  };

  const handleCopyDocked = async () => {
    if (!dockedArticleActions?.displayedText) return;
    try {
      await navigator.clipboard.writeText(dockedArticleActions.displayedText);
      setCopiedDocked('plain');
      window.setTimeout(() => setCopiedDocked(null), 2000);
    } catch {
      // Clipboard may be restricted
    }
  };

  const handleCopyDockedWord = async () => {
    if (!dockedArticleActions?.onCopyWord) return;
    const ok = await dockedArticleActions.onCopyWord();
    if (ok !== false) {
      setCopiedDocked('cms');
      window.setTimeout(() => setCopiedDocked(null), 2000);
    }
  };

  const handleDownloadDockedDocx = () => {
    if (!dockedArticleActions?.onDownloadDocx) return;
    void dockedArticleActions.onDownloadDocx();
  };

  if (isCollapsed) {
    return (
      <ComposerCollapsedBar
        isCurrentSessionBusy={isCurrentSessionBusy}
        isBlockedByOtherSession={isBlockedByOtherSession}
        activeJob={activeJob}
        elapsedSeconds={elapsedSeconds}
        copiedDocked={copiedDocked}
        dockedArticleActions={dockedArticleActions}
        onExpandFromCollapsed={onExpandFromCollapsed}
        onJumpToActiveSession={onJumpToActiveSession}
        onStop={onStop}
        onCopyDocked={() => void handleCopyDocked()}
        onCopyDockedWord={() => void handleCopyDockedWord()}
        onDownloadDockedDocx={handleDownloadDockedDocx}
      />
    );
  }

  return (
    <div
      dir="rtl"
      data-testid="chat-composer-container"
      data-entry-minimal={minimalEntryMode ? 'true' : 'false'}
      data-entry-centered={centeredEntryMode ? 'true' : 'false'}
      style={
        !centeredEntryMode && panelHeight
          ? { minHeight: `${panelHeight}px`, maxHeight: '52vh' }
          : undefined
      }
      className={
        centeredEntryMode
          ? 'post-composer-rise w-full max-w-4xl mx-auto px-4 sm:px-6 shrink-0'
          : 'post-surface-theme bg-[#FFFFFF] dark:bg-[#202024] px-3 sm:px-5 lg:px-6 py-1.5 flex flex-col shrink-0 overflow-y-auto post-reveal-up'
      }
    >
      <div
        className={
          centeredEntryMode
            ? 'w-full flex flex-col'
            : 'w-full max-w-[1040px] mx-auto flex-1 flex flex-col justify-between'
        }
      >
        <div
          onDragOver={(e) => {
            if (e.dataTransfer?.types.includes('Files')) {
              e.preventDefault();
              attach.setIsDraggingFile(true);
            }
          }}
          onDragLeave={() => attach.setIsDraggingFile(false)}
          onDrop={(e) => {
            e.preventDefault();
            attach.setIsDraggingFile(false);
            if (e.dataTransfer?.files?.length) {
              void attach.handleFilesSelected(e.dataTransfer.files);
            }
          }}
          data-testid="prompt-box-frame"
          data-dragging={attach.isDraggingFile ? 'true' : 'false'}
          className={`w-full flex flex-col rounded-none ${
            minimalEntryMode
              ? 'post-prompt-sweep bg-[#FFFFFF] dark:bg-[#202024] border-[1.5px]'
              : centeredEntryMode
                ? `post-prompt-sweep border-[1.5px] ${
                    attach.isDraggingFile
                      ? 'bg-[#ECFDF5] dark:bg-[#12261F] border-[#047857] dark:border-[#34D399]'
                      : 'bg-[#FFFFFF] dark:bg-[#202024]'
                  }`
                : `post-prompt-sweep post-prompt-sweep-docked flex-1 justify-between ${
                    attach.isDraggingFile
                      ? 'bg-[#ECFDF5] dark:bg-[#12261F] border-[#047857] dark:border-[#34D399]'
                      : 'bg-[#F6F6F5] dark:bg-[#18181B]'
                  }`
          }`}
        >
          <input
            ref={attach.fileInputRef}
            type="file"
            multiple
            data-testid="composer-file-input"
            accept=".pdf,.docx,.txt,.md,.markdown,.csv,.json,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document,text/plain,text/markdown,text/csv,application/json"
            onChange={(e) => {
              if (e.target.files?.length) {
                void attach.handleFilesSelected(e.target.files);
                e.target.value = '';
              }
            }}
            className="hidden"
          />

          {(isCurrentSessionBusy || isBlockedByOtherSession) && activeJob && (
            <ComposerLockBanner
              activeJob={activeJob}
              isCurrentSessionBusy={isCurrentSessionBusy}
              isBlockedByOtherSession={isBlockedByOtherSession}
              elapsedSeconds={elapsedSeconds}
              onStop={onStop}
              onJumpToActiveSession={onJumpToActiveSession}
            />
          )}

          <div
            className={`w-full flex flex-row ${
              minimalEntryMode
                ? 'items-center p-2 sm:p-2.5 gap-3'
                : centeredEntryMode
                  ? 'items-start p-2 sm:p-2.5 gap-3'
                  : 'flex-1 items-start p-2 gap-2.5'
            }`}
          >
            <label htmlFor="editorial-prompt-input" className="sr-only">
              نص الطلب أو السؤال التحريري
            </label>
            <textarea
              id="editorial-prompt-input"
              ref={textareaRef}
              dir="rtl"
              rows={minimalEntryMode ? 1 : 2}
              disabled={composerLocked}
              value={input}
              onFocus={() => {
                if (minimalEntryMode) {
                  onEntryFocus?.();
                }
              }}
              onClick={() => {
                if (minimalEntryMode) {
                  onEntryFocus?.();
                }
              }}
              onChange={(e) => {
                if (minimalEntryMode && e.target.value.length > 0) {
                  onEntryFocus?.();
                }
                onInputChange(e.target.value);
              }}
              onKeyDown={handleKeyDown}
              placeholder={
                minimalEntryMode
                  ? 'إسأل Post'
                  : isCurrentSessionBusy
                    ? 'التفاعل معلّق داخل هذه الجلسة لحين اكتمال التحليل وظهور النتيجة…'
                    : isBlockedByOtherSession && activeJob
                      ? `توجد عملية تحليل جارية في جلسة «${activeJob.sessionTitle}» — يمكنك تصفح الجلسات ولن يُقبل دفع جديد حتى اكتمالها…`
                      : isAuditMode
                        ? 'الصق هنا أي مقال أو سكريبت مكتوب خارج التطبيق لتدقيقه مقابل مواد الدستور ورصد التجاوزات…'
                        : activeModeOption.placeholder
              }
              className={
                minimalEntryMode
                  ? 'w-full flex-1 h-12 sm:h-14 text-right resize-none bg-transparent text-xl sm:text-2xl font-extrabold leading-[3rem] sm:leading-[3.5rem] text-[#18181B] dark:text-white placeholder:text-[#18181B] dark:placeholder:text-white placeholder:font-extrabold focus:outline-none px-2 sm:px-3 overflow-hidden'
                  : centeredEntryMode
                    ? 'w-full flex-1 min-h-[72px] max-h-[220px] text-right resize-none bg-transparent text-[14px] sm:text-[15px] leading-[1.65] text-[#18181B] dark:text-white placeholder:text-[#71717A] dark:placeholder:text-[#8E8E98] focus:outline-none px-2 sm:px-3 pt-1 pb-1 disabled:opacity-55 disabled:cursor-not-allowed'
                    : 'w-full flex-1 min-h-[48px] text-right resize-none bg-transparent text-[13.5px] sm:text-[14px] leading-[1.6] text-[#18181B] dark:text-white placeholder:text-[#71717A] dark:placeholder:text-[#71717A] focus:outline-none px-1.5 pt-0.5 pb-1 disabled:opacity-55 disabled:cursor-not-allowed'
              }
            />

            {minimalEntryMode ? (
              <button
                key="entry-start"
                type="button"
                data-testid="entry-start-btn"
                aria-label={submitLabel || 'إرسال الطلب'}
                title={submitLabel || 'إرسال الطلب'}
                onClick={() => {
                  if (canSubmit) {
                    onSubmit();
                  } else {
                    onEntryFocus?.();
                    textareaRef.current?.focus();
                  }
                }}
                className="post-btn-pop post-press inline-flex items-center justify-center w-14 h-14 sm:w-16 sm:h-16 bg-[#F40009] hover:bg-[#D60008] text-white border-0 rounded-none shrink-0"
              >
                <Feather
                  className="w-7 h-7 sm:w-8 sm:h-8"
                  strokeWidth={1.75}
                  aria-hidden="true"
                />
              </button>
            ) : isCurrentSessionBusy ? (
              <button
                key="composer-stop"
                type="button"
                data-testid="composer-stop-btn"
                onClick={onStop}
                aria-label="إيقاف التوليد"
                title="إيقاف التوليد"
                className={`post-btn-pop post-press inline-flex items-center justify-center text-white dark:text-[#18181B] bg-[#18181B] dark:bg-white hover:bg-[#991B1B] dark:hover:bg-[#FCA5A5] dark:hover:text-[#18181B] border-0 rounded-none shrink-0 transition-colors ${
                  centeredEntryMode
                    ? 'w-14 h-14 sm:w-16 sm:h-16'
                    : 'w-12 h-12 sm:w-14 sm:h-14'
                }`}
              >
                <Square
                  className={
                    centeredEntryMode
                      ? 'w-5 h-5 fill-current'
                      : 'w-4 h-4 fill-current'
                  }
                />
              </button>
            ) : (
              <button
                key={isBlockedByOtherSession ? 'composer-locked' : 'composer-submit'}
                type="button"
                data-testid="composer-submit-btn"
                onClick={onSubmit}
                disabled={!canSubmit}
                aria-label={
                  isAuditMode
                    ? 'تحليل النص ومطابقته مع الدستور'
                    : submitLabel || 'إرسال الطلب'
                }
                title={
                  isBlockedByOtherSession && activeJob
                    ? `لا يمكن دفع جلسة جديدة أثناء معالجة «${activeJob.sessionTitle}»`
                    : isAuditMode
                      ? 'تحليل النص ومطابقته مع الدستور'
                      : submitLabel || 'إرسال الطلب'
                }
                className={`post-btn-pop post-press inline-flex items-center justify-center text-white ${
                  isAuditMode
                    ? 'bg-[#18181B] dark:bg-white dark:text-[#18181B] hover:bg-[#3F3F46] dark:hover:bg-[#E4E4E7]'
                    : 'bg-[#F40009] hover:bg-[#D60008]'
                } border-0 disabled:bg-[#DCDCD9] dark:disabled:bg-[#313138] disabled:text-[#71717A] dark:disabled:text-[#A1A1AA] disabled:cursor-not-allowed rounded-none shrink-0 ${
                  centeredEntryMode
                    ? 'w-14 h-14 sm:w-16 sm:h-16'
                    : 'w-12 h-12 sm:w-14 sm:h-14'
                }`}
              >
                {isBlockedByOtherSession ? (
                  <Lock
                    className={centeredEntryMode ? 'w-6 h-6' : 'w-5 h-5'}
                    aria-hidden="true"
                  />
                ) : isAuditMode ? (
                  <ShieldCheck
                    className={
                      centeredEntryMode
                        ? 'w-7 h-7 sm:w-8 sm:h-8'
                        : 'w-6 h-6 sm:w-7 sm:h-7'
                    }
                    strokeWidth={1.75}
                    aria-hidden="true"
                  />
                ) : (
                  <Feather
                    className={
                      centeredEntryMode
                        ? 'w-7 h-7 sm:w-8 sm:h-8'
                        : 'w-6 h-6 sm:w-7 sm:h-7'
                    }
                    strokeWidth={1.75}
                    aria-hidden="true"
                  />
                )}
              </button>
            )}
          </div>

          {!minimalEntryMode && (
            <>
              <ComposerAttachmentChips
                visibleChips={attach.visibleChips}
                uploadingFiles={attach.uploadingFiles}
                attachmentError={attach.attachmentError}
                composerLocked={composerLocked}
                extractUrlFromDoc={extractUrlFromAttachmentDoc}
                onOpenLinkForEdit={attach.openLinkForEdit}
                onRemoveAttachment={onRemoveAttachment}
                onRedactAttachment={onRedactAttachment}
                onClearError={() => attach.setAttachmentError(null)}
              />

              {attach.linkInputOpen && (
                <ComposerLinkBar
                  urlAttachments={attach.urlAttachments}
                  totalAttachmentsCount={attachments.length}
                  maxAttachments={MAX_COMPOSER_ATTACHMENTS}
                  editingLinkId={attach.editingLinkId}
                  linkDraft={attach.linkDraft}
                  composerLocked={composerLocked}
                  linkInputRef={attach.linkInputRef}
                  extractUrlFromDoc={extractUrlFromAttachmentDoc}
                  onOpenLinkForEdit={attach.openLinkForEdit}
                  onLinkDraftChange={attach.setLinkDraft}
                  onConfirmLink={attach.handleAddLinkAttachment}
                  onStartNewLink={attach.startNewLink}
                  onDeleteEditingLink={attach.deleteEditingLink}
                  onEscapeEditing={attach.escapeEditingLink}
                  onCloseBar={attach.closeLinkBar}
                />
              )}

              {!isAuditMode && (
                <>
                  <ComposerSecondaryBars
                    showCustomAngleBar={
                      angle === 'custom' && !secondaryConfig.disabled
                    }
                    customAngle={customAngle}
                    composerLocked={composerLocked}
                    canSubmit={canSubmit}
                    customAngleInputRef={customAngleInputRef}
                    textareaRef={textareaRef}
                    onCustomAngleChange={onCustomAngleChange}
                    onAngleChange={onAngleChange}
                    onSubmit={onSubmit}
                    detectedDossiers={detectedDossiers}
                  />

                  <ComposerBlueprintPanel
                    prompt={input}
                    angle={angle}
                    mode={mode}
                    attachments={attachments}
                    sessionSources={latestSessionSources}
                    rules={rules}
                  />
                </>
              )}

              {activeModeOption.suggestAttachments &&
                attachments.length === 0 &&
                !composerLocked && (
                  <div
                    data-testid="document-attachment-hint"
                    className="px-3 py-1.5 bg-[#F6F6F5] dark:bg-[#1B1B20] border-t border-[#E4E4E2] dark:border-[#2C2C33] flex flex-wrap items-center justify-between gap-2 text-[11.5px] text-[#52525B] dark:text-[#A1A1AA]"
                  >
                    <span className="inline-flex items-center gap-1.5 min-w-0">
                      <Paperclip
                        className="w-3.5 h-3.5 text-[#F40009] shrink-0"
                        strokeWidth={2}
                        aria-hidden="true"
                      />
                      <span>
                        لأدق تفكيك للمرسوم أو التقرير، يُستحسن إرفاق ملف PDF أو DOCX أو لصق نص الوثيقة.
                      </span>
                    </span>
                    <button
                      type="button"
                      data-testid="document-attachment-hint-btn"
                      onClick={() => attach.fileInputRef.current?.click()}
                      className="post-press text-[11.5px] font-bold text-[#18181B] dark:text-white underline underline-offset-4 hover:text-[#F40009] border-0 bg-transparent rounded-none shrink-0"
                    >
                      إرفاق وثيقة
                    </button>
                  </div>
                )}

              <ComposerToolbar
                centeredEntryMode={centeredEntryMode}
                composerIntent={composerIntent}
                onChangeComposerIntent={setComposerIntent}
                activeComplianceProfileId={activeComplianceProfileId}
                activeComplianceProfile={activeComplianceProfile}
                complianceProfiles={allComplianceProfiles}
                onSelectComplianceProfile={setActiveComplianceProfileId}
                onSaveCustomComplianceProfile={handleSaveCustomComplianceProfile}
                onDeleteCustomComplianceProfile={handleDeleteCustomComplianceProfile}
                mode={mode}
                activeModeOption={activeModeOption}
                angle={angle}
                secondaryConfig={secondaryConfig}
                providers={providers}
                selectedProvider={selectedProvider}
                composerLocked={composerLocked}
                enableWebSearch={enableWebSearch}
                includeImages={includeImages}
                uploadingFiles={attach.uploadingFiles}
                attachmentsCount={attachments.length}
                maxAttachments={MAX_COMPOSER_ATTACHMENTS}
                attachMenuOpen={attach.attachMenuOpen}
                attachMenuPos={attach.attachMenuPos}
                linkInputOpen={attach.linkInputOpen}
                attachBtnRef={attach.attachBtnRef}
                attachMenuRef={attach.attachMenuRef}
                customAngleInputRef={customAngleInputRef}
                onModeChange={onModeChange}
                onAngleChange={onAngleChange}
                onProviderChange={onProviderChange}
                onToggleWebSearch={onToggleWebSearch}
                onToggleIncludeImages={onToggleIncludeImages}
                onToggleAttachMenu={() =>
                  attach.setAttachMenuOpen((prev) => !prev)
                }
                onSelectLocalFile={() => {
                  attach.setAttachMenuOpen(false);
                  attach.fileInputRef.current?.click();
                }}
                onToggleLinkInput={() => {
                  attach.setAttachMenuOpen(false);
                  attach.setLinkInputOpen((prev) => !prev);
                }}
              />
            </>
          )}
        </div>
      </div>
    </div>
  );
}
