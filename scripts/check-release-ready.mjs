#!/usr/bin/env node
/**
 * Validates that Tauri desktop release config, GitHub workflow, bundled resources,
 * and versions are coherent without needing a Windows runner locally.
 */
import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const errors = [];

const requiredFiles = [
  '.github/workflows/release-desktop.yml',
  'src-tauri/Cargo.toml',
  'src-tauri/build.rs',
  'src-tauri/tauri.conf.json',
  'src-tauri/capabilities/default.json',
  'src-tauri/src/main.rs',
  'src-tauri/src/lib.rs',
  'scripts/lib/versioning.mjs',
  'scripts/stage-desktop-sidecar.mjs',
  'scripts/check-version-sync.mjs',
  'scripts/bump-version.mjs',
  'CHANGELOG.md',
  'VERSIONING.md',
  'src/utils/appUpdater.ts',
  'src/hooks/useAppUpdater.tsx',
  'src/components/UpdateCheckerCard.tsx',
  'src/components/UpdatePromptDialog.tsx',
];

for (const rel of requiredFiles) {
  if (!fs.existsSync(path.join(root, rel))) {
    errors.push(`Missing required file: ${rel}`);
  }
}

const tauriConfPath = path.join(root, 'src-tauri', 'tauri.conf.json');
if (fs.existsSync(tauriConfPath)) {
  const conf = JSON.parse(fs.readFileSync(tauriConfPath, 'utf8'));
  const rawResources = conf?.bundle?.resources;
  const resources = Array.isArray(rawResources)
    ? rawResources
    : rawResources && typeof rawResources === 'object'
      ? Object.keys(rawResources)
      : [];
  if (resources.length === 0) {
    errors.push('tauri.conf.json bundle.resources must list dist, ALGERIA_EDITORIAL_LINE, editorial-lexicon, and policy-pack');
  }
  for (const res of resources) {
    if (res === '../dist') continue; // generated during build
    const resolved = path.resolve(root, 'src-tauri', res);
    if (!fs.existsSync(resolved)) {
      errors.push(`Bundled resource missing: ${res} (resolved: ${resolved})`);
    }
  }
  const externalBins = Array.isArray(conf?.bundle?.externalBin) ? conf.bundle.externalBin : [];
  if (!externalBins.includes('binaries/post-server')) {
    errors.push('tauri.conf.json bundle.externalBin must include "binaries/post-server"');
  }
}

const wfPath = path.join(root, '.github', 'workflows', 'release-desktop.yml');
if (fs.existsSync(wfPath)) {
  const wf = fs.readFileSync(wfPath, 'utf8');
  for (const needle of [
    'windows-latest',
    'oven-sh/setup-bun@v2',
    'branches:',
    'tauri-apps/tauri-action@v0',
    'TAURI_SIGNING_PRIVATE_KEY',
    'scripts/check-version-sync.mjs',
    'icon public/pwa-512x512.png',
  ]) {
    if (!wf.includes(needle)) {
      errors.push(`release-desktop.yml missing expected step/ref: ${needle}`);
    }
  }
}

if (errors.length > 0) {
  console.error('[check-release-ready] FAILED:');
  for (const err of errors) console.error(`  - ${err}`);
  process.exit(1);
}

console.log('[check-release-ready] OK — Tauri release workflow, configs, scripts & resources verified.');
