import React from 'react';
import {
  Check,
  ChevronDown,
  Loader2,
  RefreshCw,
  Search,
  Sparkles,
  Zap,
} from 'lucide-react';
import {
  classifyModel,
  filterAndGroupModels,
  type CuratedModelInfo,
} from '../../utils/modelCatalog';

type ModelFilterTab = 'recommended' | 'free' | 'fast' | 'all';

interface ModelPickerProps {
  label?: string;
  value: string;
  models: string[];
  discovering: boolean;
  discoveredCount: number;
  canRefresh: boolean;
  placeholder?: string;
  onChange: (nextModel: string) => void;
  onRefresh: () => void;
}

export function ModelPicker({
  label = 'النموذج (Model)',
  value,
  models,
  discovering,
  discoveredCount,
  canRefresh,
  placeholder = 'gemini-2.5-flash',
  onChange,
  onRefresh,
}: ModelPickerProps) {
  const [open, setOpen] = React.useState(false);
  const [manualMode, setManualMode] = React.useState(false);
  const [query, setQuery] = React.useState('');
  const [tab, setTab] = React.useState<ModelFilterTab>('all');
  const [showNonText, setShowNonText] = React.useState(false);
  const rootRef = React.useRef<HTMLDivElement>(null);

  React.useEffect(() => {
    if (!open) return;
    const onOutside = (e: MouseEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        setOpen(false);
      }
    };
    window.addEventListener('mousedown', onOutside);
    window.addEventListener('keydown', onKey, true);
    return () => {
      window.removeEventListener('mousedown', onOutside);
      window.removeEventListener('keydown', onKey, true);
    };
  }, [open]);

  const grouped = React.useMemo(
    () => filterAndGroupModels(models, query),
    [models, query],
  );

  const selectedInfo: CuratedModelInfo | null = value.trim()
    ? classifyModel(value.trim())
    : null;

  const hasFreeModels = grouped.allModels.some((m) => m.isFree);
  const hasRecommended = grouped.groups.recommended.length > 0;

  const visibleItems = React.useMemo(() => {
    const base = showNonText ? grouped.allModels : grouped.editorialModels;
    if (tab === 'recommended') return base.filter((m) => m.isRecommended);
    if (tab === 'free') return base.filter((m) => m.isFree);
    if (tab === 'fast') return base.filter((m) => m.isFast);
    return base;
  }, [grouped, showNonText, tab]);

  const handleSelect = (id: string) => {
    onChange(id);
    setOpen(false);
    setQuery('');
  };

  return (
    <div ref={rootRef} className="space-y-1.5 relative">
      <div className="flex items-center justify-between gap-2">
        <span className="text-[11.5px] font-bold text-[#18181B] dark:text-white">
          {label}
        </span>
        <div className="flex items-center gap-2">
          {discovering ? (
            <span
              data-testid="models-discovering-badge"
              className="inline-flex items-center gap-1 text-[10px] font-semibold text-[#52525B] dark:text-[#A1A1AA]"
            >
              <Loader2 className="w-2.5 h-2.5 animate-spin" />
              <span>جاري جلب النماذج...</span>
            </span>
          ) : discoveredCount > 0 ? (
            <span
              data-testid="models-count-badge"
              className="text-[10px] font-bold text-[#047857] dark:text-[#34D399] tabular-nums"
            >
              {grouped.editorialModels.length} نموذج جاهز للكتابة
            </span>
          ) : null}

          {canRefresh && (
            <button
              type="button"
              data-testid="refresh-models-list-btn"
              disabled={discovering}
              onClick={onRefresh}
              className="inline-flex items-center gap-1 text-[10px] font-bold text-[#52525B] dark:text-[#A1A1AA] hover:text-[#18181B] dark:hover:text-white bg-transparent border-0 underline disabled:opacity-50"
            >
              <RefreshCw
                className={`w-2.5 h-2.5 ${discovering ? 'animate-spin' : ''}`}
              />
              <span>تحديث</span>
            </button>
          )}

          <button
            type="button"
            data-testid="toggle-custom-model-btn"
            onClick={() => {
              setManualMode((prev) => !prev);
              setOpen(false);
            }}
            className="text-[10px] font-bold text-[#52525B] dark:text-[#A1A1AA] hover:text-[#18181B] dark:hover:text-white bg-transparent border-0 underline"
          >
            {manualMode ? 'اختيار من القائمة' : 'اسم مخصّص'}
          </button>
        </div>
      </div>

      {manualMode ? (
        <input
          id="simple-model-input"
          data-testid="byok-model-input"
          type="text"
          dir="ltr"
          autoComplete="off"
          spellCheck={false}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder={placeholder}
          className="w-full h-10 px-3 text-[12px] font-mono bg-white dark:bg-[#202024] border border-[#D4D4D2] dark:border-[#3F3F46] text-[#18181B] dark:text-white focus:outline-none focus:border-[#18181B] dark:focus:border-white"
        />
      ) : (
        <>
          <button
            type="button"
            id="simple-model-input"
            data-testid="byok-model-input"
            aria-haspopup="listbox"
            aria-expanded={open}
            onClick={() => setOpen((prev) => !prev)}
            className="w-full min-h-[42px] px-3 py-2 flex items-center justify-between gap-2 bg-white dark:bg-[#202024] border border-[#D4D4D2] dark:border-[#3F3F46] hover:border-[#18181B] dark:hover:border-white text-right transition-colors"
          >
            <div className="min-w-0 flex-1 space-y-0.5 text-right">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-[12px] font-extrabold text-[#18181B] dark:text-white truncate">
                  {selectedInfo?.displayName || placeholder}
                </span>
                {selectedInfo?.badgeAr && (
                  <span
                    className={`text-[9.5px] font-bold px-1.5 py-0.5 ${
                      selectedInfo.isFree
                        ? 'bg-[#ECFDF5] dark:bg-[#12261F] text-[#047857] dark:text-[#34D399]'
                        : 'bg-[#F4F4F2] dark:bg-[#2B2B32] text-[#52525B] dark:text-[#D4D4D8]'
                    }`}
                  >
                    {selectedInfo.badgeAr}
                  </span>
                )}
              </div>
              {value.trim() && (
                <div
                  dir="ltr"
                  className="text-[10px] font-mono text-[#71717A] dark:text-[#A1A1AA] truncate text-right"
                >
                  {value}
                </div>
              )}
            </div>
            <ChevronDown
              data-open={open}
              className="post-chevron w-4 h-4 text-[#71717A] dark:text-[#A1A1AA] shrink-0"
            />
          </button>

          {open && (
            <div
              role="listbox"
              data-testid="model-picker-menu"
              className="mt-1 bg-white dark:bg-[#1D1D22] border border-[#18181B] dark:border-[#52525B] shadow-xl overflow-hidden"
            >
              {/* Search + quick filter tabs */}
              <div className="p-2 border-b border-[#E4E4E2] dark:border-[#2C2C33] space-y-2 bg-[#F9F9F8] dark:bg-[#18181B]">
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-[#71717A] absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    autoFocus
                    data-testid="model-picker-search"
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    placeholder="ابحث عن نموذج (مثل: gemini أو llama أو claude)..."
                    className="w-full h-8 pr-8 pl-2.5 text-[11px] bg-white dark:bg-[#202024] border border-[#D4D4D2] dark:border-[#3F3F46] text-[#18181B] dark:text-white focus:outline-none"
                  />
                </div>

                <div className="flex flex-wrap items-center justify-between gap-1.5">
                  <div className="flex items-center gap-1">
                    {(
                      [
                        { id: 'all', label: 'الكل' },
                        ...(hasRecommended ? [{ id: 'recommended', label: 'موصى به' }] : []),
                        ...(hasFreeModels ? [{ id: 'free', label: 'مجاني' }] : []),
                        { id: 'fast', label: 'سريع' },
                      ] as Array<{ id: ModelFilterTab; label: string }>
                    ).map((t) => (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() => setTab(t.id)}
                        className={`h-6 px-2 text-[10px] font-bold border-0 ${
                          tab === t.id
                            ? 'bg-[#18181B] dark:bg-white text-white dark:text-[#18181B]'
                            : 'bg-[#EBEBEA] dark:bg-[#2B2B32] text-[#52525B] dark:text-[#D4D4D8] hover:text-[#18181B] dark:hover:text-white'
                        }`}
                      >
                        {t.label}
                      </button>
                    ))}
                  </div>

                  {grouped.hiddenNonTextCount > 0 && (
                    <button
                      type="button"
                      onClick={() => setShowNonText((prev) => !prev)}
                      className="text-[9.5px] font-semibold text-[#71717A] hover:text-[#18181B] dark:hover:text-white bg-transparent border-0 underline"
                    >
                      {showNonText
                        ? 'إخفاء النماذج غير النصية'
                        : `إظهار ${grouped.hiddenNonTextCount} نموذج تقني/صوتي`}
                    </button>
                  )}
                </div>
              </div>

              {/* Scrollable curated list */}
              <div className="max-h-56 overflow-y-auto divide-y divide-[#F0F0EE] dark:divide-[#27272E]">
                {visibleItems.length === 0 ? (
                  <div className="px-3 py-5 text-center text-[11px] text-[#71717A] dark:text-[#A1A1AA]">
                    لا توجد نماذج مطابقة لبحثك.
                  </div>
                ) : (
                  visibleItems.map((item) => {
                    const isSelected = item.id === value;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        role="option"
                        aria-selected={isSelected}
                        data-testid={`model-option-${item.id}`}
                        onClick={() => handleSelect(item.id)}
                        className={`w-full px-3 py-2 flex items-center justify-between gap-2 text-right border-0 transition-colors ${
                          isSelected
                            ? 'bg-[#F4F4F2] dark:bg-[#2B2B34]'
                            : 'bg-transparent hover:bg-[#F9F9F8] dark:hover:bg-[#23232A]'
                        }`}
                      >
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-1.5">
                            {item.isRecommended && (
                              <Sparkles className="w-3 h-3 text-[#F40009] shrink-0" />
                            )}
                            {!item.isRecommended && item.isFast && (
                              <Zap className="w-3 h-3 text-[#D97706] shrink-0" />
                            )}
                            <span className="text-[11.5px] font-bold text-[#18181B] dark:text-white truncate">
                              {item.displayName}
                            </span>
                            {item.badgeAr && (
                              <span
                                className={`text-[9px] font-bold px-1 py-0.5 ${
                                  item.isFree
                                    ? 'bg-[#ECFDF5] dark:bg-[#12261F] text-[#047857] dark:text-[#34D399]'
                                    : 'bg-[#EBEBEA] dark:bg-[#313138] text-[#52525B] dark:text-[#D4D4D8]'
                                }`}
                              >
                                {item.badgeAr}
                              </span>
                            )}
                          </div>
                          <div
                            dir="ltr"
                            className="text-[9.5px] font-mono text-[#71717A] dark:text-[#A1A1AA] truncate text-right"
                          >
                            {item.id}
                          </div>
                        </div>
                        {isSelected && (
                          <Check className="w-3.5 h-3.5 text-[#047857] dark:text-[#34D399] shrink-0" />
                        )}
                      </button>
                    );
                  })
                )}
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}
