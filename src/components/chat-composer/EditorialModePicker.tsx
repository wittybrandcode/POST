import React from 'react';
import { createPortal } from 'react-dom';
import {
  Check,
  ChevronDown,
  Layers,
  Search,
  Star,
  X,
} from 'lucide-react';
import type { EditorialMode } from '../../types/editorial';
import {
  ALL_EDITORIAL_MODES,
  DEFAULT_PINNED_MODES,
  EDITORIAL_MODE_GROUPS,
  filterModeOptions,
  getEditorialModeOption,
  sanitizePinnedModes,
  type EditorialModeCategoryId,
  type EditorialModeOption,
} from '../../utils/editorialRules';

export const PINNED_MODES_STORAGE_KEY = 'post_pinned_modes_v1';

function readPinnedModes(): EditorialMode[] {
  if (typeof window === 'undefined') return [...DEFAULT_PINNED_MODES];
  try {
    const raw = window.localStorage.getItem(PINNED_MODES_STORAGE_KEY);
    if (!raw) return [...DEFAULT_PINNED_MODES];
    return sanitizePinnedModes(JSON.parse(raw));
  } catch {
    return [...DEFAULT_PINNED_MODES];
  }
}

function writePinnedModes(modes: EditorialMode[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(PINNED_MODES_STORAGE_KEY, JSON.stringify(modes));
  } catch {
    // Storage quota or restricted context
  }
}

interface EditorialModePickerProps {
  value: EditorialMode;
  activeModeOption: EditorialModeOption;
  disabled?: boolean;
  onSelect: (mode: EditorialMode) => void;
}

interface PanelCoords {
  top: number;
  left: number;
  width: number;
  maxHeight: number;
  direction: 'down' | 'up';
  isMobile: boolean;
}

export function EditorialModePicker({
  value,
  activeModeOption,
  disabled = false,
  onSelect,
}: EditorialModePickerProps) {
  const [open, setOpen] = React.useState(false);
  const [searchQuery, setSearchQuery] = React.useState('');
  const [activeCategory, setActiveCategory] = React.useState<
    EditorialModeCategoryId | 'all'
  >('all');
  const [pinnedModes, setPinnedModes] = React.useState<EditorialMode[]>(() =>
    readPinnedModes(),
  );
  const [highlightIndex, setHighlightIndex] = React.useState(0);
  const [coords, setCoords] = React.useState<PanelCoords | null>(null);

  const triggerRef = React.useRef<HTMLButtonElement | null>(null);
  const panelRef = React.useRef<HTMLDivElement | null>(null);
  const searchInputRef = React.useRef<HTMLInputElement | null>(null);
  const listScrollRef = React.useRef<HTMLDivElement | null>(null);

  const filteredOptions = React.useMemo(
    () => filterModeOptions(searchQuery, activeCategory),
    [searchQuery, activeCategory],
  );

  const groupedSections = React.useMemo(() => {
    const allowedSet = new Set(filteredOptions.map((o) => o.value));
    const sourceGroups =
      activeCategory === 'all'
        ? EDITORIAL_MODE_GROUPS
        : EDITORIAL_MODE_GROUPS.filter((g) => g.id === activeCategory);
    return sourceGroups
      .map((g) => ({
        ...g,
        options: g.options.filter((o) => allowedSet.has(o.value)),
      }))
      .filter((g) => g.options.length > 0);
  }, [activeCategory, filteredOptions]);

  const flatVisibleOptions = React.useMemo(
    () => groupedSections.flatMap((g) => g.options),
    [groupedSections],
  );

  const pinnedOptions = React.useMemo(
    () =>
      pinnedModes
        .map((m) => getEditorialModeOption(m))
        .filter((opt): opt is EditorialModeOption => Boolean(opt)),
    [pinnedModes],
  );

  const computeCoords = React.useCallback((): PanelCoords => {
    const viewportW = window.innerWidth;
    const viewportH = window.innerHeight;
    const isMobile = viewportW < 640;
    if (isMobile) {
      return {
        top: 0,
        left: 0,
        width: viewportW,
        maxHeight: Math.round(viewportH * 0.84),
        direction: 'up',
        isMobile: true,
      };
    }

    const btn = triggerRef.current;
    const rect = btn?.getBoundingClientRect() ?? {
      top: 120,
      bottom: 160,
      right: viewportW - 24,
      left: viewportW - 220,
      width: 200,
    };
    const margin = 12;
    const width = Math.min(720, viewportW - margin * 2);
    let left = rect.right - width;
    if (left < margin) left = margin;
    if (left + width > viewportW - margin) {
      left = Math.max(margin, viewportW - width - margin);
    }

    const spaceBelow = viewportH - rect.bottom - margin;
    const spaceAbove = rect.top - margin;
    const openUp = spaceBelow < 460 && spaceAbove > spaceBelow;
    const available = Math.max(320, openUp ? spaceAbove : spaceBelow);
    const maxHeight = Math.min(540, available);

    return {
      top: openUp ? rect.top : rect.bottom + 4,
      left,
      width,
      maxHeight,
      direction: openUp ? 'up' : 'down',
      isMobile: false,
    };
  }, []);

  const closePicker = React.useCallback((returnFocus = true) => {
    setOpen(false);
    setSearchQuery('');
    if (returnFocus) {
      window.requestAnimationFrame(() => {
        triggerRef.current?.focus();
      });
    }
  }, []);

  const handleSelectMode = React.useCallback(
    (nextMode: EditorialMode) => {
      onSelect(nextMode);
      closePicker(true);
    },
    [onSelect, closePicker],
  );

  const togglePin = React.useCallback((modeId: EditorialMode) => {
    setPinnedModes((prev) => {
      const exists = prev.includes(modeId);
      const next = exists
        ? prev.filter((id) => id !== modeId)
        : [...prev, modeId];
      writePinnedModes(next);
      return next;
    });
  }, []);

  // Global Ctrl/Cmd + K shortcut
  React.useEffect(() => {
    const onGlobalKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && (e.key === 'k' || e.key === 'K')) {
        if (disabled) return;
        e.preventDefault();
        setOpen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onGlobalKeyDown);
    return () => window.removeEventListener('keydown', onGlobalKeyDown);
  }, [disabled]);

  React.useEffect(() => {
    if (!open) {
      setCoords(null);
      return;
    }

    const update = () => setCoords(computeCoords());
    update();

    const selectedIdx = flatVisibleOptions.findIndex((o) => o.value === value);
    setHighlightIndex(selectedIdx >= 0 ? selectedIdx : 0);

    window.requestAnimationFrame(() => {
      searchInputRef.current?.focus({ preventScroll: true });
    });

    const handlePointerDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (
        !triggerRef.current?.contains(target) &&
        !panelRef.current?.contains(target)
      ) {
        closePicker(false);
      }
    };

    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        closePicker(true);
      }
    };

    window.addEventListener('resize', update);
    window.addEventListener('scroll', update, true);
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKey);
    return () => {
      window.removeEventListener('resize', update);
      window.removeEventListener('scroll', update, true);
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKey);
    };
  }, [open, computeCoords, closePicker, value]); // eslint-disable-line react-hooks/exhaustive-deps

  React.useEffect(() => {
    if (disabled && open) {
      setOpen(false);
    }
  }, [disabled, open]);

  React.useEffect(() => {
    setHighlightIndex(0);
  }, [searchQuery, activeCategory]);

  React.useEffect(() => {
    if (!open || flatVisibleOptions.length === 0) return;
    const clamped = Math.min(highlightIndex, flatVisibleOptions.length - 1);
    const opt = flatVisibleOptions[clamped];
    if (!opt) return;
    const el = listScrollRef.current?.querySelector<HTMLElement>(
      `[data-mode-option="${opt.value}"]`,
    );
    el?.scrollIntoView({ block: 'nearest' });
  }, [highlightIndex, open, flatVisibleOptions]);

  const handleSearchKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (flatVisibleOptions.length === 0) return;
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setHighlightIndex((prev) => (prev + 1) % flatVisibleOptions.length);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setHighlightIndex(
        (prev) => (prev - 1 + flatVisibleOptions.length) % flatVisibleOptions.length,
      );
    } else if (e.key === 'Enter') {
      e.preventDefault();
      const target =
        flatVisibleOptions[Math.min(highlightIndex, flatVisibleOptions.length - 1)];
      if (target) handleSelectMode(target.value);
    }
  };

  let runningIndex = 0;

  return (
    <div className="relative inline-flex items-center shrink-0">
      <button
        ref={triggerRef}
        id="editorial-mode-select"
        type="button"
        data-testid="editorial-mode-trigger"
        aria-label="نوع المعالجة التحريرية"
        title={`المرجع الدستوري: ${activeModeOption.docHint} (Ctrl+K)`}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls={open ? 'editorial-mode-picker-dialog' : undefined}
        disabled={disabled}
        onClick={() => setOpen((prev) => !prev)}
        className={`post-press inline-flex items-center justify-between gap-2 h-9 px-2.5 text-[13px] min-w-[11.5rem] max-w-[17rem] font-bold rounded-none border-0 focus:outline-none disabled:opacity-55 disabled:cursor-not-allowed ${
          disabled
            ? 'bg-[#DFDFDC] dark:bg-[#202024] text-[#71717A] dark:text-[#52525B]'
            : open
              ? 'bg-[#F40009] text-white hover:bg-[#D60008]'
              : 'bg-transparent text-[#18181B] dark:text-white hover:bg-[#FFFFFF] dark:hover:bg-[#313138]'
        }`}
      >
        <span className="inline-flex items-center gap-2 min-w-0">
          <Layers className="w-4 h-4 shrink-0" strokeWidth={2} aria-hidden="true" />
          <span className="truncate">{activeModeOption.label}</span>
        </span>
        {!disabled && (
          <ChevronDown
            aria-hidden="true"
            className={`w-4 h-4 shrink-0 post-chevron ${
              open ? 'rotate-180 text-white' : 'text-[#18181B] dark:text-white'
            }`}
          />
        )}
      </button>

      {open &&
        coords &&
        createPortal(
          <>
            {coords.isMobile && (
              <div
                aria-hidden="true"
                onClick={() => closePicker(false)}
                className="fixed inset-0 z-40 bg-black/50"
              />
            )}

            <div
              ref={panelRef}
              id="editorial-mode-picker-dialog"
              role="dialog"
              aria-modal={coords.isMobile ? 'true' : undefined}
              aria-label="اختيار الوضع التحريري (25 وضعاً)"
              data-testid="editorial-mode-menu"
              data-mobile={coords.isMobile ? 'true' : 'false'}
              dir="rtl"
              style={
                coords.isMobile
                  ? { maxHeight: `${coords.maxHeight}px` }
                  : {
                      position: 'fixed',
                      left: `${coords.left}px`,
                      width: `${coords.width}px`,
                      maxHeight: `${coords.maxHeight}px`,
                      ...(coords.direction === 'down'
                        ? { top: `${coords.top}px` }
                        : { bottom: `${window.innerHeight - coords.top + 4}px` }),
                    }
              }
              className={`${
                coords.isMobile
                  ? 'fixed inset-x-0 bottom-0 z-50 flex flex-col border-t border-[#DCDCD9] dark:border-[#34343D]'
                  : `z-50 flex flex-col border border-[#DCDCD9] dark:border-[#34343D] shadow-[0_14px_34px_-10px_rgba(24,24,27,0.28)] dark:shadow-[0_16px_38px_-10px_rgba(0,0,0,0.72)] ${
                      coords.direction === 'down'
                        ? 'post-menu-pop-down'
                        : 'post-menu-pop-up'
                    }`
              } bg-[#F6F6F5] dark:bg-[#18181B] text-[#18181B] dark:text-white rounded-none overflow-hidden`}
            >
              {/* Header */}
              <div className="flex items-center justify-between gap-2 px-3.5 py-2.5 border-b border-[#DCDCD9] dark:border-[#2E2E35] shrink-0">
                <div className="flex items-center gap-2 text-[12.5px] font-extrabold min-w-0">
                  <Layers className="w-4 h-4 text-[#F40009] shrink-0" strokeWidth={2} aria-hidden="true" />
                  <span className="truncate">اختيار الوضع التحريري</span>
                  <span className="text-[#71717A] dark:text-[#A1A1AA] font-semibold tabular-nums">
                    · {ALL_EDITORIAL_MODES.length} وضعاً
                  </span>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  {!coords.isMobile && (
                    <span className="text-[10.5px] font-semibold text-[#71717A] dark:text-[#A1A1AA] tracking-wide font-mono">
                      Ctrl/⌘+K
                    </span>
                  )}
                  <button
                    type="button"
                    data-testid="mode-picker-close-btn"
                    onClick={() => closePicker(true)}
                    aria-label="إغلاق منتقي الأوضاع"
                    className="post-press inline-flex items-center justify-center w-7 h-7 bg-transparent hover:bg-[#18181B] hover:text-white dark:hover:bg-white dark:hover:text-[#18181B] text-[#52525B] dark:text-[#A1A1AA] border-0 rounded-none"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>

              {/* Search Bar */}
              <div className="px-3.5 py-2 border-b border-[#DCDCD9] dark:border-[#2E2E35] shrink-0 bg-[#FFFFFF] dark:bg-[#202024]">
                <div className="flex items-center gap-2">
                  <Search
                    className="w-4 h-4 text-[#71717A] dark:text-[#A1A1AA] shrink-0"
                    aria-hidden="true"
                  />
                  <input
                    ref={searchInputRef}
                    type="search"
                    data-testid="mode-picker-search"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    onKeyDown={handleSearchKeyDown}
                    placeholder="ابحث بالاسم أو الغرض (مثال: قانون، بودكاست، خيط، timeline…)"
                    aria-label="البحث في الأوضاع التحريرية"
                    className="w-full h-8 bg-transparent text-[13px] text-[#18181B] dark:text-white placeholder:text-[#71717A] dark:placeholder:text-[#8E8E98] focus:outline-none"
                  />
                  {searchQuery && (
                    <button
                      type="button"
                      onClick={() => {
                        setSearchQuery('');
                        searchInputRef.current?.focus();
                      }}
                      aria-label="مسح نص البحث"
                      className="text-[11px] font-bold text-[#71717A] hover:text-[#18181B] dark:hover:text-white px-1.5"
                    >
                      مسح
                    </button>
                  )}
                </div>
              </div>

              {/* Pinned Favorites Strip (inline unboxed links separated by ·) */}
              {pinnedOptions.length > 0 && !searchQuery.trim() && (
                <div
                  data-testid="mode-picker-favorites"
                  className="px-3.5 py-2 border-b border-[#DCDCD9] dark:border-[#2E2E35] shrink-0 flex flex-nowrap sm:flex-wrap overflow-x-auto sm:overflow-visible whitespace-nowrap items-center gap-x-1.5 gap-y-1 text-[11.5px]"
                >
                  <span className="inline-flex items-center gap-1 text-[#71717A] dark:text-[#A1A1AA] font-bold ml-1 shrink-0">
                    <Star className="w-3 h-3 text-[#F40009] fill-[#F40009]" aria-hidden="true" />
                    <span>المثبّتة:</span>
                  </span>
                  {pinnedOptions.map((opt, idx) => (
                    <React.Fragment key={opt.value}>
                      {idx > 0 && (
                        <span className="text-[#A1A1AA] dark:text-[#52525B]" aria-hidden="true">
                          ·
                        </span>
                      )}
                      <button
                        type="button"
                        data-testid={`pinned-mode-${opt.value}`}
                        onClick={() => handleSelectMode(opt.value)}
                        className={`post-press inline-flex items-center gap-1 px-1 py-0.5 border-0 rounded-none transition-colors ${
                          value === opt.value
                            ? 'text-[#F40009] font-extrabold underline underline-offset-4'
                            : 'text-[#18181B] dark:text-white font-semibold hover:text-[#F40009]'
                        }`}
                      >
                        <span>{opt.label.split(' (')[0]}</span>
                      </button>
                    </React.Fragment>
                  ))}
                </div>
              )}

              {/* Mobile Horizontal Category Tabs */}
              {coords.isMobile && (
                <div
                  role="tablist"
                  aria-label="فئات الأوضاع التحريرية"
                  className="flex items-center gap-0 overflow-x-auto border-b border-[#DCDCD9] dark:border-[#2E2E35] shrink-0 bg-[#EBEBEA] dark:bg-[#202024]"
                >
                  <button
                    type="button"
                    role="tab"
                    aria-selected={activeCategory === 'all'}
                    onClick={() => setActiveCategory('all')}
                    className={`px-3 h-10 text-[12px] font-bold whitespace-nowrap shrink-0 border-0 rounded-none ${
                      activeCategory === 'all'
                        ? 'bg-[#18181B] text-white dark:bg-white dark:text-[#18181B]'
                        : 'text-[#52525B] dark:text-[#A1A1AA]'
                    }`}
                  >
                    الكل ({ALL_EDITORIAL_MODES.length})
                  </button>
                  {EDITORIAL_MODE_GROUPS.map((g) => (
                    <button
                      key={g.id}
                      type="button"
                      role="tab"
                      aria-selected={activeCategory === g.id}
                      onClick={() => setActiveCategory(g.id)}
                      className={`px-3 h-10 text-[12px] font-bold whitespace-nowrap shrink-0 border-0 rounded-none ${
                        activeCategory === g.id
                          ? 'bg-[#18181B] text-white dark:bg-white dark:text-[#18181B]'
                          : 'text-[#52525B] dark:text-[#A1A1AA]'
                      }`}
                    >
                      {g.shortLabel} ({g.options.length})
                    </button>
                  ))}
                </div>
              )}

              {/* Body */}
              <div className="flex flex-1 min-h-0 overflow-hidden">
                {/* Desktop Category Rail */}
                {!coords.isMobile && (
                  <nav
                    aria-label="الفئات التحريرية"
                    className="w-[216px] shrink-0 border-l border-[#DCDCD9] dark:border-[#2E2E35] overflow-y-auto bg-[#EBEBEA]/60 dark:bg-[#202024]/70"
                  >
                    <div className="px-3 pt-2.5 pb-1 text-[10px] font-extrabold text-[#71717A] dark:text-[#A1A1AA] tracking-wide">
                      الفئات التحريرية
                    </div>
                    <button
                      type="button"
                      data-testid="mode-category-all"
                      onClick={() => setActiveCategory('all')}
                      className={`w-full px-3 py-2 text-right flex items-center justify-between text-[12.5px] border-0 rounded-none ${
                        activeCategory === 'all'
                          ? 'bg-[#18181B] text-white dark:bg-white dark:text-[#18181B] font-bold'
                          : 'bg-transparent text-[#18181B] dark:text-white font-semibold hover:bg-[#FFFFFF] dark:hover:bg-[#2B2B32]'
                      }`}
                    >
                      <span>الكل</span>
                      <span className="tabular-nums text-[11px] opacity-80">
                        {ALL_EDITORIAL_MODES.length}
                      </span>
                    </button>
                    {EDITORIAL_MODE_GROUPS.map((g) => {
                      const active = activeCategory === g.id;
                      return (
                        <button
                          key={g.id}
                          type="button"
                          data-testid={`mode-category-${g.id}`}
                          onClick={() => setActiveCategory(g.id)}
                          className={`w-full px-3 py-2 text-right flex items-center justify-between gap-2 text-[12.5px] border-0 border-t border-[#DCDCD9]/60 dark:border-[#2E2E35]/60 rounded-none ${
                            active
                              ? 'bg-[#18181B] text-white dark:bg-white dark:text-[#18181B] font-bold'
                              : 'bg-transparent text-[#18181B] dark:text-white font-semibold hover:bg-[#FFFFFF] dark:hover:bg-[#2B2B32]'
                          }`}
                        >
                          <span className="truncate">{g.label}</span>
                          <span className="tabular-nums text-[11px] opacity-80 shrink-0">
                            {g.options.length}
                          </span>
                        </button>
                      );
                    })}
                  </nav>
                )}

                {/* Modes List */}
                <div
                  ref={listScrollRef}
                  role="listbox"
                  aria-label="قائمة الأوضاع التحريرية"
                  className="flex-1 min-w-0 overflow-y-auto divide-y divide-[#DCDCD9] dark:divide-[#2E2E35]"
                >
                  {groupedSections.length === 0 ? (
                    <div
                      data-testid="mode-picker-empty"
                      className="px-4 py-10 text-center space-y-2"
                    >
                      <p className="text-[13px] font-bold text-[#18181B] dark:text-white">
                        لا توجد أوضاع مطابقة لبحثك «{searchQuery}»
                      </p>
                      <p className="text-[12px] text-[#71717A] dark:text-[#A1A1AA]">
                        جرّب البحث بكلمة مثل: مقال، قانون، بودكاست، خيط، بيانات، أو timeline.
                      </p>
                      <button
                        type="button"
                        onClick={() => {
                          setSearchQuery('');
                          setActiveCategory('all');
                          searchInputRef.current?.focus();
                        }}
                        className="mt-1 h-8 px-3 text-[12px] font-bold bg-[#18181B] dark:bg-white text-white dark:text-[#18181B] border-0 rounded-none"
                      >
                        عرض جميع الأوضاع (25)
                      </button>
                    </div>
                  ) : (
                    groupedSections.map((group) => (
                      <section key={group.id}>
                        <div className="sticky top-0 z-10 px-3.5 py-1.5 text-[10.5px] font-extrabold text-[#52525B] dark:text-[#A1A1AA] bg-[#EBEBEA] dark:bg-[#232329] border-b border-[#DCDCD9] dark:border-[#2E2E35] flex items-center justify-between">
                          <span>{group.label}</span>
                          <span className="tabular-nums opacity-75">
                            {group.options.length}
                          </span>
                        </div>

                        <div className="divide-y divide-[#E6E6E3] dark:divide-[#26262D]">
                          {group.options.map((opt) => {
                            const idx = runningIndex++;
                            const isSelected = opt.value === value;
                            const isHighlighted = idx === highlightIndex;
                            const isPinned = pinnedModes.includes(opt.value);

                            return (
                              <div
                                key={opt.value}
                                data-mode-option={opt.value}
                                onMouseEnter={() => setHighlightIndex(idx)}
                                className={`flex items-stretch transition-colors ${
                                  isSelected
                                    ? 'bg-[#F40009] text-white'
                                    : isHighlighted
                                      ? 'bg-[#FFFFFF] dark:bg-[#26262D] text-[#18181B] dark:text-white'
                                      : 'bg-transparent text-[#18181B] dark:text-white hover:bg-[#FFFFFF] dark:hover:bg-[#26262D]'
                                }`}
                              >
                                <button
                                  type="button"
                                  role="option"
                                  aria-selected={isSelected}
                                  data-value={opt.value}
                                  data-testid={`mode-option-${opt.value}`}
                                  onClick={() => handleSelectMode(opt.value)}
                                  className="flex-1 min-w-0 min-h-[52px] px-3.5 py-2 text-right flex flex-col justify-center gap-0.5 border-0 rounded-none bg-transparent focus:outline-none"
                                >
                                  <div className="flex items-center justify-between gap-2">
                                    <span className="text-[13px] font-bold truncate inline-flex items-center gap-1.5">
                                      {isSelected && (
                                        <Check className="w-3.5 h-3.5 shrink-0" strokeWidth={2.5} aria-hidden="true" />
                                      )}
                                      <span>{opt.label}</span>
                                    </span>
                                    <span
                                      className={`hidden sm:inline text-[10.5px] font-mono shrink-0 ${
                                        isSelected
                                          ? 'text-white/85'
                                          : 'text-[#71717A] dark:text-[#A1A1AA]'
                                      }`}
                                    >
                                      {opt.value}
                                    </span>
                                  </div>
                                  <span
                                    className={`text-[11.5px] truncate ${
                                      isSelected
                                        ? 'text-white/90'
                                        : 'text-[#52525B] dark:text-[#A1A1AA]'
                                    }`}
                                  >
                                    {opt.shortDesc}
                                  </span>
                                </button>

                                <button
                                  type="button"
                                  data-testid={`pin-mode-${opt.value}`}
                                  aria-pressed={isPinned}
                                  aria-label={
                                    isPinned
                                      ? `إزالة ${opt.label} من المفضّلة`
                                      : `تثبيت ${opt.label} في المفضّلة`
                                  }
                                  title={isPinned ? 'إزالة من المفضّلة' : 'تثبيت في المفضّلة'}
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    togglePin(opt.value);
                                  }}
                                  className={`post-press w-10 shrink-0 inline-flex items-center justify-center border-0 border-r rounded-none focus:outline-none ${
                                    isSelected
                                      ? 'border-white/20 text-white hover:bg-[#D60008]'
                                      : 'border-[#E6E6E3] dark:border-[#2E2E35] text-[#71717A] dark:text-[#A1A1AA] hover:text-[#F40009]'
                                  }`}
                                >
                                  <Star
                                    className={`w-3.5 h-3.5 ${
                                      isPinned
                                        ? isSelected
                                          ? 'fill-white text-white'
                                          : 'fill-[#F40009] text-[#F40009]'
                                        : ''
                                    }`}
                                    aria-hidden="true"
                                  />
                                </button>
                              </div>
                            );
                          })}
                        </div>
                      </section>
                    ))
                  )}
                </div>
              </div>
            </div>
          </>,
          document.body,
        )}
    </div>
  );
}
