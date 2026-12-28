import fs from 'node:fs';
import path from 'node:path';

export const LEXICON_SOURCE_DIR = 'editorial-lexicon';
export const COMPILED_LEXICON_REL_PATH =
  'ALGERIA_EDITORIAL_LINE/02_Editorial_Layer/2.3A_Sovereign_Lexicon_Guardrails.json';

function readJson(filePath) {
  return JSON.parse(fs.readFileSync(filePath, 'utf8'));
}

export function hasLexiconShards(baseDir = process.cwd()) {
  return fs.existsSync(path.join(baseDir, LEXICON_SOURCE_DIR, 'meta.json'));
}

export function assembleLexiconFromShards(baseDir = process.cwd()) {
  const sourceDir = path.join(baseDir, LEXICON_SOURCE_DIR);
  const domainsDir = path.join(sourceDir, 'domains');

  const rawMeta = readJson(path.join(sourceDir, 'meta.json'));
  const { domain_order: domainOrder = [], ...meta } = rawMeta;

  const domainFiles = fs
    .readdirSync(domainsDir)
    .filter((name) => name.endsWith('.json'))
    .sort((a, b) => a.localeCompare(b));

  const domainMap = new Map();
  for (const filename of domainFiles) {
    const dom = readJson(path.join(domainsDir, filename));
    if (!dom || typeof dom !== 'object' || typeof dom.domain_id !== 'string' || !dom.domain_id.trim()) {
      throw new Error(`Invalid domain shard (missing domain_id): ${filename}`);
    }
    if (domainMap.has(dom.domain_id)) {
      throw new Error(`Duplicate domain_id "${dom.domain_id}" found in ${filename}`);
    }
    domainMap.set(dom.domain_id, dom);
  }

  // Respect meta.domain_order first, then append any new domains deterministically by ID
  const orderedDomains = [];
  for (const id of domainOrder) {
    if (domainMap.has(id)) {
      orderedDomains.push(domainMap.get(id));
      domainMap.delete(id);
    }
  }
  const remainingIds = [...domainMap.keys()].sort((a, b) => a.localeCompare(b));
  for (const id of remainingIds) {
    orderedDomains.push(domainMap.get(id));
  }

  const extraDiplomaticRules = readJson(path.join(sourceDir, 'diplomatic.json'));
  const deterministicGuards = readJson(path.join(sourceDir, 'guards.json'));
  const advisoryChecks = readJson(path.join(sourceDir, 'advisories.json'));
  const fewShotContrastPairs = readJson(path.join(sourceDir, 'contrast_pairs.json'));
  const trilingualMatrix = readJson(path.join(sourceDir, 'trilingual.json'));

  return {
    meta,
    domain_glossaries: orderedDomains,
    deterministic_guards: deterministicGuards,
    advisory_checks: advisoryChecks,
    extra_diplomatic_rules: extraDiplomaticRules,
    few_shot_contrast_pairs: fewShotContrastPairs,
    trilingual_equivalence_matrix: trilingualMatrix,
  };
}

export function compileLexiconJson(baseDir = process.cwd()) {
  const assembled = assembleLexiconFromShards(baseDir);
  const outPath = path.join(baseDir, COMPILED_LEXICON_REL_PATH);
  fs.writeFileSync(outPath, `${JSON.stringify(assembled, null, 2)}\n`, 'utf8');
  return { assembled, outPath };
}

export function verifyLexiconShardsSync(baseDir = process.cwd()) {
  const errors = [];
  if (!hasLexiconShards(baseDir)) {
    return { ok: true, errors, checkedShards: 0 };
  }

  let assembled;
  try {
    assembled = assembleLexiconFromShards(baseDir);
  } catch (err) {
    errors.push(`Failed to assemble editorial-lexicon shards: ${err instanceof Error ? err.message : String(err)}`);
    return { ok: false, errors, checkedShards: 0 };
  }

  // Unique ID checks inside shards
  const guardIds = new Set();
  for (const g of assembled.deterministic_guards) {
    if (!g?.id) errors.push('Guard entry missing id in editorial-lexicon/guards.json');
    else if (guardIds.has(g.id)) errors.push(`Duplicate guard id "${g.id}" in editorial-lexicon/guards.json`);
    else guardIds.add(g.id);
  }

  const advIds = new Set();
  for (const a of assembled.advisory_checks) {
    if (!a?.id) errors.push('Advisory entry missing id in editorial-lexicon/advisories.json');
    else if (advIds.has(a.id)) errors.push(`Duplicate advisory id "${a.id}" in editorial-lexicon/advisories.json`);
    else advIds.add(a.id);
  }

  const triIds = new Set();
  for (const t of assembled.trilingual_equivalence_matrix) {
    if (!t?.id) errors.push('Trilingual entry missing id in editorial-lexicon/trilingual.json');
    else if (triIds.has(t.id)) errors.push(`Duplicate trilingual id "${t.id}" in editorial-lexicon/trilingual.json`);
    else triIds.add(t.id);
  }

  const compiledPath = path.join(baseDir, COMPILED_LEXICON_REL_PATH);
  if (!fs.existsSync(compiledPath)) {
    errors.push(`Missing compiled lexicon output: ${COMPILED_LEXICON_REL_PATH}`);
  } else {
    const compiled = readJson(compiledPath);
    if (JSON.stringify(assembled) !== JSON.stringify(compiled)) {
      errors.push(
        `Shard drift detected: editorial-lexicon/ does not match ${COMPILED_LEXICON_REL_PATH}. Run "npm run compile:policy".`,
      );
    }
  }

  const domainsCount = assembled.domain_glossaries.length;
  return {
    ok: errors.length === 0,
    errors,
    checkedShards: domainsCount + 6,
  };
}
