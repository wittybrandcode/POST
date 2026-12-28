import React from 'react';
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Menu,
  Moon,
  Search,
  Sun,
  X,
} from 'lucide-react';
import { useWorkspaceUI } from '../../context/WorkspaceUIContext';
import { useRules } from '../../features/constitution';
import type { EditorialRuleFile } from '../../types/editorial';
import {
  countConstitutionSummary,
  getFlatOrderedReaderDocs,
  getPreviousAndNextRules,
  groupRulesByLayer,
  loadReaderFontSize,
  saveReaderFontSize,
  searchConstitutionDocs,
  type ReaderFontSize,
} from '../../utils/constitutionReader';
import { resolveEditorialDocFromCitation } from '../../utils/editorialRules';
import { ReaderArticleView } from './ReaderArticleView';
import { ReaderHomeView } from './ReaderHomeView';
import { ReaderSearchResults } from './ReaderSearchResults';
import { ReaderSidebar } from './ReaderSidebar';

interface ConstitutionReaderModalProps {
  open: boolean;
  initialRuleId: string | null;
  onClose: () => void;
}

const FONT_ORDER: ReaderFontSize[] = ['sm', 'md', 'lg'];

export function ConstitutionReaderModal({
  open,
  initialRuleId,
  onClose,
}: ConstitutionReaderModalProps) {
  const { effectiveRules: rules } = useRules();
  const ui = useWorkspaceUI();

  const [history, setHistory] = React.useState<Array<string | null>>([
    initialRuleId,
  ]);
  const [historyIndex, setHistoryIndex] = React.useState(0);
  const [searchQuery, setSearchQuery] = React.useState('');
  const [mobileNavOpen, setMobileNavOpen] = React.useState(false);
  const [fontSize, setFontSize] = React.useState<ReaderFontSize>(() =>
    loadReaderFontSize(),
  );
  const [readProgress, setReadProgress] = React.useState(0);

  const searchInputRef = React.useRef<HTMLInputElement | null>(null);
  const scrollRef = React.useRef<HTMLDivElement | null>(null);

  // Sync when reopened with a specific target document
  React.useEffect(() => {
    if (!open) return;
    setHistory([initialRuleId]);
    setHistoryIndex(0);
    setSearchQuery('');
    setMobileNavOpen(false);
  }, [initialRuleId, open]);

  React.useEffect(() => {
    saveReaderFontSize(fontSize);
  }, [fontSize]);

  const activeRuleId = history[historyIndex] ?? null;

  const groups = React.useMemo(() => groupRulesByLayer(rules), [rules]);
  const orderedDocs = React.useMemo(
    () => getFlatOrderedReaderDocs(rules),
    [rules],
  );
  const summary = React.useMemo(() => countConstitutionSummary(rules), [rules]);

  const activeRule = React.useMemo(
    () =>
      activeRuleId
        ? rules.find((r) => r.id === activeRuleId) ?? null
        : null,
    [activeRuleId, rules],
  );

  const searchHits = React.useMemo(
    () =>
      searchQuery.trim().length >= 2
        ? searchConstitutionDocs(rules, searchQuery)
        : [],
    [rules, searchQuery],
  );

  const { prev, next } = React.useMemo(
    () => getPreviousAndNextRules(orderedDocs, activeRule?.id ?? null),
    [activeRule?.id, orderedDocs],
  );

  const navigateTo = React.useCallback(
    (nextId: string | null) => {
      setSearchQuery('');
      setMobileNavOpen(false);
      setHistory((prevHist) => {
        const current = prevHist[historyIndex] ?? null;
        if (current === nextId) return prevHist;
        const sliced = prevHist.slice(0, historyIndex + 1);
        return [...sliced, nextId];
      });
      setHistoryIndex((idx) => {
        const current = history[idx] ?? null;
        return current === nextId ? idx : idx + 1;
      });
      if (scrollRef.current) {
        scrollRef.current.scrollTo({ top: 0 });
      }
      setReadProgress(0);
    },
    [history, historyIndex],
  );

  const handleSelectRule = React.useCallback(
    (rule: EditorialRuleFile) => navigateTo(rule.id),
    [navigateTo],
  );

  const handleOpenDocRef = React.useCallback(
    (docRef: string) => {
      const resolved = resolveEditorialDocFromCitation(docRef, rules);
      if (resolved) {
        navigateTo(resolved.id);
      }
    },
    [navigateTo, rules],
  );

  const canGoBack = historyIndex > 0;
  const canGoForward = historyIndex < history.length - 1;

  const goBack = React.useCallback(() => {
    if (!canGoBack) return;
    setHistoryIndex((i) => i - 1);
    setSearchQuery('');
    scrollRef.current?.scrollTo({ top: 0 });
  }, [canGoBack]);

  const goForward = React.useCallback(() => {
    if (!canGoForward) return;
    setHistoryIndex((i) => i + 1);
    setSearchQuery('');
    scrollRef.current?.scrollTo({ top: 0 });
  }, [canGoForward]);

  const stepFont = (dir: -1 | 1) => {
    setFontSize((curr) => {
      const idx = FONT_ORDER.indexOf(curr);
      const nextIdx = Math.max(0, Math.min(FONT_ORDER.length - 1, idx + dir));
      return FONT_ORDER[nextIdx];
    });
  };

  // Keyboard shortcuts: Esc closes, / or Ctrl+K focuses search
  React.useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (searchQuery) {
          setSearchQuery('');
        } else if (mobileNavOpen) {
          setMobileNavOpen(false);
        } else {
          onClose();
        }
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        searchInputRef.current?.focus();
        return;
      }
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (e.key === '/' && tag !== 'INPUT' && tag !== 'TEXTAREA') {
        e.preventDefault();
        searchInputRef.current?.focus();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [mobileNavOpen, onClose, open, searchQuery]);

  // Reading progress hairline
  React.useEffect(() => {
    const el = scrollRef.current;
    if (!el || !open) return;
    const onScroll = () => {
      const scrollable = el.scrollHeight - el.clientHeight;
      if (scrollable <= 24) {
        setReadProgress(0);
        return;
      }
      setReadProgress(Math.min(100, Math.max(0, (el.scrollTop / scrollable) * 100)));
    };
    el.addEventListener('scroll', onScroll, { passive: true });
    onScroll();
    return () => el.removeEventListener('scroll', onScroll);
  }, [activeRuleId, open, searchQuery]);

  if (!open) return null;

  const showingSearch = searchQuery.trim().length >= 2;

  return (
    <div
      dir="rtl"
      role="dialog"
      aria-modal="true"
      aria-label="موسوعة الدستور التحريري — وضع القراءة"
      data-testid="constitution-reader-modal"
      className="post-backdrop-in fixed inset-0 z-[60] flex flex-col bg-[#FFFFFF] dark:bg-[#141418] text-[#18181B] dark:text-[#F4F4F5]"
    >
      {/* Slim minimal reading header — zero management controls */}
      <header className="relative h-12 shrink-0 px-3 sm:px-5 bg-[#FAFAF9] dark:bg-[#18181D] border-b border-[#EAEAE6] dark:border-[#26262C] flex items-center justify-between gap-2 sm:gap-4">
        <div className="flex items-center gap-1.5 sm:gap-2 min-w-0 shrink-0">
          <button
            type="button"
            onClick={() => setMobileNavOpen((p) => !p)}
            aria-label="فتح فهرس الدستور"
            className="lg:hidden inline-flex items-center justify-center w-8 h-8 text-[#3F3F46] dark:text-[#D4D4D8] hover:bg-[#EFEFED] dark:hover:bg-[#27272E] bg-transparent border-0 rounded-none cursor-pointer"
          >
            <Menu className="w-4 h-4" aria-hidden="true" />
          </button>

          <button
            type="button"
            onClick={() => navigateTo(null)}
            className="inline-flex items-center gap-2 bg-transparent border-0 p-0 cursor-pointer shrink-0"
          >
            <BookOpen className="w-4 h-4 text-[#F40009]" aria-hidden="true" />
            <span className="hidden sm:inline text-[13.5px] font-extrabold text-[#18181B] dark:text-white whitespace-nowrap">
              موسوعة الدستور
            </span>
          </button>

          <div className="hidden md:flex items-center gap-0.5 mr-2">
            <button
              type="button"
              disabled={!canGoBack}
              onClick={goBack}
              aria-label="الوثيقة السابقة في السجل"
              title="رجوع"
              className="w-7 h-7 inline-flex items-center justify-center text-[#52525B] dark:text-[#A1A1AA] hover:text-[#18181B] dark:hover:text-white disabled:opacity-30 disabled:cursor-not-allowed bg-transparent border-0 cursor-pointer"
            >
              <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
            <button
              type="button"
              disabled={!canGoForward}
              onClick={goForward}
              aria-label="الوثيقة التالية في السجل"
              title="تقدم"
              className="w-7 h-7 inline-flex items-center justify-center text-[#52525B] dark:text-[#A1A1AA] hover:text-[#18181B] dark:hover:text-white disabled:opacity-30 disabled:cursor-not-allowed bg-transparent border-0 cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          </div>
        </div>

        {/* Center quiet encyclopedia search */}
        <label className="relative flex-1 max-w-md flex items-center min-w-0">
          <Search
            className="w-3.5 h-3.5 text-[#9CA3AF] absolute right-3 pointer-events-none"
            aria-hidden="true"
          />
          <input
            ref={searchInputRef}
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            data-testid="reader-search-input"
            placeholder="ابحث في مواد الدستور والمعاجم..."
            className="w-full h-8 pr-9 pl-3 bg-[#FFFFFF] dark:bg-[#101014] border border-[#E4E4E2] dark:border-[#2C2C34] focus:border-[#A1A1AA] dark:focus:border-[#52525B] text-[12.5px] text-[#18181B] dark:text-white placeholder:text-[#9CA3AF] outline-none rounded-none transition-colors"
          />
        </label>

        {/* Quiet reading utilities */}
        <div className="flex items-center gap-1 shrink-0">
          <div className="hidden sm:flex items-center border border-[#EAEAE6] dark:border-[#26262C] bg-[#FFFFFF] dark:bg-[#141418]">
            <button
              type="button"
              onClick={() => stepFont(-1)}
              disabled={fontSize === 'sm'}
              aria-label="تصغير حجم الخط"
              title="تصغير الخط"
              className="w-7 h-7 text-[11px] font-bold text-[#3F3F46] dark:text-[#D4D4D8] hover:bg-[#F4F4F2] dark:hover:bg-[#24242A] disabled:opacity-30 bg-transparent border-0 cursor-pointer"
            >
              أ−
            </button>
            <button
              type="button"
              onClick={() => stepFont(1)}
              disabled={fontSize === 'lg'}
              aria-label="تكبير حجم الخط"
              title="تكبير الخط"
              className="w-7 h-7 text-[12.5px] font-bold text-[#3F3F46] dark:text-[#D4D4D8] hover:bg-[#F4F4F2] dark:hover:bg-[#24242A] disabled:opacity-30 bg-transparent border-0 border-r border-[#EAEAE6] dark:border-[#26262C] cursor-pointer"
            >
              أ+
            </button>
          </div>

          <button
            type="button"
            onClick={ui.toggleTheme}
            aria-label={ui.uiTheme === 'dark' ? 'الوضع النهاري' : 'الوضع الداكن'}
            title={ui.uiTheme === 'dark' ? 'الوضع النهاري' : 'الوضع الداكن'}
            className="w-8 h-8 inline-flex items-center justify-center text-[#52525B] dark:text-[#A1A1AA] hover:text-[#18181B] dark:hover:text-white hover:bg-[#EFEFED] dark:hover:bg-[#27272E] bg-transparent border-0 rounded-none cursor-pointer"
          >
            {ui.uiTheme === 'dark' ? (
              <Sun className="w-4 h-4" aria-hidden="true" />
            ) : (
              <Moon className="w-4 h-4" aria-hidden="true" />
            )}
          </button>

          <button
            type="button"
            onClick={onClose}
            data-testid="reader-close-btn"
            aria-label="إغلاق موسوعة الدستور"
            title="إغلاق (Esc)"
            className="w-8 h-8 inline-flex items-center justify-center text-[#18181B] dark:text-white bg-[#EFEFED] dark:bg-[#27272E] hover:bg-[#18181B] hover:text-white dark:hover:bg-white dark:hover:text-[#18181B] border-0 rounded-none cursor-pointer transition-colors"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        {/* Hairline reading progress indicator */}
        {!showingSearch && activeRule && readProgress > 0 && (
          <span
            aria-hidden="true"
            className="pointer-events-none absolute bottom-0 right-0 h-[2px] bg-[#F40009] transition-[width] duration-100"
            style={{ width: `${readProgress}%` }}
          />
        )}
      </header>

      {/* Main body: Right chapter rail + centered calm reading canvas */}
      <div className="relative flex-1 min-h-0 flex overflow-hidden">
        {/* Desktop right rail */}
        <aside className="hidden lg:block w-[264px] shrink-0 bg-[#FAFAF9] dark:bg-[#17171C] border-l border-[#EAEAE6] dark:border-[#26262C]">
          <ReaderSidebar
            groups={groups}
            activeRuleId={showingSearch ? null : activeRule?.id ?? null}
            onSelectHome={() => navigateTo(null)}
            onSelectRule={handleSelectRule}
          />
        </aside>

        {/* Mobile slide-over chapter drawer */}
        {mobileNavOpen && (
          <div
            className="lg:hidden fixed inset-0 z-10 bg-black/50"
            onClick={() => setMobileNavOpen(false)}
          >
            <aside
              onClick={(e) => e.stopPropagation()}
              className="w-[276px] max-w-[85vw] h-full bg-[#FAFAF9] dark:bg-[#17171C] border-l border-[#EAEAE6] dark:border-[#26262C] shadow-xl"
            >
              <ReaderSidebar
                groups={groups}
                activeRuleId={showingSearch ? null : activeRule?.id ?? null}
                onSelectHome={() => navigateTo(null)}
                onSelectRule={handleSelectRule}
              />
            </aside>
          </div>
        )}

        {/* Dominant centered reading viewport */}
        <main
          ref={scrollRef}
          className="flex-1 min-w-0 overflow-y-auto scroll-smooth bg-[#FFFFFF] dark:bg-[#141418]"
        >
          {showingSearch ? (
            <ReaderSearchResults
              query={searchQuery.trim()}
              hits={searchHits}
              onSelectRule={handleSelectRule}
              onClearSearch={() => setSearchQuery('')}
            />
          ) : activeRule ? (
            <ReaderArticleView
              rule={activeRule}
              allRules={rules}
              prevRule={prev}
              nextRule={next}
              fontSize={fontSize}
              onSelectRule={handleSelectRule}
              onOpenDocRef={handleOpenDocRef}
              scrollContainerRef={scrollRef}
            />
          ) : (
            <ReaderHomeView
              groups={groups}
              summary={summary}
              onSelectRule={handleSelectRule}
            />
          )}
        </main>
      </div>
    </div>
  );
}
