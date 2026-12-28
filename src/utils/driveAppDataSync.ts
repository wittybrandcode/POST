import {
  createSignedBackupEnvelope,
  validateBackupEnvelope,
  type SignedBackupEnvelope,
} from './backupIntegrity.ts';

export const DRIVE_ARCHIVE_FILENAME = 'post-editorial-archive-v1.json';
const DRIVE_API_BASE = 'https://www.googleapis.com/drive/v3';
const DRIVE_UPLOAD_BASE = 'https://www.googleapis.com/upload/drive/v3';

export interface DriveArchiveFileMeta {
  id: string;
  name: string;
  modifiedTime?: string;
}

export interface SyncableSessionRecord {
  id: string;
  updatedAt?: number;
  createdAt?: number;
  [key: string]: unknown;
}

export interface DriveArchivePayload extends Record<string, unknown> {
  sessions: SyncableSessionRecord[];
  customComplianceProfiles?: unknown[];
  exportedFrom: 'POST';
}

/** Merges local and remote sessions keeping the newest updatedAt copy per session ID. */
export function mergeSessionsByUpdatedAt<T extends SyncableSessionRecord>(
  localSessions: T[],
  remoteSessions: T[],
): T[] {
  const byId = new Map<string, T>();
  const getTs = (s: T): number =>
    typeof s.updatedAt === 'number'
      ? s.updatedAt
      : typeof s.createdAt === 'number'
        ? s.createdAt
        : 0;

  for (const item of [...remoteSessions, ...localSessions]) {
    if (!item || typeof item.id !== 'string') continue;
    const prev = byId.get(item.id);
    if (!prev || getTs(item) >= getTs(prev)) {
      byId.set(item.id, item);
    }
  }

  return Array.from(byId.values()).sort((a, b) => getTs(b) - getTs(a));
}

export async function findDriveArchiveFile(
  accessToken: string,
  fetchImpl: typeof fetch = fetch,
): Promise<DriveArchiveFileMeta | null> {
  const q = encodeURIComponent(
    `name = '${DRIVE_ARCHIVE_FILENAME}' and trashed = false`,
  );
  const url = `${DRIVE_API_BASE}/files?spaces=appDataFolder&q=${q}&fields=files(id,name,modifiedTime)&pageSize=5`;
  const resp = await fetchImpl(url, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (resp.status === 401) {
    throw new Error('DRIVE_UNAUTHORIZED');
  }
  if (!resp.ok) {
    throw new Error(`تعذر قراءة قائمة ملفات Drive (${resp.status}).`);
  }
  const data = (await resp.json()) as { files?: DriveArchiveFileMeta[] };
  return data.files?.[0] ?? null;
}

export async function readDriveArchiveFile(
  accessToken: string,
  fileId: string,
  fetchImpl: typeof fetch = fetch,
): Promise<SignedBackupEnvelope<DriveArchivePayload>> {
  const url = `${DRIVE_API_BASE}/files/${encodeURIComponent(fileId)}?alt=media`;
  const resp = await fetchImpl(url, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (resp.status === 401) {
    throw new Error('DRIVE_UNAUTHORIZED');
  }
  if (!resp.ok) {
    throw new Error(`تعذر تنزيل الأرشيف من Drive (${resp.status}).`);
  }
  const raw = await resp.json();
  const validation = await validateBackupEnvelope<DriveArchivePayload>(raw);
  if (!validation.ok) {
    throw new Error('reason' in validation ? validation.reason : 'تعذر التحقق من الأرشيف.');
  }
  return validation.envelope;
}

/** Uploads or updates the secret-stripped, SHA-256-checksummed archive inside Drive appDataFolder. */
export async function uploadDriveArchiveFile(
  accessToken: string,
  sessions: SyncableSessionRecord[],
  existingFileId?: string | null,
  fetchImpl: typeof fetch = fetch,
  customComplianceProfiles?: unknown[],
): Promise<DriveArchiveFileMeta> {
  const payload: DriveArchivePayload = {
    sessions,
    exportedFrom: 'POST',
    ...(Array.isArray(customComplianceProfiles) && customComplianceProfiles.length > 0
      ? { customComplianceProfiles }
      : {}),
  };
  const envelope = await createSignedBackupEnvelope<DriveArchivePayload>(payload);

  const boundary = `post_drive_${Date.now()}`;
  const metadata = existingFileId
    ? { name: DRIVE_ARCHIVE_FILENAME }
    : { name: DRIVE_ARCHIVE_FILENAME, parents: ['appDataFolder'] };

  const body = [
    `--${boundary}`,
    'Content-Type: application/json; charset=UTF-8',
    '',
    JSON.stringify(metadata),
    `--${boundary}`,
    'Content-Type: application/json; charset=UTF-8',
    '',
    JSON.stringify(envelope),
    `--${boundary}--`,
  ].join('\r\n');

  const url = existingFileId
    ? `${DRIVE_UPLOAD_BASE}/files/${encodeURIComponent(existingFileId)}?uploadType=multipart&fields=id,name,modifiedTime`
    : `${DRIVE_UPLOAD_BASE}/files?uploadType=multipart&fields=id,name,modifiedTime`;

  const resp = await fetchImpl(url, {
    method: existingFileId ? 'PATCH' : 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': `multipart/related; boundary=${boundary}`,
    },
    body,
  });
  if (resp.status === 401) {
    throw new Error('DRIVE_UNAUTHORIZED');
  }
  if (!resp.ok) {
    throw new Error(`تعذر رفع الأرشيف إلى Drive (${resp.status}).`);
  }
  return (await resp.json()) as DriveArchiveFileMeta;
}

export async function deleteDriveArchiveFile(
  accessToken: string,
  fileId: string,
  fetchImpl: typeof fetch = fetch,
): Promise<void> {
  const url = `${DRIVE_API_BASE}/files/${encodeURIComponent(fileId)}`;
  const resp = await fetchImpl(url, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (resp.status === 401) {
    throw new Error('DRIVE_UNAUTHORIZED');
  }
  if (!resp.ok && resp.status !== 204) {
    throw new Error(`تعذر حذف نسخة Drive (${resp.status}).`);
  }
}
