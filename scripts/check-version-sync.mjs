#!/usr/bin/env node
/**
 * Verifies strict version parity across:
 *   1. package.json
 *   2. src-tauri/tauri.conf.json
 *   3. src-tauri/Cargo.toml
 *   4. src/constants/version.ts (APP_SEMVER, APP_VERSION, APP_RELEASE_LABEL)
 *   5. public/sw.js (CACHE_NAME)
 *   + optional git tag argument (e.g. `v1.0.0`)
 */
import { checkVersionParity, readRepoVersions } from './lib/versioning.mjs';

const root = process.cwd();
const tagArg = process.argv[2]?.trim() ?? '';
const versions = readRepoVersions(root);
const result = checkVersionParity(versions, tagArg);

if (!result.ok) {
  console.error('[check-version-sync] Version mismatch detected:');
  for (const err of result.mismatches) {
    console.error(`  - ${err}`);
  }
  console.error('Run: npm run version:bump -- <patch|minor|major|X.Y.Z>');
  process.exit(1);
}

console.log(
  `[check-version-sync] OK — unified v${result.version} (${versions.appReleaseLabel}, cache ${versions.swCacheName})`,
);
