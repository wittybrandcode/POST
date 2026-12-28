import {
  WORKSPACE_BACKUP_SCHEMA,
  idbMetaDelete,
  idbMetaGet,
  idbMetaSet,
  parseAndValidateWorkspaceBackup,
} from '../indexedDbStorage';
import {
  createSignedBackupEnvelope,
  validateBackupEnvelope,
} from '../backupIntegrity';
import { sanitizeIncomingCustomProfiles } from '../complianceProfilesStorage';
import type { EditorialReviewComment } from '../reviewComments';
import { buildDailyBackupFilename } from './autoBackupPolicy';
import { detectWorkspaceConflict } from './conflictResolver';
import {
  DEFAULT_WORKSPACE_FILENAME,
  WORKSPACE_FILE_HANDLE_IDB_KEY,
  type UnifiedWorkspacePayload,
  type WorkspaceConflictState,
  type WorkspaceLoadResult,
  type WorkspacePermissionState,
  type WorkspaceSaveOptions,
  type WorkspaceSaveResult,
  type WorkspaceStorageAdapter,
  type WorkspaceStorageStatus,
  type WorkspaceTargetResult,
} from './types';

interface FileSystemWritableLike {
  write(data: string): Promise<void>;
  close(): Promise<void>;
}

interface FileSystemFileHandleLike {
  readonly name: string;
  getFile(): Promise<File>;
  createWritable(): Promise<FileSystemWritableLike>;
  queryPermission?(desc: { mode: 'read' | 'readwrite' }): Promise<PermissionState>;
  requestPermission?(desc: { mode: 'read' | 'readwrite' }): Promise<PermissionState>;
}

interface PickerWindow extends Window {
  showSaveFilePicker?: (opts?: {
    suggestedName?: string;
    types?: Array<{ description: string; accept: Record<string, string[]> }>;
  }) => Promise<FileSystemFileHandleLike>;
  showOpenFilePicker?: (opts?: {
    multiple?: boolean;
    types?: Array<{ description: string; accept: Record<string, string[]> }>;
  }) => Promise<FileSystemFileHandleLike[]>;
}

export function isFileSystemAccessSupported(): boolean {
  if (typeof window === 'undefined') return false;
  const w = window as PickerWindow;
  return (
    typeof w.showSaveFilePicker === 'function' &&
    typeof w.showOpenFilePicker === 'function'
  );
}

/**
 * Parses either a SHA-256 signed envelope (`schemaVersion: 1`) or a legacy
 * raw `post-workspace-backup/v1` JSON string into a validated UnifiedWorkspacePayload.
 */
export async function parseWorkspaceFileText(
  rawText: string,
): Promise<{
  ok: true;
  payload: UnifiedWorkspacePayload;
  checksumSha256: string | null;
  usedLegacyFormat: boolean;
} | { ok: false; errorAr: string }> {
  if (typeof rawText !== 'string' || !rawText.trim()) {
    return { ok: false, errorAr: 'الملف المحدد فارغ.' };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    return { ok: false, errorAr: 'تعذر قراءة ملف JSON؛ تأكد من سلامة تنسيق الملف.' };
  }

  if (
    parsed &&
    typeof parsed === 'object' &&
    'schemaVersion' in parsed &&
    'checksumSha256' in parsed
  ) {
    const validated = await validateBackupEnvelope<UnifiedWorkspacePayload>(parsed);
    if (!validated.ok) {
      return {
        ok: false,
        errorAr: 'reason' in validated ? validated.reason : 'فشل التحقق من سلامة الملف.',
      };
    }
    const baseCheck = parseAndValidateWorkspaceBackup(
      JSON.stringify(validated.envelope.payload),
    );
    if (!baseCheck.ok) {
      return {
        ok: false,
        errorAr: 'errorAr' in baseCheck ? baseCheck.errorAr : 'بيانات الملف غير صالحة.',
      };
    }
    const rawPayload = validated.envelope.payload;
    const customComplianceProfiles = sanitizeIncomingCustomProfiles(
      rawPayload.customComplianceProfiles,
    );
    const reviewComments = Array.isArray(rawPayload.reviewComments)
      ? (rawPayload.reviewComments.filter(
          (c) =>
            c &&
            typeof c === 'object' &&
            typeof (c as EditorialReviewComment).id === 'string' &&
            typeof (c as EditorialReviewComment).messageId === 'string',
        ) as EditorialReviewComment[])
      : [];

    return {
      ok: true,
      payload: {
        ...baseCheck.data,
        schema: WORKSPACE_BACKUP_SCHEMA,
        customComplianceProfiles,
        reviewComments,
      },
      checksumSha256: validated.envelope.checksumSha256,
      usedLegacyFormat: false,
    };
  }

  // Fallback: legacy raw `post-workspace-backup/v1` file
  const legacy = parseAndValidateWorkspaceBackup(rawText);
  if (!legacy.ok) {
    return {
      ok: false,
      errorAr: 'errorAr' in legacy ? legacy.errorAr : 'صيغة الملف غير مدعومة.',
    };
  }
  const extra = parsed as Partial<UnifiedWorkspacePayload>;
  return {
    ok: true,
    payload: {
      ...legacy.data,
      customComplianceProfiles: sanitizeIncomingCustomProfiles(
        extra.customComplianceProfiles,
      ),
      reviewComments: Array.isArray(extra.reviewComments)
        ? extra.reviewComments
        : [],
    },
    checksumSha256: null,
    usedLegacyFormat: true,
  };
}

function triggerDownload(filename: string, content: string): boolean {
  if (typeof document === 'undefined' || typeof URL === 'undefined') return false;
  try {
    const blob = new Blob([content], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    return true;
  } catch {
    return false;
  }
}

export function createWebFileAdapter(initialMeta?: {
  fileName?: string | null;
  lastSavedAt?: number | null;
  lastChecksumSha256?: string | null;
  lastModifiedAt?: number | null;
  lastSizeBytes?: number | null;
}): WorkspaceStorageAdapter {
  let fileHandle: FileSystemFileHandleLike | null = null;
  let fileName: string | null = initialMeta?.fileName ?? null;
  let lastSavedAt: number | null = initialMeta?.lastSavedAt ?? null;
  let lastChecksumSha256: string | null = initialMeta?.lastChecksumSha256 ?? null;
  let lastModifiedAt: number | null = initialMeta?.lastModifiedAt ?? null;
  let lastSizeBytes: number | null = initialMeta?.lastSizeBytes ?? null;
  let permissionState: WorkspacePermissionState = fileName ? 'prompt' : 'granted';
  let conflict: WorkspaceConflictState | null = null;
  let errorAr: string | null = null;

  const ensureHandleLoaded = async (): Promise<FileSystemFileHandleLike | null> => {
    if (fileHandle) return fileHandle;
    const stored = await idbMetaGet<FileSystemFileHandleLike>(WORKSPACE_FILE_HANDLE_IDB_KEY);
    if (stored.supported && stored.value && typeof stored.value.getFile === 'function') {
      fileHandle = stored.value;
      fileName = stored.value.name || fileName;
      return fileHandle;
    }
    return null;
  };

  const checkPermission = async (
    handle: FileSystemFileHandleLike,
    interactive: boolean,
  ): Promise<boolean> => {
    if (typeof handle.queryPermission !== 'function') {
      permissionState = 'granted';
      return true;
    }
    try {
      const current = await handle.queryPermission({ mode: 'readwrite' });
      if (current === 'granted') {
        permissionState = 'granted';
        return true;
      }
      if (interactive && typeof handle.requestPermission === 'function') {
        const requested = await handle.requestPermission({ mode: 'readwrite' });
        permissionState = requested === 'granted' ? 'granted' : requested;
        return requested === 'granted';
      }
      permissionState = current === 'denied' ? 'denied' : 'prompt';
      return false;
    } catch {
      permissionState = 'prompt';
      return false;
    }
  };

  const getStatus = (): WorkspaceStorageStatus => ({
    kind: 'web_file',
    labelAr: fileName ? `ملف محلي: ${fileName}` : 'ملف محلي على الجهاز',
    fileName,
    filePath: null,
    lastSavedAt,
    lastChecksumSha256,
    lastModifiedAt,
    lastSizeBytes,
    permissionState,
    supported: isFileSystemAccessSupported(),
    saving: false,
    dirty: false,
    conflict,
    errorAr,
  });

  return {
    kind: 'web_file',
    isSupported: isFileSystemAccessSupported,
    getStatus,
    async selectTarget(options): Promise<WorkspaceTargetResult> {
      if (!isFileSystemAccessSupported()) {
        return {
          ok: false,
          errorAr:
            'متصفحك لا يدعم الكتابة المباشرة للملفات. استخدم التصدير والاستيراد اليدوي أو متصفح Chrome/Edge أو تطبيق المكتب.',
        };
      }
      const w = window as PickerWindow;
      const types = [
        {
          description: 'ملف أرشيف POST (*.post.json)',
          accept: { 'application/json': ['.post.json', '.json'] },
        },
      ];

      try {
        let picked: FileSystemFileHandleLike | undefined;
        let isNewFile = false;
        if (options?.mode === 'open') {
          const list = await w.showOpenFilePicker!({ multiple: false, types });
          picked = list[0];
          isNewFile = false;
        } else {
          picked = await w.showSaveFilePicker!({
            suggestedName: fileName || DEFAULT_WORKSPACE_FILENAME,
            types,
          });
          isNewFile = true;
        }

        if (!picked) {
          return { ok: false, cancelled: true };
        }
        fileHandle = picked;
        fileName = picked.name || DEFAULT_WORKSPACE_FILENAME;
        permissionState = 'granted';
        conflict = null;
        errorAr = null;
        await idbMetaSet(WORKSPACE_FILE_HANDLE_IDB_KEY, picked);

        if (isNewFile) {
          lastChecksumSha256 = null;
          lastModifiedAt = null;
        }
        return { ok: true, fileName, filePath: null, isNewFile };
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') {
          return { ok: false, cancelled: true };
        }
        const msg = 'تعذر الوصول إلى الملف المحلي المحدد.';
        errorAr = msg;
        return { ok: false, errorAr: msg };
      }
    },
    async requestPermission(): Promise<boolean> {
      const handle = await ensureHandleLoaded();
      if (!handle) return false;
      const granted = await checkPermission(handle, true);
      if (granted) errorAr = null;
      return granted;
    },
    async loadWorkspace(): Promise<WorkspaceLoadResult> {
      const handle = await ensureHandleLoaded();
      if (!handle) {
        return { ok: false, errorAr: 'لم يتم ربط أي ملف محلي بعد.' };
      }
      const allowed = await checkPermission(handle, false);
      if (!allowed) {
        return {
          ok: false,
          needsPermission: true,
          fileName: handle.name,
          errorAr: 'اضغط «إعادة تأكيد الإذن» للسماح بقراءة ملف العمل المحلي.',
        };
      }
      try {
        const file = await handle.getFile();
        const text = await file.text();
        const parsed = await parseWorkspaceFileText(text);
        if (!parsed.ok) {
          const msg = 'errorAr' in parsed ? parsed.errorAr : 'الملف غير صالح.';
          errorAr = msg;
          return { ok: false, errorAr: msg, fileName: handle.name };
        }
        fileName = handle.name;
        lastChecksumSha256 = parsed.checksumSha256;
        lastModifiedAt = file.lastModified;
        lastSizeBytes = file.size;
        conflict = null;
        errorAr = null;
        return {
          ok: true,
          payload: parsed.payload,
          checksumSha256: parsed.checksumSha256,
          modifiedAt: file.lastModified,
          sizeBytes: file.size,
          fileName: handle.name,
          usedLegacyFormat: parsed.usedLegacyFormat,
        };
      } catch {
        const msg = 'تعذر قراءة ملف العمل المحلي من القرص.';
        errorAr = msg;
        return { ok: false, errorAr: msg, fileName: handle.name };
      }
    },
    async saveWorkspace(
      payload: UnifiedWorkspacePayload,
      options?: WorkspaceSaveOptions,
    ): Promise<WorkspaceSaveResult> {
      const handle = await ensureHandleLoaded();
      if (!handle) {
        return { ok: false, errorAr: 'لم يتم ربط أي ملف محلي بعد.' };
      }
      const allowed = await checkPermission(handle, false);
      if (!allowed) {
        return {
          ok: false,
          needsPermission: true,
          errorAr: 'انتهت صلاحية الوصول المؤقتة للملف — اضغط «إعادة تأكيد الإذن».',
        };
      }

      // Check for external modification before overwriting
      if (!options?.force) {
        const expectedChecksum = options?.expectedChecksum ?? lastChecksumSha256;
        const expectedModified = options?.expectedModifiedAt ?? lastModifiedAt;
        if (expectedChecksum || expectedModified) {
          try {
            const diskFile = await handle.getFile();
            if (diskFile.size > 0) {
              const diskText = await diskFile.text();
              let diskChecksum: string | null = null;
              try {
                const diskJson = JSON.parse(diskText) as { checksumSha256?: unknown };
                if (typeof diskJson.checksumSha256 === 'string') {
                  diskChecksum = diskJson.checksumSha256;
                }
              } catch {
                diskChecksum = null;
              }
              if (
                detectWorkspaceConflict(
                  expectedChecksum ?? null,
                  expectedModified ?? null,
                  diskChecksum,
                  diskFile.lastModified,
                )
              ) {
                conflict = {
                  detectedAt: Date.now(),
                  lastKnownChecksum: expectedChecksum ?? null,
                  lastKnownModifiedAt: expectedModified ?? null,
                  diskChecksum,
                  diskModifiedAt: diskFile.lastModified,
                  reasonAr:
                    'تم تعديل ملف العمل من خارج هذه النافذة (مثلاً برنامج مزامنة أو نافذة أخرى). اختر كيفية المتابعة دون فقدان أي تعديلات.',
                };
                return { ok: false, conflict };
              }
            }
          } catch {
            // Proceed to write attempt if file metadata could not be read
          }
        }
      }

      try {
        const envelope = await createSignedBackupEnvelope<UnifiedWorkspacePayload>(payload);
        const jsonText = JSON.stringify(envelope, null, 2);
        const byteLength = new TextEncoder().encode(jsonText).byteLength;

        const writable = await handle.createWritable();
        await writable.write(jsonText);
        await writable.close();

        const refreshed = await handle.getFile().catch(() => null);
        const now = Date.now();
        lastSavedAt = now;
        lastChecksumSha256 = envelope.checksumSha256;
        lastModifiedAt = refreshed?.lastModified ?? now;
        lastSizeBytes = refreshed?.size ?? byteLength;
        fileName = handle.name;
        conflict = null;
        errorAr = null;

        return {
          ok: true,
          savedAt: now,
          checksumSha256: lastChecksumSha256,
          modifiedAt: lastModifiedAt,
          sizeBytes: lastSizeBytes,
        };
      } catch {
        const msg = 'تعذر حفظ ملف العمل على القرص. تأكد من صلاحية الكتابة ومساحة القرص.';
        errorAr = msg;
        return { ok: false, errorAr: msg };
      }
    },
    async exportSnapshotBackup(payload: UnifiedWorkspacePayload): Promise<WorkspaceSaveResult> {
      const envelope = await createSignedBackupEnvelope<UnifiedWorkspacePayload>(payload);
      const jsonText = JSON.stringify(envelope, null, 2);
      const backupName = buildDailyBackupFilename(fileName || DEFAULT_WORKSPACE_FILENAME);
      const ok = triggerDownload(backupName, jsonText);
      if (!ok) {
        return { ok: false, errorAr: 'تعذر تصدير النسخة الاحتياطية.' };
      }
      return {
        ok: true,
        savedAt: Date.now(),
        checksumSha256: envelope.checksumSha256,
        sizeBytes: new TextEncoder().encode(jsonText).byteLength,
      };
    },
    async detach(): Promise<void> {
      fileHandle = null;
      fileName = null;
      lastChecksumSha256 = null;
      lastModifiedAt = null;
      lastSizeBytes = null;
      conflict = null;
      errorAr = null;
      permissionState = 'not_applicable';
      await idbMetaDelete(WORKSPACE_FILE_HANDLE_IDB_KEY);
    },
  };
}
