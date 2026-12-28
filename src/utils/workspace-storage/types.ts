import type { WorkspaceBackupPayload } from '../indexedDbStorage';
import type { EditorialReviewComment } from '../reviewComments';
import type { ComplianceProfileDefinition } from '../complianceAuditor';

export type WorkspaceStorageKind = 'browser' | 'web_file' | 'tauri_file';

export const WORKSPACE_FILE_EXT = '.post.json';
export const DEFAULT_WORKSPACE_FILENAME = `post-archive${WORKSPACE_FILE_EXT}`;
export const WORKSPACE_STORAGE_MODE_KEY = 'post_workspace_storage_mode_v1';
export const WORKSPACE_STORAGE_META_KEY = 'post_workspace_storage_meta_v1';
export const WORKSPACE_FILE_HANDLE_IDB_KEY = 'workspace_file_handle_v1';
export const WORKSPACE_STORAGE_UPDATED_EVENT = 'post:workspace-storage-updated';

/**
 * Extended workspace archive payload wrapped inside a secret-stripped
 * SignedBackupEnvelope (SHA-256 checksummed). Keeps full backwards compatibility
 * with `post-workspace-backup/v1`.
 */
export interface UnifiedWorkspacePayload
  extends WorkspaceBackupPayload,
    Record<string, unknown> {
  customComplianceProfiles?: ComplianceProfileDefinition[];
  reviewComments?: EditorialReviewComment[];
}

export type WorkspacePermissionState = 'granted' | 'prompt' | 'denied' | 'not_applicable';

export interface WorkspaceConflictState {
  detectedAt: number;
  lastKnownChecksum: string | null;
  lastKnownModifiedAt: number | null;
  diskChecksum: string | null;
  diskModifiedAt: number | null;
  reasonAr: string;
}

export interface WorkspaceStorageStatus {
  kind: WorkspaceStorageKind;
  labelAr: string;
  fileName: string | null;
  filePath: string | null;
  lastSavedAt: number | null;
  lastChecksumSha256: string | null;
  lastModifiedAt: number | null;
  lastSizeBytes: number | null;
  permissionState: WorkspacePermissionState;
  supported: boolean;
  saving: boolean;
  dirty: boolean;
  conflict: WorkspaceConflictState | null;
  errorAr: string | null;
}

export interface WorkspaceTargetResult {
  ok: boolean;
  cancelled?: boolean;
  fileName?: string | null;
  filePath?: string | null;
  isNewFile?: boolean;
  errorAr?: string;
}

export interface WorkspaceLoadResult {
  ok: boolean;
  payload?: UnifiedWorkspacePayload;
  checksumSha256?: string | null;
  modifiedAt?: number | null;
  sizeBytes?: number | null;
  fileName?: string | null;
  filePath?: string | null;
  usedLegacyFormat?: boolean;
  needsPermission?: boolean;
  errorAr?: string;
}

export interface WorkspaceSaveOptions {
  force?: boolean;
  createBackup?: boolean;
  expectedChecksum?: string | null;
  expectedModifiedAt?: number | null;
}

export interface WorkspaceSaveResult {
  ok: boolean;
  savedAt?: number;
  checksumSha256?: string | null;
  modifiedAt?: number | null;
  sizeBytes?: number | null;
  conflict?: WorkspaceConflictState;
  needsPermission?: boolean;
  errorAr?: string;
}

export interface WorkspaceStorageAdapter {
  readonly kind: WorkspaceStorageKind;
  isSupported(): boolean;
  getStatus(): WorkspaceStorageStatus;
  selectTarget(options?: { mode?: 'create' | 'open' }): Promise<WorkspaceTargetResult>;
  requestPermission?(): Promise<boolean>;
  loadWorkspace(): Promise<WorkspaceLoadResult>;
  saveWorkspace(
    payload: UnifiedWorkspacePayload,
    options?: WorkspaceSaveOptions,
  ): Promise<WorkspaceSaveResult>;
  exportSnapshotBackup(payload: UnifiedWorkspacePayload): Promise<WorkspaceSaveResult>;
  detach?(): Promise<void>;
}

export interface PersistedStorageMeta {
  kind: WorkspaceStorageKind;
  fileName: string | null;
  filePath: string | null;
  lastSavedAt: number | null;
  lastChecksumSha256: string | null;
  lastModifiedAt: number | null;
  lastSizeBytes: number | null;
}
