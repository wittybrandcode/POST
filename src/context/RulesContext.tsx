import React from 'react';
import type { EditorialRuleFile, GovernanceLayerId } from '../types/editorial';
import { useCloudRulesSync } from '../hooks/useCloudRulesSync';
import { useEditorialRules } from '../hooks/useEditorialRules';
import { useWorkspaceUI } from './WorkspaceUIContext';

import type { RuleVersionsMap } from '../utils/constitutionHealth';

export interface RulesContextValue {
  baseRules: EditorialRuleFile[];
  rulesLoading: boolean;
  customRules: EditorialRuleFile[];
  setCustomRules: React.Dispatch<React.SetStateAction<EditorialRuleFile[]>>;
  disabledRuleIds: string[];
  setDisabledRuleIds: React.Dispatch<React.SetStateAction<string[]>>;
  editedRules: Record<string, string>;
  setEditedRules: React.Dispatch<React.SetStateAction<Record<string, string>>>;
  ruleVersions: RuleVersionsMap;
  effectiveRules: EditorialRuleFile[];
  activeRulesCount: number;
  handleToggleRule: (id: string) => void;
  handleToggleLayer: (layerId: GovernanceLayerId, enable: boolean) => void;
  handleEditRule: (id: string, content: string) => void;
  handleResetRule: (id: string) => void;
  handleResetAllOverrides: () => void;
  handleAddCustomRules: (added: EditorialRuleFile[]) => void;
  handleDeleteCustomRule: (id: string) => void;
  handleSaveRuleVersion: (id: string, note: string) => void;
  handleDeleteRuleVersion: (id: string, versionId: string) => void;
  handleRestoreRuleVersion: (id: string, versionId: string) => void;
  rulesSyncError: string | null;
  syncRulesNow: () => Promise<void>;
}

const RulesContext = React.createContext<RulesContextValue | null>(null);

export function RulesProvider({ children }: { children: React.ReactNode }) {
  const { setStorageQuotaWarning } = useWorkspaceUI();

  const handleRulesQuotaWarning = React.useCallback(
    (message: string) => {
      setStorageQuotaWarning(message);
    },
    [setStorageQuotaWarning],
  );

  const rules = useEditorialRules({ onQuotaWarning: handleRulesQuotaWarning });

  const cloudRulesSync = useCloudRulesSync({
    customRules: rules.customRules,
    setCustomRules: rules.setCustomRules,
    disabledRuleIds: rules.disabledRuleIds,
    setDisabledRuleIds: rules.setDisabledRuleIds,
    editedRules: rules.editedRules,
    setEditedRules: rules.setEditedRules,
  });

  const handleResetRuleSynced = React.useCallback(
    (id: string) => {
      rules.handleResetRule(id);
      void cloudRulesSync.deleteCloudEditedRule(id);
    },
    [cloudRulesSync.deleteCloudEditedRule, rules.handleResetRule],
  );

  const handleResetAllOverridesSynced = React.useCallback(() => {
    rules.handleResetAllOverrides();
    void cloudRulesSync.resetCloudRuleOverrides();
  }, [cloudRulesSync.resetCloudRuleOverrides, rules.handleResetAllOverrides]);

  const handleDeleteCustomRuleSynced = React.useCallback(
    (id: string) => {
      rules.handleDeleteCustomRule(id);
      void cloudRulesSync.deleteCloudCustomRule(id);
    },
    [cloudRulesSync.deleteCloudCustomRule, rules.handleDeleteCustomRule],
  );

  const value = React.useMemo<RulesContextValue>(
    () => ({
      baseRules: rules.baseRules,
      rulesLoading: rules.rulesLoading,
      customRules: rules.customRules,
      setCustomRules: rules.setCustomRules,
      disabledRuleIds: rules.disabledRuleIds,
      setDisabledRuleIds: rules.setDisabledRuleIds,
      editedRules: rules.editedRules,
      setEditedRules: rules.setEditedRules,
      ruleVersions: rules.ruleVersions,
      effectiveRules: rules.effectiveRules,
      activeRulesCount: rules.activeRulesCount,
      handleToggleRule: rules.handleToggleRule,
      handleToggleLayer: rules.handleToggleLayer,
      handleEditRule: rules.handleEditRule,
      handleResetRule: handleResetRuleSynced,
      handleResetAllOverrides: handleResetAllOverridesSynced,
      handleAddCustomRules: rules.handleAddCustomRules,
      handleDeleteCustomRule: handleDeleteCustomRuleSynced,
      handleSaveRuleVersion: rules.handleSaveRuleVersion,
      handleDeleteRuleVersion: rules.handleDeleteRuleVersion,
      handleRestoreRuleVersion: rules.handleRestoreRuleVersion,
      rulesSyncError: cloudRulesSync.rulesSyncError,
      syncRulesNow: cloudRulesSync.syncRulesNow,
    }),
    [
      cloudRulesSync.rulesSyncError,
      cloudRulesSync.syncRulesNow,
      handleDeleteCustomRuleSynced,
      handleResetAllOverridesSynced,
      handleResetRuleSynced,
      rules.activeRulesCount,
      rules.baseRules,
      rules.customRules,
      rules.disabledRuleIds,
      rules.editedRules,
      rules.effectiveRules,
      rules.handleAddCustomRules,
      rules.handleDeleteRuleVersion,
      rules.handleEditRule,
      rules.handleRestoreRuleVersion,
      rules.handleSaveRuleVersion,
      rules.handleToggleLayer,
      rules.handleToggleRule,
      rules.ruleVersions,
      rules.rulesLoading,
      rules.setCustomRules,
      rules.setDisabledRuleIds,
      rules.setEditedRules,
    ],
  );

  return (
    <RulesContext.Provider value={value}>{children}</RulesContext.Provider>
  );
}

export function useRules(): RulesContextValue {
  const ctx = React.useContext(RulesContext);
  if (!ctx) {
    throw new Error('useRules must be used within RulesProvider');
  }
  return ctx;
}
