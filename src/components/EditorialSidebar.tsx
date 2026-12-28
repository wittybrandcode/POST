import React from 'react';
import {
  Activity,
  ChevronLeft,
  ChevronRight,
  Layers,
  MessageSquarePlus,
  Paperclip,
  X,
} from 'lucide-react';
import { PostLogo } from './PostLogo';
import { RollingNumber } from './ui/RollingNumber';
import type { GovernanceLayerId } from '../types/editorial';
import { LAYER_METADATA } from '../utils/editorialRules';
import {
  clampSidebarWidth,
  shouldCollapseSidebarOnDrag,
} from '../utils/workspaceLayout';
import {
  loadSidebarCollapsed,
  loadSidebarTab,
  loadSidebarWidth,
  saveSidebarCollapsed,
  saveSidebarTab,
  saveSidebarWidth,
  type SidebarTabPreference,
} from '../utils/preferencesStorage';
import { SidebarSessionsTab } from './editorial-sidebar/SidebarSessionsTab';
import { SidebarConstitutionTab } from './editorial-sidebar/SidebarConstitutionTab';
import { SidebarAttachmentsTab } from './editorial-sidebar/SidebarAttachmentsTab';
import { SidebarConsoleTab } from './editorial-sidebar/SidebarConsoleTab';
import { SidebarFooterDock } from './editorial-sidebar/SidebarFooterDock';
import { useRules } from '../context/RulesContext';
import { useSessions } from '../context/SessionsContext';
import { useWorkspaceUI } from '../context/WorkspaceUIContext';

type SidebarTabId = SidebarTabPreference;

interface SidebarTabItem {
  id: SidebarTabId;
  label: string;
  badge: number;
  Icon: React.ComponentType<{ className?: string }>;
}

function SidebarTabBar({
  tabs,
  activeTab,
  onSelectTab,
}: {
  tabs: SidebarTabItem[];
  activeTab: SidebarTabId;
  onSelectTab: (tab: SidebarTabId) => void;
}) {
  const listRef = React.useRef<HTMLDivElement | null>(null);
  const btnRefs = React.useRef<Partial<Record<SidebarTabId, HTMLButtonElement | null>>>({});
  const [rail, setRail] = React.useState<{ left: number; width: number; ready: boolean }>({
    left: 0,
    width: 0,
    ready: false,
  });

  const syncRail = React.useCallback(() => {
    const activeEl = btnRefs.current[activeTab];
    const container = listRef.current;
    if (!activeEl || !container) return;
    setRail({
      left: activeEl.offsetLeft,
      width: activeEl.offsetWidth,
      ready: activeEl.offsetWidth > 0,
    });
  }, [activeTab]);

  React.useLayoutEffect(() => {
    syncRail();
  }, [syncRail, tabs.length]);

  React.useEffect(() => {
    const container = listRef.current;
    if (!container || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(() => syncRail());
    ro.observe(container);
    return () => ro.disconnect();
  }, [syncRail]);

  return (
    <div
      ref={listRef}
      role="tablist"
      aria-label="تبويبات الشريط الجانبي"
      data-testid="sidebar-tabs"
      className="post-surface-theme relative grid grid-cols-4 gap-1 p-1.5 bg-[#E4E4E2] dark:bg-[#1B1B1E] border-b border-[#D4D4D2] dark:border-[#2C2C33] shrink-0"
    >
      {tabs.map(({ id, label, badge, Icon }) => {
        const isActive = activeTab === id;
        return (
          <button
            key={id}
            ref={(el) => {
              btnRefs.current[id] = el;
            }}
            type="button"
            role="tab"
            aria-selected={isActive}
            data-testid={`sidebar-tab-${id}`}
            onClick={() => onSelectTab(id)}
            className={`post-press relative min-h-[54px] py-2 px-1 flex flex-col items-center justify-center gap-1 rounded-none border-0 cursor-pointer transition-colors ${
              isActive
                ? 'bg-[#FFFFFF] dark:bg-[#2E2E35] text-[#18181B] dark:text-white font-extrabold'
                : 'bg-transparent hover:bg-[#D8D8D5] dark:hover:bg-[#27272C] text-[#3F3F46] dark:text-[#D4D4D8] hover:text-[#18181B] dark:hover:text-white font-semibold'
            }`}
          >
            <div className="relative inline-flex items-center justify-center w-6 h-5">
              <Icon
                className={`w-4 h-4 shrink-0 transition-colors ${
                  isActive
                    ? 'text-[#18181B] dark:text-white'
                    : 'text-[#52525B] dark:text-[#D4D4D8]'
                }`}
              />
              {badge > 0 && (
                <span
                  dir="ltr"
                  className={`absolute -top-1.5 -end-2.5 min-w-[17px] h-[15px] px-1 inline-flex items-center justify-center text-[9.5px] leading-none font-mono font-bold tabular-nums rounded-none transition-colors ${
                    isActive
                      ? 'bg-[#18181B] dark:bg-white text-white dark:text-[#18181B]'
                      : 'bg-[#D4D4D2] dark:bg-[#3A3A44] text-[#18181B] dark:text-white'
                  }`}
                >
                  <RollingNumber value={badge} durationMs={380} />
                </span>
              )}
            </div>
            <span className="text-[11.5px] leading-none whitespace-nowrap">
              {label}
            </span>
          </button>
        );
      })}
      <span
        aria-hidden="true"
        data-testid="sidebar-active-rail"
        className="post-sliding-rail pointer-events-none absolute bottom-1.5 left-0 h-[2.5px] bg-[#F40009]"
        style={{
          width: rail.width,
          transform: `translate3d(${rail.left}px, 0, 0)`,
          opacity: rail.ready ? 1 : 0,
        }}
      />
    </div>
  );
}

export function EditorialSidebar() {
  const ui = useWorkspaceUI();
  const rulesCtx = useRules();
  const sessionsCtx = useSessions();

  const sessions = sessionsCtx.sessions;
  const activeSessionId = sessionsCtx.activeSessionId;
  const rules = rulesCtx.effectiveRules;
  const activeRulesCount = rulesCtx.activeRulesCount;
  const totalRulesCount = rulesCtx.effectiveRules.length;
  const activeEngineSummary = sessionsCtx.activeEngineSummary;
  const composerAttachments = sessionsCtx.attachments;
  const sessionAttachments = sessionsCtx.sessionAttachments;
  const calibrationEvents = sessionsCtx.calibrationEvents;
  const onExportCalibrationReport =
    sessionsCtx.exports.handleExportCalibrationReport;
  const onClearCalibrationLog = sessionsCtx.exports.handleClearCalibrationLog;
  const onApproveCalibrationSuggestion =
    sessionsCtx.exports.handleApproveCalibrationSuggestion;
  const storageEngineLabel = sessionsCtx.storageEngineLabel;
  const onExportWorkspaceBackup =
    sessionsCtx.exports.handleExportWorkspaceBackup;
  const onImportWorkspaceBackup =
    sessionsCtx.exports.handleImportWorkspaceBackup;
  const onRemoveComposerAttachment = sessionsCtx.handleRemoveAttachment;
  const onToggleLayer = rulesCtx.handleToggleLayer;
  const onToggleRule = rulesCtx.handleToggleRule;
  const onViewRule = (rule: (typeof rules)[number]) =>
    ui.setDocModalState({ ruleId: rule.id, requestedRef: rule.relativePath });
  const onEditRule = ui.handleEditDocInDrawer;
  const qaSnapshot = sessionsCtx.latestQaSnapshot;
  const mobileOpen = ui.mobileSidebarOpen;
  const onCloseMobile = () => ui.setMobileSidebarOpen(false);
  const controlledCollapsed = ui.sidebarCollapsed;
  const onToggleCollapsedDesktop = ui.toggleSidebarCollapsed;
  const onGoHome = sessionsCtx.handleGoHome;
  const onNewSession = sessionsCtx.handleNewSession;
  const onSelectSession = sessionsCtx.handleSelectSession;
  const onDeleteSession = sessionsCtx.handleDeleteSession;
  const onOpenRules = ui.openRulesDrawer;
  const onOpenEngineControl = () => ui.openEngineControl();
  const onOpenStorageSettings = () => ui.openEngineControlPanel('vault');
  const storageStatus = sessionsCtx.workspaceStorage.status;
  const activeJob = sessionsCtx.stream.activeJob;
  const unreadCompletedSessionIds =
    sessionsCtx.stream.unreadCompletedSessionIds;
  const cloudSyncState = sessionsCtx.cloudSync.syncState;
  const cloudLastSyncedAt = sessionsCtx.cloudSync.lastSyncedAt;
  const cloudSyncError =
    sessionsCtx.cloudSync.syncError || rulesCtx.rulesSyncError;
  const onCloudSyncNow = sessionsCtx.handleCloudSyncAll;
  const [activeTab, setActiveTab] = React.useState<SidebarTabId>(() =>
    loadSidebarTab(),
  );

  const [sidebarWidth, setSidebarWidth] = React.useState<number>(() =>
    loadSidebarWidth(),
  );

  const [internalCollapsed, setInternalCollapsed] = React.useState<boolean>(
    () => loadSidebarCollapsed(),
  );

  const isCollapsedDesktop =
    controlledCollapsed !== undefined ? controlledCollapsed : internalCollapsed;

  const setCollapsedDesktop = React.useCallback(
    (next: boolean) => {
      if (onToggleCollapsedDesktop) {
        onToggleCollapsedDesktop(next);
      } else {
        setInternalCollapsed(next);
      }
      saveSidebarCollapsed(next);
    },
    [onToggleCollapsedDesktop],
  );

  const [isResizing, setIsResizing] = React.useState(false);

  React.useEffect(() => {
    saveSidebarTab(activeTab);
  }, [activeTab]);

  React.useEffect(() => {
    saveSidebarWidth(sidebarWidth);
  }, [sidebarWidth]);

  React.useEffect(() => {
    if (!isResizing) return;
    const onMouseMove = (e: MouseEvent) => {
      const rawWidth = window.innerWidth - e.clientX;
      if (shouldCollapseSidebarOnDrag(rawWidth)) {
        setCollapsedDesktop(true);
        return;
      }
      if (isCollapsedDesktop) {
        setCollapsedDesktop(false);
      }
      setSidebarWidth(clampSidebarWidth(rawWidth, window.innerWidth));
    };
    const onMouseUp = () => {
      setIsResizing(false);
    };
    document.body.style.cursor = 'col-resize';
    document.body.style.userSelect = 'none';
    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('mouseup', onMouseUp);
    return () => {
      document.body.style.cursor = '';
      document.body.style.userSelect = '';
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mouseup', onMouseUp);
    };
  }, [isCollapsedDesktop, isResizing, setCollapsedDesktop]);

  const layerSummaries = React.useMemo(() => {
    const map = new Map<
      GovernanceLayerId,
      { id: GovernanceLayerId; label: string; total: number; enabled: number }
    >();
    for (const r of rules) {
      const existing = map.get(r.layerId);
      if (existing) {
        existing.total += 1;
        if (r.enabled) existing.enabled += 1;
      } else {
        map.set(r.layerId, {
          id: r.layerId,
          label: LAYER_METADATA[r.layerId]?.label ?? r.layerLabel,
          total: 1,
          enabled: r.enabled ? 1 : 0,
        });
      }
    }
    return Array.from(map.values());
  }, [rules]);

  const totalAttachmentsCount =
    composerAttachments.length + sessionAttachments.length;

  const tabs: Array<{
    id: SidebarTabId;
    label: string;
    badge: number;
    Icon: React.ComponentType<{ className?: string }>;
  }> = [
    {
      id: 'sessions',
      label: 'الجلسات',
      badge: sessions.length,
      Icon: MessageSquarePlus,
    },
    {
      id: 'constitution',
      label: 'الدستور',
      badge: activeRulesCount,
      Icon: Layers,
    },
    {
      id: 'attachments',
      label: 'المرفقات',
      badge: totalAttachmentsCount,
      Icon: Paperclip,
    },
    {
      id: 'console',
      label: 'الجودة',
      badge: qaSnapshot ? qaSnapshot.totalScore : 0,
      Icon: Activity,
    },
  ];

  const renderSidebarInner = (desktopWidth?: number) => (
    <div
      style={desktopWidth ? { width: `${desktopWidth}px` } : undefined}
      className="post-surface-theme flex flex-col h-full w-72 lg:w-full bg-[#EBEBEA] dark:bg-[#202024] text-[#18181B] dark:text-[#FFFFFF]"
    >
      <div className="h-9 px-3 bg-[#E4E4E2] dark:bg-[#27272C] flex items-center justify-between gap-2 shrink-0">
        <button
          type="button"
          data-testid="sidebar-home-logo-btn"
          onClick={() => {
            onGoHome();
            onCloseMobile();
          }}
          aria-label="العودة إلى الصفحة الرئيسية"
          title="العودة إلى الصفحة الرئيسية"
          className="post-press flex items-center gap-2 min-w-0 bg-transparent border-0 p-0 rounded-none cursor-pointer hover:opacity-80 transition-opacity"
        >
          <PostLogo size="inline" />
          <span className="text-[11px] font-bold text-[#52525B] dark:text-[#A1A1AA] truncate">
            غرفة التحرير
          </span>
        </button>

        <button
          type="button"
          onClick={onCloseMobile}
          aria-label="إغلاق القائمة الجانبية"
          className="post-press lg:hidden inline-flex items-center justify-center w-6 h-6 text-[#18181B] dark:text-white bg-[#FFFFFF] dark:bg-[#313138] hover:bg-[#18181B] dark:hover:bg-white hover:text-white dark:hover:text-[#18181B] border-0 rounded-none"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>

      <SidebarTabBar
        tabs={tabs}
        activeTab={activeTab}
        onSelectTab={setActiveTab}
      />

      <div className="flex-1 overflow-y-auto p-2.5">
        <div key={activeTab} className="post-tab-panel-in space-y-2.5">
          {activeTab === 'sessions' && (
            <SidebarSessionsTab
              sessions={sessions}
              activeSessionId={activeSessionId}
              activeJob={activeJob}
              unreadCompletedSessionIds={unreadCompletedSessionIds}
              onNewSession={onNewSession}
              onSelectSession={onSelectSession}
              onDeleteSession={onDeleteSession}
              onCloseMobile={onCloseMobile}
            />
          )}

          {activeTab === 'constitution' && (
            <SidebarConstitutionTab
              rules={rules}
              layerSummaries={layerSummaries}
              onToggleLayer={onToggleLayer}
              onToggleRule={onToggleRule}
              onViewRule={onViewRule}
              onEditRule={onEditRule}
              onOpenReader={ui.openConstitutionReader}
              onOpenRules={onOpenRules}
              onCloseMobile={onCloseMobile}
            />
          )}

          {activeTab === 'attachments' && (
            <SidebarAttachmentsTab
              composerAttachments={composerAttachments}
              sessionAttachments={sessionAttachments}
              onRemoveComposerAttachment={onRemoveComposerAttachment}
            />
          )}

          {activeTab === 'console' && (
            <SidebarConsoleTab
              qaSnapshot={qaSnapshot}
              calibrationEvents={calibrationEvents}
              sessions={sessions}
              rules={rules}
              storageEngineLabel={storageEngineLabel}
              onExportCalibrationReport={onExportCalibrationReport}
              onClearCalibrationLog={onClearCalibrationLog}
              onApproveCalibrationSuggestion={onApproveCalibrationSuggestion}
              onExportWorkspaceBackup={onExportWorkspaceBackup}
              onImportWorkspaceBackup={onImportWorkspaceBackup}
            />
          )}
        </div>
      </div>

      <SidebarFooterDock
        activeEngineSummary={activeEngineSummary}
        activeRulesCount={activeRulesCount}
        totalRulesCount={totalRulesCount}
        storageKind={storageStatus.kind}
        storageFileName={storageStatus.fileName}
        storageDirty={storageStatus.dirty}
        storageHasConflict={Boolean(storageStatus.conflict)}
        cloudSyncState={cloudSyncState}
        cloudLastSyncedAt={cloudLastSyncedAt}
        cloudSyncError={cloudSyncError}
        onCloudSyncNow={onCloudSyncNow}
        onOpenStorageSettings={onOpenStorageSettings}
        onOpenEngineControl={onOpenEngineControl}
        onOpenRules={onOpenRules}
        onCloseMobile={onCloseMobile}
      />
    </div>
  );

  return (
    <>
      <aside className="hidden lg:flex h-full shrink-0" aria-label="سجل التحرير">
        <div
          style={{ width: isCollapsedDesktop ? 0 : sidebarWidth }}
          className={`${isResizing ? '' : 'post-sidebar-rail'} overflow-hidden h-full shrink-0 ${
            isCollapsedDesktop ? 'opacity-0 pointer-events-none' : 'opacity-100'
          }`}
          aria-hidden={isCollapsedDesktop}
        >
          {renderSidebarInner(sidebarWidth)}
        </div>

        <div
          role="separator"
          aria-orientation="vertical"
          aria-label="تغيير عرض القائمة الجانبية أو طيّها"
          data-testid="sidebar-resizer"
          onDoubleClick={() => setCollapsedDesktop(!isCollapsedDesktop)}
          onMouseDown={(e) => {
            if ((e.target as HTMLElement).closest('button')) return;
            e.preventDefault();
            setIsResizing(true);
          }}
          title="اسحب يميناً أو يساراً لتغيير العرض، أو انقر مرتين للطي"
          className={`relative w-2 h-full cursor-col-resize transition-colors shrink-0 flex items-center justify-center group ${
            isResizing
              ? 'bg-[#18181B] dark:bg-white'
              : 'bg-[#E4E4E2] dark:bg-[#26262B] hover:bg-[#D4D4D2] dark:hover:bg-[#3A3A42]'
          }`}
        >
          <span
            aria-hidden="true"
            className={`w-0.5 h-8 transition-colors ${
              isResizing
                ? 'bg-white dark:bg-[#18181B]'
                : 'bg-[#A1A1AA] dark:bg-[#52525B] group-hover:bg-[#18181B] dark:group-hover:bg-white'
            }`}
          />
          <button
            type="button"
            data-testid="sidebar-rail-toggle-btn"
            onClick={() => setCollapsedDesktop(!isCollapsedDesktop)}
            aria-label={
              isCollapsedDesktop
                ? 'إظهار القائمة الجانبية'
                : 'إخفاء القائمة الجانبية لتوسيع مساحة المقال'
            }
            title={
              isCollapsedDesktop
                ? 'إظهار القائمة الجانبية'
                : 'طي القائمة الجانبية لقراءة أوسع'
            }
            className="post-press absolute top-[116px] w-4 h-7 flex items-center justify-center bg-[#FFFFFF] dark:bg-[#313138] hover:bg-[#18181B] dark:hover:bg-white text-[#18181B] dark:text-white hover:text-white dark:hover:text-[#18181B] border border-[#D4D4D2] dark:border-[#3F3F46] rounded-none z-10"
          >
            {isCollapsedDesktop ? (
              <ChevronLeft className="w-3 h-3" />
            ) : (
              <ChevronRight className="w-3 h-3" />
            )}
          </button>
        </div>
      </aside>

      <div
        className={`lg:hidden fixed inset-0 z-40 flex ${
          mobileOpen ? 'pointer-events-auto' : 'pointer-events-none'
        }`}
        aria-hidden={!mobileOpen}
      >
        <div
          className={`post-drawer-backdrop fixed inset-0 bg-[#18181B]/60 ${
            mobileOpen ? 'opacity-100 visible' : 'opacity-0 invisible'
          }`}
          onClick={onCloseMobile}
          aria-hidden="true"
        />
        <aside
          className={`post-drawer-panel-rtl relative z-50 h-full ${
            mobileOpen
              ? 'translate-x-0 opacity-100'
              : 'translate-x-full opacity-95'
          }`}
          aria-label="سجل التحرير"
        >
          {renderSidebarInner()}
        </aside>
      </div>
    </>
  );
}
