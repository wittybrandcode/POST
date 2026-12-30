import { BYOK_STORAGE_KEY, redactSecretsForExport } from './byokStorage.ts';
import { computeSha256Hex } from './evidenceHash.ts';

export const BACKUP_SCHEMA_VERSION = 1;

export interface SignedBackupEnvelope<T extends Record<string, unknown>> {
  schemaVersion: number;
  exportedAt: string;
  checksumSha256: string;
  payload: T;
}

/** Recursively strips known secret/API-key field names from backup payloads. */
function stripSecretsDeep<T>(input: T): T {
  if (Array.isArray(input)) {
    return input.map((item) => stripSecretsDeep(item)) as unknown as T;
  }
  if (!input || typeof input !== 'object') {
    return input;
  }
  const clean = redactSecretsForExport(input as Record<string, unknown>);
  delete clean[BYOK_STORAGE_KEY];
  const result: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(clean)) {
    const lower = key.toLowerCase();
    if (
      lower === 'apikey' ||
      lower === 'byok' ||
      lower === 'accesstoken' ||
      lower === 'refreshtoken' ||
      lower === 'x-byok-key' ||
      lower === 'x-api-key' ||
      lower === 'x-goog-api-key' ||
      lower === 'authorization' ||
      lower === 'passphrase' ||
      lower === 'password' ||
      lower === 'ciphertextbase64' ||
      lower === 'encryptedvault' ||
      lower === 'post_byok_encrypted_vault_v1' ||
      lower === 'post_key_health_v1'
    ) {
      continue;
    }
    result[key] = stripSecretsDeep(value);
  }
  return result as T;
}

export async function createSignedBackupEnvelope<
  T extends Record<string, unknown>,
>(payload: T, exportedAt = new Date().toISOString()): Promise<SignedBackupEnvelope<T>> {
  const sanitized = stripSecretsDeep(payload);
  const checksumSha256 = await computeSha256Hex(JSON.stringify(sanitized));
  return {
    schemaVersion: BACKUP_SCHEMA_VERSION,
    exportedAt,
    checksumSha256,
    payload: sanitized,
  };
}

export async function validateBackupEnvelope<
  T extends Record<string, unknown> = Record<string, unknown>,
>(
  raw: unknown,
): Promise<
  | { ok: true; envelope: SignedBackupEnvelope<T> }
  | { ok: false; reason: string }
> {
  if (!raw || typeof raw !== 'object') {
    return { ok: false, reason: 'تنسيق ملف النسخة الاحتياطية غير صالح.' };
  }
  const candidate = raw as Partial<SignedBackupEnvelope<T>>;
  if (candidate.schemaVersion !== BACKUP_SCHEMA_VERSION) {
    return {
      ok: false,
      reason: 'إصدار النسخة الاحتياطية غير متوافق مع هذه النسخة من التطبيق.',
    };
  }
  if (
    !candidate.payload ||
    typeof candidate.payload !== 'object' ||
    typeof candidate.checksumSha256 !== 'string'
  ) {
    return { ok: false, reason: 'بيانات النسخة الاحتياطية ناقصة.' };
  }
  const expectedChecksum = await computeSha256Hex(
    JSON.stringify(candidate.payload),
  );
  if (expectedChecksum !== candidate.checksumSha256) {
    return {
      ok: false,
      reason: 'فشل التحقق من سلامة الملف (تم تعديل البيانات أو تلفها).',
    };
  }
  return {
    ok: true,
    envelope: candidate as SignedBackupEnvelope<T>,
  };
}
