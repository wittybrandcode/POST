import React from 'react';
import {
  BookOpen,
  Check,
  ChevronDown,
  ChevronUp,
  Download,
  Edit3,
  Eye,
  FolderDown,
  Layers,
  Library,
  Power,
  Search,
  X,
} from 'lucide-react';
import type { EditorialRuleFile, GovernanceLayerId } from '../../types/editorial';
import {
  downloadRulesAsZip,
  downloadSingleRuleFile,
  getRuleExtensionBadge,
} from '../../utils/constitutionDownload';

interface LayerSummary {
  id: GovernanceLayerId;
  label: string;
  total: number;
  enabled: number;
}

interface SidebarConstitutionTabProps {
  rules: EditorialRuleFile[];
  layerSummaries: LayerSummary[];
  onToggleLayer?: (layerId: GovernanceLayerId, enable: boolean) => void;
  onToggleRule?: (ruleId: string) => void;
  onViewRule?: (rule: EditorialRuleFile) => void;
  onEditRule?: (ruleId: string) => void;
  onOpenReader?: (ruleId?: string | null) => void;
  onOpenRules: () => void;
  onCloseMobile: () => void;
}

export function SidebarConstitutionTab({
  rules,
  layerSummaries,
  onToggleLayer,
  onToggleRule,
  onViewRule,
  onEditRule,
  onOpenReader,
  onOpenRules,
  onCloseMobile,
}: SidebarConstitutionTabProps) {
  const [searchQuery, setSearchQuery] = React.useState('');
  const [collapsedLayers, setCollapsedLayers] = React.useState<
    Partial<Record<GovernanceLayerId, boolean>>
  >({});
  const [downloadedRuleId, setDownloadedRuleId] = React.useState<string | null>(
    null,
  );
  const [downloadedLayerId, setDownloadedLayerId] =
    React.useState<GovernanceLayerId | null>(null);
  const [downloadedAll, setDownloadedAll] = React.useState(false);

  const normalizedQuery = searchQuery.trim().toLowerCase();

  const groupedLayers = React.useMemo(() => {
    const byLayer = new Map<GovernanceLayerId, EditorialRuleFile[]>();
    for (const rule of rules) {
      if (normalizedQuery) {
        const haystack =
          `${rule.title} ${rule.filename} ${rule.relativePath} ${rule.layerLabel}`.toLowerCase();
        if (!haystack.includes(normalizedQuery)) continue;
      }
      const list = byLayer.get(rule.layerId);
      if (list) {
        list.push(rule);
      } else {
        byLayer.set(rule.layerId, [rule]);
      }
    }

    return layerSummaries
      .map((summary) => ({
        ...summary,
        docs: byLayer.get(summary.id) ?? [],
      }))
      .filter((layer) => layer.docs.length > 0);
  }, [layerSummaries, normalizedQuery, rules]);

  const totalVisibleDocs = React.useMemo(
    () => groupedLayers.reduce((acc, layer) => acc + layer.docs.length, 0),
    [groupedLayers],
  );
  const totalEnabledDocs = React.useMemo(
    () => rules.filter((r) => r.enabled).length,
    [rules],
  );

  const handleToggleLayerCollapse = (layerId: GovernanceLayerId) => {
    setCollapsedLayers((prev) => ({
      ...prev,
      [layerId]: !prev[layerId],
    }));
  };

  const handleDownloadRule = (rule: EditorialRuleFile) => {
    downloadSingleRuleFile(rule);
    setDownloadedRuleId(rule.id);
    window.setTimeout(() => {
      setDownloadedRuleId((prev) => (prev === rule.id ? null : prev));
    }, 1500);
  };

  const handleDownloadLayer = (
    layerId: GovernanceLayerId,
    layerLabel: string,
    docs: EditorialRuleFile[],
  ) => {
    if (docs.length === 0) return;
    downloadRulesAsZip(docs, {
      archiveName: `post-constitution-${layerId}-${new Date().toISOString().slice(0, 10)}.zip`,
      indexTitle: `وثائق ${layerLabel} — POST`,
    });
    setDownloadedLayerId(layerId);
    window.setTimeout(() => {
      setDownloadedLayerId((prev) => (prev === layerId ? null : prev));
    }, 1500);
  };

  const handleDownloadAll = () => {
    if (rules.length === 0) return;
    downloadRulesAsZip(rules);
    setDownloadedAll(true);
    window.setTimeout(() => setDownloadedAll(false), 1800);
  };

  const allCollapsed =
    groupedLayers.length > 0 &&
    groupedLayers.every((layer) => Boolean(collapsedLayers[layer.id]));

  const handleToggleCollapseAll = () => {
    if (allCollapsed) {
      setCollapsedLayers({});
      return;
    }
    const next: Partial<Record<GovernanceLayerId, boolean>> = {};
    for (const layer of groupedLayers) {
      next[layer.id] = true;
    }
    setCollapsedLayers(next);
  };

  return (
    <div
      className="flex flex-col gap-2"
      data-testid="sidebar-constitution-panel"
    >
      {/* Header summary + Search */}
      <section className="rounded-none bg-[#FFFFFF] dark:bg-[#27272C] p-2 space-y-2 border border-[#D8D8D5] dark:border-[#2E2E35]">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 min-w-0">
            <Layers className="w-3.5 h-3.5 text-[#F40009] shrink-0" />
            <span className="text-[11.5px] font-extrabold text-[#18181B] dark:text-white truncate">
              قائمة الدستور التحريري
            </span>
          </div>
          <div className="flex items-center gap-1 shrink-0">
            <span
              dir="ltr"
              className="px-1.5 py-0.5 text-[9.5px] font-mono font-bold tabular-nums bg-[#EBEBEA] dark:bg-[#313138] text-[#18181B] dark:text-white"
              title="الوثائق المفعّلة من الإجمالي"
            >
              {totalEnabledDocs}/{rules.length}
            </span>
            <button
              type="button"
              onClick={handleToggleCollapseAll}
              title={allCollapsed ? 'توسيع كل الطبقات' : 'طي كل الطبقات'}
              aria-label={allCollapsed ? 'توسيع كل الطبقات' : 'طي كل الطبقات'}
              className="post-press w-6 h-5 inline-flex items-center justify-center bg-[#EBEBEA] dark:bg-[#313138] hover:bg-[#18181B] dark:hover:bg-white text-[#3F3F46] dark:text-[#D4D4D8] hover:text-white dark:hover:text-[#18181B] border-0 rounded-none cursor-pointer transition-colors"
            >
              {allCollapsed ? (
                <ChevronDown className="w-3 h-3" />
              ) : (
                <ChevronUp className="w-3 h-3" />
              )}
            </button>
          </div>
        </div>

        {onOpenReader && (
          <button
            type="button"
            data-testid="sidebar-open-reader-btn"
            onClick={() => {
              onOpenReader(null);
              onCloseMobile();
            }}
            className="post-press w-full h-7 px-2.5 inline-flex items-center justify-center gap-1.5 bg-[#18181B] dark:bg-white text-white dark:text-[#18181B] hover:bg-[#313138] dark:hover:bg-[#E4E4E2] text-[11px] font-bold border-0 rounded-none cursor-pointer transition-colors"
          >
            <Library className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span>تصفح كموسوعة (قراءة هادئة)</span>
          </button>
        )}

        <div className="relative flex items-center">
          <Search className="w-3.5 h-3.5 text-[#71717A] dark:text-[#A1A1AA] absolute right-2 pointer-events-none" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="ابحث في وثائق الدستور..."
            aria-label="ابحث في وثائق الدستور"
            data-testid="constitution-search-input"
            className="w-full h-7 pr-7 pl-6 text-[11px] bg-[#F4F4F2] dark:bg-[#1E1E22] text-[#18181B] dark:text-white placeholder:text-[#71717A] dark:placeholder:text-[#8A8A95] border border-[#D4D4D2] dark:border-[#34343C] rounded-none focus:outline-none focus:border-[#F40009]"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              aria-label="مسح البحث"
              className="absolute left-1.5 w-4 h-4 inline-flex items-center justify-center text-[#71717A] hover:text-[#18181B] dark:hover:text-white bg-transparent border-0 p-0 cursor-pointer"
            >
              <X className="w-3 h-3" />
            </button>
          )}
        </div>

        {normalizedQuery && (
          <div className="text-[10px] text-[#52525B] dark:text-[#A1A1AA]">
            نتائج البحث:{' '}
            <span className="font-mono font-bold text-[#18181B] dark:text-white">
              {totalVisibleDocs}
            </span>{' '}
            وثيقة
          </div>
        )}
      </section>

      {/* Full grouped constitution document list (expanded by default) */}
      {groupedLayers.length === 0 ? (
        <div className="p-4 text-center text-[11px] text-[#52525B] dark:text-[#A1A1AA] bg-[#FFFFFF] dark:bg-[#27272C] border border-[#D8D8D5] dark:border-[#2E2E35]">
          لا توجد وثائق مطابقة للبحث الحالي.
        </div>
      ) : (
        <div className="space-y-2" data-testid="constitution-full-list">
          {groupedLayers.map((layer) => {
            const isExpanded =
              Boolean(normalizedQuery) || !collapsedLayers[layer.id];
            const allEnabled = layer.enabled === layer.total && layer.total > 0;
            const isLayerDownloaded = downloadedLayerId === layer.id;

            return (
              <section
                key={layer.id}
                className="rounded-none bg-[#FFFFFF] dark:bg-[#27272C] border border-[#D8D8D5] dark:border-[#2E2E35]"
              >
                {/* Layer header with collapse + download layer + toggle layer */}
                <div className="flex items-center justify-between gap-1.5 px-2 py-1.5 bg-[#E4E4E2] dark:bg-[#2E2E35] border-b border-[#D4D4D2] dark:border-[#3A3A44]">
                  <button
                    type="button"
                    onClick={() => handleToggleLayerCollapse(layer.id)}
                    aria-expanded={isExpanded}
                    className="flex items-center gap-1.5 min-w-0 flex-1 text-right bg-transparent border-0 p-0 cursor-pointer"
                  >
                    {isExpanded ? (
                      <ChevronUp className="w-3 h-3 text-[#52525B] dark:text-[#A1A1AA] shrink-0" />
                    ) : (
                      <ChevronDown className="w-3 h-3 text-[#52525B] dark:text-[#A1A1AA] shrink-0" />
                    )}
                    <div className="min-w-0 flex-1">
                      <div className="text-[11px] font-extrabold text-[#18181B] dark:text-white truncate leading-tight">
                        {layer.label}
                      </div>
                      <div
                        dir="ltr"
                        className="text-[9.5px] font-mono text-[#52525B] dark:text-[#A1A1AA] text-right leading-tight"
                      >
                        {layer.enabled}/{layer.total} docs
                      </div>
                    </div>
                  </button>

                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() =>
                        handleDownloadLayer(layer.id, layer.label, layer.docs)
                      }
                      title="تحميل وثائق هذه الطبقة (ZIP)"
                      aria-label={`تحميل وثائق ${layer.label}`}
                      className={`post-press w-6 h-5 inline-flex items-center justify-center border-0 rounded-none cursor-pointer transition-colors ${
                        isLayerDownloaded
                          ? 'bg-[#047857] text-white'
                          : 'bg-[#FFFFFF] dark:bg-[#202024] text-[#3F3F46] dark:text-[#D4D4D8] hover:bg-[#F40009] hover:text-white'
                      }`}
                    >
                      {isLayerDownloaded ? (
                        <Check className="w-3 h-3" />
                      ) : (
                        <FolderDown className="w-3 h-3" />
                      )}
                    </button>

                    {onToggleLayer && (
                      <button
                        type="button"
                        onClick={() => onToggleLayer(layer.id, !allEnabled)}
                        className={`post-press px-1.5 h-5 text-[9.5px] font-bold border-0 rounded-none cursor-pointer transition-colors ${
                          allEnabled
                            ? 'bg-[#18181B] dark:bg-white text-white dark:text-[#18181B] hover:bg-[#F40009] dark:hover:bg-[#F40009] dark:hover:text-white'
                            : 'bg-[#D4D4D2] dark:bg-[#3A3A44] text-[#3F3F46] dark:text-[#D4D4D8] hover:bg-[#18181B] hover:text-white dark:hover:bg-white dark:hover:text-[#18181B]'
                        }`}
                      >
                        {allEnabled ? 'مفعّل' : 'تفعيل'}
                      </button>
                    )}
                  </div>
                </div>

                {/* Documents inside this layer */}
                {isExpanded && (
                  <ul className="divide-y divide-[#ECECE9] dark:divide-[#32323A]">
                    {layer.docs.map((rule) => {
                      const isDownloaded = downloadedRuleId === rule.id;
                      const extBadge = getRuleExtensionBadge(rule.filename);

                      return (
                        <li
                          key={rule.id}
                          data-testid={`constitution-doc-row-${rule.id}`}
                          className={`px-2 py-1.5 transition-colors ${
                            rule.enabled
                              ? 'bg-[#FFFFFF] dark:bg-[#232328] hover:bg-[#F6F6F4] dark:hover:bg-[#2A2A31]'
                              : 'bg-[#F3F3F1] dark:bg-[#1D1D21] opacity-70 hover:opacity-100'
                          }`}
                        >
                          <div className="flex items-start gap-1.5">
                            <button
                              type="button"
                              onClick={() => {
                                if (onViewRule) {
                                  onViewRule(rule);
                                  onCloseMobile();
                                } else {
                                  onOpenRules();
                                }
                              }}
                              className="min-w-0 flex-1 text-right bg-transparent border-0 p-0 cursor-pointer group"
                              title={`معاينة: ${rule.title}`}
                            >
                              <div className="text-[11px] font-bold text-[#18181B] dark:text-white group-hover:text-[#F40009] dark:group-hover:text-[#FF5A5F] leading-snug line-clamp-2 transition-colors">
                                {rule.title}
                              </div>
                              <div
                                dir="ltr"
                                className="mt-0.5 flex items-center justify-end gap-1 min-w-0"
                              >
                                <span className="text-[9.5px] font-mono text-[#71717A] dark:text-[#A1A1AA] truncate">
                                  {rule.filename}
                                </span>
                                <span className="px-1 py-px text-[8.5px] font-mono font-bold bg-[#EBEBEA] dark:bg-[#313138] text-[#52525B] dark:text-[#D4D4D8] shrink-0">
                                  {extBadge}
                                </span>
                              </div>
                            </button>
                          </div>

                          {/* Quick task buttons row */}
                          <div className="mt-1.5 flex items-center justify-between gap-1">
                            <div className="flex items-center gap-1">
                              {onViewRule && (
                                <button
                                  type="button"
                                  data-testid={`constitution-view-doc-${rule.id}`}
                                  onClick={() => {
                                    onViewRule(rule);
                                    onCloseMobile();
                                  }}
                                  title="معاينة الوثيقة"
                                  aria-label={`معاينة ${rule.title}`}
                                  className="post-press h-6 px-1.5 inline-flex items-center gap-1 text-[9.5px] font-bold bg-[#F0F0EE] dark:bg-[#313138] text-[#27272A] dark:text-[#E4E4E7] hover:bg-[#18181B] hover:text-white dark:hover:bg-white dark:hover:text-[#18181B] border-0 rounded-none cursor-pointer transition-colors"
                                >
                                  <Eye className="w-3 h-3" />
                                  <span>عرض</span>
                                </button>
                              )}

                              {onEditRule && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    onEditRule(rule.id);
                                    onCloseMobile();
                                  }}
                                  title="تحرير في محرر الدستور"
                                  aria-label={`تحرير ${rule.title}`}
                                  className="post-press h-6 w-6 inline-flex items-center justify-center bg-[#F0F0EE] dark:bg-[#313138] text-[#27272A] dark:text-[#E4E4E7] hover:bg-[#18181B] hover:text-white dark:hover:bg-white dark:hover:text-[#18181B] border-0 rounded-none cursor-pointer transition-colors"
                                >
                                  <Edit3 className="w-3 h-3" />
                                </button>
                              )}

                              <button
                                type="button"
                                data-testid={`constitution-download-doc-${rule.id}`}
                                onClick={() => handleDownloadRule(rule)}
                                title="تحميل الوثيقة"
                                aria-label={`تحميل ${rule.title}`}
                                className={`post-press h-6 px-1.5 inline-flex items-center gap-1 text-[9.5px] font-bold border-0 rounded-none cursor-pointer transition-colors ${
                                  isDownloaded
                                    ? 'bg-[#047857] text-white'
                                    : 'bg-[#F0F0EE] dark:bg-[#313138] text-[#27272A] dark:text-[#E4E4E7] hover:bg-[#F40009] hover:text-white'
                                }`}
                              >
                                {isDownloaded ? (
                                  <>
                                    <Check className="w-3 h-3" />
                                    <span>تم</span>
                                  </>
                                ) : (
                                  <>
                                    <Download className="w-3 h-3" />
                                    <span>تحميل</span>
                                  </>
                                )}
                              </button>
                            </div>

                            {onToggleRule && (
                              <button
                                type="button"
                                onClick={() => onToggleRule(rule.id)}
                                title={
                                  rule.enabled
                                    ? 'تعطيل هذه الوثيقة'
                                    : 'تفعيل هذه الوثيقة'
                                }
                                aria-label={
                                  rule.enabled
                                    ? `تعطيل ${rule.title}`
                                    : `تفعيل ${rule.title}`
                                }
                                className={`post-press h-6 px-1.5 inline-flex items-center gap-1 text-[9.5px] font-bold border-0 rounded-none cursor-pointer transition-colors ${
                                  rule.enabled
                                    ? 'bg-[#ECFDF5] dark:bg-[#064E3B]/60 text-[#047857] dark:text-[#6EE7B7] hover:bg-[#F40009] hover:text-white dark:hover:bg-[#F40009] dark:hover:text-white'
                                    : 'bg-[#E4E4E2] dark:bg-[#313138] text-[#52525B] dark:text-[#A1A1AA] hover:bg-[#18181B] hover:text-white dark:hover:bg-white dark:hover:text-[#18181B]'
                                }`}
                              >
                                <Power className="w-2.5 h-2.5" />
                                <span>{rule.enabled ? 'مفعّلة' : 'معطّلة'}</span>
                              </button>
                            )}
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </section>
            );
          })}
        </div>
      )}

      {/* Sticky bottom actions bar: Download ALL + Open Full Editor */}
      <div className="sticky -bottom-2.5 -mx-2.5 -mb-2.5 mt-1 p-2.5 bg-[#EBEBEA] dark:bg-[#202024] border-t border-[#D4D4D2] dark:border-[#2E2E35] space-y-1.5 z-10">
        <button
          type="button"
          data-testid="constitution-download-all-btn"
          disabled={rules.length === 0}
          onClick={handleDownloadAll}
          className={`post-press w-full h-8 flex items-center justify-center gap-1.5 text-[11px] font-extrabold border-0 rounded-none cursor-pointer transition-colors disabled:opacity-50 disabled:cursor-not-allowed ${
            downloadedAll
              ? 'bg-[#047857] text-white'
              : 'bg-[#18181B] dark:bg-white text-white dark:text-[#18181B] hover:bg-[#F40009] dark:hover:bg-[#F40009] dark:hover:text-white'
          }`}
        >
          {downloadedAll ? (
            <>
              <Check className="w-3.5 h-3.5" />
              <span>تم تحميل كل الوثائق ({rules.length})</span>
            </>
          ) : (
            <>
              <Download className="w-3.5 h-3.5" />
              <span>تحميل كل الوثائق ({rules.length}) — ZIP</span>
            </>
          )}
        </button>

        <button
          type="button"
          onClick={() => {
            onOpenRules();
            onCloseMobile();
          }}
          className="post-press w-full h-7 flex items-center justify-center gap-1.5 text-[10.5px] font-bold bg-[#F40009] hover:bg-[#D60008] text-white border-0 rounded-none cursor-pointer transition-colors"
        >
          <BookOpen className="w-3 h-3" />
          <span>فتح محرر الدستور الكامل</span>
        </button>
      </div>
    </div>
  );
}
