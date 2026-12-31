import assert from 'node:assert/strict';
import test from 'node:test';
import {
  checkVersionParity,
  computeNextVersion,
  deriveReleaseLabel,
  deriveShortVersion,
  deriveSwCacheName,
  parseSemver,
  readRepoVersions,
} from '../../scripts/lib/versioning.mjs';
import { formatReleaseCopyText } from '../constants/version';

test('parseSemver and computeNextVersion handle patch, minor, major, and explicit SemVer values', () => {
  assert.deepEqual(parseSemver('v1.0.0'), {
    major: 1,
    minor: 0,
    patch: 0,
    prerelease: '',
    value: '1.0.0',
  });
  assert.equal(parseSemver('invalid'), null);
  assert.equal(computeNextVersion('1.0.0', 'patch'), '1.0.1');
  assert.equal(computeNextVersion('1.0.1', 'minor'), '1.1.0');
  assert.equal(computeNextVersion('1.4.2', 'major'), '2.0.0');
  assert.equal(computeNextVersion('1.0.0', 'v1.2.0-beta.1'), '1.2.0-beta.1');
  assert.throws(() => computeNextVersion('1.0.0', 'bad-value'));
});

test('derive helpers and formatReleaseCopyText produce consistent release labels and metadata', () => {
  assert.equal(deriveShortVersion('1.0.0'), '1.0');
  assert.equal(deriveReleaseLabel('1.0.0'), 'POST V1.0');
  assert.equal(deriveReleaseLabel('1.0.1'), 'POST V1.0.1');
  assert.equal(deriveReleaseLabel('1.1.0-beta.2'), 'POST V1.1.0-beta.2');
  assert.equal(deriveSwCacheName('1.0.0'), 'post-editorial-shell-v1.0.0');
  assert.equal(
    formatReleaseCopyText('1.0.1', 'https://github.com/wittybrandcode/POST'),
    'POST v1.0.1 — https://github.com/wittybrandcode/POST',
  );
  assert.equal(
    formatReleaseCopyText('1.0.1', 'https://github.com/wittybrandcode/POST', 12),
    'POST v1.0.1 (build #12) — https://github.com/wittybrandcode/POST',
  );
});

test('checkVersionParity flags drift across any canonical file and passes on unified live repo version', () => {
  const live = readRepoVersions(process.cwd());
  const okResult = checkVersionParity(live, `v${live.pkgVersion}`);
  assert.equal(okResult.ok, true, `Expected live repo parity, got: ${okResult.mismatches.join('; ')}`);
  assert.equal(okResult.version, live.pkgVersion);

  const drifted = checkVersionParity({ ...live, swCacheName: 'post-editorial-shell-v0.9.0' });
  assert.equal(drifted.ok, false);
  assert.ok(drifted.mismatches.some((m) => m.includes('public/sw.js')));

  const badTag = checkVersionParity(live, 'v9.9.9');
  assert.equal(badTag.ok, false);
  assert.ok(badTag.mismatches.some((m) => m.includes('git tag')));
});
