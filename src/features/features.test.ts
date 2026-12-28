import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';

const FEATURES_DIR = path.resolve(process.cwd(), 'src/features');
const EXPECTED_SLICES = [
  'constitution',
  'editor',
  'export',
  'audio',
  'sync',
  'workspace',
] as const;

test('all six feature slices exist with index.ts public API barrels', () => {
  for (const slice of EXPECTED_SLICES) {
    const barrelPath = path.join(FEATURES_DIR, slice, 'index.ts');
    assert.equal(
      fs.existsSync(barrelPath),
      true,
      `Missing feature barrel: src/features/${slice}/index.ts`,
    );
    const content = fs.readFileSync(barrelPath, 'utf8');
    assert.ok(
      content.includes('export '),
      `Feature barrel ${slice} must export its public API`,
    );
    assert.equal(
      /:\s*any\b|\bas\s+any\b/.test(content),
      false,
      `Feature barrel ${slice} must not contain any`,
    );
  }
});

test('src/features/README.md documents every feature slice and dependency rule', () => {
  const readmePath = path.join(FEATURES_DIR, 'README.md');
  assert.equal(fs.existsSync(readmePath), true);
  const content = fs.readFileSync(readmePath, 'utf8');
  for (const slice of EXPECTED_SLICES) {
    assert.ok(
      content.includes(`src/features/${slice}/`),
      `README missing slice documentation for ${slice}`,
    );
  }
});

test('App.tsx imports application modules through feature slice boundaries', () => {
  const appPath = path.resolve(process.cwd(), 'src/App.tsx');
  const content = fs.readFileSync(appPath, 'utf8');
  assert.equal(
    /from\s+['"]\.\/(components|context|hooks|utils)\//.test(content),
    false,
    'App.tsx should import exclusively from ./features/* instead of deep internal folders',
  );
  assert.ok(content.includes("from './features/workspace'"));
  assert.ok(content.includes("from './features/constitution'"));
  assert.ok(content.includes("from './features/editor'"));
  assert.ok(content.includes("from './features/audio'"));
});

test('feature barrels keep zero broken relative export targets', () => {
  const exportTargetRe = /from\s+['"](\.\.?\/[^'"]+)['"]/g;
  for (const slice of EXPECTED_SLICES) {
    const barrelDir = path.join(FEATURES_DIR, slice);
    const content = fs.readFileSync(path.join(barrelDir, 'index.ts'), 'utf8');
    let match: RegExpExecArray | null;
    while ((match = exportTargetRe.exec(content)) !== null) {
      const target = path.resolve(barrelDir, match[1]);
      const exists =
        fs.existsSync(target) ||
        fs.existsSync(`${target}.ts`) ||
        fs.existsSync(`${target}.tsx`) ||
        fs.existsSync(path.join(target, 'index.ts'));
      assert.equal(
        exists,
        true,
        `Broken re-export target "${match[1]}" in src/features/${slice}/index.ts`,
      );
    }
  }
});
