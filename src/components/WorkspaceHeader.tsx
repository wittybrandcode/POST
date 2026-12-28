import React from 'react';
import {
  BookOpen,
  Check,
  Copy,
  Download,
  Feather,
  Home,
  Library,
  Loader2,
  Lock,
  Menu,
  Moon,
  MoreVertical,
  PanelRightClose,
  PanelRightOpen,
  Pause,
  Plus,
  RotateCcw,
  Search,
  SlidersHorizontal,
  Sun,
  Volume2,
  X,
} from 'lucide-react';
import {
  formatElapsedSeconds,
} from '../utils/sessionJob';
import { WordDocIcon, WordDownloadIcon } from './WordIcon';
import { RollingNumber } from './ui/RollingNumber';
import { useSessions } from '../context/SessionsContext';
import { useWorkspaceUI } from '../context/WorkspaceUIContext';

export function WorkspaceHeader() {
  const ui = useWorkspaceUI();
  const sessionsCtx = useSessions();

  const activeSessionTitle = sessionsCtx.activeSession
    ? sessionsCtx.activeSession.title
    : null;
  const sidebarCollapsed = ui.sidebarCollapsed;
  const onOpenMobileSidebar = () => ui.setMobileSidebarOpen(true);
  const onToggleSidebarCollapsed = () => ui.toggleSidebarCollapsed();
  const onGoHome = sessionsCtx.handleGoHome;
  const onNewSession = sessionsCtx.handleNewSession;
  const onOpenRules = ui.openRulesDrawer;
  const onOpenReader = () => ui.openConstitutionReader(null);
  const onOpenEngineControl = ui.openEngineControl;
  const dockedArticleActions = sessionsCtx.dockedArticleActions;
  const hasSessionMessages = sessionsCtx.hasSessionMessages;
  const articleSearchOpen = ui.articleSearchOpen;
  const onToggleArticleSearch = ui.handleToggleArticleSearch;
  const hasGlobalActiveJob = sessionsCtx.stream.sessionLock.hasGlobalActiveJob;
  const isCurrentSessionBusy =
    sessionsCtx.stream.sessionLock.isCurrentSessionBusy;
  const isBlockedByOtherSession =
    sessionsCtx.stream.sessionLock.isBlockedByOtherSession;
  const activeJob = sessionsCtx.stream.activeJob;
  const elapsedSeconds = sessionsCtx.stream.elapsedSeconds;
  const headerModelTag = sessionsCtx.headerModelTag;
  const latestQaScore = sessionsCtx.latestQaSnapshot
    ? sessionsCtx.latestQaSnapshot.totalScore
    : null;
  const headerCopied = sessionsCtx.exports.headerCopied;
  const headerWordCopied = sessionsCtx.exports.headerWordCopied;
  const headerWordExporting = sessionsCtx.exports.headerWordExporting;
  const onHeaderCopy = () => void sessionsCtx.exports.handleHeaderCopy();
  const onHeaderCopyWord = () =>
    void sessionsCtx.exports.handleHeaderCopyWord();
  const onHeaderExportMarkdown = sessionsCtx.exports.handleHeaderExportMarkdown;
  const onHeaderDownloadDocx = () =>
    void sessionsCtx.exports.handleHeaderDownloadDocx();
  const uiTheme = ui.uiTheme;
  const onToggleTheme = ui.toggleTheme;
  const [mobileMenuOpen, setMobileMenuOpen] = React.useState(false);
  const mobileMenuRef = React.useRef<HTMLDivElement | null>(null);
  const switcherRef = React.useRef<HTMLDivElement | null>(null);
  const cleanBtnRef = React.useRef<HTMLButtonElement | null>(null);
  const auditedBtnRef = React.useRef<HTMLButtonElement | null>(null);
  const isCleanActive =
    !dockedArticleActions?.hasAudit ||
    Boolean(dockedArticleActions?.isAuditHidden);
  const [switcherThumb, setSwitcherThumb] = React.useState<{
    left: number;
    width: number;
    ready: boolean;
  }>({ left: 0, width: 0, ready: false });

  const syncSwitcherThumb = React.useCallback(() => {
    const activeEl = isCleanActive
      ? cleanBtnRef.current
      : auditedBtnRef.current;
    if (!activeEl) return;
    setSwitcherThumb({
      left: activeEl.offsetLeft,
      width: activeEl.offsetWidth,
      ready: activeEl.offsetWidth > 0,
    });
  }, [isCleanActive]);

  React.useLayoutEffect(() => {
    if (!dockedArticleActions) return;
    syncSwitcherThumb();
  }, [dockedArticleActions, syncSwitcherThumb]);

  React.useEffect(() => {
    const container = switcherRef.current;
    if (!container || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(() => syncSwitcherThumb());
    ro.observe(container);
    return () => ro.disconnect();
  }, [syncSwitcherThumb, dockedArticleActions]);

  React.useEffect(() => {
    if (!mobileMenuOpen) return;
    const onPointerDown = (e: MouseEvent) => {
      if (
        mobileMenuRef.current &&
        !mobileMenuRef.current.contains(e.target as Node)
      ) {
        setMobileMenuOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMobileMenuOpen(false);
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [mobileMenuOpen]);

  return (
    <header className="post-surface-theme relative h-11 sm:h-9 px-2.5 sm:px-4 bg-[#FFFFFF] dark:bg-[#202024] border-b border-[#E4E4E2] dark:border-[#2C2C33] sm:border-b-0 flex items-center justify-between gap-2 shrink-0">
      <div className="flex items-center gap-1.5 sm:gap-1 min-w-0">
        <button
          type="button"
          onClick={onOpenMobileSidebar}
          aria-label="فتح سجل التحرير"
          title="فتح قائمة الجلسات والدستور"
          className="lg:hidden inline-flex items-center justify-center w-8 h-8 sm:w-6 sm:h-6 bg-[#EBEBEA] dark:bg-[#2E2E35] hover:bg-[#DCDCD9] dark:hover:bg-[#3C3C45] text-[#18181B] dark:text-white border-0 rounded-none transition-colors shrink-0"
        >
          <Menu className="w-4 h-4 sm:w-3.5 sm:h-3.5" />
        </button>

        <button
          type="button"
          data-testid="toggle-sidebar-collapse-btn"
          onClick={onToggleSidebarCollapsed}
          aria-pressed={!sidebarCollapsed}
          aria-label={
            sidebarCollapsed
              ? 'إظهار القائمة الجانبية'
              : 'طي القائمة الجانبية لتوسيع المقال'
          }
          title={
            sidebarCollapsed
              ? 'إظهار القائمة الجانبية'
              : 'طي القائمة الجانبية لقراءة أوسع'
          }
          className="post-press hidden lg:inline-flex items-center justify-center w-6 h-6 bg-[#EBEBEA] dark:bg-[#2E2E35] hover:bg-[#DCDCD9] dark:hover:bg-[#3C3C45] text-[#18181B] dark:text-white border-0 rounded-none shrink-0"
        >
          {sidebarCollapsed ? (
            <PanelRightOpen className="w-3.5 h-3.5 text-[#18181B] dark:text-white" />
          ) : (
            <PanelRightClose className="w-3.5 h-3.5" />
          )}
        </button>

        <button
          type="button"
          onClick={onGoHome}
          aria-label="العودة إلى الرئيسية والأرشيف"
          data-testid="header-home-btn"
          title="العودة إلى الصفحة الرئيسية"
          className="post-press hidden sm:inline-flex items-center gap-1 h-6 px-2 rounded-none bg-[#EBEBEA] dark:bg-[#2E2E35] hover:bg-[#DCDCD9] dark:hover:bg-[#3C3C45] text-[#18181B] dark:text-white border-0 text-[11px] font-semibold whitespace-nowrap shrink-0"
        >
          <Home className="w-3 h-3 text-[#52525B] dark:text-[#A1A1AA] shrink-0" />
          <span>الرئيسية</span>
        </button>

        <button
          type="button"
          disabled={hasGlobalActiveJob}
          onClick={onNewSession}
          aria-label="بدء جلسة جديدة"
          data-testid="header-new-session-btn"
          title={
            hasGlobalActiveJob && activeJob
              ? `لا يمكن إنشاء جلسة جديدة أثناء معالجة «${activeJob.sessionTitle}»`
              : 'بدء جلسة تحريرية جديدة'
          }
          className="post-press inline-flex items-center justify-center w-8 h-8 sm:w-7 sm:h-7 rounded-none bg-[#F40009] hover:bg-[#D60008] disabled:bg-[#A1A1AA] dark:disabled:bg-[#313138] disabled:text-white/80 disabled:cursor-not-allowed text-white border-0 transition-colors shrink-0"
        >
          {hasGlobalActiveJob ? (
            <Lock className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          ) : (
            <Plus
              className="w-4 h-4 shrink-0"
              strokeWidth={2.75}
              aria-hidden="true"
            />
          )}
        </button>

        <button
          type="button"
          onClick={onOpenReader}
          aria-label="تصفح موسوعة الدستور (وضع القراءة)"
          data-testid="header-reader-btn"
          title="تصفح الدستور في وضع القراءة الهادئ"
          className="post-press post-hairline-hover inline-flex items-center justify-center sm:justify-start gap-1 w-8 h-8 sm:w-auto sm:h-6 sm:px-2 rounded-none bg-[#EBEBEA] dark:bg-[#2E2E35] hover:bg-[#DCDCD9] dark:hover:bg-[#3C3C45] text-[#18181B] dark:text-white border-0 text-[11px] font-semibold whitespace-nowrap shrink-0"
        >
          <Library className="w-4 h-4 sm:w-3 sm:h-3 text-[#3F3F46] dark:text-[#D4D4D8] shrink-0" />
          <span className="hidden md:inline">موسوعة الدستور</span>
        </button>

        <button
          type="button"
          onClick={onOpenRules}
          aria-label="إدارة الدستور التحريري"
          data-testid="header-rules-btn"
          title="استعراض وتعديل وثائق الخط التحريري"
          className="post-press post-hairline-hover inline-flex items-center justify-center sm:justify-start gap-1 w-8 h-8 sm:w-auto sm:h-6 sm:px-2 rounded-none bg-[#EBEBEA] dark:bg-[#2E2E35] hover:bg-[#DCDCD9] dark:hover:bg-[#3C3C45] text-[#18181B] dark:text-white border-0 text-[11px] font-semibold whitespace-nowrap shrink-0"
        >
          <BookOpen className="w-4 h-4 sm:w-3 sm:h-3 text-[#3F3F46] dark:text-[#D4D4D8] shrink-0" />
          <span className="hidden md:inline">الدستور</span>
        </button>

        {dockedArticleActions && (
          <div
            ref={switcherRef}
            role="group"
            aria-label="وضع عرض المقال"
            data-testid="header-view-mode-switcher"
            className="post-surface-theme relative hidden lg:inline-flex items-center bg-[#EBEBEA] dark:bg-[#27272C] p-0.5 rounded-none shrink-0"
          >
            <span
              aria-hidden="true"
              data-testid="header-view-mode-thumb"
              className="post-sliding-rail pointer-events-none absolute top-0.5 bottom-0.5 left-0 bg-[#18181B] dark:bg-white"
              style={{
                width: switcherThumb.width,
                transform: `translate3d(${switcherThumb.left}px, 0, 0)`,
                opacity: switcherThumb.ready ? 1 : 0,
              }}
            />
            <button
              ref={cleanBtnRef}
              type="button"
              data-testid="header-view-clean-btn"
              disabled={isCurrentSessionBusy}
              aria-pressed={isCleanActive}
              onClick={() => dockedArticleActions.onSelectViewMode('clean')}
              title="عرض النص الصحفي الصافي الجاهز للنشر"
              className={`relative z-10 h-5 px-2 text-[10.5px] font-bold border-0 rounded-none transition-colors whitespace-nowrap bg-transparent disabled:opacity-45 disabled:cursor-not-allowed ${
                isCleanActive
                  ? 'text-white dark:text-[#18181B]'
                  : 'text-[#52525B] dark:text-[#A1A1AA] hover:text-[#18181B] dark:hover:text-white'
              }`}
            >
              نشر صافي
            </button>
            <button
              ref={auditedBtnRef}
              type="button"
              data-testid="header-view-audited-btn"
              disabled={
                isCurrentSessionBusy ||
                (isBlockedByOtherSession && !dockedArticleActions.hasAudit)
              }
              aria-pressed={!isCleanActive}
              onClick={() => dockedArticleActions.onSelectViewMode('audited')}
              title={
                isBlockedByOtherSession && !dockedArticleActions.hasAudit
                  ? 'توجد عملية تحليل جارية في جلسة أخرى'
                  : dockedArticleActions.hasAudit
                    ? 'عرض بطاقة التوجيه التحريري ومصفوفة الأدلة وروابط الدستور التحريري'
                    : 'إنشاء وعرض نسخة التدقيق بالوثائق لهذا المقال'
              }
              className={`relative z-10 h-5 px-2 text-[10.5px] font-bold border-0 rounded-none transition-colors whitespace-nowrap bg-transparent disabled:opacity-45 disabled:cursor-not-allowed ${
                !isCleanActive
                  ? 'text-white dark:text-[#18181B]'
                  : 'text-[#52525B] dark:text-[#A1A1AA] hover:text-[#18181B] dark:hover:text-white'
              }`}
            >
              بتدقيق الوثائق
            </button>
          </div>
        )}

        {hasSessionMessages && (
          <button
            type="button"
            aria-pressed={articleSearchOpen}
            aria-label="بحث داخل المقال"
            data-testid="toggle-article-search-btn"
            title="بحث داخل المقال (Ctrl+F)"
            onClick={onToggleArticleSearch}
            className={`post-press hidden sm:flex w-6 h-6 items-center justify-center rounded-none border-0 shrink-0 ${
              articleSearchOpen
                ? 'bg-[#18181B] dark:bg-white text-white dark:text-[#18181B]'
                : 'bg-[#EBEBEA] dark:bg-[#2E2E35] hover:bg-[#DCDCD9] dark:hover:bg-[#3C3C45] text-[#18181B] dark:text-white'
            }`}
          >
            <Search className="w-3 h-3" />
          </button>
        )}

        {dockedArticleActions && (
          <div className="hidden sm:flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={onHeaderCopy}
              aria-label="نسخ المقال الحالي"
              title="نسخ نص المقال الحالي للحافظة"
              className="post-press w-6 h-6 flex items-center justify-center rounded-none bg-[#EBEBEA] dark:bg-[#2E2E35] hover:bg-[#DCDCD9] dark:hover:bg-[#3C3C45] text-[#18181B] dark:text-white border-0 shrink-0"
            >
              {headerCopied ? (
                <Check className="post-btn-pop w-3 h-3 text-[#047857] dark:text-[#34D399]" />
              ) : (
                <Copy className="w-3 h-3" />
              )}
            </button>

            <button
              type="button"
              data-testid="header-copy-word-btn"
              onClick={onHeaderCopyWord}
              aria-label="نسخ المقال بتنسيق وورد"
              title="نسخ المقال منسقاً للصق المباشر في Microsoft Word"
              className="post-press w-6 h-6 flex items-center justify-center rounded-none bg-[#EBEBEA] dark:bg-[#2E2E35] hover:bg-[#DCDCD9] dark:hover:bg-[#3C3C45] text-[#18181B] dark:text-white border-0 shrink-0"
            >
              {headerWordCopied ? (
                <Check className="post-btn-pop w-3 h-3 text-[#047857] dark:text-[#34D399]" />
              ) : (
                <WordDocIcon className="w-3 h-3" />
              )}
            </button>

            <button
              type="button"
              onClick={onHeaderExportMarkdown}
              aria-label="تصدير المقال بصيغة Markdown"
              title="تنزيل ملف Markdown للمقال"
              className="post-press w-6 h-6 flex items-center justify-center rounded-none bg-[#EBEBEA] dark:bg-[#2E2E35] hover:bg-[#DCDCD9] dark:hover:bg-[#3C3C45] text-[#18181B] dark:text-white border-0 shrink-0"
            >
              <Download className="w-3 h-3" />
            </button>

            <button
              type="button"
              data-testid="header-export-docx-btn"
              disabled={headerWordExporting}
              onClick={onHeaderDownloadDocx}
              aria-label="تحميل المقال بصيغة وورد (.docx)"
              title="تحميل ملف Microsoft Word احترافي (.docx)"
              className="post-press w-6 h-6 flex items-center justify-center rounded-none bg-[#EBEBEA] dark:bg-[#2E2E35] hover:bg-[#18181B] dark:hover:bg-white text-[#18181B] dark:text-white hover:text-white dark:hover:text-[#18181B] disabled:opacity-50 border-0 shrink-0"
            >
              {headerWordExporting ? (
                <Loader2 className="w-3 h-3 animate-spin" />
              ) : (
                <WordDownloadIcon className="w-3 h-3" />
              )}
            </button>

            <button
              type="button"
              data-testid="header-audio-read-btn"
              aria-pressed={Boolean(dockedArticleActions.isAudioActive)}
              onClick={dockedArticleActions.onToggleAudioRead}
              aria-label={
                dockedArticleActions.isAudioPlaying
                  ? 'إيقاف القراءة الصوتية مؤقتاً'
                  : 'الاستماع للمقال صوتياً (محلي)'
              }
              title={
                dockedArticleActions.isAudioPlaying
                  ? 'إيقاف القراءة الصوتية مؤقتاً'
                  : 'الاستماع للمقال صوتياً محلياً بدون اشتراك'
              }
              className={`post-press w-6 h-6 flex items-center justify-center rounded-none border-0 shrink-0 ${
                dockedArticleActions.isAudioActive
                  ? 'bg-[#F40009] text-white hover:bg-[#D60008]'
                  : 'bg-[#EBEBEA] dark:bg-[#2E2E35] hover:bg-[#18181B] dark:hover:bg-white text-[#18181B] dark:text-white hover:text-white dark:hover:text-[#18181B]'
              }`}
            >
              {dockedArticleActions.isAudioPlaying ? (
                <Pause className="w-3 h-3 fill-current" />
              ) : (
                <Volume2 className="w-3 h-3" />
              )}
            </button>

            <button
              type="button"
              disabled={hasGlobalActiveJob}
              onClick={dockedArticleActions.onRegenerate}
              aria-label="إعادة صياغة آخر مخرج"
              title={
                hasGlobalActiveJob
                  ? 'لا يمكن إعادة التوليد أثناء وجود عملية تحليل جارية'
                  : 'إعادة توليد المخرج التحريري الأخير'
              }
              className="post-press w-6 h-6 flex items-center justify-center rounded-none bg-[#EBEBEA] dark:bg-[#2E2E35] hover:bg-[#18181B] dark:hover:bg-white text-[#18181B] dark:text-white hover:text-white dark:hover:text-[#18181B] disabled:opacity-45 disabled:cursor-not-allowed border-0 shrink-0"
            >
              <RotateCcw className="w-3 h-3" />
            </button>
          </div>
        )}

        {/* Compact mobile active title indicator */}
        {activeSessionTitle && (
          <span className="sm:hidden text-[11.5px] font-bold text-[#18181B] dark:text-white truncate max-w-[130px] ms-0.5">
            {activeSessionTitle}
          </span>
        )}
      </div>

      <div className="flex items-center gap-1.5 shrink-0">
        <div
          data-testid="studio-telemetry-box"
          className="hidden md:flex items-center gap-1.5 px-2 h-6 bg-[#F6F6F5] dark:bg-[#18181B] text-[11px] whitespace-nowrap shrink-0"
        >
          <span
            aria-hidden="true"
            className={`w-1.5 h-1.5 rounded-none shrink-0 ${
              activeJob ? 'bg-[#F40009] animate-pulse' : 'bg-[#18181B] dark:bg-white'
            }`}
          />
          <span className="font-bold text-[#18181B] dark:text-white max-w-[150px] truncate">
            {activeSessionTitle || 'POST'}
          </span>
          {activeJob && (
            <span className="text-[10px] font-bold text-[#F40009] tabular-nums">
              {formatElapsedSeconds(elapsedSeconds)}
            </span>
          )}
          <span
            dir="ltr"
            className="hidden xl:inline font-mono text-[10px] text-[#52525B] dark:text-[#A1A1AA]"
          >
            {headerModelTag}
          </span>
          {latestQaScore !== null && (
            <span
              dir="ltr"
              className={`font-mono text-[10px] font-bold tabular-nums ${
                latestQaScore >= 85
                  ? 'text-[#047857] dark:text-[#34D399]'
                  : latestQaScore >= 65
                    ? 'text-[#B45309] dark:text-[#FBBF24]'
                    : 'text-[#B91C1C] dark:text-[#FCA5A5]'
              }`}
            >
              QA:
              <RollingNumber value={latestQaScore} durationMs={480} />
            </span>
          )}
        </div>

        <button
          type="button"
          onClick={onOpenEngineControl}
          aria-label="فتح لوحة تحكم المحرك"
          data-testid="header-engine-control-btn"
          title="لوحة تحكم المحرك والمزودين والنماذج"
          className="post-press hidden sm:flex w-6 h-6 items-center justify-center rounded-none bg-[#EBEBEA] dark:bg-[#2E2E35] hover:bg-[#DCDCD9] dark:hover:bg-[#3C3C45] text-[#18181B] dark:text-white border-0 shrink-0"
        >
          <SlidersHorizontal className="w-3 h-3" />
        </button>

        <button
          type="button"
          onClick={ui.openAboutModal}
          aria-label="عن المشروع وفكرة منصة POST"
          data-testid="header-about-project-btn"
          title="عن المشروع وفكرة منصة POST"
          className="post-press w-8 h-8 sm:w-6 sm:h-6 flex items-center justify-center rounded-none bg-[#F40009] hover:bg-[#D60008] text-white border-0 shrink-0"
        >
          <Feather className="w-4 h-4 sm:w-3.5 sm:h-3.5" strokeWidth={2.2} aria-hidden="true" />
        </button>

        <button
          type="button"
          onClick={onToggleTheme}
          aria-label={
            uiTheme === 'dark'
              ? 'التبديل إلى النمط الورقي النهاري'
              : 'التبديل إلى النمط الاستوديو الداكن'
          }
          aria-pressed={uiTheme === 'dark'}
          data-testid="toggle-theme-btn"
          title={
            uiTheme === 'dark'
              ? 'التبديل إلى الوضع النهاري الأبيض'
              : 'التبديل إلى الوضع الداكن'
          }
          className="post-press w-8 h-8 sm:w-6 sm:h-6 flex items-center justify-center rounded-none bg-[#E4E4E2] dark:bg-[#2E2E35] hover:bg-[#D4D4D2] dark:hover:bg-[#3C3C45] text-[#18181B] dark:text-white border border-[#D4D4D2] dark:border-[#3F3F46] sm:border-0 shrink-0"
        >
          {uiTheme === 'dark' ? (
            <Sun
              key="header-sun"
              className="w-4 h-4 sm:w-3.5 sm:h-3.5 text-[#18181B] dark:text-[#FBBF24] post-theme-icon"
              strokeWidth={2.2}
            />
          ) : (
            <Moon
              key="header-moon"
              className="w-4 h-4 sm:w-3.5 sm:h-3.5 text-[#18181B] dark:text-white post-theme-icon"
              strokeWidth={2.2}
            />
          )}
        </button>

        {/* Mobile overflow menu for secondary article & navigation actions */}
        <div ref={mobileMenuRef} className="relative sm:hidden shrink-0">
          <button
            type="button"
            data-testid="mobile-header-more-btn"
            aria-label="أدوات المقال والمزيد"
            aria-expanded={mobileMenuOpen}
            aria-haspopup="menu"
            onClick={() => setMobileMenuOpen((prev) => !prev)}
            className={`post-press w-8 h-8 flex items-center justify-center rounded-none border shrink-0 ${
              mobileMenuOpen
                ? 'bg-[#18181B] dark:bg-white text-white dark:text-[#18181B] border-[#18181B] dark:border-white'
                : 'bg-[#E4E4E2] dark:bg-[#2E2E35] text-[#18181B] dark:text-white border-[#D4D4D2] dark:border-[#3F3F46]'
            }`}
          >
            {mobileMenuOpen ? (
              <X className="w-4 h-4" />
            ) : (
              <MoreVertical className="w-4 h-4" />
            )}
          </button>

          {mobileMenuOpen && (
            <div
              role="menu"
              data-testid="mobile-header-menu"
              dir="rtl"
              className="absolute top-full end-0 mt-1.5 w-56 bg-[#FFFFFF] dark:bg-[#202024] border border-[#D4D4D2] dark:border-[#3F3F46] shadow-lg z-50 p-1.5 space-y-0.5 text-[12px] font-semibold"
            >
              {latestQaScore !== null && (
                <div className="px-2.5 py-1.5 mb-1 bg-[#F6F6F5] dark:bg-[#18181B] flex items-center justify-between text-[11px]">
                  <span className="text-[#52525B] dark:text-[#A1A1AA]">درجة الجودة (2.10)</span>
                  <span
                    dir="ltr"
                    className={`font-mono font-bold tabular-nums ${
                      latestQaScore >= 85
                        ? 'text-[#047857] dark:text-[#34D399]'
                        : latestQaScore >= 65
                          ? 'text-[#B45309] dark:text-[#FBBF24]'
                          : 'text-[#B91C1C] dark:text-[#FCA5A5]'
                    }`}
                  >
                    QA: {latestQaScore}
                  </span>
                </div>
              )}

              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setMobileMenuOpen(false);
                  onGoHome();
                }}
                className="w-full flex items-center gap-2 px-2.5 py-2 text-right text-[#18181B] dark:text-white hover:bg-[#F4F4F2] dark:hover:bg-[#2E2E35] bg-transparent border-0 rounded-none"
              >
                <Home className="w-4 h-4 text-[#52525B] dark:text-[#A1A1AA]" />
                <span>الصفحة الرئيسية</span>
              </button>

              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setMobileMenuOpen(false);
                  onOpenReader();
                }}
                className="w-full flex items-center gap-2 px-2.5 py-2 text-right text-[#18181B] dark:text-white hover:bg-[#F4F4F2] dark:hover:bg-[#2E2E35] bg-transparent border-0 rounded-none"
              >
                <Library className="w-4 h-4 text-[#52525B] dark:text-[#A1A1AA]" />
                <span>تصفح موسوعة الدستور</span>
              </button>

              {hasSessionMessages && (
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setMobileMenuOpen(false);
                    onToggleArticleSearch();
                  }}
                  className="w-full flex items-center gap-2 px-2.5 py-2 text-right text-[#18181B] dark:text-white hover:bg-[#F4F4F2] dark:hover:bg-[#2E2E35] bg-transparent border-0 rounded-none"
                >
                  <Search className="w-4 h-4 text-[#52525B] dark:text-[#A1A1AA]" />
                  <span>بحث داخل المقال</span>
                </button>
              )}

              {dockedArticleActions && (
                <>
                  <div className="my-1 border-t border-[#E4E4E2] dark:border-[#2C2C33]" />
                  <div className="grid grid-cols-2 gap-1 px-1 py-1">
                    <button
                      type="button"
                      disabled={isCurrentSessionBusy}
                      onClick={() => {
                        setMobileMenuOpen(false);
                        dockedArticleActions.onSelectViewMode('clean');
                      }}
                      className={`h-7 px-2 text-[11px] font-bold border-0 rounded-none ${
                        !dockedArticleActions.hasAudit ||
                        dockedArticleActions.isAuditHidden
                          ? 'bg-[#18181B] dark:bg-white text-white dark:text-[#18181B]'
                          : 'bg-[#EBEBEA] dark:bg-[#2E2E35] text-[#52525B] dark:text-[#D4D4D8]'
                      }`}
                    >
                      نشر صافي
                    </button>
                    <button
                      type="button"
                      disabled={
                        isCurrentSessionBusy ||
                        (isBlockedByOtherSession && !dockedArticleActions.hasAudit)
                      }
                      onClick={() => {
                        setMobileMenuOpen(false);
                        dockedArticleActions.onSelectViewMode('audited');
                      }}
                      className={`h-7 px-2 text-[11px] font-bold border-0 rounded-none ${
                        dockedArticleActions.hasAudit &&
                        !dockedArticleActions.isAuditHidden
                          ? 'bg-[#18181B] dark:bg-white text-white dark:text-[#18181B]'
                          : 'bg-[#EBEBEA] dark:bg-[#2E2E35] text-[#52525B] dark:text-[#D4D4D8]'
                      }`}
                    >
                      بتدقيق الوثائق
                    </button>
                  </div>

                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setMobileMenuOpen(false);
                      onHeaderCopy();
                    }}
                    className="w-full flex items-center gap-2 px-2.5 py-2 text-right text-[#18181B] dark:text-white hover:bg-[#F4F4F2] dark:hover:bg-[#2E2E35] bg-transparent border-0 rounded-none"
                  >
                    <Copy className="w-4 h-4 text-[#52525B] dark:text-[#A1A1AA]" />
                    <span>{headerCopied ? 'تم النسخ' : 'نسخ النص'}</span>
                  </button>

                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setMobileMenuOpen(false);
                      onHeaderCopyWord();
                    }}
                    className="w-full flex items-center gap-2 px-2.5 py-2 text-right text-[#18181B] dark:text-white hover:bg-[#F4F4F2] dark:hover:bg-[#2E2E35] bg-transparent border-0 rounded-none"
                  >
                    <WordDocIcon className="w-4 h-4 text-[#52525B] dark:text-[#A1A1AA]" />
                    <span>{headerWordCopied ? 'تم نسخ وورد' : 'نسخ بتنسيق Word'}</span>
                  </button>

                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setMobileMenuOpen(false);
                      onHeaderExportMarkdown();
                    }}
                    className="w-full flex items-center gap-2 px-2.5 py-2 text-right text-[#18181B] dark:text-white hover:bg-[#F4F4F2] dark:hover:bg-[#2E2E35] bg-transparent border-0 rounded-none"
                  >
                    <Download className="w-4 h-4 text-[#52525B] dark:text-[#A1A1AA]" />
                    <span>تصدير Markdown</span>
                  </button>

                  <button
                    type="button"
                    role="menuitem"
                    disabled={headerWordExporting}
                    onClick={() => {
                      setMobileMenuOpen(false);
                      onHeaderDownloadDocx();
                    }}
                    className="w-full flex items-center gap-2 px-2.5 py-2 text-right text-[#18181B] dark:text-white hover:bg-[#F4F4F2] dark:hover:bg-[#2E2E35] bg-transparent border-0 rounded-none disabled:opacity-50"
                  >
                    <WordDownloadIcon className="w-4 h-4 text-[#52525B] dark:text-[#A1A1AA]" />
                    <span>تحميل Word (.docx)</span>
                  </button>

                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setMobileMenuOpen(false);
                      dockedArticleActions.onToggleAudioRead?.();
                    }}
                    className="w-full flex items-center gap-2 px-2.5 py-2 text-right text-[#18181B] dark:text-white hover:bg-[#F4F4F2] dark:hover:bg-[#2E2E35] bg-transparent border-0 rounded-none"
                  >
                    {dockedArticleActions.isAudioPlaying ? (
                      <Pause className="w-4 h-4 text-[#F40009]" />
                    ) : (
                      <Volume2 className="w-4 h-4 text-[#52525B] dark:text-[#A1A1AA]" />
                    )}
                    <span>
                      {dockedArticleActions.isAudioPlaying
                        ? 'إيقاف القراءة الصوتية'
                        : 'استماع صوتي للمقال'}
                    </span>
                  </button>

                  <button
                    type="button"
                    role="menuitem"
                    disabled={hasGlobalActiveJob}
                    onClick={() => {
                      setMobileMenuOpen(false);
                      dockedArticleActions.onRegenerate();
                    }}
                    className="w-full flex items-center gap-2 px-2.5 py-2 text-right text-[#18181B] dark:text-white hover:bg-[#F4F4F2] dark:hover:bg-[#2E2E35] bg-transparent border-0 rounded-none disabled:opacity-45"
                  >
                    <RotateCcw className="w-4 h-4 text-[#52525B] dark:text-[#A1A1AA]" />
                    <span>إعادة التوليد</span>
                  </button>
                </>
              )}

              <div className="my-1 border-t border-[#E4E4E2] dark:border-[#2C2C33]" />
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setMobileMenuOpen(false);
                  onOpenEngineControl();
                }}
                className="w-full flex items-center gap-2 px-2.5 py-2 text-right text-[#18181B] dark:text-white hover:bg-[#F4F4F2] dark:hover:bg-[#2E2E35] bg-transparent border-0 rounded-none"
              >
                <SlidersHorizontal className="w-4 h-4 text-[#52525B] dark:text-[#A1A1AA]" />
                <span>لوحة تحكم المحرك</span>
              </button>
            </div>
          )}
        </div>
      </div>
    </header>
  );
}
