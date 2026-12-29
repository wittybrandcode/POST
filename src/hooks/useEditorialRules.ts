import React from 'react';
import type { EditorialRuleFile, GovernanceLayerId } from '../types/editorial';
import { extractMarkdownTitle } from '../utils/editorialRules';
import { resolveApiUrl } from '../utils/apiBase';
import {
  appendRuleVersionSnapshot,
  deleteRuleVersionSnapshot,
  type RuleVersionsMap,
} from '../utils/constitutionHealth';
import {
  loadCustomRules,
  loadDisabledRuleIds,
  loadEditedRulesMap,
  loadRuleVersionsMap,
  saveCustomRules,
  saveDisabledRuleIds,
  saveEditedRulesMap,
  saveRuleVersionsMap,
} from '../utils/storage';

interface UseEditorialRulesOptions {
  onQuotaWarning?: (message: string) => void;
}

export function useEditorialRules({ onQuotaWarning }: UseEditorialRulesOptions = {}) {
  const [baseRules, setBaseRules] = React.useState<EditorialRuleFile[]>([]);
  const [rulesLoading, setRulesLoading] = React.useState(true);
  const [customRules, setCustomRules] = React.useState<EditorialRuleFile[]>(() =>
    loadCustomRules(),
  );
  const [disabledRuleIds, setDisabledRuleIds] = React.useState<string[]>(() =>
    loadDisabledRuleIds(),
  );
  const [editedRules, setEditedRules] = React.useState<Record<string, string>>(() =>
    loadEditedRulesMap(),
  );
  const [ruleVersions, setRuleVersions] = React.useState<RuleVersionsMap>(() =>
    loadRuleVersionsMap(),
  );

  React.useEffect(() => {
    let cancelled = false;
    const isDesktop =
      typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;
    const retryDelays = isDesktop ? [450, 900, 1500, 2200, 3000] : [];

    const fetchEditorialRules = async () => {
      for (let attempt = 0; attempt <= retryDelays.length; attempt += 1) {
        if (cancelled) return;
        try {
          const res = await fetch(resolveApiUrl('/api/editorial/rules'));
          if (!res.ok) {
            throw new Error('Failed to load editorial rules');
          }
          const data = (await res.json()) as { rules?: EditorialRuleFile[] };
          if (!cancelled && Array.isArray(data.rules)) {
            setBaseRules(data.rules);
            setRulesLoading(false);
            return;
          }
        } catch {
          if (attempt < retryDelays.length) {
            await new Promise((resolve) =>
              setTimeout(resolve, retryDelays[attempt]),
            );
            continue;
          }
        }
      }
      if (!cancelled) {
        setRulesLoading(false);
      }
    };
    void fetchEditorialRules();
    return () => {
      cancelled = true;
    };
  }, []);

  React.useEffect(() => {
    const res = saveCustomRules(customRules);
    if (res.quotaExceeded) {
      onQuotaWarning?.(
        'مساحة التخزين المحلية ممتلئة؛ تعذر حفظ التعديلات على القواعد المخصصة.',
      );
    }
  }, [customRules, onQuotaWarning]);

  React.useEffect(() => {
    saveDisabledRuleIds(disabledRuleIds);
  }, [disabledRuleIds]);

  React.useEffect(() => {
    saveEditedRulesMap(editedRules);
  }, [editedRules]);

  React.useEffect(() => {
    const res = saveRuleVersionsMap(ruleVersions);
    if (res.quotaExceeded) {
      onQuotaWarning?.(
        'مساحة التخزين المحلية ممتلئة؛ تعذر حفظ سجل إصدارات وثائق الدستور.',
      );
    }
  }, [ruleVersions, onQuotaWarning]);

  const effectiveRules = React.useMemo(() => {
    const disabledSet = new Set(disabledRuleIds);
    const mergedBase = baseRules.map((rule) => {
      const editedContent = editedRules[rule.id];
      const content = editedContent ?? rule.content;
      return {
        ...rule,
        enabled: !disabledSet.has(rule.id),
        content,
        title:
          editedContent !== undefined
            ? extractMarkdownTitle(content, rule.filename)
            : rule.title,
      };
    });
    const mergedCustom = customRules.map((rule) => ({
      ...rule,
      enabled: rule.enabled && !disabledSet.has(rule.id),
    }));
    return [...mergedCustom, ...mergedBase];
  }, [baseRules, customRules, disabledRuleIds, editedRules]);

  const activeRulesCount = React.useMemo(
    () =>
      effectiveRules.filter((r) => r.enabled && r.content.trim().length > 0)
        .length,
    [effectiveRules],
  );

  const handleToggleRule = React.useCallback((id: string) => {
    setDisabledRuleIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id],
    );
  }, []);

  const handleToggleLayer = React.useCallback(
    (layerId: GovernanceLayerId, enable: boolean) => {
      const layerIds = effectiveRules
        .filter((r) => r.layerId === layerId)
        .map((r) => r.id);
      if (layerIds.length === 0) return;

      setDisabledRuleIds((prev) => {
        const set = new Set(prev);
        for (const id of layerIds) {
          if (enable) {
            set.delete(id);
          } else {
            set.add(id);
          }
        }
        return Array.from(set);
      });
    },
    [effectiveRules],
  );

  const handleEditRule = React.useCallback(
    (id: string, content: string) => {
      const isCustom = customRules.some((r) => r.id === id);
      if (isCustom) {
        setCustomRules((prev) =>
          prev.map((r) =>
            r.id === id
              ? {
                  ...r,
                  content,
                  title: extractMarkdownTitle(content, r.filename),
                  updatedAt: Date.now(),
                }
              : r,
          ),
        );
      } else {
        setEditedRules((prev) => ({ ...prev, [id]: content }));
      }
    },
    [customRules],
  );

  const handleResetRule = React.useCallback((id: string) => {
    setEditedRules((prev) => {
      if (!(id in prev)) return prev;
      const next = { ...prev };
      delete next[id];
      return next;
    });
  }, []);

  const handleResetAllOverrides = React.useCallback(() => {
    setDisabledRuleIds([]);
    setEditedRules({});
  }, []);

  const handleAddCustomRules = React.useCallback((added: EditorialRuleFile[]) => {
    setCustomRules((prev) => {
      const map = new Map(prev.map((r) => [r.filename.toLowerCase(), r]));
      for (const item of added) {
        map.set(item.filename.toLowerCase(), item);
      }
      return Array.from(map.values());
    });
  }, []);

  const handleDeleteCustomRule = React.useCallback((id: string) => {
    setCustomRules((prev) => prev.filter((r) => r.id !== id));
    setDisabledRuleIds((prev) => prev.filter((item) => item !== id));
    setRuleVersions((prev) => {
      if (!(id in prev)) return prev;
      const next = { ...prev };
      delete next[id];
      return next;
    });
  }, []);

  const handleSaveRuleVersion = React.useCallback(
    (id: string, note: string) => {
      const target = effectiveRules.find((r) => r.id === id);
      if (!target) return;
      setRuleVersions((prev) =>
        appendRuleVersionSnapshot(prev, id, target.content, note),
      );
    },
    [effectiveRules],
  );

  const handleDeleteRuleVersion = React.useCallback(
    (id: string, versionId: string) => {
      setRuleVersions((prev) => deleteRuleVersionSnapshot(prev, id, versionId));
    },
    [],
  );

  const handleRestoreRuleVersion = React.useCallback(
    (id: string, versionId: string) => {
      const versions = ruleVersions[id];
      const match = versions?.find((v) => v.id === versionId);
      if (!match) return;
      handleEditRule(id, match.content);
    },
    [handleEditRule, ruleVersions],
  );

  return {
    baseRules,
    rulesLoading,
    customRules,
    setCustomRules,
    disabledRuleIds,
    setDisabledRuleIds,
    editedRules,
    setEditedRules,
    ruleVersions,
    effectiveRules,
    activeRulesCount,
    handleToggleRule,
    handleToggleLayer,
    handleEditRule,
    handleResetRule,
    handleResetAllOverrides,
    handleAddCustomRules,
    handleDeleteCustomRule,
    handleSaveRuleVersion,
    handleDeleteRuleVersion,
    handleRestoreRuleVersion,
  };
}
