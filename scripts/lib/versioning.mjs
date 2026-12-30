import fs from 'node:fs';
import path from 'node:path';

export const SEMVER_PATTERN = /^(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?$/;

/**
 * Parses a strict SemVer string (`1.0.0`, `v1.1.0-beta.1`) or returns null.
 */
export function parseSemver(raw) {
  if (typeof raw !== 'string') return null;
  const clean = raw.trim().replace(/^v/i, '');
  const match = clean.match(SEMVER_PATTERN);
  if (!match) return null;
  return {
    major: Number.parseInt(match[1], 10),
    minor: Number.parseInt(match[2], 10),
    patch: Number.parseInt(match[3], 10),
    prerelease: match[4] ?? '',
    value: clean,
  };
}

/**
 * Computes the next SemVer value from `patch`, `minor`, `major`, or an explicit version string.
 */
export function computeNextVersion(currentVersion, target) {
  const current = parseSemver(currentVersion);
  if (!current) {
    throw new Error(`Invalid current version: "${currentVersion}"`);
  }
  const arg = String(target ?? '').trim();
  if (arg === 'patch') {
    return `${current.major}.${current.minor}.${current.patch + 1}`;
  }
  if (arg === 'minor') {
    return `${current.major}.${current.minor + 1}.0`;
  }
  if (arg === 'major') {
    return `${current.major + 1}.0.0`;
  }
  const explicit = parseSemver(arg);
  if (!explicit) {
    throw new Error(
      `Invalid version target "${arg}". Use patch, minor, major, or X.Y.Z[-prerelease].`,
    );
  }
  return explicit.value;
}

/** Derives concise Major.Minor label (`1.0.0` -> `1.0`). */
export function deriveShortVersion(semver) {
  const parsed = parseSemver(semver);
  if (!parsed) throw new Error(`Invalid semver: "${semver}"`);
  return `${parsed.major}.${parsed.minor}`;
}

/** Derives human-facing release label (`1.0.0` -> `POST V1.0`, `1.2.1` -> `POST V1.2.1`). */
export function deriveReleaseLabel(semver) {
  const parsed = parseSemver(semver);
  if (!parsed) throw new Error(`Invalid semver: "${semver}"`);
  if (parsed.patch === 0 && !parsed.prerelease) {
    return `POST V${parsed.major}.${parsed.minor}`;
  }
  return `POST V${parsed.value}`;
}

/** Derives Service Worker cache name tied strictly to SemVer (`post-editorial-shell-v1.0.0`). */
export function deriveSwCacheName(semver) {
  const parsed = parseSemver(semver);
  if (!parsed) throw new Error(`Invalid semver: "${semver}"`);
  return `post-editorial-shell-v${parsed.value}`;
}

/** Reads every canonical version field across web, desktop, Rust, runtime constants, and SW. */
export function readRepoVersions(root = process.cwd()) {
  const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
  const tauriConf = JSON.parse(
    fs.readFileSync(path.join(root, 'src-tauri', 'tauri.conf.json'), 'utf8'),
  );
  const cargoToml = fs.readFileSync(path.join(root, 'src-tauri', 'Cargo.toml'), 'utf8');
  const cargoMatch = cargoToml.match(/\[package\][\s\S]*?^version\s*=\s*"([^"]+)"/m);

  const versionTs = fs.readFileSync(
    path.join(root, 'src', 'constants', 'version.ts'),
    'utf8',
  );
  const appSemverMatch = versionTs.match(/export const APP_SEMVER = '([^']+)'/);
  const appVersionMatch = versionTs.match(/export const APP_VERSION = '([^']+)'/);
  const appLabelMatch = versionTs.match(/export const APP_RELEASE_LABEL = '([^']+)'/);

  const swRaw = fs.readFileSync(path.join(root, 'public', 'sw.js'), 'utf8');
  const swCacheMatch = swRaw.match(/const CACHE_NAME = '([^']+)'/);

  return {
    pkgVersion: pkg.version ?? 'MISSING',
    tauriVersion: tauriConf.version ?? 'MISSING',
    cargoVersion: cargoMatch?.[1] ?? 'MISSING',
    appSemver: appSemverMatch?.[1] ?? 'MISSING',
    appVersion: appVersionMatch?.[1] ?? 'MISSING',
    appReleaseLabel: appLabelMatch?.[1] ?? 'MISSING',
    swCacheName: swCacheMatch?.[1] ?? 'MISSING',
  };
}

/**
 * Checks strict version parity across all 5 canonical files (and optional git tag).
 */
export function checkVersionParity(versions, tagArg = '') {
  const base = versions.pkgVersion;
  const parsed = parseSemver(base);
  const mismatches = [];

  if (!parsed) {
    mismatches.push(`package.json has invalid semver: "${base}"`);
    return { ok: false, version: base, mismatches };
  }

  const expectedShort = deriveShortVersion(parsed.value);
  const expectedLabel = deriveReleaseLabel(parsed.value);
  const expectedSwCache = deriveSwCacheName(parsed.value);

  const checks = [
    ['src-tauri/tauri.conf.json', versions.tauriVersion, parsed.value],
    ['src-tauri/Cargo.toml', versions.cargoVersion, parsed.value],
    ['src/constants/version.ts (APP_SEMVER)', versions.appSemver, parsed.value],
    ['src/constants/version.ts (APP_VERSION)', versions.appVersion, expectedShort],
    ['src/constants/version.ts (APP_RELEASE_LABEL)', versions.appReleaseLabel, expectedLabel],
    ['public/sw.js (CACHE_NAME)', versions.swCacheName, expectedSwCache],
  ];

  const cleanTag = String(tagArg ?? '').trim();
  if (cleanTag) {
    checks.push(['git tag', cleanTag.replace(/^v/i, ''), parsed.value]);
  }

  for (const [label, actual, expected] of checks) {
    if (actual !== expected) {
      mismatches.push(`${label}: expected "${expected}", got "${actual}"`);
    }
  }

  return {
    ok: mismatches.length === 0,
    version: parsed.value,
    mismatches,
  };
}
