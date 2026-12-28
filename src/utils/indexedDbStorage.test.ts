import assert from 'node:assert/strict';
import test from 'node:test';
import type { ChatSession } from '../types/editorial';
import {
  IDB_MIGRATIONS,
  IDB_SCHEMA_VERSION,
  migrateSessionsToIdb,
  parseAndValidateWorkspaceBackup,
  runIdbSchemaMigrations,
  serializeWorkspaceBackup,
  WORKSPACE_BACKUP_SCHEMA,
} from './indexedDbStorage.ts';

function sampleSession(id: string): ChatSession {
  return {
    id,
    title: 'تغطية الطاقة الوطنية',
    mode: 'article',
    createdAt: 1000,
    updatedAt: 2000,
    messages: [
      {
        id: 'u1',
        role: 'user',
        text: 'حلل الوثيقة المرفقة',
        createdAt: 1000,
        attachments: [
          {
            id: 'doc-1',
            name: 'energy.pdf',
            kind: 'pdf',
            text: 'إجمالي الطاقة 3200 ميغاواط',
            charCount: 25,
          },
        ],
      },
      {
        id: 'm1',
        role: 'model',
        text: '# عنوان المقال\n\nنص تحليلي رصين.',
        createdAt: 1500,
      },
    ],
  };
}

test('4.4 migrates legacy localStorage sessions into IndexedDB cleanly once without data loss', async () => {
  let idbStore: ChatSession[] | null = null;
  let migrated = false;
  const legacy = [sampleSession('s-legacy')];

  const firstRun = await migrateSessionsToIdb({
    loadLocalSessions: () => legacy,
    loadIdbSessions: async () => ({ supported: true, sessions: idbStore }),
    saveIdbSessions: async (sessions) => {
      idbStore = sessions;
      return { ok: true, supported: true };
    },
    isMigrated: async () => migrated,
    markMigrated: async () => {
      migrated = true;
    },
  });

  assert.equal(firstRun.source, 'migrated_local');
  assert.equal(firstRun.sessions.length, 1);
  assert.equal(
    firstRun.sessions[0].messages[0].attachments?.[0]?.text,
    'إجمالي الطاقة 3200 ميغاواط',
  );
  assert.equal(migrated, true);

  // Subsequent runs read directly from IDB
  const secondRun = await migrateSessionsToIdb({
    loadLocalSessions: () => [],
    loadIdbSessions: async () => ({ supported: true, sessions: idbStore }),
    saveIdbSessions: async () => ({ ok: true, supported: true }),
    isMigrated: async () => migrated,
    markMigrated: async () => {},
  });
  assert.equal(secondRun.source, 'idb');
  assert.equal(secondRun.sessions.length, 1);
});

test('4.4 workspace JSON backup roundtrip preserves sessions, attachments, custom rules, and rejects invalid JSON', () => {
  const backup = serializeWorkspaceBackup({
    activeSessionId: 's1',
    sessions: [sampleSession('s1')],
    customRules: [
      {
        id: 'custom-1',
        filename: '2.3A_Cal.json',
        relativePath: 'custom/2.3A_Cal.json',
        layerId: 'custom',
        layerLabel: 'مخصص',
        priority: 15,
        title: 'قاعدة مخصصة',
        content: '{"deterministic_guards":[]}',
        enabled: true,
        isDefault: false,
        updatedAt: 5000,
      },
    ],
    disabledRuleIds: ['rule-x'],
    editedRules: { 'rule-y': 'محتوى معدل' },
    calibrationEvents: [
      {
        id: 'cal-1',
        type: 'guardrail_autofix',
        ruleRef: '2.3A',
        detail: 'اختبار',
        createdAt: 4000,
      },
    ],
    gate0Overrides: {},
    hiddenAuditByMsg: { m1: true },
    enginePrefs: {
      provider: 'gemini',
      openaiPreset: 'openai',
      modelOverrides: {},
      defaultArticleFormat: 'clean',
      defaultWebSearch: true,
      defaultIncludeImages: true,
    },
    now: new Date('2026-12-17T00:00:00.000Z'),
  });

  assert.equal(backup.filename, 'post-workspace-2026-12-17.json');
  assert.equal(backup.payload.schema, WORKSPACE_BACKUP_SCHEMA);

  const parsed = parseAndValidateWorkspaceBackup(backup.jsonText);
  assert.equal(parsed.ok, true);
  if (parsed.ok) {
    assert.equal(parsed.data.sessions.length, 1);
    assert.equal(
      parsed.data.sessions[0].messages[0].attachments?.[0]?.text,
      'إجمالي الطاقة 3200 ميغاواط',
    );
    assert.equal(parsed.data.customRules.length, 1);
    assert.equal(parsed.data.disabledRuleIds[0], 'rule-x');
    assert.equal(parsed.data.editedRules['rule-y'], 'محتوى معدل');
    assert.equal(parsed.data.hiddenAuditByMsg.m1, true);
  }

  const badJson = parseAndValidateWorkspaceBackup('{bad');
  assert.equal(badJson.ok, false);

  const wrongSchema = parseAndValidateWorkspaceBackup(
    JSON.stringify({ schema: 'other', sessions: [] }),
  );
  assert.equal(wrongSchema.ok, false);
});

test('IndexedDB v3 migration adds fact_ledger store without disturbing v1/v2 stores', () => {
  assert.equal(IDB_SCHEMA_VERSION, 3);
  const created = new Map<string, unknown>();
  const mockDb = {
    objectStoreNames: {
      contains: (name: string) => created.has(name),
    },
    createObjectStore: (name: string, opts?: unknown) => {
      created.set(name, opts ?? {});
    },
  } as unknown as IDBDatabase;

  // Fresh install 0 -> 3
  const appliedFresh = runIdbSchemaMigrations(mockDb, 0, null, IDB_MIGRATIONS);
  assert.deepEqual(appliedFresh, [1, 2, 3]);
  assert.equal(created.has('workspace_kv'), true);
  assert.equal(created.has('meta_kv'), true);
  assert.equal(created.has('fact_ledger'), true);

  // Existing v2 user 2 -> 3
  const existing = new Map<string, unknown>([
    ['workspace_kv', {}],
    ['meta_kv', {}],
  ]);
  const mockExistingDb = {
    objectStoreNames: {
      contains: (name: string) => existing.has(name),
    },
    createObjectStore: (name: string, opts?: unknown) => {
      existing.set(name, opts ?? {});
    },
  } as unknown as IDBDatabase;
  const appliedUpgrade = runIdbSchemaMigrations(mockExistingDb, 2, null, IDB_MIGRATIONS);
  assert.deepEqual(appliedUpgrade, [3]);
  assert.equal(existing.has('fact_ledger'), true);
});
