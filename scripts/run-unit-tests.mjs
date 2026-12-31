#!/usr/bin/env node
/**
 * Recursively discovers every `*.test.ts` file under `src/` and `server/`
 * (sorted alphabetically) and runs them through `tsx --test` so newly created
 * nested test directories are never silently skipped by CI.
 */
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

const root = process.cwd();
const scanRoots = ['src', 'server'];
const testFiles = [];

function walk(dir) {
  if (!fs.existsSync(dir)) return;
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  for (const entry of entries) {
    if (entry.name === 'node_modules' || entry.name === 'dist' || entry.name === 'dist-server') {
      continue;
    }
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      walk(full);
    } else if (entry.isFile() && entry.name.endsWith('.test.ts')) {
      testFiles.push(path.relative(root, full).replace(/\\/g, '/'));
    }
  }
}

for (const base of scanRoots) {
  walk(path.join(root, base));
}

testFiles.sort((a, b) => a.localeCompare(b));

if (testFiles.length === 0) {
  console.error('[run-unit-tests] No *.test.ts files found under src/ or server/.');
  process.exit(1);
}

console.log(`[run-unit-tests] Running ${testFiles.length} test suites...`);
const result = spawnSync('npx', ['--no-install', 'tsx', '--test', ...testFiles], {
  stdio: 'inherit',
  shell: process.platform === 'win32',
});

process.exit(result.status ?? 1);
