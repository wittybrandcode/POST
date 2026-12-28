import React from 'react';
import { ChevronDown, ChevronLeft, Home } from 'lucide-react';
import type { EditorialRuleFile, GovernanceLayerId } from '../../types/editorial';
import {
  getCleanReaderTitle,
  getReaderDocCode,
  type ReaderLayerGroup,
} from '../../utils/constitutionReader';

interface ReaderSidebarProps {
  groups: ReaderLayerGroup[];
  activeRuleId: string | null;
  onSelectHome: () => void;
  onSelectRule: (rule: EditorialRuleFile) => void;
}

export function ReaderSidebar({
  groups,
  activeRuleId,
  onSelectHome,
  onSelectRule,
}: ReaderSidebarProps) {
  const [collapsed, setCollapsed] = React.useState<
    Partial<Record<GovernanceLayerId, boolean>>
  >({});

  // Auto-expand the layer containing the active rule
  React.useEffect(() => {
    if (!activeRuleId) return;
    const owner = groups.find((g) => g.docs.some((d) => d.id === activeRuleId));
    if (!owner) return;
    setCollapsed((prev) => (prev[owner.id] ? { ...prev, [owner.id]: false } : prev));
  }, [activeRuleId, groups]);

  return (
    <nav
      aria-label="فهرس وثائق الدستور"
      className="h-full overflow-y-auto px-3 py-5 space-y-5 select-none"
    >
      <button
        type="button"
        onClick={onSelectHome}
        data-testid="reader-home-nav-btn"
        className={`w-full flex items-center gap-2 px-2.5 py-2 text-right text-[13px] transition-colors border-0 rounded-none cursor-pointer ${
          activeRuleId === null
            ? 'bg-[#F0F0EE] dark:bg-[#24242A] text-[#18181B] dark:text-white font-bold'
            : 'bg-transparent text-[#52525B] dark:text-[#A1A1AA] hover:text-[#18181B] dark:hover:text-white hover:bg-[#F4F4F2] dark:hover:bg-[#1F1F24] font-semibold'
        }`}
      >
        <Home className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
        <span>فهرس الموسوعة</span>
      </button>

      <div className="space-y-4">
        {groups.map((group) => {
          const isCollapsed = Boolean(collapsed[group.id]);
          return (
            <section key={group.id}>
              <button
                type="button"
                onClick={() =>
                  setCollapsed((prev) => ({
                    ...prev,
                    [group.id]: !prev[group.id],
                  }))
                }
                aria-expanded={!isCollapsed}
                className="w-full flex items-center justify-between gap-2 px-2.5 py-1 text-right bg-transparent border-0 cursor-pointer group"
              >
                <span className="text-[11.5px] font-bold text-[#71717A] dark:text-[#9CA3AF] group-hover:text-[#18181B] dark:group-hover:text-white transition-colors truncate">
                  {group.label}
                </span>
                {isCollapsed ? (
                  <ChevronLeft className="w-3.5 h-3.5 text-[#A1A1AA] shrink-0" aria-hidden="true" />
                ) : (
                  <ChevronDown className="w-3.5 h-3.5 text-[#A1A1AA] shrink-0" aria-hidden="true" />
                )}
              </button>

              {!isCollapsed && (
                <ul className="mt-1 space-y-0.5">
                  {group.docs.map((rule) => {
                    const isActive = rule.id === activeRuleId;
                    const code = getReaderDocCode(rule);
                    const cleanTitle = getCleanReaderTitle(rule);

                    return (
                      <li key={rule.id}>
                        <button
                          type="button"
                          onClick={() => onSelectRule(rule)}
                          data-testid={`reader-nav-doc-${rule.id}`}
                          aria-current={isActive ? 'page' : undefined}
                          className={`w-full flex items-baseline gap-2 px-2.5 py-1.5 text-right border-0 rounded-none transition-colors cursor-pointer ${
                            isActive
                              ? 'bg-[#FEF2F2] dark:bg-[#2A181A] text-[#C80008] dark:text-[#FF6B6F] font-bold'
                              : 'bg-transparent text-[#3F3F46] dark:text-[#D4D4D8] hover:bg-[#F4F4F2] dark:hover:bg-[#1F1F24] hover:text-[#18181B] dark:hover:text-white font-medium'
                          }`}
                        >
                          {code && (
                            <span
                              dir="ltr"
                              className={`text-[10.5px] font-mono tabular-nums shrink-0 ${
                                isActive
                                  ? 'text-[#F40009] dark:text-[#FF6B6F]'
                                  : 'text-[#A1A1AA] dark:text-[#71717A]'
                              }`}
                            >
                              {code}
                            </span>
                          )}
                          <span className="text-[12.5px] leading-snug line-clamp-2">
                            {cleanTitle}
                          </span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>
          );
        })}
      </div>
    </nav>
  );
}
