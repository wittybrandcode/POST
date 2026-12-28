import type React from 'react';
import type {
  AiProviderSelection,
  ArticleOutputFormat,
  AttachedEditorialDocument,
  CalibrationEvent,
  CalibrationEventType,
  ChatMessage,
  ChatSession,
  ComposerIntent,
  EditorialAngle,
  EditorialMode,
  EnginePreferences,
  Gate0OverrideRecord,
} from '../../types/editorial';
import type {
  ComplianceProfileDefinition,
  ComplianceProfileId,
} from '../../utils/complianceAuditor';
import type { EntryFlowState } from '../../utils/entryFlow';
import type { useArticleSpeech } from '../../components/ArticleAudioPlayer';
import type { DockedArticleActions } from '../../components/ChatComposer';
import type { SidebarQaSnapshot } from '../../components/editorial-sidebar/SidebarConsoleTab';
import type { useCloudArchiveSync } from '../../hooks/useCloudArchiveSync';
import type { useEditorialStream } from '../../hooks/useEditorialStream';
import type { usePartialEditorialActions } from '../../hooks/usePartialEditorialActions';
import type { useWorkspaceExports } from '../../hooks/useWorkspaceExports';
import type { useWorkspacePersistence } from '../../hooks/useWorkspacePersistence';
import type {
  UnifiedWorkspacePayload,
  WorkspaceSaveResult,
  WorkspaceStorageStatus,
} from '../../utils/workspace-storage';

export interface WorkspaceStorageController {
  status: WorkspaceStorageStatus;
  isDirectFileSupported: boolean;
  switchToLocalFile: (
    mode: 'create' | 'open',
    migrateCurrent?: boolean,
  ) => Promise<{ ok: boolean; cancelled?: boolean; errorAr?: string }>;
  switchToBrowser: () => Promise<void>;
  saveNow: () => Promise<WorkspaceSaveResult>;
  flushPendingSave: () => Promise<WorkspaceSaveResult | null>;
  requestPermission: () => Promise<boolean>;
  resolveConflict: (
    choice: 'merge' | 'use_disk' | 'overwrite_disk',
  ) => Promise<{ ok: boolean; errorAr?: string }>;
  exportSnapshotBackup: () => Promise<WorkspaceSaveResult>;
  importRawWorkspaceJson: (
    rawText: string,
  ) => Promise<
    { ok: true; payload: UnifiedWorkspacePayload } | { ok: false; errorAr: string }
  >;
  applyLoadedWorkspace: (payload: UnifiedWorkspacePayload) => void;
}

export interface SessionsContextValue {
  sessions: ChatSession[];
  activeSessionId: string | null;
  activeSession: ChatSession | null;
  entryFlow: EntryFlowState;
  setEntryFlow: React.Dispatch<React.SetStateAction<EntryFlowState>>;
  enginePrefs: EnginePreferences;
  handleSaveEnginePreferences: (next: EnginePreferences) => void;
  providers: ReturnType<typeof useWorkspacePersistence>['providers'];
  compatiblePresets: ReturnType<typeof useWorkspacePersistence>['compatiblePresets'];
  hasCustomOpenAiBaseUrl: boolean;
  refreshProviders: () => Promise<void>;
  storageEngineLabel: string;
  workspaceStorage: WorkspaceStorageController;
  accessGatePromptOpen: boolean;
  setAccessGatePromptOpen: React.Dispatch<React.SetStateAction<boolean>>;
  accessKeyDraft: string;
  setAccessKeyDraft: React.Dispatch<React.SetStateAction<string>>;
  accessKeyActive: boolean;
  setAccessKeyActive: React.Dispatch<React.SetStateAction<boolean>>;
  mode: EditorialMode;
  angle: EditorialAngle;
  customAngle: string;
  defaultViewFormat: ArticleOutputFormat;
  selectedProvider: AiProviderSelection;
  setSelectedProvider: React.Dispatch<React.SetStateAction<AiProviderSelection>>;
  includeImages: boolean;
  toggleIncludeImages: () => void;
  enableWebSearch: boolean;
  toggleEnableWebSearch: () => void;
  input: string;
  setInput: React.Dispatch<React.SetStateAction<string>>;
  handleModeChange: (nextMode: EditorialMode) => void;
  setAngle: React.Dispatch<React.SetStateAction<EditorialAngle>>;
  setCustomAngle: React.Dispatch<React.SetStateAction<string>>;
  composerIntent: ComposerIntent;
  setComposerIntent: (intent: ComposerIntent) => void;
  activeComplianceProfileId: ComplianceProfileId;
  activeComplianceProfile: ComplianceProfileDefinition;
  customComplianceProfiles: ComplianceProfileDefinition[];
  allComplianceProfiles: ComplianceProfileDefinition[];
  setActiveComplianceProfileId: (id: ComplianceProfileId) => void;
  handleSaveCustomComplianceProfile: (profile: ComplianceProfileDefinition) => void;
  handleDeleteCustomComplianceProfile: (id: string) => void;
  runAiDeepAuditFromReport: (sourceText: string) => void;
  submitPrompt: () => void;
  onEntryFocus: () => void;
  dismissOverlay: () => void;
  calibrationEvents: CalibrationEvent[];
  recordCalibrationEvent: (event: {
    type: CalibrationEventType;
    ruleRef?: string;
    detail: string;
    mode?: EditorialMode;
  }) => void;
  attachments: AttachedEditorialDocument[];
  sessionAttachments: AttachedEditorialDocument[];
  handleAddAttachments: (docs: AttachedEditorialDocument[]) => void;
  handleRemoveAttachment: (id: string) => void;
  handleUpdateAttachment: (id: string, nextDoc: AttachedEditorialDocument) => void;
  handleRedactAttachment: (id: string) => void;
  hiddenAuditByMsg: Record<string, boolean>;
  gate0Overrides: Record<string, Gate0OverrideRecord>;
  handleSignGate0Override: (messageId: string, reason: string) => void;
  handleClearGate0Override: (messageId: string) => void;
  activeEngineSummary: string;
  headerModelTag: string;
  latestCompletedModelMsg: ChatMessage | null;
  latestQaSnapshot: SidebarQaSnapshot | null;
  dockedArticleActions: DockedArticleActions | null;
  hasSessionMessages: boolean;
  isEntryChromeHidden: boolean;
  isEntryIdle: boolean;
  handleGoHome: () => void;
  handleNewSession: () => void;
  handleSelectSession: (id: string, bodySearchQuery?: string) => void;
  handleDeleteSession: (id: string) => void;
  handleSelectArticleViewMode: (
    messageId: string,
    viewMode: ArticleOutputFormat,
    sourceText: string,
    hasAudit: boolean,
  ) => void;
  handleOpenDocLink: (docRef: string) => void;
  stream: ReturnType<typeof useEditorialStream>;
  partial: ReturnType<typeof usePartialEditorialActions>;
  exports: ReturnType<typeof useWorkspaceExports>;
  articleSpeech: ReturnType<typeof useArticleSpeech>;
  cloudSync: ReturnType<typeof useCloudArchiveSync>;
  handleCloudSyncAll: () => void;
}
