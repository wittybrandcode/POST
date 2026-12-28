import React from 'react';
import {
  Check,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  Palette,
  Pause,
  Play,
  RefreshCw,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import {
  type BackdropItem,
  type BackdropPool,
  type BackdropPreferences,
  type RotationIntervalSec,
  type RotationMode,
  ROTATION_INTERVAL_OPTIONS,
  formatIntervalLabel,
  getBackdropsByPool,
  getSafeExternalHttpsUrl,
} from '../../utils/studioBackdrop';
import { PHOTO_BACKDROP_URLS } from './backdropMedia';
import { ProceduralBackdrop } from './ProceduralBackdrop';

interface BackdropControlsBarProps {
  prefs: BackdropPreferences;
  activeBackdrop: BackdropItem;
  remoteBackdrops?: readonly BackdropItem[];
  remoteLoading?: boolean;
  onRefreshRemote?: () => void;
  isDark: boolean;
  onSelectBackdrop: (id: string) => void;
  onStepBackdrop: (step: 1 | -1) => void;
  onSetPool: (pool: BackdropPool) => void;
  onSetRotationMode: (mode: RotationMode) => void;
  onSetIntervalSec: (sec: RotationIntervalSec) => void;
  onTogglePaused: () => void;
  onSetOverlayDim: (dim: number) => void;
  onSetBlurPx: (blur: number) => void;
}

const FILTER_TABS: readonly { id: BackdropPool; label: string }[] = [
  { id: 'photo', label: 'صور' },
  { id: 'procedural', label: 'مبرمجة' },
  { id: 'gradient', label: 'ألوان' },
  { id: 'all', label: 'الكل' },
];

const ROTATION_MODES: readonly { id: RotationMode; label: string }[] = [
  { id: 'fixed', label: 'ثابت' },
  { id: 'interval', label: 'كل مدة' },
  { id: 'on_open', label: 'عند كل فتح' },
];

const POOL_CHOICES: readonly { id: BackdropPool; label: string }[] = [
  { id: 'photo', label: 'الصور' },
  { id: 'procedural', label: 'المبرمجة' },
  { id: 'gradient', label: 'الألوان' },
  { id: 'all', label: 'الكل' },
];

export const BackdropControlsBar: React.FC<BackdropControlsBarProps> = ({
  prefs,
  activeBackdrop,
  remoteBackdrops = [],
  remoteLoading = false,
  onRefreshRemote,
  isDark,
  onSelectBackdrop,
  onStepBackdrop,
  onSetPool,
  onSetRotationMode,
  onSetIntervalSec,
  onTogglePaused,
  onSetOverlayDim,
  onSetBlurPx,
}) => {
  const [panelOpen, setPanelOpen] = React.useState(false);
  const [activeTab, setActiveTab] = React.useState<BackdropPool>(() =>
    activeBackdrop.kind === 'solid' ? 'gradient' : activeBackdrop.kind,
  );
  const triggerRef = React.useRef<HTMLButtonElement | null>(null);
  const panelRef = React.useRef<HTMLDivElement | null>(null);

  React.useEffect(() => {
    if (!panelOpen) return;
    const handlePointerDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (
        panelRef.current &&
        !panelRef.current.contains(target) &&
        triggerRef.current &&
        !triggerRef.current.contains(target)
      ) {
        setPanelOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        setPanelOpen(false);
      }
    };
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [panelOpen]);

  const displayedItems = React.useMemo(
    () => getBackdropsByPool(activeTab, remoteBackdrops),
    [activeTab, remoteBackdrops],
  );

  const tabCounts = React.useMemo(
    () => ({
      photo: getBackdropsByPool('photo', remoteBackdrops).length,
      procedural: getBackdropsByPool('procedural', remoteBackdrops).length,
      gradient: getBackdropsByPool('gradient', remoteBackdrops).length,
      all: getBackdropsByPool('all', remoteBackdrops).length,
      solid: 0,
    }),
    [remoteBackdrops],
  );

  const activeSourceHref = React.useMemo(
    () => getSafeExternalHttpsUrl(activeBackdrop.pageUrl),
    [activeBackdrop.pageUrl],
  );

  const normalizedPool: BackdropPool =
    prefs.pool === 'solid' ? 'gradient' : prefs.pool;

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        data-testid="backdrop-picker-btn"
        aria-expanded={panelOpen}
        aria-haspopup="dialog"
        aria-label="اختيار الخلفية وإعدادات التبديل"
        title={`الخلفيات: ${activeBackdrop.titleAr}`}
        onClick={() => setPanelOpen((prev) => !prev)}
        style={{ animationDelay: '85ms' }}
        className={`post-btn-pop post-press inline-flex items-center justify-center w-9 h-9 rounded-none border transition-colors shrink-0 drop-shadow-[0_1px_2px_rgba(255,255,255,0.6)] dark:drop-shadow-[0_1px_3px_rgba(0,0,0,0.72)] ${
          panelOpen
            ? 'bg-[#18181B] border-[#18181B] text-white dark:bg-white dark:border-white dark:text-[#18181B]'
            : 'bg-transparent border-transparent hover:bg-[#FFFFFF]/88 hover:border-[#D4D4D2] dark:hover:bg-[#313138]/88 dark:hover:border-[#3F3F46] text-[#18181B]/90 dark:text-white/90 hover:text-[#18181B] dark:hover:text-white'
        }`}
      >
        <Palette className="w-[17px] h-[17px]" strokeWidth={1.9} aria-hidden="true" />
      </button>

      {panelOpen && (
        <div
          dir="rtl"
          className="fixed bottom-5 inset-x-0 z-30 flex justify-center pointer-events-none px-3"
        >
          <div
            ref={panelRef}
            role="dialog"
            aria-label="اختيار الخلفيات وإعدادات التبديل"
            data-testid="backdrop-picker-panel"
            className="post-menu-pop-up pointer-events-auto w-[calc(100vw-24px)] max-w-[468px] sm:max-w-[760px] max-h-[calc(100dvh-40px)] flex flex-col rounded-none bg-[#FFFFFF]/96 dark:bg-[#18181B]/95 backdrop-blur-md border border-[#18181B]/18 dark:border-white/18 text-[#18181B] dark:text-[#F4F4F5] shadow-[0_18px_48px_rgba(0,0,0,0.22)] dark:shadow-[0_20px_56px_rgba(0,0,0,0.58)] overflow-hidden"
          >
          {/* Header */}
          <div className="flex items-center justify-between gap-2 px-3.5 py-2 border-b border-[#18181B]/10 dark:border-white/10 shrink-0">
            <div className="flex items-center gap-2 min-w-0">
              <SlidersHorizontal
                className="w-3.5 h-3.5 text-[#F40009] shrink-0"
                strokeWidth={2}
                aria-hidden="true"
              />
              <span className="text-[12px] font-bold tracking-tight">
                خلفيات الشاشة والتبديل التلقائي
              </span>
            </div>
            <div className="flex items-center gap-1 shrink-0">
              {onRefreshRemote && (
                <button
                  type="button"
                  onClick={onRefreshRemote}
                  disabled={remoteLoading}
                  data-testid="backdrop-refresh-remote-btn"
                  aria-label="تحديث صور اليوم من Bing وWikimedia"
                  title="تحديث صور اليوم من Bing وWikimedia"
                  className="post-press inline-flex items-center justify-center w-7 h-7 rounded-none text-[#52525B] dark:text-[#A1A1AA] hover:text-[#18181B] dark:hover:text-white hover:bg-[#18181B]/6 dark:hover:bg-white/10 transition-colors shrink-0 disabled:opacity-50"
                >
                  <RefreshCw
                    className={`w-3.5 h-3.5 ${remoteLoading ? 'animate-spin' : ''}`}
                    strokeWidth={2}
                    aria-hidden="true"
                  />
                </button>
              )}
              <button
                type="button"
                onClick={() => setPanelOpen(false)}
                aria-label="إغلاق لوحة الخلفيات"
                className="post-press inline-flex items-center justify-center w-7 h-7 rounded-none text-[#52525B] dark:text-[#A1A1AA] hover:text-[#18181B] dark:hover:text-white hover:bg-[#18181B]/6 dark:hover:bg-white/10 transition-colors shrink-0"
              >
                <X className="w-4 h-4" strokeWidth={2} aria-hidden="true" />
              </button>
            </div>
          </div>

          {/* Scrollable Body */}
          <div className="flex-1 overflow-y-auto px-3.5 py-2.5 space-y-2.5">
            {/* Category Tabs */}
            <div
              role="tablist"
              aria-label="تصنيف الخلفيات"
              className="grid grid-cols-4 gap-px bg-[#18181B]/12 dark:bg-white/12 border border-[#18181B]/12 dark:border-white/12"
            >
              {FILTER_TABS.map((tab) => {
                const selected = activeTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={selected}
                    data-testid={`backdrop-tab-${tab.id}`}
                    onClick={() => setActiveTab(tab.id)}
                    className={`h-7 px-1.5 text-[11px] font-bold rounded-none transition-colors flex items-center justify-center gap-1 ${
                      selected
                        ? 'bg-[#18181B] text-white dark:bg-white dark:text-[#18181B]'
                        : 'bg-[#FFFFFF] dark:bg-[#202024] text-[#52525B] dark:text-[#A1A1AA] hover:text-[#18181B] dark:hover:text-white hover:bg-[#F6F6F5] dark:hover:bg-[#27272C]'
                    }`}
                  >
                    <span>{tab.label}</span>
                    <span className="font-mono text-[10px] opacity-70">
                      {tabCounts[tab.id]}
                    </span>
                  </button>
                );
              })}
            </div>

            {/* Thumbnail Grid */}
            <div className="grid grid-cols-2 sm:grid-cols-6 gap-2 max-h-[240px] sm:max-h-[108px] overflow-y-auto pe-0.5">
              {displayedItems.map((item) => {
                const isSelected = prefs.activeId === item.id;
                const thumbSrc =
                  item.kind === 'photo'
                    ? (PHOTO_BACKDROP_URLS[item.id] ??
                      getSafeExternalHttpsUrl(item.imageUrl) ??
                      undefined)
                    : undefined;
                const itemTooltip = item.photographer
                  ? `${item.titleAr} — ${item.photographer}`
                  : item.titleAr;
                return (
                  <button
                    key={item.id}
                    type="button"
                    data-testid={`backdrop-item-${item.id}`}
                    aria-pressed={isSelected}
                    title={itemTooltip}
                    onClick={() => onSelectBackdrop(item.id)}
                    className={`group relative aspect-[16/10] w-full overflow-hidden rounded-none text-start focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F40009] transition-transform ${
                      isSelected
                        ? 'border-2 border-[#F40009]'
                        : 'border border-[#18181B]/16 dark:border-white/16 hover:border-[#18181B]/45 dark:hover:border-white/45'
                    }`}
                  >
                    {item.kind === 'photo' ? (
                      <img
                        src={thumbSrc}
                        alt={item.titleAr}
                        loading="lazy"
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover object-center transition-transform duration-300 group-hover:scale-105"
                      />
                    ) : item.kind === 'procedural' && item.proceduralVariant ? (
                      <ProceduralBackdrop
                        variant={item.proceduralVariant}
                        isDark={isDark}
                        preview
                      />
                    ) : (
                      <div
                        className="w-full h-full"
                        style={{
                          background: isDark ? item.darkCss : item.lightCss,
                        }}
                      />
                    )}

                    {/* Source micro-badge for live remote photos */}
                    {item.sourceLabel && (
                      <span
                        className="absolute top-1 start-1 px-1 py-[1px] bg-black/68 text-white font-mono text-[8.5px] leading-tight uppercase tracking-wide rounded-none"
                        aria-hidden="true"
                      >
                        {item.sourceType === 'wikimedia' ? 'Wiki' : item.sourceLabel}
                      </span>
                    )}

                    {/* Bottom title scrim for guaranteed contrast */}
                    <div
                      dir="auto"
                      className={`absolute inset-x-0 bottom-0 px-1.5 py-0.5 text-[9.5px] font-bold leading-tight truncate ${
                        item.kind === 'photo' || isDark
                          ? 'bg-gradient-to-t from-black/82 via-black/48 to-transparent text-white'
                          : 'bg-gradient-to-t from-white/90 via-white/58 to-transparent text-[#18181B]'
                      }`}
                    >
                      {item.titleAr}
                    </div>

                    {isSelected && (
                      <span
                        className="absolute top-1 end-1 w-4 h-4 bg-[#F40009] text-white flex items-center justify-center rounded-none"
                        aria-hidden="true"
                      >
                        <Check className="w-2.5 h-2.5" strokeWidth={3} />
                      </span>
                    )}
                  </button>
                );
              })}
            </div>

            {/* Rotation Settings */}
            <div className="pt-2 border-t border-[#18181B]/10 dark:border-white/10 space-y-2">
              <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-center sm:justify-between gap-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-bold text-[#3F3F46] dark:text-[#D4D4D8] whitespace-nowrap">
                    نمط التبديل
                  </span>
                  <div className="flex border border-[#18181B]/14 dark:border-white/14">
                    {ROTATION_MODES.map((m) => {
                      const active = prefs.rotationMode === m.id;
                      return (
                        <button
                          key={m.id}
                          type="button"
                          data-testid={`backdrop-mode-${m.id}`}
                          aria-pressed={active}
                          onClick={() => onSetRotationMode(m.id)}
                          className={`h-7 px-2 text-[10.5px] font-bold rounded-none transition-colors whitespace-nowrap ${
                            active
                              ? 'bg-[#F40009] text-white'
                              : 'bg-transparent text-[#52525B] dark:text-[#A1A1AA] hover:text-[#18181B] dark:hover:text-white'
                          }`}
                        >
                          {m.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {prefs.rotationMode === 'interval' && (
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-medium text-[#52525B] dark:text-[#A1A1AA] whitespace-nowrap">
                      الفاصل الزمني
                    </span>
                    <div className="flex border border-[#18181B]/14 dark:border-white/14">
                      {ROTATION_INTERVAL_OPTIONS.map((sec) => {
                        const active = prefs.intervalSec === sec;
                        return (
                          <button
                            key={sec}
                            type="button"
                            data-testid={`backdrop-interval-${sec}`}
                            aria-pressed={active}
                            onClick={() => onSetIntervalSec(sec)}
                            className={`h-7 px-2 text-[10.5px] font-mono font-bold rounded-none transition-colors whitespace-nowrap ${
                              active
                                ? 'bg-[#18181B] text-white dark:bg-white dark:text-[#18181B]'
                                : 'bg-transparent text-[#52525B] dark:text-[#A1A1AA] hover:text-[#18181B] dark:hover:text-white'
                            }`}
                          >
                            {formatIntervalLabel(sec)}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                {prefs.rotationMode !== 'fixed' && (
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-medium text-[#52525B] dark:text-[#A1A1AA] whitespace-nowrap">
                      نطاق التبديل
                    </span>
                    <div className="flex border border-[#18181B]/14 dark:border-white/14">
                      {POOL_CHOICES.map((p) => {
                        const active = normalizedPool === p.id;
                        return (
                          <button
                            key={p.id}
                            type="button"
                            data-testid={`backdrop-pool-${p.id}`}
                            aria-pressed={active}
                            onClick={() => onSetPool(p.id)}
                            className={`h-7 px-2 text-[10.5px] font-bold rounded-none transition-colors whitespace-nowrap ${
                              active
                                ? 'bg-[#18181B] text-white dark:bg-white dark:text-[#18181B]'
                                : 'bg-transparent text-[#52525B] dark:text-[#A1A1AA] hover:text-[#18181B] dark:hover:text-white'
                            }`}
                          >
                            {p.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>

              {/* Readability Sliders */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-0.5">
                <label className="flex flex-col gap-0.5">
                  <div className="flex items-center justify-between text-[10.5px]">
                    <span className="font-bold text-[#52525B] dark:text-[#A1A1AA]">
                      تعتيم الخلفية
                    </span>
                    <span className="font-mono text-[#18181B] dark:text-[#F4F4F5]">
                      {prefs.overlayDim}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={75}
                    step={1}
                    value={prefs.overlayDim}
                    data-testid="backdrop-dim-slider"
                    onChange={(e) => onSetOverlayDim(Number(e.target.value))}
                    className="post-range w-full my-1.5 cursor-pointer"
                  />
                </label>

                <label
                  className={`flex flex-col gap-0.5 ${
                    activeBackdrop.kind !== 'photo' ? 'opacity-45' : ''
                  }`}
                >
                  <div className="flex items-center justify-between text-[10.5px]">
                    <span className="font-bold text-[#52525B] dark:text-[#A1A1AA]">
                      تمويه الصورة
                    </span>
                    <span className="font-mono text-[#18181B] dark:text-[#F4F4F5]">
                      {prefs.blurPx}px
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={12}
                    step={1}
                    disabled={activeBackdrop.kind !== 'photo'}
                    value={prefs.blurPx}
                    data-testid="backdrop-blur-slider"
                    onChange={(e) => onSetBlurPx(Number(e.target.value))}
                    className="post-range w-full my-1.5 cursor-pointer disabled:cursor-not-allowed"
                  />
                </label>
              </div>
            </div>
          </div>

          {/* Quick Playback & Navigation Footer */}
          <div className="flex items-center justify-between gap-2 px-3 py-2 border-t border-[#18181B]/10 dark:border-white/10 bg-[#F6F6F5]/80 dark:bg-[#141418]/80 shrink-0">
            <div className="inline-flex items-center border border-[#18181B]/14 dark:border-white/14 bg-[#FFFFFF] dark:bg-[#1C1C20]">
              <button
                type="button"
                data-testid="backdrop-prev-btn"
                onClick={() => onStepBackdrop(-1)}
                aria-label="الخلفية السابقة"
                title="الخلفية السابقة"
                className="post-press inline-flex items-center justify-center w-8 h-7 rounded-none hover:bg-[#18181B]/8 dark:hover:bg-white/10 transition-colors"
              >
                <ChevronRight className="w-4 h-4" strokeWidth={2} aria-hidden="true" />
              </button>

              {prefs.rotationMode === 'interval' && (
                <button
                  type="button"
                  data-testid="backdrop-playpause-btn"
                  onClick={onTogglePaused}
                  aria-label={prefs.paused ? 'استئناف التبديل التلقائي' : 'إيقاف التبديل مؤقتاً'}
                  aria-pressed={prefs.paused}
                  title={prefs.paused ? 'استئناف التبديل التلقائي' : 'إيقاف التبديل مؤقتاً'}
                  className={`post-press inline-flex items-center justify-center w-8 h-7 rounded-none border-x border-[#18181B]/12 dark:border-white/12 hover:bg-[#18181B]/8 dark:hover:bg-white/10 transition-colors ${
                    prefs.paused ? 'text-[#F40009]' : ''
                  }`}
                >
                  {prefs.paused ? (
                    <Play className="w-3.5 h-3.5" strokeWidth={2.2} aria-hidden="true" />
                  ) : (
                    <Pause className="w-3.5 h-3.5" strokeWidth={2.2} aria-hidden="true" />
                  )}
                </button>
              )}

              <button
                type="button"
                data-testid="backdrop-next-btn"
                onClick={() => onStepBackdrop(1)}
                aria-label="الخلفية التالية"
                title="الخلفية التالية"
                className="post-press inline-flex items-center justify-center w-8 h-7 rounded-none hover:bg-[#18181B]/8 dark:hover:bg-white/10 transition-colors"
              >
                <ChevronLeft className="w-4 h-4" strokeWidth={2} aria-hidden="true" />
              </button>
            </div>

            <div className="min-w-0 flex items-center gap-2 text-[11px] text-[#52525B] dark:text-[#A1A1AA]">
              <span dir="auto" className="font-medium truncate">
                {activeBackdrop.titleAr}
              </span>
              {activeBackdrop.photographer && (
                <span dir="auto" className="hidden sm:inline truncate opacity-80 border-s border-current/25 ps-2">
                  {activeBackdrop.photographer}
                </span>
              )}
              {activeSourceHref && (
                <a
                  href={activeSourceHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  data-testid="backdrop-footer-source-link"
                  className="inline-flex items-center gap-1 shrink-0 font-mono text-[10px] text-[#18181B] dark:text-white hover:text-[#F40009] dark:hover:text-[#F40009] transition-colors underline underline-offset-2"
                >
                  <span>{activeBackdrop.sourceLabel ?? 'المصدر'}</span>
                  <ExternalLink className="w-2.5 h-2.5" strokeWidth={2} aria-hidden="true" />
                </a>
              )}
            </div>
          </div>
          </div>
        </div>
      )}
    </>
  );
};
