#!/usr/bin/env node
/**
 * Extracts release notes for the given version/tag from CHANGELOG.md.
 * Usage:
 *   node scripts/extract-changelog-notes.mjs v1.1.0-beta.1
 *   node scripts/extract-changelog-notes.mjs v1.1.0 --out release-notes.md
 */
import fs from 'node:fs';
import path from 'node:path';
import { readChangelogSectionFromRepo } from './lib/changelog.mjs';

const args = process.argv.slice(2);
const rawVersion = args[0]?.trim() || '';
const outIndex = args.indexOf('--out');
const outFile = outIndex >= 0 ? args[outIndex + 1]?.trim() : '';

let targetVersion = rawVersion;
if (!targetVersion) {
  const pkg = JSON.parse(fs.readFileSync(path.join(process.cwd(), 'package.json'), 'utf8'));
  targetVersion = pkg.version;
}

const result = readChangelogSectionFromRepo(targetVersion);

if (outFile) {
  const resolved = path.resolve(process.cwd(), outFile);
  fs.mkdirSync(path.dirname(resolved), { recursive: true });
  fs.writeFileSync(resolved, `${result.body}\n`, 'utf8');
  console.log(
    `[extract-changelog-notes] ${result.found ? 'MATCHED' : 'FALLBACK'} v${result.version} -> ${outFile}`,
  );
} else {
  process.stdout.write(`${result.body}\n`);
}
