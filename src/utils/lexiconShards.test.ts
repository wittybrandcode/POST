import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  assembleLexiconFromShards,
  COMPILED_LEXICON_REL_PATH,
  verifyLexiconShardsSync,
} from '../../scripts/lib/lexiconCompiler.mjs';
import { loadEditorialConstitutionRules } from '../../server/constitutionLoader';

test('Wave 2 lexicon shards assemble cleanly with 100% parity to 2.3A and zero ID collisions', () => {
  const rootDir = path.resolve(process.cwd());
  const sync = verifyLexiconShardsSync(rootDir);
  assert.equal(sync.ok, true, `Shard sync failed: ${sync.errors.join('; ')}`);
  assert.ok(sync.checkedShards >= 25, `Expected >=25 shards, got ${sync.checkedShards}`);

  const assembled = assembleLexiconFromShards(rootDir);
  assert.equal(assembled.domain_glossaries.length, 23);
  assert.equal(assembled.deterministic_guards.length, 80);
  assert.equal(assembled.advisory_checks.length, 49);
  assert.equal(assembled.trilingual_equivalence_matrix.length, 158);
  assert.equal(assembled.few_shot_contrast_pairs.length, 74);
  assert.equal(assembled.extra_diplomatic_rules.length, 12);

  const compiled = JSON.parse(
    fs.readFileSync(path.join(rootDir, COMPILED_LEXICON_REL_PATH), 'utf8'),
  );
  assert.deepEqual(assembled, compiled);
});

test('Wave 2 lexicon shards stay outside ALGERIA_EDITORIAL_LINE so runtime rule count remains 58', () => {
  const rootDir = path.resolve(process.cwd());
  const loaded = loadEditorialConstitutionRules(rootDir);
  assert.equal(loaded.length, 58);
  assert.equal(
    loaded.some((r) => r.relativePath.includes('editorial-lexicon')),
    false,
  );
  assert.equal(
    loaded.some((r) => r.filename === '2.3A_Sovereign_Lexicon_Guardrails.json'),
    true,
  );
  assert.equal(
    loaded.some((r) => r.filename === '00_Dynamic_Facts.json'),
    true,
  );
  assert.equal(
    loaded.some((r) => r.filename === '2.22_Breaking_News_And_Live_Broadcast_SOP.md'),
    true,
  );
});
