import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import {
  formatSidecarReadyLine,
  isAllowedDesktopOrigin,
  parseSidecarReadyLine,
  resolveServerHost,
  resolveServerResourcesDir,
} from './desktopEnv';

test('resolveServerHost defaults to 0.0.0.0 on web and 127.0.0.1 in desktop mode', () => {
  assert.equal(resolveServerHost({}), '0.0.0.0');
  assert.equal(resolveServerHost({ POST_DESKTOP_MODE: 'true' }), '127.0.0.1');
  assert.equal(resolveServerHost({ HOST: '127.0.0.1' }), '127.0.0.1');
  assert.equal(resolveServerHost({ HOST: '192.168.1.5', POST_DESKTOP_MODE: 'true' }), '192.168.1.5');
});

test('resolveServerResourcesDir honors POST_RESOURCES_DIR and handles dist-server parent fallback', () => {
  const customDir = path.resolve('/opt/post-resources');
  assert.equal(
    resolveServerResourcesDir('/app/dist-server', { POST_RESOURCES_DIR: customDir }, (p) => p === customDir),
    customDir,
  );

  // When running from dist-server/server.js, resolves parent dir containing ALGERIA_EDITORIAL_LINE
  const distServerDir = path.resolve('/app/dist-server');
  const appRoot = path.resolve('/app');
  const foundParent = resolveServerResourcesDir(
    distServerDir,
    {},
    (p) => p === path.join(appRoot, 'ALGERIA_EDITORIAL_LINE'),
  );
  assert.equal(foundParent, appRoot);
});

test('isAllowedDesktopOrigin allows strict Tauri & loopback origins and blocks external sites', () => {
  assert.equal(isAllowedDesktopOrigin('tauri://localhost'), true);
  assert.equal(isAllowedDesktopOrigin('https://tauri.localhost'), true);
  assert.equal(isAllowedDesktopOrigin('http://tauri.localhost'), true);
  assert.equal(isAllowedDesktopOrigin('http://127.0.0.1:49201'), true);
  assert.equal(isAllowedDesktopOrigin('http://localhost:3000'), true);

  assert.equal(isAllowedDesktopOrigin(undefined), false);
  assert.equal(isAllowedDesktopOrigin('https://evil.example.com'), false);
  assert.equal(isAllowedDesktopOrigin('https://127.0.0.1.evil.com'), false);
  assert.equal(isAllowedDesktopOrigin('javascript:alert(1)'), false);
});

test('sidecar ready line formats and parses ephemeral host/port safely', () => {
  const line = formatSidecarReadyLine('127.0.0.1', 51432);
  assert.deepEqual(parseSidecarReadyLine(line), { host: '127.0.0.1', port: 51432 });
  assert.equal(parseSidecarReadyLine('random log line'), null);
  assert.equal(parseSidecarReadyLine('POST_SIDECAR_READY:{"host":"127.0.0.1","port":99999}'), null);
});
