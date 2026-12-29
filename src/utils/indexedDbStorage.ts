import type {
  CalibrationEvent,
  ChatMessage,
  ChatSession,
  EditorialRuleFile,
  EnginePreferences,
  Gate0OverrideRecord,
} from '../types/editorial';

import type { LivingFactEntry } from './livingFactLedger';

export const WORKSPACE_BACKUP_SCHEMA = 'post-workspace-backup/v1' as const;

const IDB_NAME = 'post_workspace_db_v1';
const IDB_STORE = 'workspace_kv';
const IDB_LEDGER_STORE = 'fact_ledger';
const IDB_SESSIONS_KEY = 'sessions_v1';
const IDB_MIGRATED_KEY = 'migrated_from_local_v1';

export interface WorkspaceBackupPayload {
  schema: typeof WORKSPACE_BACKUP_SCHEMA;
  exportedAt: string;
  activeSessionId: string | null;
  sessions: ChatSession[];
  customRules: EditorialRuleFile[];
  disabledRuleIds: string[];
  editedRules: Record<string, string>;
  calibrationEvents: CalibrationEvent[];
  gate0Overrides: Record<string, Gate0OverrideRecord>;
  hiddenAuditByMsg: Record<string, boolean>;
  enginePrefs: EnginePreferences;
}

export interface SerializedWorkspaceBackup {
  filename: string;
  jsonText: string;
  payload: WorkspaceBackupPayload;
}

export type WorkspaceBackupParseResult =
  | { ok: true; data: WorkspaceBackupPayload }
  | { ok: false; errorAr: string };

export interface IdbPersistenceResult {
  ok: boolean;
  supported: boolean;
}

function getIndexedDbFactory(): IDBFactory | null {
  if (typeof window === 'undefined') return null;
  try {
    return window.indexedDB ?? null;
  } catch {
    return null;
  }
}

export const IDB_SCHEMA_VERSION = 3;

export interface IdbSchemaMigration {
  version: number;
  description: string;
  apply: (db: IDBDatabase, transaction: IDBTransaction | null) => void;
}

export const IDB_MIGRATIONS: IdbSchemaMigration[] = [
  {
    version: 1,
    description: 'Create core workspace_kv store for local-first archive.',
    apply: (db) => {
      if (!db.objectStoreNames.contains(IDB_STORE)) {
        db.createObjectStore(IDB_STORE);
      }
    },
  },
  {
    version: 2,
    description: 'Create meta_kv store for schema version and offline sync metadata.',
    apply: (db) => {
      if (!db.objectStoreNames.contains('meta_kv')) {
        db.createObjectStore('meta_kv');
      }
    },
  },
  {
    version: 3,
    description: 'Create fact_ledger store for the Living Fact Ledger institutional memory.',
    apply: (db) => {
      if (!db.objectStoreNames.contains(IDB_LEDGER_STORE)) {
        db.createObjectStore(IDB_LEDGER_STORE, { keyPath: 'id' });
      }
    },
  },
];

/** Executes all pending IndexedDB schema migrations strictly in version order. */
export function runIdbSchemaMigrations(
  db: IDBDatabase,
  oldVersion: number,
  transaction: IDBTransaction | null = null,
  migrations: IdbSchemaMigration[] = IDB_MIGRATIONS,
): number[] {
  const applied: number[] = [];
  const ordered = [...migrations].sort((a, b) => a.version - b.version);
  for (const migration of ordered) {
    if (migration.version > oldVersion) {
      migration.apply(db, transaction);
      applied.push(migration.version);
    }
  }
  return applied;
}

function openWorkspaceDb(): Promise<IDBDatabase | null> {
  return new Promise((resolve) => {
    const factory = getIndexedDbFactory();
    if (!factory) {
      resolve(null);
      return;
    }
    try {
      const request = factory.open(IDB_NAME, IDB_SCHEMA_VERSION);
      request.onupgradeneeded = (event) => {
        const db = request.result;
        const oldVersion =
          typeof (event as IDBVersionChangeEvent).oldVersion === 'number'
            ? (event as IDBVersionChangeEvent).oldVersion
            : 0;
        runIdbSchemaMigrations(db, oldVersion, request.transaction);
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => resolve(null);
      request.onblocked = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function idbGet<T>(key: string): Promise<{ supported: boolean; value: T | null }> {
  const db = await openWorkspaceDb();
  if (!db) return { supported: false, value: null };
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE, 'readonly');
      const store = tx.objectStore(IDB_STORE);
      const req = store.get(key);
      req.onsuccess = () => {
        resolve({
          supported: true,
          value: (req.result as T | undefined) ?? null,
        });
      };
      req.onerror = () => resolve({ supported: true, value: null });
      tx.oncomplete = () => db.close();
      tx.onerror = () => db.close();
    } catch {
      db.close();
      resolve({ supported: false, value: null });
    }
  });
}

async function idbSet(key: string, value: unknown): Promise<IdbPersistenceResult> {
  const db = await openWorkspaceDb();
  if (!db) return { ok: false, supported: false };
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      const store = tx.objectStore(IDB_STORE);
      store.put(value, key);
      tx.oncomplete = () => {
        db.close();
        resolve({ ok: true, supported: true });
      };
      tx.onerror = () => {
        db.close();
        resolve({ ok: false, supported: true });
      };
    } catch {
      db.close();
      resolve({ ok: false, supported: false });
    }
  });
}

const IDB_META_STORE = 'meta_kv';

export async function idbMetaGet<T>(
  key: string,
): Promise<{ supported: boolean; value: T | null }> {
  const db = await openWorkspaceDb();
  if (!db) return { supported: false, value: null };
  if (!db.objectStoreNames.contains(IDB_META_STORE)) {
    db.close();
    return { supported: true, value: null };
  }
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(IDB_META_STORE, 'readonly');
      const store = tx.objectStore(IDB_META_STORE);
      const req = store.get(key);
      req.onsuccess = () => {
        resolve({
          supported: true,
          value: (req.result as T | undefined) ?? null,
        });
      };
      req.onerror = () => resolve({ supported: true, value: null });
      tx.oncomplete = () => db.close();
      tx.onerror = () => db.close();
    } catch {
      db.close();
      resolve({ supported: false, value: null });
    }
  });
}

export async function idbMetaSet(
  key: string,
  value: unknown,
): Promise<IdbPersistenceResult> {
  const db = await openWorkspaceDb();
  if (!db) return { ok: false, supported: false };
  if (!db.objectStoreNames.contains(IDB_META_STORE)) {
    db.close();
    return { ok: false, supported: true };
  }
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(IDB_META_STORE, 'readwrite');
      const store = tx.objectStore(IDB_META_STORE);
      store.put(value, key);
      tx.oncomplete = () => {
        db.close();
        resolve({ ok: true, supported: true });
      };
      tx.onerror = () => {
        db.close();
        resolve({ ok: false, supported: true });
      };
    } catch {
      db.close();
      resolve({ ok: false, supported: false });
    }
  });
}

export async function idbMetaDelete(key: string): Promise<IdbPersistenceResult> {
  const db = await openWorkspaceDb();
  if (!db) return { ok: false, supported: false };
  if (!db.objectStoreNames.contains(IDB_META_STORE)) {
    db.close();
    return { ok: false, supported: true };
  }
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(IDB_META_STORE, 'readwrite');
      const store = tx.objectStore(IDB_META_STORE);
      store.delete(key);
      tx.oncomplete = () => {
        db.close();
        resolve({ ok: true, supported: true });
      };
      tx.onerror = () => {
        db.close();
        resolve({ ok: false, supported: true });
      };
    } catch {
      db.close();
      resolve({ ok: false, supported: false });
    }
  });
}

export async function loadSessionsFromIdb(): Promise<{
  supported: boolean;
  sessions: ChatSession[] | null;
}> {
  const res = await idbGet<unknown>(IDB_SESSIONS_KEY);
  if (!res.supported) return { supported: false, sessions: null };
  if (!Array.isArray(res.value)) return { supported: true, sessions: null };
  const valid = res.value.filter(
    (s): s is ChatSession =>
      typeof s === 'object' &&
      s !== null &&
      typeof (s as ChatSession).id === 'string' &&
      Array.isArray((s as ChatSession).messages),
  );
  return { supported: true, sessions: valid };
}

export async function saveSessionsToIdb(
  sessions: ChatSession[],
): Promise<IdbPersistenceResult> {
  return idbSet(IDB_SESSIONS_KEY, sessions);
}

export async function loadFactLedgerFromIdb(): Promise<{
  supported: boolean;
  entries: LivingFactEntry[];
}> {
  const db = await openWorkspaceDb();
  if (!db) return { supported: false, entries: [] };
  if (!db.objectStoreNames.contains(IDB_LEDGER_STORE)) {
    db.close();
    return { supported: true, entries: [] };
  }
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(IDB_LEDGER_STORE, 'readonly');
      const store = tx.objectStore(IDB_LEDGER_STORE);
      const req = store.getAll();
      req.onsuccess = () => {
        const list = Array.isArray(req.result)
          ? (req.result as LivingFactEntry[])
          : [];
        resolve({ supported: true, entries: list });
      };
      req.onerror = () => resolve({ supported: true, entries: [] });
      tx.oncomplete = () => db.close();
      tx.onerror = () => db.close();
    } catch {
      db.close();
      resolve({ supported: false, entries: [] });
    }
  });
}

export async function saveFactLedgerToIdb(
  entries: LivingFactEntry[],
): Promise<IdbPersistenceResult> {
  const db = await openWorkspaceDb();
  if (!db) return { ok: false, supported: false };
  if (!db.objectStoreNames.contains(IDB_LEDGER_STORE)) {
    db.close();
    return { ok: false, supported: true };
  }
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(IDB_LEDGER_STORE, 'readwrite');
      const store = tx.objectStore(IDB_LEDGER_STORE);
      store.clear();
      for (const entry of entries.slice(0, 500)) {
        store.put(entry);
      }
      tx.oncomplete = () => {
        db.close();
        resolve({ ok: true, supported: true });
      };
      tx.onerror = () => {
        db.close();
        resolve({ ok: false, supported: true });
      };
    } catch {
      db.close();
      resolve({ ok: false, supported: false });
    }
  });
}

export interface MigrationAdapters {
  loadLocalSessions: () => ChatSession[];
  loadIdbSessions: () => Promise<{
    supported: boolean;
    sessions: ChatSession[] | null;
  }>;
  saveIdbSessions: (sessions: ChatSession[]) => Promise<IdbPersistenceResult>;
  isMigrated: () => Promise<boolean>;
  markMigrated: () => Promise<void>;
}

export async function migrateSessionsToIdb(
  adapters?: Partial<MigrationAdapters>,
): Promise<{
  source: 'idb' | 'migrated_local' | 'local_fallback';
  sessions: ChatSession[];
}> {
  const loadLocalSessions = adapters?.loadLocalSessions ?? (() => []);
  const loadIdb = adapters?.loadIdbSessions ?? loadSessionsFromIdb;
  const saveIdb = adapters?.saveIdbSessions ?? saveSessionsToIdb;
  const isMigrated =
    adapters?.isMigrated ??
    (async () => {
      const res = await idbGet<boolean>(IDB_MIGRATED_KEY);
      return Boolean(res.value);
    });
  const markMigrated =
    adapters?.markMigrated ??
    (async () => {
      await idbSet(IDB_MIGRATED_KEY, true);
    });

  const idbRes = await loadIdb();
  const localSessions = loadLocalSessions();

  if (!idbRes.supported) {
    return { source: 'local_fallback', sessions: localSessions };
  }

  const migratedAlready = await isMigrated();

  if (idbRes.sessions && idbRes.sessions.length > 0) {
    if (!migratedAlready) {
      await markMigrated();
    }
    return { source: 'idb', sessions: idbRes.sessions };
  }

  if (localSessions.length > 0) {
    const saved = await saveIdb(localSessions);
    if (saved.ok) {
      await markMigrated();
      return { source: 'migrated_local', sessions: localSessions };
    }
    return { source: 'local_fallback', sessions: localSessions };
  }

  if (!migratedAlready) {
    await markMigrated();
  }
  return { source: 'idb', sessions: [] };
}

export function serializeWorkspaceBackup(params: {
  activeSessionId: string | null;
  sessions: ChatSession[];
  customRules: EditorialRuleFile[];
  disabledRuleIds: string[];
  editedRules: Record<string, string>;
  calibrationEvents: CalibrationEvent[];
  gate0Overrides: Record<string, Gate0OverrideRecord>;
  hiddenAuditByMsg: Record<string, boolean>;
  enginePrefs: EnginePreferences;
  now?: Date;
}): SerializedWorkspaceBackup {
  const now = params.now ?? new Date();
  const dateTag = now.toISOString().slice(0, 10);
  const payload: WorkspaceBackupPayload = {
    schema: WORKSPACE_BACKUP_SCHEMA,
    exportedAt: now.toISOString(),
    activeSessionId: params.activeSessionId,
    sessions: params.sessions,
    customRules: params.customRules,
    disabledRuleIds: params.disabledRuleIds,
    editedRules: params.editedRules,
    calibrationEvents: params.calibrationEvents,
    gate0Overrides: params.gate0Overrides,
    hiddenAuditByMsg: params.hiddenAuditByMsg,
    enginePrefs: params.enginePrefs,
  };
  return {
    filename: `post-workspace-${dateTag}.json`,
    jsonText: JSON.stringify(payload, null, 2),
    payload,
  };
}

function isPlainRecord(val: unknown): val is Record<string, unknown> {
  return typeof val === 'object' && val !== null && !Array.isArray(val);
}

function sanitizeMessage(raw: unknown): ChatMessage | null {
  if (!isPlainRecord(raw)) return null;
  if (typeof raw.id !== 'string' || !raw.id.trim()) return null;
  if (raw.role !== 'user' && raw.role !== 'model') return null;
  if (typeof raw.text !== 'string') return null;
  return {
    ...(raw as unknown as ChatMessage),
    id: raw.id,
    role: raw.role,
    text: raw.text,
    createdAt:
      typeof raw.createdAt === 'number' && Number.isFinite(raw.createdAt)
        ? raw.createdAt
        : Date.now(),
  };
}

function sanitizeSession(raw: unknown): ChatSession | null {
  if (!isPlainRecord(raw)) return null;
  if (typeof raw.id !== 'string' || !raw.id.trim()) return null;
  if (!Array.isArray(raw.messages)) return null;
  const messages = raw.messages
    .map(sanitizeMessage)
    .filter((m): m is ChatMessage => m !== null);
  return {
    ...(raw as unknown as ChatSession),
    id: raw.id,
    title:
      typeof raw.title === 'string' && raw.title.trim()
        ? raw.title.trim()
        : 'جلسة مستعادة',
    mode: typeof raw.mode === 'string' ? (raw.mode as ChatSession['mode']) : 'article',
    messages,
    createdAt:
      typeof raw.createdAt === 'number' && Number.isFinite(raw.createdAt)
        ? raw.createdAt
        : Date.now(),
    updatedAt:
      typeof raw.updatedAt === 'number' && Number.isFinite(raw.updatedAt)
        ? raw.updatedAt
        : Date.now(),
  };
}

export function parseAndValidateWorkspaceBackup(
  rawJson: string,
): WorkspaceBackupParseResult {
  if (typeof rawJson !== 'string' || !rawJson.trim()) {
    return { ok: false, errorAr: 'الملف المحدد فارغ أو غير صالح.' };
  }
  if (rawJson.length > 50_000_000) {
    return {
      ok: false,
      errorAr: 'حجم ملف النسخة الاحتياطية يتجاوز الحد المسموح (50MB).',
    };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJson);
  } catch {
    return { ok: false, errorAr: 'تعذر قراءة ملف JSON؛ تأكد من سلامة البنية.' };
  }

  if (!isPlainRecord(parsed) || parsed.schema !== WORKSPACE_BACKUP_SCHEMA) {
    return {
      ok: false,
      errorAr: `صيغة الملف غير معتمدة؛ يجب أن يطابق ${WORKSPACE_BACKUP_SCHEMA}.`,
    };
  }

  if (!Array.isArray(parsed.sessions)) {
    return {
      ok: false,
      errorAr: 'ملف النسخة الاحتياطية لا يحتوي على قائمة جلسات صالحة.',
    };
  }

  const sessions = parsed.sessions
    .map(sanitizeSession)
    .filter((s): s is ChatSession => s !== null);

  const customRules: EditorialRuleFile[] = Array.isArray(parsed.customRules)
    ? parsed.customRules.filter(
        (r): r is EditorialRuleFile =>
          isPlainRecord(r) &&
          typeof r.id === 'string' &&
          typeof r.filename === 'string' &&
          typeof r.content === 'string',
      )
    : [];

  const disabledRuleIds: string[] = Array.isArray(parsed.disabledRuleIds)
    ? parsed.disabledRuleIds.filter((id): id is string => typeof id === 'string')
    : [];

  const editedRules: Record<string, string> = Object.create(null);
  if (isPlainRecord(parsed.editedRules)) {
    for (const [k, v] of Object.entries(parsed.editedRules)) {
      if (k !== '__proto__' && k !== 'constructor' && typeof v === 'string') {
        editedRules[k] = v;
      }
    }
  }

  const calibrationEvents: CalibrationEvent[] = Array.isArray(
    parsed.calibrationEvents,
  )
    ? parsed.calibrationEvents.filter(
        (e): e is CalibrationEvent =>
          isPlainRecord(e) &&
          typeof e.id === 'string' &&
          typeof e.type === 'string' &&
          typeof e.detail === 'string',
      )
    : [];

  const gate0Overrides: Record<string, Gate0OverrideRecord> = Object.create(
    null,
  );
  if (isPlainRecord(parsed.gate0Overrides)) {
    for (const [k, v] of Object.entries(parsed.gate0Overrides)) {
      if (
        k !== '__proto__' &&
        k !== 'constructor' &&
        isPlainRecord(v) &&
        typeof v.reason === 'string'
      ) {
        gate0Overrides[k] = v as unknown as Gate0OverrideRecord;
      }
    }
  }

  const hiddenAuditByMsg: Record<string, boolean> = Object.create(null);
  if (isPlainRecord(parsed.hiddenAuditByMsg)) {
    for (const [k, v] of Object.entries(parsed.hiddenAuditByMsg)) {
      if (k !== '__proto__' && k !== 'constructor' && typeof v === 'boolean') {
        hiddenAuditByMsg[k] = v;
      }
    }
  }

  const rawPrefs = isPlainRecord(parsed.enginePrefs) ? parsed.enginePrefs : {};
  const enginePrefs: EnginePreferences = {
    provider:
      rawPrefs.provider === 'gemini' ||
      rawPrefs.provider === 'openai' ||
      rawPrefs.provider === 'anthropic' ||
      rawPrefs.provider === 'openrouter'
        ? rawPrefs.provider
        : 'auto',
    openaiPreset:
      rawPrefs.openaiPreset === 'deepseek' ||
      rawPrefs.openaiPreset === 'groq' ||
      rawPrefs.openaiPreset === 'xai' ||
      rawPrefs.openaiPreset === 'cerebras' ||
      rawPrefs.openaiPreset === 'sambanova' ||
      rawPrefs.openaiPreset === 'huggingface' ||
      rawPrefs.openaiPreset === 'github_models' ||
      rawPrefs.openaiPreset === 'mistral' ||
      rawPrefs.openaiPreset === 'nvidia' ||
      rawPrefs.openaiPreset === 'cohere' ||
      rawPrefs.openaiPreset === 'together' ||
      rawPrefs.openaiPreset === 'fireworks' ||
      rawPrefs.openaiPreset === 'siliconflow'
        ? rawPrefs.openaiPreset
        : 'openai',
    modelOverrides: isPlainRecord(rawPrefs.modelOverrides)
      ? (rawPrefs.modelOverrides as EnginePreferences['modelOverrides'])
      : {},
    defaultArticleFormat:
      rawPrefs.defaultArticleFormat === 'audited' ? 'audited' : 'clean',
    defaultWebSearch: rawPrefs.defaultWebSearch !== false,
    defaultIncludeImages: rawPrefs.defaultIncludeImages !== false,
  };

  const activeSessionId =
    typeof parsed.activeSessionId === 'string' &&
    sessions.some((s) => s.id === parsed.activeSessionId)
      ? parsed.activeSessionId
      : sessions[0]?.id ?? null;

  return {
    ok: true,
    data: {
      schema: WORKSPACE_BACKUP_SCHEMA,
      exportedAt:
        typeof parsed.exportedAt === 'string'
          ? parsed.exportedAt
          : new Date().toISOString(),
      activeSessionId,
      sessions,
      customRules,
      disabledRuleIds,
      editedRules: { ...editedRules },
      calibrationEvents,
      gate0Overrides: { ...gate0Overrides },
      hiddenAuditByMsg: { ...hiddenAuditByMsg },
      enginePrefs,
    },
  };
}
