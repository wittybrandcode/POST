#!/usr/bin/env node
/**
 * Atomically updates the version across all 5 canonical POST files:
 *   - package.json
 *   - src-tauri/tauri.conf.json
 *   - src-tauri/Cargo.toml
 *   - src/constants/version.ts (APP_SEMVER, APP_VERSION, APP_RELEASE_LABEL)
 *   - public/sw.js (CACHE_NAME)
 *
 * Usage:
 *   npm run version:bump -- patch
 *   npm run version:bump -- minor
 *   npm run version:bump -- major
 *   npm run version:bump -- 1.2.0-beta.1
 */
import fs from 'node:fs';
import path from 'node:path';
import {
  checkVersionParity,
  computeNextVersion,
  deriveReleaseLabel,
  deriveShortVersion,
  deriveSwCacheName,
  readRepoVersions,
} from './lib/versioning.mjs';

const rawArg = process.argv[2]?.trim();
if (!rawArg) {
  console.error('Usage: npm run version:bump -- <patch|minor|major|X.Y.Z[-prerelease]>');
  process.exit(1);
}

const root = process.cwd();
const pkgPath = path.join(root, 'package.json');
const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));

let nextVersion;
try {
  nextVersion = computeNextVersion(pkg.version, rawArg);
} catch (err) {
  console.error(`[bump-version] ${err instanceof Error ? err.message : String(err)}`);
  process.exit(1);
}

const nextShort = deriveShortVersion(nextVersion);
const nextLabel = deriveReleaseLabel(nextVersion);
const nextSwCache = deriveSwCacheName(nextVersion);

// 1. package.json
pkg.version = nextVersion;
fs.writeFileSync(pkgPath, `${JSON.stringify(pkg, null, 2)}\n`);

// 2. src-tauri/tauri.conf.json
const tauriPath = path.join(root, 'src-tauri', 'tauri.conf.json');
const tauriConf = JSON.parse(fs.readFileSync(tauriPath, 'utf8'));
tauriConf.version = nextVersion;
fs.writeFileSync(tauriPath, `${JSON.stringify(tauriConf, null, 2)}\n`);

// 3. src-tauri/Cargo.toml
const cargoPath = path.join(root, 'src-tauri', 'Cargo.toml');
const cargoRaw = fs.readFileSync(cargoPath, 'utf8');
const cargoUpdated = cargoRaw.replace(
  /(\[package\][\s\S]*?^version\s*=\s*")[^"]+(")/m,
  `$1${nextVersion}$2`,
);
if (cargoUpdated === cargoRaw && !cargoRaw.includes(`version = "${nextVersion}"`)) {
  console.error('[bump-version] Could not locate [package].version in src-tauri/Cargo.toml');
  process.exit(1);
}
fs.writeFileSync(cargoPath, cargoUpdated);

// 4. src/constants/version.ts
const versionTsPath = path.join(root, 'src', 'constants', 'version.ts');
const versionTsRaw = fs.readFileSync(versionTsPath, 'utf8');
const versionTsUpdated = versionTsRaw
  .replace(/export const APP_VERSION = '[^']+'/, `export const APP_VERSION = '${nextShort}'`)
  .replace(/export const APP_SEMVER = '[^']+'/, `export const APP_SEMVER = '${nextVersion}'`)
  .replace(/export const APP_RELEASE_LABEL = '[^']+'/, `export const APP_RELEASE_LABEL = '${nextLabel}'`)
  .replace(/package\.json \("[^"]+"\)/, `package.json ("${nextVersion}")`);
fs.writeFileSync(versionTsPath, versionTsUpdated);

// 5. public/sw.js
const swPath = path.join(root, 'public', 'sw.js');
const swRaw = fs.readFileSync(swPath, 'utf8');
const swUpdated = swRaw.replace(
  /const CACHE_NAME = '[^']+';/,
  `const CACHE_NAME = '${nextSwCache}';`,
);
fs.writeFileSync(swPath, swUpdated);

// Verify all 5 files match strictly
const parity = checkVersionParity(readRepoVersions(root));
if (!parity.ok) {
  console.error('[bump-version] Post-write parity verification failed:', parity.mismatches);
  process.exit(1);
}

console.log(`[bump-version] OK — updated all 5 canonical files to v${nextVersion} (${nextLabel}, cache ${nextSwCache}).`);
console.log('Next steps:');
console.log(`  1. Document changes under "## [${nextVersion}]" in CHANGELOG.md`);
console.log('  2. Run: npm run check:release-ready && npm run check:prod && npm test');
console.log(`  3. Commit & tag: git commit -am "chore(release): v${nextVersion}" && git tag -a v${nextVersion} -m "${nextLabel}" && git push --follow-tags`);
