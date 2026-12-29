import React from 'react';
import {
  BYOK_PRESETS,
  filterByokPresets,
  type ByokPresetFilter,
  type ByokPresetOption,
  type ByokPresetTier,
} from '../../utils/byokStorage';

interface ProviderPresetGridProps {
  selectedPresetId?: string;
  onSelect: (preset: ByokPresetOption) => void;
  columnsClassName?: string;
  defaultFilter?: ByokPresetFilter;
}

const FILTER_OPTIONS: Array<{ id: ByokPresetFilter; label: string }> = [
  { id: 'all', label: 'الكل' },
  { id: 'free', label: 'مجاني' },
  { id: 'flagship', label: 'رئيسي' },
  { id: 'local', label: 'محلي' },
];

function getTierBadgeClasses(tier: ByokPresetTier, selected: boolean): string {
  if (selected) {
    return 'text-white/85 dark:text-[#18181B]/75';
  }
  switch (tier) {
    case 'free':
      return 'text-[#047857] dark:text-[#34D399]';
    case 'freemium':
      return 'text-[#0F766E] dark:text-[#2DD4BF]';
    case 'local':
      return 'text-[#B45309] dark:text-[#FBBF24]';
    default:
      return 'text-[#71717A] dark:text-[#A1A1AA]';
  }
}

export function ProviderPresetGrid({
  selectedPresetId,
  onSelect,
  columnsClassName = 'grid-cols-2 sm:grid-cols-3',
  defaultFilter = 'all',
}: ProviderPresetGridProps) {
  const [filter, setFilter] = React.useState<ByokPresetFilter>(defaultFilter);

  const counts = React.useMemo(
    () => ({
      all: BYOK_PRESETS.length,
      free: filterByokPresets('free').length,
      flagship: filterByokPresets('flagship').length,
      local: filterByokPresets('local').length,
    }),
    [],
  );

  const visiblePresets = React.useMemo(() => filterByokPresets(filter), [filter]);

  return (
    <div className="space-y-2" data-testid="byok-preset-picker">
      <div
        role="tablist"
        aria-label="تصفية مزوّدي الذكاء الاصطناعي"
        className="flex items-center gap-1 border-b border-[#E4E4E2] dark:border-[#2C2C33]"
      >
        {FILTER_OPTIONS.map((opt) => {
          const active = filter === opt.id;
          return (
            <button
              key={opt.id}
              type="button"
              role="tab"
              aria-selected={active}
              data-testid={`byok-filter-${opt.id}`}
              onClick={() => setFilter(opt.id)}
              className={`post-press px-2.5 py-1.5 text-[10.5px] font-bold bg-transparent border-0 border-b-2 transition-colors whitespace-nowrap ${
                active
                  ? 'border-b-[#F40009] text-[#18181B] dark:text-white'
                  : 'border-b-transparent text-[#71717A] dark:text-[#A1A1AA] hover:text-[#18181B] dark:hover:text-white'
              }`}
            >
              <span>{opt.label}</span>
              <span className="mr-1 font-mono text-[9.5px] tabular-nums opacity-75">
                {counts[opt.id]}
              </span>
            </button>
          );
        })}
      </div>

      <div
        className={`grid ${columnsClassName} gap-1.5 max-h-[214px] overflow-y-auto p-1 bg-[#EBEBEA]/60 dark:bg-[#141417]/70 border border-[#E4E4E2] dark:border-[#2C2C33]`}
      >
        {visiblePresets.map((preset) => {
          const selected = selectedPresetId === preset.id;
          return (
            <button
              key={preset.id}
              type="button"
              data-testid={`byok-preset-${preset.id}`}
              aria-pressed={selected}
              onClick={() => onSelect(preset)}
              title={preset.notesAr || preset.label}
              className={`post-press px-2.5 py-1.5 text-right border transition-colors min-w-0 ${
                selected
                  ? 'bg-[#18181B] dark:bg-white text-white dark:text-[#18181B] border-[#18181B] dark:border-white'
                  : 'bg-white dark:bg-[#202024] text-[#18181B] dark:text-white border-[#E4E4E2] dark:border-[#2C2C33] hover:border-[#A1A1AA] dark:hover:border-[#52525B] hover:bg-[#F6F6F5] dark:hover:bg-[#27272C]'
              }`}
            >
              <div
                className="text-[11px] font-extrabold truncate leading-tight text-right"
                dir="ltr"
              >
                {preset.shortLabel}
              </div>
              <div
                className={`text-[9.5px] font-semibold truncate mt-0.5 text-right ${getTierBadgeClasses(
                  preset.tier,
                  selected,
                )}`}
              >
                {preset.tierBadgeAr}
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
}
