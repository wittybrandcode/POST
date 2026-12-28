import test from 'node:test';
import assert from 'node:assert/strict';
import { WORKSPACE_BACKUP_SCHEMA } from './indexedDbStorage';
import { createSignedBackupEnvelope } from './backupIntegrity';
import {
  MAX_DAILY_BACKUPS,
  buildDailyBackupFilename,
  createTauriFileAdapter,
  createWorkspaceStorageManager,
  detectWorkspaceConflict,
  mergeUnifiedWorkspaces,
  parseWorkspaceFileText,
  selectBackupsToPrune,
  type TauriFsBridge,
  type UnifiedWorkspacePayload,
  type WorkspaceStorageAdapter,
} from './workspace-storage';

function makePayload(
  overrides: Partial<UnifiedWorkspacePayload> = {},
): UnifiedWorkspacePayload {
  return {
    schema: WORKSPACE_BACKUP_SCHEMA,
    exportedAt: '2026-12-28T10:00:00.000Z',
    activeSessionId: 's1',
    sessions: [
      {
        id: 's1',
        title: 'مقال محلي',
        mode: 'article',
        messages: [
          {
            id: 'm1',
            role: 'user',
            text: 'اكتب تقريراً',
            createdAt: 1000,
          },
        ],
        createdAt: 1000,
        updatedAt: 2000,
      },
    ],
    customRules: [],
    disabledRuleIds: [],
    editedRules: {},
    calibrationEvents: [],
    gate0Overrides: {},
    hiddenAuditByMsg: {},
    enginePrefs: {
      provider: 'auto',
      openaiPreset: 'openai',
      modelOverrides: {},
      defaultArticleFormat: 'clean',
      defaultWebSearch: true,
      defaultIncludeImages: true,
    },
    customComplianceProfiles: [],
    reviewComments: [],
    ...overrides,
  };
}

function createMockTauriFs(): {
  bridge: TauriFsBridge;
  files: Map<string, { content: string; modifiedAt: number }>;
  renamedOps: Array<{ from: string; to: string }>;
  removedOps: string[];
  setCorruptNextSize: (corrupt: boolean) => void;
} {
  const files = new Map<string, { content: string; modifiedAt: number }>();
  const renamedOps: Array<{ from: string; to: string }> = [];
  const removedOps: string[] = [];
  let clock = 10_000;
  let corruptNextSize = false;

  const bridge: TauriFsBridge = {
    async pickSavePath(suggestedName) {
      return `/workspace/${suggestedName}`;
    },
    async pickOpenPath() {
      return '/workspace/post-archive.post.json';
    },
    async exists(p) {
      return files.has(p);
    },
    async stat(p) {
      const f = files.get(p);
      if (!f) throw new Error('ENOENT');
      const actualBytes = new TextEncoder().encode(f.content).byteLength;
      return {
        size: corruptNextSize && p.endsWith('.tmp') ? Math.max(0, actualBytes - 5) : actualBytes,
        modifiedAt: f.modifiedAt,
      };
    },
    async readTextFile(p) {
      const f = files.get(p);
      if (!f) throw new Error('ENOENT');
      return f.content;
    },
    async writeTextFile(p, content) {
      clock += 2000;
      files.set(p, { content, modifiedAt: clock });
    },
    async rename(fromPath, toPath) {
      const f = files.get(fromPath);
      if (!f) throw new Error('ENOENT');
      files.delete(fromPath);
      files.set(toPath, f);
      renamedOps.push({ from: fromPath, to: toPath });
    },
    async mkdir() {
      // No-op in mock
    },
    async readDir(dir) {
      const prefix = dir.endsWith('/') ? dir : `${dir}/`;
      const out: string[] = [];
      for (const key of files.keys()) {
        if (key.startsWith(prefix)) {
          const rest = key.slice(prefix.length);
          if (!rest.includes('/')) out.push(rest);
        }
      }
      return out;
    },
    async remove(p) {
      files.delete(p);
      removedOps.push(p);
    },
  };

  return {
    bridge,
    files,
    renamedOps,
    removedOps,
    setCorruptNextSize: (corrupt) => {
      corruptNextSize = corrupt;
    },
  };
}

test('createSignedBackupEnvelope strips secret keys and tokens from unified workspace payloads', async () => {
  const dirtyPayload = {
    ...makePayload(),
    apiKey: 'AIza-secret-should-be-removed',
    byok: { apiKey: 'sk-nested-secret' },
    accessToken: 'ya29.secret-oauth-token',
    refreshToken: '1//refresh-secret',
    enginePrefs: {
      ...makePayload().enginePrefs,
      apiKey: 'sk-inside-prefs',
    },
  } as unknown as UnifiedWorkspacePayload;

  const envelope = await createSignedBackupEnvelope(dirtyPayload);
  const serialized = JSON.stringify(envelope);

  assert.equal(serialized.includes('AIza-secret'), false);
  assert.equal(serialized.includes('sk-nested-secret'), false);
  assert.equal(serialized.includes('ya29.secret-oauth-token'), false);
  assert.equal(serialized.includes('1//refresh-secret'), false);
  assert.equal(serialized.includes('sk-inside-prefs'), false);
  assert.match(envelope.checksumSha256, /^[a-f0-9]{64}$/);
});

test('parseWorkspaceFileText rejects tampered SHA-256 envelopes', async () => {
  const envelope = await createSignedBackupEnvelope(makePayload());
  const tampered = {
    ...envelope,
    payload: {
      ...envelope.payload,
      sessions: [
        {
          ...envelope.payload.sessions[0],
          title: 'تم العبث بالعنوان',
        },
      ],
    },
  };

  const result = await parseWorkspaceFileText(JSON.stringify(tampered));
  assert.equal(result.ok, false);
});

test('parseWorkspaceFileText supports legacy raw post-workspace-backup/v1 JSON', async () => {
  const raw = JSON.stringify(makePayload());
  const result = await parseWorkspaceFileText(raw);
  assert.equal(result.ok, true);
  if (result.ok) {
    assert.equal(result.usedLegacyFormat, true);
    assert.equal(result.payload.sessions.length, 1);
  }
});

test('detectWorkspaceConflict identifies checksum and mtime drift', () => {
  assert.equal(detectWorkspaceConflict('aaa', 1000, 'aaa', 1000), false);
  assert.equal(detectWorkspaceConflict('aaa', 1000, 'bbb', 1000), true);
  assert.equal(detectWorkspaceConflict('aaa', 1000, 'aaa', 5000), false);
  assert.equal(detectWorkspaceConflict(null, 1000, null, 5000), true);
  assert.equal(detectWorkspaceConflict(null, 1000, null, 1500), false);
});

test('mergeUnifiedWorkspaces preserves newest sessions, custom compliance profiles, and review comments', () => {
  const local = makePayload({
    sessions: [
      {
        id: 'shared',
        title: 'نسخة أحدث محلياً',
        mode: 'article',
        messages: [],
        createdAt: 100,
        updatedAt: 5000,
      },
      {
        id: 'only_local',
        title: 'جلسة محلية فقط',
        mode: 'daily_briefing',
        messages: [],
        createdAt: 200,
        updatedAt: 3000,
      },
    ],
    customComplianceProfiles: [
      {
        id: 'custom_a',
        labelAr: 'ملف محلي',
        shortLabelAr: 'محلي',
        descriptionAr: 'وصف',
        categoryId: 'custom',
        weights: { redline: 30, lexicon: 20, accuracy: 20, independence: 15, craft: 15 },
        warnPenalty: 5,
        errorPenalty: 15,
        isCustom: true,
      },
    ],
    reviewComments: [
      {
        id: 'c1',
        messageId: 'm1',
        kind: 'comment',
        authorLabel: 'محرر',
        body: 'مراجعة محلولة',
        status: 'resolved',
        createdAt: 1000,
        resolvedAt: 6000,
      },
    ],
  });

  const remote = makePayload({
    sessions: [
      {
        id: 'shared',
        title: 'نسخة أقدم على القرص',
        mode: 'article',
        messages: [],
        createdAt: 100,
        updatedAt: 2000,
      },
      {
        id: 'only_disk',
        title: 'جلسة على القرص فقط',
        mode: 'editorial_opinion',
        messages: [],
        createdAt: 300,
        updatedAt: 4000,
      },
    ],
    customComplianceProfiles: [
      {
        id: 'custom_b',
        labelAr: 'ملف قرص',
        shortLabelAr: 'قرص',
        descriptionAr: 'وصف',
        categoryId: 'custom',
        weights: { redline: 20, lexicon: 20, accuracy: 30, independence: 15, craft: 15 },
        warnPenalty: 4,
        errorPenalty: 12,
        isCustom: true,
      },
    ],
    reviewComments: [
      {
        id: 'c1',
        messageId: 'm1',
        kind: 'comment',
        authorLabel: 'محرر',
        body: 'مراجعة مفتوحة',
        status: 'open',
        createdAt: 1000,
      },
      {
        id: 'c2',
        messageId: 'm1',
        kind: 'suggestion',
        authorLabel: 'رئيس التحرير',
        body: 'اقتراح صياغة',
        status: 'open',
        createdAt: 2500,
      },
    ],
  });

  const merged = mergeUnifiedWorkspaces(local, remote);
  assert.equal(merged.sessions.length, 3);
  assert.equal(merged.sessions.find((s) => s.id === 'shared')?.title, 'نسخة أحدث محلياً');
  assert.equal(merged.customComplianceProfiles?.length, 2);
  assert.equal(merged.reviewComments?.length, 2);
  assert.equal(merged.reviewComments?.find((c) => c.id === 'c1')?.status, 'resolved');
});

test('autoBackupPolicy formats UTC date filenames and prunes beyond MAX_DAILY_BACKUPS', () => {
  const filename = buildDailyBackupFilename(
    '/workspace/newsroom.post.json',
    new Date('2026-12-28T15:00:00Z'),
  );
  assert.equal(filename, 'newsroom.2026-12-28.post.json');

  const backups = Array.from({ length: 10 }, (_, idx) => {
    const day = String(idx + 1).padStart(2, '0');
    return `newsroom.2026-12-${day}.post.json`;
  });
  const toPrune = selectBackupsToPrune(backups, MAX_DAILY_BACKUPS);
  assert.equal(toPrune.length, 3);
  assert.deepEqual(toPrune.sort(), [
    'newsroom.2026-12-01.post.json',
    'newsroom.2026-12-02.post.json',
    'newsroom.2026-12-03.post.json',
  ]);
});

test('tauriFileAdapter writes atomically via .tmp -> rename, aborts on size mismatch, and rotates backups', async () => {
  const mock = createMockTauriFs();
  const adapter = createTauriFileAdapter({ bridge: mock.bridge });

  const target = await adapter.selectTarget({ mode: 'create' });
  assert.equal(target.ok, true);
  assert.equal(target.filePath, '/workspace/post-archive.post.json');

  const firstSave = await adapter.saveWorkspace(makePayload(), { createBackup: true });
  assert.equal(firstSave.ok, true);
  assert.equal(
    mock.renamedOps.some(
      (op) =>
        op.from === '/workspace/post-archive.post.json.tmp' &&
        op.to === '/workspace/post-archive.post.json',
    ),
    true,
  );
  const originalContent = mock.files.get('/workspace/post-archive.post.json')?.content;
  assert.ok(originalContent);

  // Simulate partial/corrupt temp write — target must remain untouched!
  mock.setCorruptNextSize(true);
  const failedSave = await adapter.saveWorkspace(
    makePayload({ activeSessionId: 'corrupted-attempt' }),
    { force: true },
  );
  assert.equal(failedSave.ok, false);
  assert.equal(
    mock.files.get('/workspace/post-archive.post.json')?.content,
    originalContent,
  );
  mock.setCorruptNextSize(false);

  // Simulate external disk edit — conflict must be raised before overwrite
  const externalEnvelope = await createSignedBackupEnvelope(
    makePayload({
      sessions: [
        {
          id: 'external',
          title: 'تعديل خارجي',
          mode: 'daily_briefing',
          messages: [],
          createdAt: 9000,
          updatedAt: 9999,
        },
      ],
    }),
  );
  mock.files.set('/workspace/post-archive.post.json', {
    content: JSON.stringify(externalEnvelope),
    modifiedAt: 999_999,
  });

  const conflictRes = await adapter.saveWorkspace(makePayload());
  assert.equal(conflictRes.ok, false);
  assert.ok(conflictRes.conflict);

  // Seed 9 old daily backups and verify rotation keeps newest 7
  for (let i = 1; i <= 9; i++) {
    const day = String(i).padStart(2, '0');
    mock.files.set(`/workspace/backups/post-archive.2026-11-${day}.post.json`, {
      content: '{}',
      modifiedAt: i,
    });
  }
  const rotated = await adapter.exportSnapshotBackup(makePayload());
  assert.equal(rotated.ok, true);
  assert.equal(mock.removedOps.length >= 3, true);
});

test('storageManager debounces auto-save and flushes immediately via flushPendingSave', async () => {
  let saveCalls = 0;
  let lastSavedTitle = '';

  const stubLocalAdapter: WorkspaceStorageAdapter = {
    kind: 'tauri_file',
    isSupported: () => true,
    getStatus: () => ({
      kind: 'tauri_file',
      labelAr: 'سطح المكتب: archive.post.json',
      fileName: 'archive.post.json',
      filePath: '/workspace/archive.post.json',
      lastSavedAt: null,
      lastChecksumSha256: null,
      lastModifiedAt: null,
      lastSizeBytes: null,
      permissionState: 'granted',
      supported: true,
      saving: false,
      dirty: false,
      conflict: null,
      errorAr: null,
    }),
    selectTarget: async () => ({
      ok: true,
      fileName: 'archive.post.json',
      filePath: '/workspace/archive.post.json',
      isNewFile: true,
    }),
    loadWorkspace: async () => ({ ok: true, payload: makePayload() }),
    saveWorkspace: async (payload) => {
      saveCalls += 1;
      lastSavedTitle = payload.sessions[0]?.title ?? '';
      return { ok: true, savedAt: Date.now() };
    },
    exportSnapshotBackup: async () => ({ ok: true, savedAt: Date.now() }),
    detach: async () => {},
  };

  const mock = createMockTauriFs();
  const manager = createWorkspaceStorageManager({
    debounceMs: 500,
    tauriBridge: mock.bridge,
    tauriFileAdapter: stubLocalAdapter,
  });

  const switched = await manager.switchToLocalFile({
    mode: 'create',
    currentPayload: makePayload(),
    migrateCurrent: false,
  });
  assert.equal(switched.ok, true);
  assert.equal(manager.getActiveKind(), 'tauri_file');

  // Schedule two rapid edits — only one save should occur when flushed
  manager.scheduleAutoSave(
    makePayload({
      sessions: [{ ...makePayload().sessions[0], title: 'مسودة 1' }],
    }),
  );
  manager.scheduleAutoSave(
    makePayload({
      sessions: [{ ...makePayload().sessions[0], title: 'مسودة نهائية' }],
    }),
  );
  assert.equal(saveCalls, 0);
  assert.equal(manager.getStatus().dirty, true);

  await manager.flushPendingSave();
  assert.equal(saveCalls, 1);
  assert.equal(lastSavedTitle, 'مسودة نهائية');
  assert.equal(manager.getStatus().dirty, false);

  await manager.switchToBrowser();
  assert.equal(manager.getActiveKind(), 'browser');
});
