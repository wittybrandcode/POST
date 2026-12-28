import assert from 'node:assert/strict';
import test from 'node:test';
import {
  deleteDriveArchiveFile,
  findDriveArchiveFile,
  mergeSessionsByUpdatedAt,
  readDriveArchiveFile,
  uploadDriveArchiveFile,
} from './driveAppDataSync.ts';
import { createSignedBackupEnvelope } from './backupIntegrity.ts';

test('mergeSessionsByUpdatedAt keeps the newest copy of each session across devices', () => {
  const merged = mergeSessionsByUpdatedAt(
    [
      { id: 'a', updatedAt: 200, title: 'local newer' },
      { id: 'b', updatedAt: 100, title: 'local older' },
    ],
    [
      { id: 'a', updatedAt: 100, title: 'remote older' },
      { id: 'b', updatedAt: 300, title: 'remote newer' },
      { id: 'c', updatedAt: 150, title: 'remote only' },
    ],
  );
  assert.equal(merged.length, 3);
  assert.equal(merged.find((s) => s.id === 'a')?.title, 'local newer');
  assert.equal(merged.find((s) => s.id === 'b')?.title, 'remote newer');
  assert.equal(merged[0].id, 'b');
});

test('Drive appDataFolder helpers strip secrets, verify checksums, and handle CRUD calls', async () => {
  let capturedUploadBody = '';
  const mockEnvelope = await createSignedBackupEnvelope({
    sessions: [{ id: 's1', updatedAt: 50, title: 'Saved' }],
    exportedFrom: 'POST' as const,
  });

  const mockFetch = async (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input);
    if (init?.method === 'POST' && url.includes('/upload/drive/v3/files')) {
      capturedUploadBody = String(init.body ?? '');
      return new Response(JSON.stringify({ id: 'file-1', name: 'post-editorial-archive-v1.json' }), { status: 200 });
    }
    if (url.includes('spaces=appDataFolder')) {
      return new Response(JSON.stringify({ files: [{ id: 'file-1', name: 'post-editorial-archive-v1.json' }] }), { status: 200 });
    }
    if (url.includes('alt=media')) {
      return new Response(JSON.stringify(mockEnvelope), { status: 200 });
    }
    if (init?.method === 'DELETE') {
      return new Response(null, { status: 204 });
    }
    return new Response('{}', { status: 404 });
  };

  const found = await findDriveArchiveFile('tok', mockFetch as typeof fetch);
  assert.equal(found?.id, 'file-1');

  const uploaded = await uploadDriveArchiveFile(
    'tok',
    [{ id: 's1', updatedAt: 50, apiKey: 'AIzaShouldBeStripped12345' }],
    null,
    mockFetch as typeof fetch,
  );
  assert.equal(uploaded.id, 'file-1');
  assert.equal(capturedUploadBody.includes('AIzaShouldBeStripped'), false);

  const restored = await readDriveArchiveFile('tok', 'file-1', mockFetch as typeof fetch);
  assert.equal(restored.payload.sessions[0].id, 's1');

  await deleteDriveArchiveFile('tok', 'file-1', mockFetch as typeof fetch);
});
