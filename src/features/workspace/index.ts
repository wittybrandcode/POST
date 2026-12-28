export { WorkspaceBanners } from '../../components/WorkspaceBanners';
export { ErrorBoundary } from '../../components/ErrorBoundary';
export { PostLogo } from '../../components/PostLogo';
export {
  WorkspaceUIProvider,
  useWorkspaceUI,
  type DocModalState,
  type FocusedRuleTarget,
  type WorkspaceUIContextValue,
} from '../../context/WorkspaceUIContext';
export { useWorkspacePersistence } from '../../hooks/useWorkspacePersistence';
export {
  BackdropAttribution,
  BackdropControlsBar,
  StudioBackdrop,
  useStudioBackdrop,
} from '../../components/studio-backdrop';
export { AppUpdaterProvider, useAppUpdater } from '../../hooks/useAppUpdater';
export {
  UpdateNotificationBar,
  UpdatePromptDialog,
} from '../../components/UpdatePromptDialog';
export * from '../../utils/workspaceLayout';
export * from '../../utils/accessGate';
