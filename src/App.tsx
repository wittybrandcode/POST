import React from 'react';
import { Feather, House, Moon, Settings, Sparkles, Sun } from 'lucide-react';
import { ArticleAudioPlayerBar } from './features/audio';
import {
  RulesProvider,
  useRules,
} from './features/constitution';
import {
  ChatComposer,
  ComposerResizer,
  ResearchOverlay,
  SessionsProvider,
  revealWorkspace,
  useSessions,
} from './features/editor';
import {
  AppUpdaterProvider,
  BackdropAttribution,
  BackdropControlsBar,
  StudioBackdrop,
  UpdateNotificationBar,
  UpdatePromptDialog,
  WorkspaceBanners,
  WorkspaceUIProvider,
  useStudioBackdrop,
  useWorkspaceUI,
} from './features/workspace';

const LazyEditorialSidebar = React.lazy(() =>
  import('./components/EditorialSidebar').then((m) => ({
    default: m.EditorialSidebar,
  })),
);
const LazyWorkspaceHeader = React.lazy(() =>
  import('./components/WorkspaceHeader').then((m) => ({
    default: m.WorkspaceHeader,
  })),
);
const LazyChatThread = React.lazy(() =>
  import('./components/ChatThread').then((m) => ({
    default: m.ChatThread,
  })),
);

const LazyRuleDocumentModal = React.lazy(() =>
  import('./components/RuleDocumentModal').then((m) => ({
    default: m.RuleDocumentModal,
  })),
);
const LazyRulesDrawer = React.lazy(() =>
  import('./components/RulesDrawer').then((m) => ({
    default: m.RulesDrawer,
  })),
);
const LazyConstitutionReaderModal = React.lazy(() =>
  import('./components/constitution-reader/ConstitutionReaderModal').then((m) => ({
    default: m.ConstitutionReaderModal,
  })),
);
const LazyEngineControlModal = React.lazy(() =>
  import('./components/EngineControlModal').then((m) => ({
    default: m.EngineControlModal,
  })),
);
const LazyRevisionDiffModal = React.lazy(() =>
  import('./components/RevisionDiffModal').then((m) => ({
    default: m.RevisionDiffModal,
  })),
);
const LazyOnboardingModal = React.lazy(() =>
  import('./components/OnboardingModal').then((m) => ({
    default: m.OnboardingModal,
  })),
);
const LazyAboutProjectModal = React.lazy(() =>
  import('./components/AboutProjectModal').then((m) => ({
    default: m.AboutProjectModal,
  })),
);

function useEverOpened(open: boolean): boolean {
  const [everOpened, setEverOpened] = React.useState(open);
  React.useEffect(() => {
    if (open) setEverOpened(true);
  }, [open]);
  return everOpened;
}

function WorkspaceShell() {
  const ui = useWorkspaceUI();
  const rulesCtx = useRules();
  const sessionsCtx = useSessions();

  const docModalRule = React.useMemo(() => {
    if (!ui.docModalState?.ruleId) return null;
    return (
      rulesCtx.effectiveRules.find((r) => r.id === ui.docModalState?.ruleId) ??
      null
    );
  }, [rulesCtx.effectiveRules, ui.docModalState]);

  const revisionDiffTargetMsg = React.useMemo(() => {
    if (!ui.revisionDiffMessageId || !sessionsCtx.activeSession) return null;
    return (
      sessionsCtx.activeSession.messages.find(
        (m) => m.id === ui.revisionDiffMessageId,
      ) ?? null
    );
  }, [sessionsCtx.activeSession, ui.revisionDiffMessageId]);

  const isEntryChromeHidden = sessionsCtx.isEntryChromeHidden;
  const isDarkTheme = ui.uiTheme === 'dark';
  const backdrop = useStudioBackdrop(isEntryChromeHidden);

  const [onboardingOpen, setOnboardingOpen] = React.useState(false);
  const docModalEverOpened = useEverOpened(Boolean(ui.docModalState));
  const rulesDrawerEverOpened = useEverOpened(ui.rulesDrawerOpen);
  const constitutionReaderEverOpened = useEverOpened(
    ui.constitutionReaderState.open,
  );
  const engineControlEverOpened = useEverOpened(ui.engineControlOpen);
  const revisionDiffEverOpened = useEverOpened(Boolean(revisionDiffTargetMsg));
  const onboardingEverOpened = useEverOpened(onboardingOpen);
  const aboutModalEverOpened = useEverOpened(ui.aboutModalOpen);

  return (
    <div className="h-screen w-full flex bg-[#F6F6F5] dark:bg-[#18181B] text-[#18181B] dark:text-[#FFFFFF] overflow-hidden">
      {!isEntryChromeHidden && (
        <React.Suspense fallback={null}>
          <LazyEditorialSidebar />
        </React.Suspense>
      )}

      <div className="flex-1 flex flex-col min-w-0 h-full">
        {!isEntryChromeHidden && (
          <React.Suspense fallback={<div className="h-11 sm:h-9 bg-[#FFFFFF] dark:bg-[#202024] shrink-0" />}>
            <LazyWorkspaceHeader />
          </React.Suspense>
        )}

        <UpdateNotificationBar />

        <WorkspaceBanners
          isBlockedByOtherSession={
            sessionsCtx.stream.sessionLock.isBlockedByOtherSession
          }
          activeJob={sessionsCtx.stream.activeJob}
          elapsedSeconds={sessionsCtx.stream.elapsedSeconds}
          onJumpToActiveSession={(sessionId) =>
            sessionsCtx.handleSelectSession(sessionId)
          }
          onStopActiveJob={sessionsCtx.stream.stopActiveJob}
          completionAlerts={sessionsCtx.stream.completionAlerts}
          activeSessionId={sessionsCtx.activeSessionId}
          onOpenCompletionAlert={(alert) => {
            if (sessionsCtx.activeSessionId !== alert.sessionId) {
              sessionsCtx.handleSelectSession(alert.sessionId);
            } else {
              sessionsCtx.stream.setUnreadCompletedSessionIds((prev) =>
                prev.filter((id) => id !== alert.sessionId),
              );
            }
            sessionsCtx.stream.setCompletionAlerts((prev) =>
              prev.filter((item) => item.id !== alert.id),
            );
          }}
          onDismissCompletionAlert={(alertId) =>
            sessionsCtx.stream.setCompletionAlerts((prev) =>
              prev.filter((item) => item.id !== alertId),
            )
          }
          storageQuotaWarning={ui.storageQuotaWarning}
          onDismissStorageWarning={() => ui.setStorageQuotaWarning(null)}
          accessGatePromptOpen={sessionsCtx.accessGatePromptOpen}
          accessKeyActive={sessionsCtx.accessKeyActive}
          accessKeyDraft={sessionsCtx.accessKeyDraft}
          onAccessKeyDraftChange={sessionsCtx.setAccessKeyDraft}
          onAccessKeyActivated={() => {
            sessionsCtx.setAccessKeyActive(true);
            sessionsCtx.setAccessGatePromptOpen(false);
            sessionsCtx.setAccessKeyDraft('');
          }}
          onCloseAccessGate={() => sessionsCtx.setAccessGatePromptOpen(false)}
          articleSearchOpen={ui.articleSearchOpen}
          hasSessionMessages={sessionsCtx.hasSessionMessages}
          articleSearchInputRef={ui.articleSearchInputRef}
          articleSearchQuery={ui.articleSearchQuery}
          activeMatchIndex={ui.activeMatchIndex}
          totalArticleMatches={ui.totalArticleMatches}
          onArticleSearchQueryChange={(query) => {
            ui.setArticleSearchQuery(query);
            ui.setActiveMatchIndex(0);
          }}
          onStepMatch={ui.handleStepMatch}
          onCloseArticleSearch={ui.resetArticleSearch}
        />

        {!isEntryChromeHidden && (
          <ArticleAudioPlayerBar controller={sessionsCtx.articleSpeech} />
        )}

        <main
          className={
            isEntryChromeHidden
              ? 'relative overflow-hidden flex-1 flex flex-col min-h-0 justify-center items-center studio-stage-grid py-10'
              : 'flex-1 flex flex-col min-h-0'
          }
        >
          {isEntryChromeHidden && (
            <>
              <StudioBackdrop
                backdrop={backdrop.activeBackdrop}
                isDark={isDarkTheme}
                overlayDim={backdrop.prefs.overlayDim}
                blurPx={backdrop.prefs.blurPx}
              />
              <BackdropAttribution backdrop={backdrop.activeBackdrop} />
            </>
          )}

          {isEntryChromeHidden ? (
            <h1 className="sr-only">POST</h1>
          ) : (
            <React.Suspense
              fallback={
                <div className="flex-1 flex items-center justify-center text-xs text-[#71717A] dark:text-[#A1A1AA]">
                  جارٍ تهيئة مساحة التحرير…
                </div>
              }
            >
              <LazyChatThread
                messages={sessionsCtx.activeSession?.messages ?? []}
                rules={rulesCtx.effectiveRules}
                sessionId={sessionsCtx.activeSession?.id}
                gate0Overrides={sessionsCtx.gate0Overrides}
                onSignGate0Override={sessionsCtx.handleSignGate0Override}
                onClearGate0Override={sessionsCtx.handleClearGate0Override}
                onLogCalibration={sessionsCtx.recordCalibrationEvent}
                isStreaming={sessionsCtx.stream.isCurrentSessionStreaming}
                rulesLoading={rulesCtx.rulesLoading}
                activeRulesCount={rulesCtx.activeRulesCount}
                totalRulesCount={rulesCtx.effectiveRules.length}
                hiddenAuditByMsg={sessionsCtx.hiddenAuditByMsg}
                defaultViewFormat={sessionsCtx.defaultViewFormat}
                latestCompletedModelId={
                  sessionsCtx.latestCompletedModelMsg?.id ?? null
                }
                searchQuery={ui.articleSearchOpen ? ui.articleSearchQuery : ''}
                activeMatchIndex={ui.activeMatchIndex}
                onMatchCountChange={ui.handleMatchCountChange}
                onSelectArticleViewMode={sessionsCtx.handleSelectArticleViewMode}
                onOpenDocLink={sessionsCtx.handleOpenDocLink}
                onDeepAuditWithAi={sessionsCtx.runAiDeepAuditFromReport}
                complianceProfiles={sessionsCtx.allComplianceProfiles}
                customComplianceProfiles={sessionsCtx.customComplianceProfiles}
                onSaveCustomComplianceProfile={sessionsCtx.handleSaveCustomComplianceProfile}
                onDeleteCustomComplianceProfile={sessionsCtx.handleDeleteCustomComplianceProfile}
                onUpdateMessageText={sessionsCtx.partial.handleUpdateMessageText}
                onOpenRevisionDiff={(msgId) => ui.setRevisionDiffMessageId(msgId)}
                sessionAttachments={sessionsCtx.sessionAttachments}
                onConvertArticleMode={sessionsCtx.stream.handleConvertArticleMode}
                onSurgicalAction={sessionsCtx.stream.handleSurgicalAction}
                onPartialRewrite={(messageId, segment, action, guidanceContext) =>
                  void sessionsCtx.partial.handlePartialRewrite(
                    messageId,
                    segment,
                    action,
                    guidanceContext,
                  )
                }
                onBatchRepair={(messageId, scope) =>
                  void sessionsCtx.partial.handleBatchRepair(messageId, scope)
                }
                rewritingTarget={sessionsCtx.partial.rewritingTarget}
                canUndoPartialEdit={sessionsCtx.partial.canUndoPartialEdit}
                onUndoPartialEdit={sessionsCtx.partial.handleUndoPartialEdit}
                partialEditError={sessionsCtx.partial.partialEditError}
                onDismissPartialEditError={() =>
                  sessionsCtx.partial.setPartialEditError(null)
                }
                onRegenerate={() => void sessionsCtx.stream.handleRegenerate()}
                activeJob={sessionsCtx.stream.activeJob}
                isCurrentSessionBusy={
                  sessionsCtx.stream.sessionLock.isCurrentSessionBusy
                }
                hasGlobalActiveJob={
                  sessionsCtx.stream.sessionLock.hasGlobalActiveJob
                }
                elapsedSeconds={sessionsCtx.stream.elapsedSeconds}
                onStopActiveJob={sessionsCtx.stream.stopActiveJob}
                isEntryIdle={isEntryChromeHidden}
                audioActiveMessageId={
                  sessionsCtx.articleSpeech.activeTrack?.id ?? null
                }
                isAudioPlaying={sessionsCtx.articleSpeech.status === 'playing'}
                onToggleAudioMessage={sessionsCtx.articleSpeech.playArticle}
              />
            </React.Suspense>
          )}

          {!isEntryChromeHidden && (
            <ComposerResizer
              isResizing={ui.isResizingComposer}
              isCollapsed={ui.composerCollapsed}
              onStartResize={() => ui.setIsResizingComposer(true)}
              onToggleCollapse={() => ui.setComposerCollapsed((prev) => !prev)}
            />
          )}

          {isEntryChromeHidden ? (
            <div className="relative z-10 w-full flex flex-col items-center">
              <ChatComposer />
              <div
                dir="rtl"
                data-testid="entry-utility-bar"
                className="w-full max-w-4xl mx-auto px-4 sm:px-6 mt-2 flex items-center justify-start"
              >
                <nav
                  aria-label="أدوات الوصول السريع"
                  className="inline-flex items-center gap-0.5 flex-nowrap"
                >
                  {/* 1. Navigation */}
                  <button
                    type="button"
                    data-testid="entry-open-workspace-btn"
                    onClick={() =>
                      sessionsCtx.setEntryFlow((prev) => revealWorkspace(prev))
                    }
                    aria-label="العودة إلى الرئيسية"
                    title="العودة إلى الرئيسية"
                    className="post-btn-pop post-press inline-flex items-center justify-center w-9 h-9 text-[#18181B]/90 dark:text-white/90 hover:text-[#18181B] dark:hover:text-white bg-transparent border border-transparent hover:bg-[#FFFFFF]/88 hover:border-[#D4D4D2] dark:hover:bg-[#313138]/88 dark:hover:border-[#3F3F46] rounded-none transition-colors shrink-0 drop-shadow-[0_1px_2px_rgba(255,255,255,0.6)] dark:drop-shadow-[0_1px_3px_rgba(0,0,0,0.72)]"
                  >
                    <House
                      className="w-[17px] h-[17px]"
                      strokeWidth={1.9}
                      aria-hidden="true"
                    />
                  </button>

                  <span
                    aria-hidden="true"
                    className="w-px h-4 mx-1.5 bg-[#18181B]/20 dark:bg-white/22 shrink-0"
                  />

                  {/* 2. Appearance */}
                  <button
                    type="button"
                    data-testid="entry-toggle-theme-btn"
                    onClick={ui.toggleTheme}
                    aria-label={
                      ui.uiTheme === 'dark'
                        ? 'التبديل إلى النمط الورقي النهاري'
                        : 'التبديل إلى النمط الاستوديو الداكن'
                    }
                    aria-pressed={ui.uiTheme === 'dark'}
                    title={
                      ui.uiTheme === 'dark'
                        ? 'التبديل إلى الوضع النهاري الأبيض'
                        : 'التبديل إلى الوضع الداكن'
                    }
                    style={{ animationDelay: '35ms' }}
                    className="post-btn-pop post-press inline-flex items-center justify-center w-9 h-9 text-[#18181B]/90 dark:text-white/90 hover:text-[#18181B] dark:hover:text-white bg-transparent border border-transparent hover:bg-[#FFFFFF]/88 hover:border-[#D4D4D2] dark:hover:bg-[#313138]/88 dark:hover:border-[#3F3F46] rounded-none transition-colors shrink-0 drop-shadow-[0_1px_2px_rgba(255,255,255,0.6)] dark:drop-shadow-[0_1px_3px_rgba(0,0,0,0.72)]"
                  >
                    {ui.uiTheme === 'dark' ? (
                      <Sun
                        key="sun"
                        className="post-theme-icon w-[17px] h-[17px]"
                        strokeWidth={1.9}
                        aria-hidden="true"
                      />
                    ) : (
                      <Moon
                        key="moon"
                        className="post-theme-icon w-[17px] h-[17px]"
                        strokeWidth={1.9}
                        aria-hidden="true"
                      />
                    )}
                  </button>

                  <BackdropControlsBar
                    prefs={backdrop.prefs}
                    activeBackdrop={backdrop.activeBackdrop}
                    remoteBackdrops={backdrop.remoteBackdrops}
                    remoteLoading={backdrop.remoteLoading}
                    onRefreshRemote={backdrop.refreshRemoteBackdrops}
                    isDark={isDarkTheme}
                    onSelectBackdrop={backdrop.selectBackdrop}
                    onStepBackdrop={backdrop.stepBackdrop}
                    onSetPool={backdrop.setPool}
                    onSetRotationMode={backdrop.setRotationMode}
                    onSetIntervalSec={backdrop.setIntervalSec}
                    onTogglePaused={backdrop.togglePaused}
                    onSetOverlayDim={backdrop.setOverlayDim}
                    onSetBlurPx={backdrop.setBlurPx}
                  />

                  <span
                    aria-hidden="true"
                    className="w-px h-4 mx-1.5 bg-[#18181B]/20 dark:bg-white/22 shrink-0"
                  />

                  {/* 3. System & Engine */}
                  <button
                    type="button"
                    data-testid="entry-engine-settings-btn"
                    onClick={ui.openEngineControl}
                    aria-label="إعدادات مزوّد الذكاء الاصطناعي ومفتاح API"
                    title="إعدادات الذكاء"
                    style={{ animationDelay: '70ms' }}
                    className="post-btn-pop post-press inline-flex items-center justify-center w-9 h-9 text-[#18181B]/90 dark:text-white/90 hover:text-[#18181B] dark:hover:text-white bg-transparent border border-transparent hover:bg-[#FFFFFF]/88 hover:border-[#D4D4D2] dark:hover:bg-[#313138]/88 dark:hover:border-[#3F3F46] rounded-none transition-colors shrink-0 drop-shadow-[0_1px_2px_rgba(255,255,255,0.6)] dark:drop-shadow-[0_1px_3px_rgba(0,0,0,0.72)]"
                  >
                    <Settings
                      className="w-[17px] h-[17px]"
                      strokeWidth={1.9}
                      aria-hidden="true"
                    />
                  </button>

                  {!sessionsCtx.providers.some((p) => p.configured) && (
                    <button
                      type="button"
                      data-testid="entry-onboarding-btn"
                      onClick={() => setOnboardingOpen(true)}
                      aria-label="الإعداد السريع لمفتاح الذكاء الاصطناعي"
                      title="إعداد سريع (خطوتان)"
                      className="post-btn-pop post-press inline-flex items-center gap-1.5 h-9 px-2.5 text-[11px] font-bold text-[#18181B]/90 dark:text-white/90 hover:text-[#18181B] dark:hover:text-white bg-transparent border border-transparent hover:bg-[#FFFFFF]/88 hover:border-[#D4D4D2] dark:hover:bg-[#313138]/88 dark:hover:border-[#3F3F46] rounded-none transition-colors shrink-0 whitespace-nowrap drop-shadow-[0_1px_2px_rgba(255,255,255,0.6)] dark:drop-shadow-[0_1px_3px_rgba(0,0,0,0.72)]"
                    >
                      <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>إعداد سريع</span>
                    </button>
                  )}

                  <span
                    aria-hidden="true"
                    className="w-px h-4 mx-1.5 bg-[#18181B]/20 dark:bg-white/22 shrink-0"
                  />

                  {/* 4. About */}
                  <button
                    type="button"
                    data-testid="entry-about-project-btn"
                    onClick={ui.openAboutModal}
                    aria-label="عن المشروع وفكرة منصة POST"
                    title="عن المشروع وفكرة منصة POST"
                    style={{ animationDelay: '95ms' }}
                    className="post-btn-pop post-press inline-flex items-center justify-center w-9 h-9 bg-transparent border border-transparent hover:bg-[#FFFFFF]/88 hover:border-[#D4D4D2] dark:hover:bg-[#313138]/88 dark:hover:border-[#3F3F46] text-[#18181B]/90 dark:text-white/90 hover:text-[#18181B] dark:hover:text-white rounded-none transition-colors shrink-0 drop-shadow-[0_1px_2px_rgba(255,255,255,0.6)] dark:drop-shadow-[0_1px_3px_rgba(0,0,0,0.72)]"
                  >
                    <Feather
                      className="w-[17px] h-[17px]"
                      strokeWidth={1.9}
                      aria-hidden="true"
                    />
                  </button>
                </nav>
              </div>
            </div>
          ) : (
            <ChatComposer />
          )}
        </main>
      </div>

      <React.Suspense fallback={null}>
        {docModalEverOpened && (
          <LazyRuleDocumentModal
            rule={docModalRule}
            requestedRef={ui.docModalState?.requestedRef ?? null}
            onClose={() => ui.setDocModalState(null)}
            onOpenDocLink={sessionsCtx.handleOpenDocLink}
            onEditInDrawer={ui.handleEditDocInDrawer}
          />
        )}

        {rulesDrawerEverOpened && <LazyRulesDrawer />}

        {constitutionReaderEverOpened && (
          <LazyConstitutionReaderModal
            open={ui.constitutionReaderState.open}
            initialRuleId={ui.constitutionReaderState.ruleId}
            onClose={ui.closeConstitutionReader}
          />
        )}

        {engineControlEverOpened && (
          <LazyEngineControlModal
            open={ui.engineControlOpen}
            initialPanel={ui.engineControlInitialPanel}
            providers={sessionsCtx.providers}
            compatiblePresets={sessionsCtx.compatiblePresets}
            hasCustomOpenAiBaseUrl={sessionsCtx.hasCustomOpenAiBaseUrl}
            preferences={sessionsCtx.enginePrefs}
            onClose={ui.closeEngineControl}
            onSavePreferences={sessionsCtx.handleSaveEnginePreferences}
            onRefreshProviders={sessionsCtx.refreshProviders}
          />
        )}

        {revisionDiffEverOpened && (
          <LazyRevisionDiffModal
            open={Boolean(revisionDiffTargetMsg)}
            messageId={revisionDiffTargetMsg?.id ?? null}
            currentText={revisionDiffTargetMsg?.text ?? ''}
            revisions={revisionDiffTargetMsg?.revisions ?? []}
            canRestore={!sessionsCtx.stream.sessionLock.isCurrentSessionBusy}
            onRestoreRevision={sessionsCtx.partial.handleRestoreRevision}
            onClose={() => ui.setRevisionDiffMessageId(null)}
          />
        )}

        {onboardingEverOpened && (
          <LazyOnboardingModal
            open={onboardingOpen}
            onClose={() => setOnboardingOpen(false)}
            onCompleted={() => sessionsCtx.refreshProviders()}
          />
        )}

        {aboutModalEverOpened && (
          <LazyAboutProjectModal
            open={ui.aboutModalOpen}
            onClose={ui.closeAboutModal}
          />
        )}
      </React.Suspense>

      <ResearchOverlay
        open={sessionsCtx.entryFlow.researchOverlayVisible}
        elapsedSeconds={sessionsCtx.stream.elapsedSeconds}
        sessionTitle={sessionsCtx.stream.activeJob?.sessionTitle}
        onDismiss={sessionsCtx.dismissOverlay}
      />

      <UpdatePromptDialog />
    </div>
  );
}

function AppWithUpdater() {
  const sessionsCtx = useSessions();
  const handleBeforeRestart = React.useCallback(async () => {
    await sessionsCtx.workspaceStorage.flushPendingSave();
  }, [sessionsCtx.workspaceStorage]);

  return (
    <AppUpdaterProvider onBeforeRestart={handleBeforeRestart}>
      <WorkspaceShell />
    </AppUpdaterProvider>
  );
}

export default function App() {
  return (
    <WorkspaceUIProvider>
      <RulesProvider>
        <SessionsProvider>
          <AppWithUpdater />
        </SessionsProvider>
      </RulesProvider>
    </WorkspaceUIProvider>
  );
}
