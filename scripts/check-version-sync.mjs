#!/usr/bin/env node
/**
 * Verifies version parity across package.json, src-tauri/tauri.conf.json,
 * src-tauri/Cargo.toml, and an optional git tag (e.g. `v1.0.0`).
 */
import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
const tauriConf = JSON.parse(
  fs.readFileSync(path.join(root, 'src-tauri', 'tauri.conf.json'), 'utf8'),
);
const cargoToml = fs.readFileSync(path.join(root, 'src-tauri', 'Cargo.toml'), 'utf8');
const cargoMatch = cargoToml.match(/\[package\][\s\S]*?^version\s*=\s*"([^"]+)"/m);

const versions = {
  'package.json': pkg.version,
  'src-tauri/tauri.conf.json': tauriConf.version,
  'src-tauri/Cargo.toml': cargoMatch?.[1] ?? 'MISSING',
};

const tagArg = process.argv[2]?.trim();
if (tagArg) {
  versions['git tag'] = tagArg.replace(/^v/, '');
}

const unique = new Set(Object.values(versions));
if (unique.size !== 1 || unique.has('MISSING')) {
  console.error('[check-version-sync] Version mismatch detected:', versions);
  process.exit(1);
}

console.log(`[check-version-sync] OK — unified version ${pkg.version}`);
