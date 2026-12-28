import React from 'react';
import { Plus, RotateCcw, Search, X } from 'lucide-react';
import type { GovernanceLayerId } from '../types/editorial';
import { downloadSingleRuleFile } from '../utils/constitutionDownload';
import { LAYER_METADATA } from '../utils/editorialRules';
import {
  auditConstitutionConflicts,
  computeRuleQuickFilterCounts,
  matchesRuleQuickFilter,
  type RuleQuickFilter,
} from '../utils/constitutionHealth';
import type { LiveRuleImpactReport } from '../utils/ruleImpactTester';
import { ConstitutionConflictsPanel } from './rules-drawer/ConstitutionConflictsPanel';
import { RuleAddPanel } from './rules-drawer/RuleAddPanel';
import { RuleItemCard } from './rules-drawer/RuleItemCard';
import { useRules } from '../context/RulesContext';
import { useWorkspaceUI } from '../context/WorkspaceUIContext';

const ORDERED_LAYERS: GovernanceLayerId[] = [
  'custom',
  '05_legal',
  '02_editorial',
  '03_operational',
  '01_strategic',
  '00_governance',
  '07_brand',
  '04_visual',
  '06_analytical',
];

const downloadRuleFile = downloadSingleRuleFile;

export function RulesDrawer() {
  const {
    rulesDrawerOpen: open,
    focusedRule,
    closeRulesDrawer: onClose,
  } = useWorkspaceUI();
  const {
    baseRules,
    effectiveRules: rules,
    editedRules,
    disabledRuleIds,
    ruleVersions,
    rulesLoading,
    handleToggleRule: onToggleRule,
    handleToggleLayer: onToggleLayer,
    handleEditRule: onEditRule,
    handleResetRule: onResetRule,
    handleResetAllOverrides: onResetAllOverrides,
    handleAddCustomRules: onAddCustomRules,
    handleDeleteCustomRule: onDeleteCustomRule,
    handleSaveRuleVersion: onSaveRuleVersion,
    handleRestoreRuleVersion: onRestoreRuleVersion,
    handleDeleteRuleVersion: onDeleteRuleVersion,
  } = useRules();
  const itemRefs = React.useRef<Record<string, HTMLLIElement | null>>({});
  const [expandedId, setExpandedId] = React.useState<string | null>(null);
  const [searchQuery, setSearchQuery] = React.useState('');
  const [selectedLayer, setSelectedLayer] = React.useState<
    GovernanceLayerId | 'all'
  >('all');
  const [quickFilter, setQuickFilter] = React.useState<RuleQuickFilter>('all');
  const [showAddPanel, setShowAddPanel] = React.useState(false);
  const [impactReports, setImpactReports] = React.useState<
    Record<string, LiveRuleImpactReport>
  >({});

  const baseContentById = React.useMemo(() => {
    const map = new Map<string, string>();
    for (const r of baseRules) {
      map.set(r.id, r.content);
    }
    return map;
  }, [baseRules]);

  const jumpToRule = React.useCallback((ruleId: string) => {
    setSelectedLayer('all');
    setQuickFilter('all');
    setSearchQuery('');
    setExpandedId(ruleId);
    window.setTimeout(() => {
      itemRefs.current[ruleId]?.scrollIntoView({
        behavior: 'smooth',
        block: 'center',
      });
    }, 60);
  }, []);

  React.useEffect(() => {
    if (!open || !focusedRule) return;
    setSelectedLayer('all');
    setSearchQuery('');
    setExpandedId(focusedRule.ruleId);
    const timer = window.setTimeout(() => {
      itemRefs.current[focusedRule.ruleId]?.scrollIntoView({
        behavior: 'smooth',
        block: 'center',
      });
    }, 60);
    return () => window.clearTimeout(timer);
  }, [open, focusedRule]);

  React.useEffect(() => {
    if (!open) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [open, onClose]);

  const layerCounts = React.useMemo(() => {
    const counts = new Map<GovernanceLayerId, number>();
    for (const r of rules) {
      counts.set(r.layerId, (counts.get(r.layerId) ?? 0) + 1);
    }
    return counts;
  }, [rules]);

  const quickCounts = React.useMemo(
    () => computeRuleQuickFilterCounts(rules, editedRules),
    [rules, editedRules],
  );

  const conflictReport = React.useMemo(
    () => auditConstitutionConflicts(rules, editedRules),
    [rules, editedRules],
  );

  const filteredRules = React.useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return rules.filter((r) => {
      if (selectedLayer !== 'all' && r.layerId !== selectedLayer) {
        return false;
      }
      if (!matchesRuleQuickFilter(r, quickFilter, editedRules)) {
        return false;
      }
      if (!q) return true;
      return (
        r.title.toLowerCase().includes(q) ||
        r.filename.toLowerCase().includes(q) ||
        r.relativePath.toLowerCase().includes(q) ||
        r.layerLabel.toLowerCase().includes(q) ||
        r.content.toLowerCase().includes(q)
      );
    });
  }, [rules, searchQuery, selectedLayer, quickFilter, editedRules]);

  const overdueRulesCount = quickCounts.overdue;

  if (!open) {
    return null;
  }

  const activeCount = rules.filter((r) => r.enabled).length;
  const hasOverrides =
    disabledRuleIds.length > 0 || Object.keys(editedRules).length > 0;
  const selectedLayerRules =
    selectedLayer === 'all'
      ? []
      : rules.filter((r) => r.layerId === selectedLayer);
  const selectedLayerAllEnabled =
    selectedLayerRules.length > 0 && selectedLayerRules.every((r) => r.enabled);

  return (
    <div
      className="post-backdrop-in fixed inset-0 z-50 flex justify-end bg-[#18181B]/55 dark:bg-black/75"
      role="dialog"
      aria-modal="true"
      aria-labelledby="rules-drawer-title"
      onClick={onClose}
    >
      <div
        className="post-drawer-in-rtl w-full max-w-3xl h-full bg-[#F6F6F5] dark:bg-[#16161A] border-r border-[#E4E4E2] dark:border-[#2E2E36] flex flex-col shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-4 py-2.5 border-b border-[#E4E4E2] dark:border-[#2C2C33] bg-white dark:bg-[#202024] flex items-center justify-between gap-3 shrink-0">
          <div className="min-w-0">
            <h2
              id="rules-drawer-title"
              className="font-sans text-base sm:text-lg font-extrabold text-[#18181B] dark:text-white truncate"
            >
              الدستور التحريري لمنصة POST
            </h2>
            <p className="text-[11px] text-[#52525B] dark:text-[#A1A1AA] mt-0.5 tabular-nums">
              {rulesLoading
                ? 'جارٍ تحميل ملفات الحوكمة من الخادم…'
                : `${activeCount} من ${rules.length} وثيقة مفعّلة · تُرتّب تلقائياً وفق هرم الحوكمة${overdueRulesCount > 0 ? ` · ${overdueRulesCount} متأخرة عن المراجعة` : ''}`}
            </p>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق الدستور التحريري"
            className="post-press border-0 inline-flex items-center justify-center w-7 h-7 text-[#18181B] dark:text-white hover:text-white dark:hover:text-[#18181B] bg-[#EBEBEA] dark:bg-[#313138] hover:bg-[#18181B] dark:hover:bg-white shrink-0"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-4 py-3.5 space-y-3">
          <div className="p-2.5 bg-white dark:bg-[#202024] border border-[#E4E4E2] dark:border-[#2C2C33] text-[11px] text-[#52525B] dark:text-[#D4D4D8] leading-relaxed">
            <span className="font-bold text-[#18181B] dark:text-white">
              هرم الأولوية عند التعارض (00_Governance):{' '}
            </span>
            <span>
              05 السيادي والقانوني (Gate-0) ← 02 التحريري المركزي ← 03 التشغيلي ← 01 الاستراتيجي ← 07 الهوية ← 04 البصري ← 06 القياس.
            </span>
          </div>

          <div className="space-y-2">
            <div className="flex flex-col sm:flex-row gap-2">
              <div className="relative flex-1 min-w-0">
                <Search className="w-3.5 h-3.5 text-[#71717A] dark:text-[#A1A1AA] absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  id="rules-search-input"
                  type="search"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="ابحث باسم الملف أو العنوان أو القاعدة…"
                  className="w-full h-8 pr-8 pl-2.5 text-xs bg-white dark:bg-[#202024] border border-[#E4E4E2] dark:border-[#3A3A44] focus:border-[#18181B] dark:focus:border-white focus:outline-none text-[#18181B] dark:text-white placeholder:text-[#71717A] dark:placeholder:text-[#71717A]"
                />
              </div>

              <label htmlFor="rules-layer-filter" className="sr-only">
                تصفية حسب الطبقة
              </label>
              <select
                id="rules-layer-filter"
                value={selectedLayer}
                onChange={(e) =>
                  setSelectedLayer(e.target.value as GovernanceLayerId | 'all')
                }
                className="h-8 px-2.5 text-xs font-semibold bg-white dark:bg-[#202024] border border-[#E4E4E2] dark:border-[#3A3A44] focus:border-[#18181B] dark:focus:border-white focus:outline-none text-[#18181B] dark:text-white shrink-0"
              >
                <option value="all">جميع الطبقات ({rules.length})</option>
                {ORDERED_LAYERS.map((layerId) => {
                  const count = layerCounts.get(layerId) ?? 0;
                  if (count === 0) return null;
                  return (
                    <option key={layerId} value={layerId}>
                      {LAYER_METADATA[layerId].label} ({count})
                    </option>
                  );
                })}
              </select>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-1.5">
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setShowAddPanel((prev) => !prev)}
                  className="border-0 inline-flex items-center gap-1 h-7 px-3 text-[11px] font-bold text-white bg-[#F40009] hover:bg-[#D60008] transition-colors whitespace-nowrap shrink-0"
                >
                  <Plus className="w-3 h-3" />
                  <span>
                    {showAddPanel
                      ? 'إخفاء نموذج الإضافة'
                      : 'إضافة أو رفع ملف .md / .json'}
                  </span>
                </button>

                {selectedLayer !== 'all' && selectedLayerRules.length > 0 && (
                  <button
                    type="button"
                    onClick={() =>
                      onToggleLayer(selectedLayer, !selectedLayerAllEnabled)
                    }
                    className="border-0 inline-flex items-center gap-1 h-7 px-3 text-[11px] font-semibold text-[#18181B] dark:text-white bg-[#EBEBEA] dark:bg-[#313138] hover:bg-[#DCDCD9] dark:hover:bg-[#3D3D46] transition-colors whitespace-nowrap shrink-0"
                  >
                    <span>
                      {selectedLayerAllEnabled
                        ? 'تعطيل هذه الطبقة'
                        : 'تفعيل هذه الطبقة'}
                    </span>
                  </button>
                )}
              </div>

              {hasOverrides && (
                <button
                  type="button"
                  onClick={onResetAllOverrides}
                  className="post-press inline-flex items-center gap-1 h-7 px-2.5 text-[11px] font-semibold text-[#991B1B] dark:text-[#FCA5A5] bg-[#FEF2F2] dark:bg-[#261618] border border-[#FECACA] dark:border-[#522328] hover:bg-[#991B1B] hover:text-white whitespace-nowrap shrink-0"
                >
                  <RotateCcw className="w-3 h-3" />
                  <span>استعادة الإعداد الأصلي للدستور</span>
                </button>
              )}
            </div>
            <div
              role="group"
              aria-label="فلاتر سريعة لوثائق الدستور"
              data-testid="rules-quick-filters"
              className="flex flex-wrap items-center gap-1"
            >
              {(
                [
                  { id: 'all', label: 'الكل', count: quickCounts.all },
                  { id: 'overdue', label: 'متأخرة', count: quickCounts.overdue },
                  ...(quickCounts.due_soon > 0
                    ? [
                        {
                          id: 'due_soon' as const,
                          label: 'قريبة المراجعة',
                          count: quickCounts.due_soon,
                        },
                      ]
                    : []),
                  { id: 'edited', label: 'معدّلة', count: quickCounts.edited },
                  {
                    id: 'disabled',
                    label: 'معطّلة',
                    count: quickCounts.disabled,
                  },
                  { id: 'custom', label: 'مخصّصة', count: quickCounts.custom },
                ] as Array<{ id: RuleQuickFilter; label: string; count: number }>
              ).map((chip) => {
                const isActive = quickFilter === chip.id;
                const isAlert =
                  chip.id === 'overdue' && chip.count > 0 && !isActive;
                return (
                  <button
                    key={chip.id}
                    type="button"
                    aria-pressed={isActive}
                    data-testid={`rules-filter-${chip.id}`}
                    onClick={() => setQuickFilter(chip.id)}
                    className={`post-press inline-flex items-center gap-1.5 h-6 px-2.5 text-[11px] font-bold rounded-none ${
                      isActive
                        ? 'bg-[#18181B] dark:bg-white text-white dark:text-[#18181B] border border-transparent'
                        : isAlert
                          ? 'bg-[#FFFBEB] dark:bg-[#261F12] text-[#B45309] dark:text-[#FBBF24] border border-[#FDE68A] dark:border-[#4D3D1C] hover:bg-[#B45309] hover:text-white'
                          : 'bg-white dark:bg-[#202024] text-[#18181B] dark:text-[#D4D4D8] border border-[#E4E4E2] dark:border-[#2C2C33] hover:bg-[#EBEBEA] dark:hover:bg-[#313138]'
                    }`}
                  >
                    <span>{chip.label}</span>
                    <span
                      dir="ltr"
                      className={`font-mono text-[10px] tabular-nums ${
                        isActive ? 'text-white/85 dark:text-[#18181B]/75' : 'opacity-75'
                      }`}
                    >
                      {chip.count}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          <ConstitutionConflictsPanel
            report={conflictReport}
            onJumpToRule={jumpToRule}
          />

          <div className="post-accordion" data-open={showAddPanel ? 'true' : 'false'}>
            <div className="post-accordion-inner">
              {showAddPanel && (
                <RuleAddPanel
                  rules={rules}
                  onRulesCreated={(added) => {
                    onAddCustomRules(added);
                    setExpandedId(added[0].id);
                    setShowAddPanel(false);
                  }}
                />
              )}
            </div>
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between text-[11px] font-semibold text-[#52525B] dark:text-[#A1A1AA] tabular-nums">
              <span>
                النتائج المعروضة: {filteredRules.length} من أصل {rules.length}
              </span>
            </div>

            {filteredRules.length === 0 ? (
              <div className="p-4 bg-white dark:bg-[#202024] text-center text-xs text-[#52525B] dark:text-[#A1A1AA]">
                لا توجد وثائق مطابقة للبحث أو التصفية الحالية.
              </div>
            ) : (
              <ul className="space-y-1.5">
                {filteredRules.map((rule) => (
                  <RuleItemCard
                    key={rule.id}
                    rule={rule}
                    originalContent={baseContentById.get(rule.id)}
                    versions={ruleVersions[rule.id] ?? []}
                    allRules={rules}
                    isExpanded={expandedId === rule.id}
                    isEdited={
                      rule.isDefault && editedRules[rule.id] !== undefined
                    }
                    impactReport={impactReports[rule.id]}
                    itemRef={(el) => {
                      itemRefs.current[rule.id] = el;
                    }}
                    onToggleRule={onToggleRule}
                    onToggleExpand={(id) =>
                      setExpandedId((prev) => (prev === id ? null : id))
                    }
                    onEditRule={onEditRule}
                    onResetRule={onResetRule}
                    onSaveVersion={onSaveRuleVersion}
                    onRestoreVersion={onRestoreRuleVersion}
                    onDeleteVersion={onDeleteRuleVersion}
                    onDownloadRule={downloadRuleFile}
                    onDeleteCustomRule={(id) => {
                      onDeleteCustomRule(id);
                      if (expandedId === id) setExpandedId(null);
                    }}
                    onSetImpactReport={(id, report) =>
                      setImpactReports((prev) => {
                        if (!report) {
                          const copy = { ...prev };
                          delete copy[id];
                          return copy;
                        }
                        return { ...prev, [id]: report };
                      })
                    }
                  />
                ))}
              </ul>
            )}
          </div>
        </div>

        <div className="px-4 py-2.5 border-t border-[#E4E4E2] dark:border-[#2C2C33] bg-white dark:bg-[#202024] flex items-center justify-end shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="post-press border-0 h-7 px-4 text-[11px] font-bold text-white bg-[#18181B] dark:bg-white dark:text-[#18181B] hover:bg-[#313138] dark:hover:bg-[#E4E4E2]"
          >
            تم
          </button>
        </div>
      </div>
    </div>
  );
}
