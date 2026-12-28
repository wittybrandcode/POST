#!/usr/bin/env node
/**
 * Synchronously updates the version across package.json, src-tauri/tauri.conf.json,
 * and src-tauri/Cargo.toml so desktop releases never ship mismatched versions.
 *
 * Usage:
 *   npm run version:bump -- 1.1.0
 */
import fs from 'node:fs';
import path from 'node:path';

const rawArg = process.argv[2]?.trim();
if (!rawArg) {
  console.error('Usage: npm run version:bump -- <X.Y.Z[-prerelease]>');
  process.exit(1);
}

const nextVersion = rawArg.replace(/^v/, '');
const semverPattern = /^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/;
if (!semverPattern.test(nextVersion)) {
  console.error(`[bump-version] Invalid semver version: "${rawArg}"`);
  process.exit(1);
}

const root = process.cwd();

const pkgPath = path.join(root, 'package.json');
const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));
pkg.version = nextVersion;
fs.writeFileSync(pkgPath, `${JSON.stringify(pkg, null, 2)}\n`);

const tauriPath = path.join(root, 'src-tauri', 'tauri.conf.json');
const tauriConf = JSON.parse(fs.readFileSync(tauriPath, 'utf8'));
tauriConf.version = nextVersion;
fs.writeFileSync(tauriPath, `${JSON.stringify(tauriConf, null, 2)}\n`);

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

console.log(`[bump-version] Updated version to ${nextVersion} across package.json, tauri.conf.json, and Cargo.toml.`);
console.log(`Next: git commit -am "chore(release): v${nextVersion}" && git tag v${nextVersion} && git push --tags`);
