#!/usr/bin/env node
/**
 * Stages the compiled Express backend (`dist-server/server.js`) as a Tauri v2
 * sidecar binary matching the active Rust target triple.
 *
 * Strategy order:
 *  1. If `bun` is installed, compile a standalone native executable with `--compile`.
 *  2. Otherwise, check if `--allow-stub` is passed (for CI dry-runs) or exit with
 *     clear instructions for Windows/Node SEA packaging.
 */
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

const root = process.cwd();
const serverEntry = path.join(root, 'dist-server', 'server.js');
const binDir = path.join(root, 'src-tauri', 'binaries');
fs.mkdirSync(binDir, { recursive: true });

if (!fs.existsSync(serverEntry)) {
  console.error('[stage-sidecar] Missing dist-server/server.js. Run `npm run build:server` first.');
  process.exit(1);
}

function detectTargetTriple() {
  if (process.env.TAURI_ENV_TARGET_TRIPLE) {
    return process.env.TAURI_ENV_TARGET_TRIPLE.trim();
  }
  const rustc = spawnSync('rustc', ['-Vv'], { encoding: 'utf8' });
  if (rustc.status === 0 && rustc.stdout) {
    const match = rustc.stdout.match(/^host:\s*(.+)$/m);
    if (match) return match[1].trim();
  }
  if (process.platform === 'win32') return 'x86_64-pc-windows-msvc';
  if (process.platform === 'darwin') {
    return process.arch === 'arm64' ? 'aarch64-apple-darwin' : 'x86_64-apple-darwin';
  }
  return process.arch === 'arm64' ? 'aarch64-unknown-linux-gnu' : 'x86_64-unknown-linux-gnu';
}

const triple = detectTargetTriple();
const ext = triple.includes('windows') ? '.exe' : '';
const outPath = path.join(binDir, `post-server-${triple}${ext}`);

const bunCheck = spawnSync('bun', ['--version'], { encoding: 'utf8' });
if (bunCheck.status === 0) {
  console.log(`[stage-sidecar] Compiling standalone sidecar via Bun for ${triple}...`);
  const compile = spawnSync(
    'bun',
    ['build', serverEntry, '--compile', '--external', 'vite', '--outfile', outPath],
    { stdio: 'inherit' },
  );
  if (compile.status !== 0) {
    console.error('[stage-sidecar] Bun compilation failed.');
    process.exit(compile.status ?? 1);
  }
  console.log(`[stage-sidecar] Ready: ${path.relative(root, outPath)}`);
  process.exit(0);
}

console.error(
  `[stage-sidecar] Bun not found to compile ${path.relative(root, outPath)}.\n` +
    'On GitHub Actions (windows-latest), install Bun via `oven-sh/setup-bun@v2` before running `tauri build`.\n' +
    'Alternative: bundle a portable Node.js runtime alongside dist-server/server.js as documented in ROADMAP.md Section 3.',
);
process.exit(1);
