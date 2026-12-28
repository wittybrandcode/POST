import { createSignedBackupEnvelope } from '../backupIntegrity';
import {
  MAX_DAILY_BACKUPS,
  buildDailyBackupFilename,
  selectBackupsToPrune,
} from './autoBackupPolicy';
import { detectWorkspaceConflict } from './conflictResolver';
import { parseWorkspaceFileText } from './webFileAdapter';
import {
  DEFAULT_WORKSPACE_FILENAME,
  type UnifiedWorkspacePayload,
  type WorkspaceConflictState,
  type WorkspaceLoadResult,
  type WorkspaceSaveOptions,
  type WorkspaceSaveResult,
  type WorkspaceStorageAdapter,
  type WorkspaceStorageStatus,
  type WorkspaceTargetResult,
} from './types';

/**
 * Dependency-free bridge implemented by Phase 2 (`@tauri-apps/plugin-fs` +
 * `@tauri-apps/plugin-dialog`). Injecting this interface allows full unit
 * testing of atomic writes and backup rotation without installing Tauri crates yet.
 */
export interface TauriFsBridge {
  pickSavePath(suggestedName: string): Promise<string | null>;
  pickOpenPath(): Promise<string | null>;
  exists(path: string): Promise<boolean>;
  stat(path: string): Promise<{ size: number; modifiedAt: number }>;
  readTextFile(path: string): Promise<string>;
  writeTextFile(path: string, content: string): Promise<void>;
  rename(fromPath: string, toPath: string): Promise<void>;
  mkdir(path: string): Promise<void>;
  readDir(path: string): Promise<string[]>;
  remove(path: string): Promise<void>;
}

export function isTauriRuntime(): boolean {
  return typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;
}

function getBaseName(fullPath: string): string {
  const parts = fullPath.split(/[\\/]/);
  return parts[parts.length - 1] || DEFAULT_WORKSPACE_FILENAME;
}

function getParentDir(fullPath: string): string {
  const idx = Math.max(fullPath.lastIndexOf('/'), fullPath.lastIndexOf('\\'));
  return idx >= 0 ? fullPath.slice(0, idx) : '.';
}

function joinPath(dir: string, leaf: string): string {
  const sep = dir.includes('\\') ? '\\' : '/';
  const cleanDir = dir.replace(/[\\/]+$/, '');
  return `${cleanDir}${sep}${leaf}`;
}

export function createTauriFileAdapter(options?: {
  bridge?: TauriFsBridge;
  initialPath?: string | null;
  lastSavedAt?: number | null;
  lastChecksumSha256?: string | null;
  lastModifiedAt?: number | null;
  lastSizeBytes?: number | null;
}): WorkspaceStorageAdapter {
  const bridge = options?.bridge ?? null;
  let filePath: string | null = options?.initialPath ?? null;
  let fileName: string | null = filePath ? getBaseName(filePath) : null;
  let lastSavedAt: number | null = options?.lastSavedAt ?? null;
  let lastChecksumSha256: string | null = options?.lastChecksumSha256 ?? null;
  let lastModifiedAt: number | null = options?.lastModifiedAt ?? null;
  let lastSizeBytes: number | null = options?.lastSizeBytes ?? null;
  let conflict: WorkspaceConflictState | null = null;
  let errorAr: string | null = null;

  const isSupported = (): boolean => Boolean(bridge) || isTauriRuntime();

  const getStatus = (): WorkspaceStorageStatus => ({
    kind: 'tauri_file',
    labelAr: fileName ? `سطح المكتب: ${fileName}` : 'ملف محلي (Tauri)',
    fileName,
    filePath,
    lastSavedAt,
    lastChecksumSha256,
    lastModifiedAt,
    lastSizeBytes,
    permissionState: 'granted',
    supported: isSupported(),
    saving: false,
    dirty: false,
    conflict,
    errorAr,
  });

  const rotateDailyBackup = async (
    targetPath: string,
    jsonText: string,
  ): Promise<void> => {
    if (!bridge) return;
    const backupDir = joinPath(getParentDir(targetPath), 'backups');
    await bridge.mkdir(backupDir);
    const backupName = buildDailyBackupFilename(getBaseName(targetPath));
    const backupPath = joinPath(backupDir, backupName);
    const backupTmp = `${backupPath}.tmp`;
    await bridge.writeTextFile(backupTmp, jsonText);
    await bridge.rename(backupTmp, backupPath);

    const entries = await bridge.readDir(backupDir);
    const toRemove = selectBackupsToPrune(entries, MAX_DAILY_BACKUPS);
    for (const stale of toRemove) {
      await bridge.remove(joinPath(backupDir, stale));
    }
  };

  return {
    kind: 'tauri_file',
    isSupported,
    getStatus,
    async selectTarget(opts): Promise<WorkspaceTargetResult> {
      if (!bridge) {
        return {
          ok: false,
          errorAr: 'محوّل ملفات سطح المكتب (Tauri) غير مفعّل بعد — سيتفعّل في المرحلة 2.',
        };
      }
      const picked =
        opts?.mode === 'open'
          ? await bridge.pickOpenPath()
          : await bridge.pickSavePath(fileName || DEFAULT_WORKSPACE_FILENAME);
      if (!picked) return { ok: false, cancelled: true };
      filePath = picked;
      fileName = getBaseName(picked);
      conflict = null;
      errorAr = null;
      const isNewFile = opts?.mode !== 'open' && !(await bridge.exists(picked));
      if (isNewFile) {
        lastChecksumSha256 = null;
        lastModifiedAt = null;
      }
      return { ok: true, fileName, filePath, isNewFile };
    },
    async loadWorkspace(): Promise<WorkspaceLoadResult> {
      if (!bridge) {
        return { ok: false, errorAr: 'جسر Tauri غير متصل.' };
      }
      if (!filePath) {
        return { ok: false, errorAr: 'لم يتم تحديد ملف عمل محلي.' };
      }
      try {
        const exists = await bridge.exists(filePath);
        if (!exists) {
          return { ok: false, errorAr: 'الملف المحدد غير موجود على القرص.', filePath, fileName };
        }
        const [stat, text] = await Promise.all([
          bridge.stat(filePath),
          bridge.readTextFile(filePath),
        ]);
        const parsed = await parseWorkspaceFileText(text);
        if (!parsed.ok) {
          const msg = 'errorAr' in parsed ? parsed.errorAr : 'الملف تالف أو غير صالح.';
          errorAr = msg;
          return { ok: false, errorAr: msg, filePath, fileName };
        }
        lastChecksumSha256 = parsed.checksumSha256;
        lastModifiedAt = stat.modifiedAt;
        lastSizeBytes = stat.size;
        conflict = null;
        errorAr = null;
        return {
          ok: true,
          payload: parsed.payload,
          checksumSha256: parsed.checksumSha256,
          modifiedAt: stat.modifiedAt,
          sizeBytes: stat.size,
          fileName,
          filePath,
          usedLegacyFormat: parsed.usedLegacyFormat,
        };
      } catch {
        const msg = 'تعذر قراءة ملف الأرشيف من القرص.';
        errorAr = msg;
        return { ok: false, errorAr: msg, filePath, fileName };
      }
    },
    async saveWorkspace(
      payload: UnifiedWorkspacePayload,
      opts?: WorkspaceSaveOptions,
    ): Promise<WorkspaceSaveResult> {
      if (!bridge) {
        return { ok: false, errorAr: 'جسر Tauri غير متصل.' };
      }
      if (!filePath) {
        return { ok: false, errorAr: 'لم يتم تحديد ملف عمل محلي.' };
      }

      // Conflict detection before atomic replace
      if (!opts?.force && (await bridge.exists(filePath))) {
        const expectedChecksum = opts?.expectedChecksum ?? lastChecksumSha256;
        const expectedModified = opts?.expectedModifiedAt ?? lastModifiedAt;
        if (expectedChecksum || expectedModified) {
          try {
            const diskStat = await bridge.stat(filePath);
            const diskText = await bridge.readTextFile(filePath);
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
                diskStat.modifiedAt,
              )
            ) {
              conflict = {
                detectedAt: Date.now(),
                lastKnownChecksum: expectedChecksum ?? null,
                lastKnownModifiedAt: expectedModified ?? null,
                diskChecksum,
                diskModifiedAt: diskStat.modifiedAt,
                reasonAr:
                  'تم تعديل ملف العمل خارجياً على القرص. اختر الدمج أو إعادة التحميل أو الاستبدال.',
              };
              return { ok: false, conflict };
            }
          } catch {
            // Proceed cautiously if stat check fails
          }
        }
      }

      try {
        const envelope = await createSignedBackupEnvelope<UnifiedWorkspacePayload>(payload);
        const jsonText = JSON.stringify(envelope, null, 2);
        const expectedBytes = new TextEncoder().encode(jsonText).byteLength;

        // Atomic write: write `.tmp` -> verify byte length -> rename over target
        const tmpPath = `${filePath}.tmp`;
        await bridge.writeTextFile(tmpPath, jsonText);
        const tmpStat = await bridge.stat(tmpPath);
        if (tmpStat.size !== expectedBytes) {
          throw new Error('ATOMIC_WRITE_SIZE_MISMATCH');
        }
        await bridge.rename(tmpPath, filePath);

        if (opts?.createBackup) {
          await rotateDailyBackup(filePath, jsonText);
        }

        const finalStat = await bridge.stat(filePath);
        const now = Date.now();
        lastSavedAt = now;
        lastChecksumSha256 = envelope.checksumSha256;
        lastModifiedAt = finalStat.modifiedAt;
        lastSizeBytes = finalStat.size;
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
        const msg = 'فشل الحفظ الذرّي لملف العمل على القرص (بقي الملف الأصلي سليماً).';
        errorAr = msg;
        return { ok: false, errorAr: msg };
      }
    },
    async exportSnapshotBackup(payload: UnifiedWorkspacePayload): Promise<WorkspaceSaveResult> {
      if (!bridge || !filePath) {
        return { ok: false, errorAr: 'لا يوجد ملف محلي مرتبط لإنشاء نسخة احتياطية بجانبه.' };
      }
      try {
        const envelope = await createSignedBackupEnvelope<UnifiedWorkspacePayload>(payload);
        const jsonText = JSON.stringify(envelope, null, 2);
        await rotateDailyBackup(filePath, jsonText);
        return {
          ok: true,
          savedAt: Date.now(),
          checksumSha256: envelope.checksumSha256,
          sizeBytes: new TextEncoder().encode(jsonText).byteLength,
        };
      } catch {
        return { ok: false, errorAr: 'تعذر إنشاء النسخة الاحتياطية اليومية.' };
      }
    },
    async detach(): Promise<void> {
      filePath = null;
      fileName = null;
      lastChecksumSha256 = null;
      lastModifiedAt = null;
      lastSizeBytes = null;
      conflict = null;
      errorAr = null;
    },
  };
}
