import test from 'node:test';
import assert from 'node:assert/strict';
import { resolveApiUrl, setDesktopApiBaseUrl } from './apiBase';
import { createRuntimeTauriFsBridge } from './workspace-storage/tauriBridgeRuntime';

test('resolveApiUrl preserves relative paths on web and prefixes loopback base on desktop', () => {
  setDesktopApiBaseUrl(null);
  assert.equal(resolveApiUrl('/api/health'), '/api/health');
  assert.equal(resolveApiUrl('api/providers'), '/api/providers');

  setDesktopApiBaseUrl('http://127.0.0.1:52341/');
  assert.equal(resolveApiUrl('/api/health'), 'http://127.0.0.1:52341/api/health');
  assert.equal(
    resolveApiUrl('/api/studio/backdrops?refresh=1'),
    'http://127.0.0.1:52341/api/studio/backdrops?refresh=1',
  );
  // Leaves external URLs untouched
  assert.equal(resolveApiUrl('https://example.com/a'), 'https://example.com/a');
  setDesktopApiBaseUrl(null);
});

test('createRuntimeTauriFsBridge invokes hardened post_pick_* and post_fs_* IPC commands', async () => {
  const calls: Array<{ cmd: string; args?: Record<string, unknown> }> = [];
  const bridge = createRuntimeTauriFsBridge(async <T>(cmd: string, args?: Record<string, unknown>): Promise<T> => {
    calls.push({ cmd, args });
    if (cmd === 'post_pick_save_path') return 'C:\\Newsroom\\archive.post.json' as T;
    if (cmd === 'post_pick_open_path') return 'C:\\Newsroom\\existing.post.json' as T;
    if (cmd === 'post_fs_exists') return true as T;
    if (cmd === 'post_fs_stat') return { size: 120, modifiedAt: 5000 } as T;
    if (cmd === 'post_fs_read_text') return '{"ok":true}' as T;
    if (cmd === 'post_fs_read_dir') return ['a.post.json', 'b.post.json'] as T;
    return undefined as T;
  });

  assert.ok(bridge);
  assert.equal(await bridge.pickSavePath('archive.post.json'), 'C:\\Newsroom\\archive.post.json');
  assert.equal(await bridge.pickOpenPath(), 'C:\\Newsroom\\existing.post.json');
  assert.equal(await bridge.exists('C:\\Newsroom\\archive.post.json'), true);
  assert.deepEqual(await bridge.stat('C:\\Newsroom\\archive.post.json'), { size: 120, modifiedAt: 5000 });
  assert.equal(await bridge.readTextFile('C:\\Newsroom\\archive.post.json'), '{"ok":true}');
  await bridge.writeTextFile('C:\\Newsroom\\archive.post.json.tmp', '{}');
  await bridge.rename('C:\\Newsroom\\archive.post.json.tmp', 'C:\\Newsroom\\archive.post.json');
  await bridge.mkdir('C:\\Newsroom\\backups');
  assert.deepEqual(await bridge.readDir('C:\\Newsroom\\backups'), ['a.post.json', 'b.post.json']);
  await bridge.remove('C:\\Newsroom\\old.post.json');

  assert.deepEqual(
    calls.map((c) => c.cmd),
    [
      'post_pick_save_path',
      'post_pick_open_path',
      'post_fs_exists',
      'post_fs_stat',
      'post_fs_read_text',
      'post_fs_write_text',
      'post_fs_rename',
      'post_fs_mkdir',
      'post_fs_read_dir',
      'post_fs_remove',
    ],
  );
});
