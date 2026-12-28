import React from 'react';
import {
  loadComposerCollapsed,
  loadComposerHeight,
  loadSidebarCollapsed,
  loadUiTheme,
  saveComposerCollapsed,
  saveComposerHeight,
  saveSidebarCollapsed,
  saveUiTheme,
  type UiTheme,
} from '../utils/preferencesStorage';
import {
  clampComposerHeight,
  shouldCollapseComposerOnDrag,
} from '../utils/workspaceLayout';

export interface FocusedRuleTarget {
  ruleId: string;
  nonce: number;
}

export interface DocModalState {
  ruleId: string | null;
  requestedRef: string;
}

export interface ConstitutionReaderState {
  open: boolean;
  ruleId: string | null;
}

export interface WorkspaceUIContextValue {
  storageQuotaWarning: string | null;
  setStorageQuotaWarning: React.Dispatch<React.SetStateAction<string | null>>;
  rulesDrawerOpen: boolean;
  setRulesDrawerOpen: React.Dispatch<React.SetStateAction<boolean>>;
  openRulesDrawer: () => void;
  closeRulesDrawer: () => void;
  constitutionReaderState: ConstitutionReaderState;
  openConstitutionReader: (ruleId?: string | null) => void;
  closeConstitutionReader: () => void;
  engineControlOpen: boolean;
  engineControlInitialPanel: 'none' | 'vault' | 'guide';
  setEngineControlOpen: React.Dispatch<React.SetStateAction<boolean>>;
  openEngineControl: () => void;
  openEngineControlPanel: (panel: 'none' | 'vault' | 'guide') => void;
  closeEngineControl: () => void;
  aboutModalOpen: boolean;
  openAboutModal: () => void;
  closeAboutModal: () => void;
  focusedRule: FocusedRuleTarget | null;
  setFocusedRule: React.Dispatch<React.SetStateAction<FocusedRuleTarget | null>>;
  docModalState: DocModalState | null;
  setDocModalState: React.Dispatch<React.SetStateAction<DocModalState | null>>;
  handleEditDocInDrawer: (ruleId: string) => void;
  mobileSidebarOpen: boolean;
  setMobileSidebarOpen: React.Dispatch<React.SetStateAction<boolean>>;
  articleSearchOpen: boolean;
  setArticleSearchOpen: React.Dispatch<React.SetStateAction<boolean>>;
  articleSearchQuery: string;
  setArticleSearchQuery: React.Dispatch<React.SetStateAction<string>>;
  activeMatchIndex: number;
  setActiveMatchIndex: React.Dispatch<React.SetStateAction<number>>;
  totalArticleMatches: number;
  setTotalArticleMatches: React.Dispatch<React.SetStateAction<number>>;
  articleSearchInputRef: React.RefObject<HTMLInputElement | null>;
  resetArticleSearch: () => void;
  handleToggleArticleSearch: () => void;
  handleStepMatch: (delta: number) => void;
  handleMatchCountChange: (count: number) => void;
  revisionDiffMessageId: string | null;
  setRevisionDiffMessageId: React.Dispatch<React.SetStateAction<string | null>>;
  sidebarCollapsed: boolean;
  setSidebarCollapsed: React.Dispatch<React.SetStateAction<boolean>>;
  toggleSidebarCollapsed: (next?: boolean) => void;
  composerHeight: number;
  setComposerHeight: React.Dispatch<React.SetStateAction<number>>;
  composerCollapsed: boolean;
  setComposerCollapsed: React.Dispatch<React.SetStateAction<boolean>>;
  isResizingComposer: boolean;
  setIsResizingComposer: React.Dispatch<React.SetStateAction<boolean>>;
  uiTheme: UiTheme;
  setUiTheme: React.Dispatch<React.SetStateAction<UiTheme>>;
  toggleTheme: () => void;
}

const WorkspaceUIContext = React.createContext<WorkspaceUIContextValue | null>(
  null,
);

export function WorkspaceUIProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  const [storageQuotaWarning, setStorageQuotaWarning] = React.useState<
    string | null
  >(null);
  const [rulesDrawerOpen, setRulesDrawerOpen] = React.useState(false);
  const [constitutionReaderState, setConstitutionReaderState] =
    React.useState<ConstitutionReaderState>({ open: false, ruleId: null });
  const [engineControlOpen, setEngineControlOpen] = React.useState(false);
  const [engineControlInitialPanel, setEngineControlInitialPanel] =
    React.useState<'none' | 'vault' | 'guide'>('none');
  const [aboutModalOpen, setAboutModalOpen] = React.useState(false);
  const [focusedRule, setFocusedRule] =
    React.useState<FocusedRuleTarget | null>(null);
  const [docModalState, setDocModalState] =
    React.useState<DocModalState | null>(null);
  const [mobileSidebarOpen, setMobileSidebarOpen] = React.useState(false);
  const [articleSearchOpen, setArticleSearchOpen] = React.useState(false);
  const [articleSearchQuery, setArticleSearchQuery] = React.useState('');
  const [activeMatchIndex, setActiveMatchIndex] = React.useState(0);
  const [totalArticleMatches, setTotalArticleMatches] = React.useState(0);
  const [revisionDiffMessageId, setRevisionDiffMessageId] = React.useState<
    string | null
  >(null);
  const articleSearchInputRef = React.useRef<HTMLInputElement | null>(null);

  const [sidebarCollapsed, setSidebarCollapsed] = React.useState<boolean>(() =>
    loadSidebarCollapsed(),
  );
  const [composerHeight, setComposerHeight] = React.useState<number>(() =>
    loadComposerHeight(),
  );
  const [composerCollapsed, setComposerCollapsed] = React.useState<boolean>(
    () => loadComposerCollapsed(),
  );
  const [isResizingComposer, setIsResizingComposer] = React.useState(false);
  const [uiTheme, setUiTheme] = React.useState<UiTheme>(() => loadUiTheme());

  React.useEffect(() => {
    const root = document.documentElement;
    if (uiTheme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    saveUiTheme(uiTheme);
  }, [uiTheme]);

  React.useEffect(() => {
    saveSidebarCollapsed(sidebarCollapsed);
  }, [sidebarCollapsed]);

  React.useEffect(() => {
    saveComposerHeight(composerHeight);
  }, [composerHeight]);

  React.useEffect(() => {
    saveComposerCollapsed(composerCollapsed);
  }, [composerCollapsed]);

  React.useEffect(() => {
    if (!isResizingComposer) return;
    const onMouseMove = (e: MouseEvent) => {
      const rawHeight = window.innerHeight - e.clientY;
      if (shouldCollapseComposerOnDrag(rawHeight)) {
        setComposerCollapsed(true);
        return;
      }
      setComposerCollapsed(false);
      setComposerHeight(clampComposerHeight(rawHeight, window.innerHeight));
    };
    const onMouseUp = () => setIsResizingComposer(false);
    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('mouseup', onMouseUp);
    document.body.style.userSelect = 'none';
    document.body.style.cursor = 'row-resize';
    return () => {
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mouseup', onMouseUp);
      document.body.style.userSelect = '';
      document.body.style.cursor = '';
    };
  }, [isResizingComposer]);

  const openRulesDrawer = React.useCallback(() => setRulesDrawerOpen(true), []);
  const closeRulesDrawer = React.useCallback(() => setRulesDrawerOpen(false), []);
  const openConstitutionReader = React.useCallback((ruleId?: string | null) => {
    setDocModalState(null);
    setConstitutionReaderState({ open: true, ruleId: ruleId ?? null });
  }, []);
  const closeConstitutionReader = React.useCallback(() => {
    setConstitutionReaderState((prev) => ({ ...prev, open: false }));
  }, []);
  const openEngineControl = React.useCallback(() => {
    setEngineControlInitialPanel('none');
    setEngineControlOpen(true);
  }, []);
  const openEngineControlPanel = React.useCallback(
    (panel: 'none' | 'vault' | 'guide') => {
      setEngineControlInitialPanel(panel);
      setEngineControlOpen(true);
    },
    [],
  );
  const closeEngineControl = React.useCallback(() => {
    setEngineControlOpen(false);
    setEngineControlInitialPanel('none');
  }, []);
  const openAboutModal = React.useCallback(() => setAboutModalOpen(true), []);
  const closeAboutModal = React.useCallback(() => setAboutModalOpen(false), []);

  const handleEditDocInDrawer = React.useCallback((ruleId: string) => {
    setDocModalState(null);
    setFocusedRule({ ruleId, nonce: Date.now() });
    setRulesDrawerOpen(true);
  }, []);

  const resetArticleSearch = React.useCallback(() => {
    setArticleSearchOpen(false);
    setArticleSearchQuery('');
    setActiveMatchIndex(0);
    setTotalArticleMatches(0);
  }, []);

  const handleToggleArticleSearch = React.useCallback(() => {
    setArticleSearchOpen((prev) => {
      const next = !prev;
      if (next) {
        requestAnimationFrame(() => {
          articleSearchInputRef.current?.focus();
        });
      } else {
        resetArticleSearch();
      }
      return next;
    });
  }, [resetArticleSearch]);

  const handleStepMatch = React.useCallback(
    (delta: number) => {
      if (totalArticleMatches <= 0) return;
      setActiveMatchIndex(
        (prev) => (prev + delta + totalArticleMatches) % totalArticleMatches,
      );
    },
    [totalArticleMatches],
  );

  const handleMatchCountChange = React.useCallback((count: number) => {
    setTotalArticleMatches(count);
    setActiveMatchIndex((prev) => (count === 0 ? 0 : prev >= count ? 0 : prev));
  }, []);

  const toggleSidebarCollapsed = React.useCallback((next?: boolean) => {
    setSidebarCollapsed((prev) => (typeof next === 'boolean' ? next : !prev));
  }, []);

  const toggleTheme = React.useCallback(() => {
    setUiTheme((prev) => (prev === 'dark' ? 'light' : 'dark'));
  }, []);

  const value = React.useMemo<WorkspaceUIContextValue>(
    () => ({
      storageQuotaWarning,
      setStorageQuotaWarning,
      rulesDrawerOpen,
      setRulesDrawerOpen,
      openRulesDrawer,
      closeRulesDrawer,
      constitutionReaderState,
      openConstitutionReader,
      closeConstitutionReader,
      engineControlOpen,
      engineControlInitialPanel,
      setEngineControlOpen,
      openEngineControl,
      openEngineControlPanel,
      closeEngineControl,
      aboutModalOpen,
      openAboutModal,
      closeAboutModal,
      focusedRule,
      setFocusedRule,
      docModalState,
      setDocModalState,
      handleEditDocInDrawer,
      mobileSidebarOpen,
      setMobileSidebarOpen,
      articleSearchOpen,
      setArticleSearchOpen,
      articleSearchQuery,
      setArticleSearchQuery,
      activeMatchIndex,
      setActiveMatchIndex,
      totalArticleMatches,
      setTotalArticleMatches,
      articleSearchInputRef,
      resetArticleSearch,
      handleToggleArticleSearch,
      handleStepMatch,
      handleMatchCountChange,
      revisionDiffMessageId,
      setRevisionDiffMessageId,
      sidebarCollapsed,
      setSidebarCollapsed,
      toggleSidebarCollapsed,
      composerHeight,
      setComposerHeight,
      composerCollapsed,
      setComposerCollapsed,
      isResizingComposer,
      setIsResizingComposer,
      uiTheme,
      setUiTheme,
      toggleTheme,
    }),
    [
      aboutModalOpen,
      activeMatchIndex,
      articleSearchOpen,
      articleSearchQuery,
      closeAboutModal,
      closeConstitutionReader,
      closeEngineControl,
      closeRulesDrawer,
      composerCollapsed,
      composerHeight,
      constitutionReaderState,
      docModalState,
      engineControlInitialPanel,
      engineControlOpen,
      focusedRule,
      handleEditDocInDrawer,
      handleMatchCountChange,
      handleStepMatch,
      handleToggleArticleSearch,
      isResizingComposer,
      mobileSidebarOpen,
      openAboutModal,
      openConstitutionReader,
      openEngineControl,
      openEngineControlPanel,
      openRulesDrawer,
      resetArticleSearch,
      revisionDiffMessageId,
      rulesDrawerOpen,
      sidebarCollapsed,
      storageQuotaWarning,
      toggleSidebarCollapsed,
      toggleTheme,
      totalArticleMatches,
      uiTheme,
    ],
  );

  return (
    <WorkspaceUIContext.Provider value={value}>
      {children}
    </WorkspaceUIContext.Provider>
  );
}

export function useWorkspaceUI(): WorkspaceUIContextValue {
  const ctx = React.useContext(WorkspaceUIContext);
  if (!ctx) {
    throw new Error('useWorkspaceUI must be used within WorkspaceUIProvider');
  }
  return ctx;
}
