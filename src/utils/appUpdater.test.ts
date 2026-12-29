import test from 'node:test';
import assert from 'node:assert/strict';
import {
  compareReleaseTag,
  compareSemver,
  computeDownloadPercent,
  createAppUpdaterController,
  createRuntimeTauriUpdaterBridge,
  fetchLatestGitHubRelease,
  formatBytesCompact,
  isLikelyNetworkOfflineError,
  isSafeReleaseUrl,
  sanitizeReleaseNotes,
  type TauriUpdaterBridge,
  type UpdateProgressEvent,
} from './appUpdater';

test('compareSemver orders stable and prerelease versions accurately', () => {
  assert.equal(compareSemver('1.1.0', '1.0.0'), 1);
  assert.equal(compareSemver('v1.0.1', '1.0.0'), 1);
  assert.equal(compareSemver('1.0.0', '1.0.0'), 0);
  assert.equal(compareSemver('1.0.0', '1.0.1'), -1);
  assert.equal(compareSemver('1.1.0', '1.1.0-beta.1'), 1);
  assert.equal(compareSemver('1.1.0-beta.2', '1.1.0-beta.1'), 1);
  assert.equal(compareSemver('1.1.0-rc.1', '1.1.0-beta.9'), 1);
  assert.equal(compareSemver('invalid', '1.0.0'), 0);
});

test('computeDownloadPercent clamps cleanly and handles missing totals', () => {
  assert.equal(computeDownloadPercent(50, 100), 50);
  assert.equal(computeDownloadPercent(0, 100), 0);
  assert.equal(computeDownloadPercent(150, 100), 100);
  assert.equal(computeDownloadPercent(50, null), null);
  assert.equal(computeDownloadPercent(50, 0), null);
});

test('formatBytesCompact formats bytes, KB, and MB cleanly', () => {
  assert.equal(formatBytesCompact(null), null);
  assert.equal(formatBytesCompact(512), '512 B');
  assert.equal(formatBytesCompact(2048), '2.0 KB');
  assert.equal(formatBytesCompact(5 * 1024 * 1024), '5.00 MB');
});

test('isLikelyNetworkOfflineError identifies offline/timeout errors', () => {
  assert.equal(isLikelyNetworkOfflineError('error sending request for url'), true);
  assert.equal(isLikelyNetworkOfflineError('Network unreachable'), true);
  assert.equal(isLikelyNetworkOfflineError('request timed out'), true);
  assert.equal(isLikelyNetworkOfflineError('invalid signature'), false);
});

test('sanitizeReleaseNotes strips HTML and control characters and truncates safely', () => {
  assert.equal(
    sanitizeReleaseNotes('<b>إصدار جديد</b>\u0007\n- تحسين الأداء<script>alert(1)</script>'),
    'إصدار جديد\n- تحسين الأداءalert(1)',
  );
  const longText = 'أ'.repeat(3000);
  const sanitized = sanitizeReleaseNotes(longText);
  assert.ok(sanitized.endsWith('…'));
  assert.ok(sanitized.length <= 2501);
});

test('isSafeReleaseUrl restricts release links to official HTTPS GitHub hosts', () => {
  assert.equal(isSafeReleaseUrl('https://github.com/wittybrandcode/POST/releases'), true);
  assert.equal(
    isSafeReleaseUrl('https://objects.githubusercontent.com/some/asset.exe'),
    true,
  );
  assert.equal(isSafeReleaseUrl('http://github.com/wittybrandcode/POST'), false);
  assert.equal(isSafeReleaseUrl('https://evil.example.com/POST.exe'), false);
  assert.equal(isSafeReleaseUrl('javascript:alert(1)'), false);
});

test('compareReleaseTag handles semver and CI build tags accurately', () => {
  assert.equal(compareReleaseTag('v1.1.0', '1.0.0', 0), 1);
  assert.equal(compareReleaseTag('v1.1.0-build.2', '1.0.0', 0), 1);
  assert.equal(compareReleaseTag('v1.0.0-build.12', '1.0.0', 5), 1);
  assert.equal(compareReleaseTag('v1.0.0-build.5', '1.0.0', 5), 0);
  assert.equal(compareReleaseTag('v1.0.0-build.3', '1.0.0', 5), -1);
  assert.equal(compareReleaseTag('v1.0.0-build.12', '1.0.0', 0), 0);
});

test('fetchLatestGitHubRelease selects the setup .exe asset and sanitizes notes', async () => {
  const release = await fetchLatestGitHubRelease('1.0.0', async () => {
    return new Response(
      JSON.stringify({
        tag_name: 'v1.1.0-build.9',
        body: '<b>تحديث جديد</b>\nإصلاح دخول الجيميل',
        published_at: '2026-12-29T00:00:00Z',
        html_url: 'https://github.com/wittybrandcode/POST/releases/tag/v1.1.0-build.9',
        assets: [
          {
            name: 'POST_1.1.0_x64-setup.exe',
            size: 73500000,
            browser_download_url:
              'https://github.com/wittybrandcode/POST/releases/download/v1.1.0-build.9/POST_1.1.0_x64-setup.exe',
          },
        ],
      }),
      { status: 200, headers: { 'Content-Type': 'application/json' } },
    );
  });

  assert.ok(release);
  assert.equal(release.version, '1.1.0-build.9');
  assert.equal(release.source, 'github_release');
  assert.equal(release.assetName, 'POST_1.1.0_x64-setup.exe');
  assert.equal(release.assetSizeBytes, 73500000);
  assert.equal(release.body, 'تحديث جديد\nإصلاح دخول الجيميل');
});

test('createAppUpdaterController checks GitHub Releases in web mode and opens prompt in any state', async () => {
  const controller = createAppUpdaterController({
    bridge: null,
    currentVersion: '1.0.0',
    buildNumber: 2,
    fetchLatestRelease: async () => ({
      version: '1.0.0-build.8',
      currentVersion: '1.0.0',
      date: '2026-12-29',
      body: 'إصلاح دخول المكتب',
      source: 'github_release',
      releaseUrl: 'https://github.com/wittybrandcode/POST/releases/tag/v1.0.0-build.8',
      downloadUrl:
        'https://github.com/wittybrandcode/POST/releases/download/v1.0.0-build.8/POST_1.0.0_x64-setup.exe',
      assetName: 'POST_1.0.0_x64-setup.exe',
      assetSizeBytes: 70_000_000,
    }),
  });
  assert.equal(controller.getState().isSupported, true);
  controller.openPrompt();
  assert.equal(controller.getState().promptOpen, true);
  const status = await controller.checkForUpdates({ silent: false });
  assert.equal(status, 'available');
  assert.equal(controller.getState().canAutoInstall, false);
  assert.equal(controller.getState().availableUpdate?.source, 'github_release');
  const installRes = await controller.installUpdate();
  assert.equal(installRes.ok, false);
});

test('silent startup check suppresses offline errors while manual check reports them', async () => {
  const bridge: TauriUpdaterBridge = {
    async checkForUpdate() {
      throw new Error('error sending request: network unreachable');
    },
    async downloadAndInstall() {},
  };
  const controller = createAppUpdaterController({ bridge });

  const silentRes = await controller.checkForUpdates({ silent: true });
  assert.equal(silentRes, 'idle');
  assert.equal(controller.getState().errorMessageAr, null);

  const manualRes = await controller.checkForUpdates({ silent: false });
  assert.equal(manualRes, 'error');
  assert.ok(controller.getState().errorMessageAr?.includes('الإنترنت'));
});

test('unconfigured signing key falls back to GitHub Releases check cleanly', async () => {
  const bridge: TauriUpdaterBridge = {
    async checkForUpdate() {
      return {
        status: 'unconfigured',
        currentVersion: '1.0.0',
        update: null,
      };
    },
    async downloadAndInstall() {},
  };
  const controller = createAppUpdaterController({
    bridge,
    currentVersion: '1.0.0',
    fetchLatestRelease: async () => ({
      version: '1.1.0',
      currentVersion: '1.0.0',
      date: '2026-12-29',
      body: 'تحديث GitHub',
      source: 'github_release',
      releaseUrl: 'https://github.com/wittybrandcode/POST/releases/tag/v1.1.0',
      downloadUrl: 'https://github.com/wittybrandcode/POST/releases/tag/v1.1.0',
    }),
  });
  const status = await controller.checkForUpdates();
  assert.equal(status, 'available');
  assert.equal(controller.getState().canAutoInstall, false);
  assert.equal(controller.getState().availableUpdate?.version, '1.1.0');
});

test('installUpdate strictly awaits onBeforeRestart flush before downloading and tracks progress', async () => {
  const events: string[] = [];
  const bridge: TauriUpdaterBridge = {
    async checkForUpdate() {
      return {
        status: 'available',
        currentVersion: '1.0.0',
        update: {
          version: '1.1.0',
          currentVersion: '1.0.0',
          date: '2026-12-28',
          body: '<p>تحسينات التحديث الآلي</p>',
        },
      };
    },
    async downloadAndInstall(onProgress?: (evt: UpdateProgressEvent) => void) {
      events.push('download_start');
      onProgress?.({ phase: 'downloading', downloadedBytes: 500, totalBytes: 1000 });
      onProgress?.({ phase: 'downloading', downloadedBytes: 1000, totalBytes: 1000 });
      onProgress?.({ phase: 'installing', downloadedBytes: 0, totalBytes: null });
      events.push('download_done');
    },
  };

  const controller = createAppUpdaterController({
    bridge,
    currentVersion: '1.0.0',
    onBeforeRestart: async () => {
      events.push('flush_start');
      await Promise.resolve();
      events.push('flush_done');
    },
  });

  const checkStatus = await controller.checkForUpdates();
  assert.equal(checkStatus, 'available');
  assert.equal(controller.getState().availableUpdate?.body, 'تحسينات التحديث الآلي');

  // Banner dismissal persists per version
  controller.dismissBanner();
  assert.equal(controller.getState().bannerDismissedVersion, '1.1.0');

  const seenProgress: Array<number | null> = [];
  controller.subscribe((s) => seenProgress.push(s.progressPercent));

  const installRes = await controller.installUpdate();
  assert.equal(installRes.ok, true);
  assert.deepEqual(events, [
    'flush_start',
    'flush_done',
    'download_start',
    'download_done',
  ]);
  assert.ok(seenProgress.includes(50));
  assert.ok(seenProgress.includes(100));
  assert.equal(controller.getState().status, 'restarting');
});

test('installUpdate surfaces signature rejection errors without crashing', async () => {
  const bridge: TauriUpdaterBridge = {
    async checkForUpdate() {
      return {
        status: 'available',
        currentVersion: '1.0.0',
        update: {
          version: '1.2.0',
          currentVersion: '1.0.0',
          date: null,
          body: null,
        },
      };
    },
    async downloadAndInstall() {
      throw new Error('Signature verification failed');
    },
  };
  const controller = createAppUpdaterController({ bridge });
  await controller.checkForUpdates();
  const res = await controller.installUpdate();
  assert.equal(res.ok, false);
  assert.ok(res.errorAr?.includes('التوقيع الرقمي'));
  assert.equal(controller.getState().status, 'error');
});

test('createRuntimeTauriUpdaterBridge invokes hardened post_check_update and post_install_update commands', async () => {
  const calls: string[] = [];
  const bridge = createRuntimeTauriUpdaterBridge(async <T>(cmd: string): Promise<T> => {
    calls.push(cmd);
    if (cmd === 'post_check_update') {
      return {
        status: 'available',
        currentVersion: '1.0.0',
        update: {
          version: '1.0.1',
          currentVersion: '1.0.0',
          date: '2026-12-28',
          body: '<b>Fix</b>',
        },
      } as T;
    }
    return undefined as T;
  });

  assert.ok(bridge);
  const check = await bridge.checkForUpdate();
  assert.equal(check.status, 'available');
  assert.equal(check.update?.body, 'Fix');
  await bridge.downloadAndInstall();
  assert.deepEqual(calls, ['post_check_update', 'post_install_update']);
});
