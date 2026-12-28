import fs from 'node:fs';
import path from 'node:path';
import { verifyLexiconShardsSync } from './lib/lexiconCompiler.mjs';

const ROOT_DIR = process.cwd();

function walkFiles(dir, acc = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walkFiles(full, acc);
    else if (entry.isFile()) acc.push(full);
  }
  return acc;
}

function parseVersion(content, filename) {
  if (filename.endsWith('.json')) {
    const parsed = JSON.parse(content);
    return String(parsed?.meta?.version || '').trim();
  }
  if (filename.endsWith('.csv')) {
    return null; // CSV carries token table synced with JSON
  }
  const m = content.match(/\*\*الإصدار:\*\*\s*([0-9]+\.[0-9]+)/);
  return m ? m[1] : null;
}

function parseReviewMetadata(content, filename) {
  if (filename.endsWith('.json')) {
    const parsed = JSON.parse(content);
    const lastReviewed = parsed?.meta?.last_reviewed
      ? String(parsed.meta.last_reviewed).trim()
      : null;
    const reviewCycle = parsed?.meta?.review_cycle
      ? String(parsed.meta.review_cycle).trim()
      : null;
    return { lastReviewed, reviewCycle };
  }
  if (filename.endsWith('.csv')) {
    return { lastReviewed: null, reviewCycle: null };
  }
  const lrMatch = content.match(/\*\*تاريخ آخر مراجعة:\*\*\s*([0-9]{4}-[0-9]{2}-[0-9]{2}|[^\s\n]+)/);
  const rcMatch = content.match(/\*\*دورية المراجعة:\*\*\s*([^\n*]+)/);
  return {
    lastReviewed: lrMatch ? lrMatch[1].trim() : null,
    reviewCycle: rcMatch ? rcMatch[1].trim() : null,
  };
}

function getReviewCycleMaxDays(reviewCycle) {
  if (!reviewCycle) return null;
  if (/شهري/.test(reviewCycle)) return 45;
  if (/ربع/.test(reviewCycle)) return 105;
  if (/6\s*أشهر|نصف\s*سنوي/.test(reviewCycle)) return 200;
  if (/مع كل تحديث/.test(reviewCycle)) return 180;
  return null;
}

export function validateConstitution(baseDir = ROOT_DIR, options = {}) {
  const constitutionDir = path.join(baseDir, 'ALGERIA_EDITORIAL_LINE');
  const errors = [];
  const warnings = [];

  if (!fs.existsSync(constitutionDir)) {
    return { ok: false, errors: ['Missing ALGERIA_EDITORIAL_LINE directory'], warnings, checkedCount: 0 };
  }

  const now = options.now instanceof Date ? options.now : new Date();
  const allFiles = walkFiles(constitutionDir);
  const relPaths = new Set(allFiles.map((f) => path.relative(constitutionDir, f).replace(/\\/g, '/')));
  const basenames = new Map();
  for (const rel of relPaths) {
    basenames.set(path.basename(rel), rel);
  }

  const masterIndexPath = path.join(constitutionDir, '00_Governance_Master_Index.md');
  const masterContent = fs.readFileSync(masterIndexPath, 'utf8');

  // Parse Section 7 table rows: | `filename` | `version` |
  const syncMap = new Map();
  const syncSectionMatch = masterContent.split('## 7. ملحق مزامنة الإصدارات')[1] || '';
  for (const line of syncSectionMatch.split(/\r?\n/)) {
    const m = line.match(/^\|\s*`([^`]+)`\s*\|\s*`([^`]+)`\s*\|/);
    if (m) {
      syncMap.set(m[1].trim(), m[2].trim());
    }
  }

  // Check every versioned document matches Section 7
  for (const full of allFiles) {
    const rel = path.relative(constitutionDir, full).replace(/\\/g, '/');
    const base = path.basename(rel);
    const content = fs.readFileSync(full, 'utf8');

    // 1. Version parity check
    const fileVersion = parseVersion(content, base);
    if (fileVersion) {
      const expected = syncMap.get(rel) || syncMap.get(base);
      if (!expected) {
        errors.push(`Missing in Master Index Section 7: ${rel} (version ${fileVersion})`);
      } else if (expected !== fileVersion) {
        errors.push(`Version mismatch for ${rel}: file=${fileVersion}, MasterIndex=${expected}`);
      }
    }

    // 1b. Review Expiry validation when review metadata is present
    const { lastReviewed, reviewCycle } = parseReviewMetadata(content, base);
    if (lastReviewed) {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(lastReviewed)) {
        errors.push(`Invalid last_reviewed date "${lastReviewed}" in ${rel} (expected YYYY-MM-DD)`);
      } else {
        const parsedDate = new Date(`${lastReviewed}T00:00:00Z`);
        if (Number.isNaN(parsedDate.getTime())) {
          errors.push(`Unparseable last_reviewed date "${lastReviewed}" in ${rel}`);
        } else {
          const maxDays = getReviewCycleMaxDays(reviewCycle);
          if (!maxDays) {
            errors.push(`Missing or unrecognized review_cycle for ${rel} ("${reviewCycle || ''}")`);
          } else {
            const ageDays = Math.floor((now.getTime() - parsedDate.getTime()) / 86_400_000);
            if (ageDays > maxDays) {
              warnings.push(`Review overdue (${ageDays}d > ${maxDays}d for cycle "${reviewCycle}"): ${rel}`);
            }
          }
        }
      }
    }

    // 2. Broken QA-006 check
    if (/\bQA-006\b/.test(content)) {
      errors.push(`Orphan reference QA-006 found in ${rel}`);
    }

    // 2b. Deprecated Red Teaming phrasing check
    if (content.includes('محامي الشيطان')) {
      errors.push(`Deprecated term "محامي الشيطان" found in ${rel} (use "الفحص المضاد")`);
    }

    // 3. Cross-reference file path integrity check
    const fileDir = path.posix.dirname(rel);
    const refMatches = content.matchAll(/`((?:0[0-7]_[^/`\s]+\/)?[^`\s]+\.(?:md|json|csv|txt))`/g);
    for (const match of refMatches) {
      const ref = match[1];
      if (
        ref.startsWith('http') ||
        ref.includes('YYYYMMDD') ||
        ref.startsWith('04_QA/') ||
        ref === 'version_log.md' ||
        ref === 'visual_qa_scorecard.md' ||
        ref === 'handoff_checklist.md' ||
        ref === 'evidence_refs.md' ||
        ref === 'script_approved.md'
      ) {
        continue;
      }
      if (relPaths.has(ref)) continue;
      if (basenames.has(ref)) continue;
      const resolvedRelative = path.posix.normalize(path.posix.join(fileDir, ref));
      if (relPaths.has(resolvedRelative)) continue;
      errors.push(`Broken file reference "${ref}" inside ${rel}`);
    }

    // 4. Duplicate level-2 heading check (catches copy-paste blocks like old 6.1 and duplicate "## 6.")
    const h2List = [];
    for (const ln of content.split(/\r?\n/)) {
      const h2 = ln.match(/^##\s+(.+)$/);
      if (h2) {
        const headingText = h2[1].trim();
        if (h2List.includes(headingText)) {
          errors.push(`Duplicate H2 heading "${headingText}" in ${rel}`);
        }
        h2List.push(headingText);
      }
      const numH2 = ln.match(/^##\s+(\d+)\.\s/);
      if (numH2) {
        const key = `NUM_${numH2[1]}`;
        if (h2List.includes(key)) {
          errors.push(`Duplicate numbered section "## ${numH2[1]}." in ${rel}`);
        }
        h2List.push(key);
      }
    }
  }

  // 5. Design Tokens JSON <-> CSV parity & v2.0 visual tokens check
  const jsonTokensPath = path.join(constitutionDir, '07_Brand_Visual_Identity/7.3_Design_Tokens.json');
  const csvTokensPath = path.join(constitutionDir, '07_Brand_Visual_Identity/7.3_Design_Tokens.csv');
  if (!fs.existsSync(csvTokensPath)) {
    errors.push('Missing 07_Brand_Visual_Identity/7.3_Design_Tokens.csv');
  } else {
    const jsonRaw = JSON.parse(fs.readFileSync(jsonTokensPath, 'utf8'));
    const csvRaw = fs.readFileSync(csvTokensPath, 'utf8');
    if (jsonRaw?.tokens?.color?.accent?.crimson?.value !== '#F40009') {
      errors.push('7.3_Design_Tokens.json must define color.accent.crimson = #F40009');
    }
    if (jsonRaw?.tokens?.stroke?.button?.value !== '0px') {
      errors.push('7.3_Design_Tokens.json must define stroke.button = 0px');
    }
    const flattenTokens = [];
    function walkTokens(obj, prefix = []) {
      for (const [k, v] of Object.entries(obj)) {
        if (v && typeof v === 'object' && 'value' in v) {
          flattenTokens.push({ key: [...prefix, k].join('.'), value: String(v.value) });
        } else if (v && typeof v === 'object') {
          walkTokens(v, [...prefix, k]);
        }
      }
    }
    walkTokens(jsonRaw.tokens || {});
    for (const tok of flattenTokens) {
      if (!csvRaw.includes(tok.key) || !csvRaw.includes(tok.value)) {
        errors.push(`Token parity failure in CSV for ${tok.key}=${tok.value}`);
      }
    }
  }

  // 6. Sovereign Lexicon 2.3A v7.0 completeness check
  const lexiconPath = path.join(constitutionDir, '02_Editorial_Layer/2.3A_Sovereign_Lexicon_Guardrails.json');
  if (!fs.existsSync(lexiconPath)) {
    errors.push('Missing 02_Editorial_Layer/2.3A_Sovereign_Lexicon_Guardrails.json');
  } else {
    const lex = JSON.parse(fs.readFileSync(lexiconPath, 'utf8'));
    if (!Array.isArray(lex.domain_glossaries) || lex.domain_glossaries.length < 22) {
      errors.push(`2.3A domain_glossaries must include at least 22 domains (found ${lex.domain_glossaries?.length ?? 0})`);
    }
    if (!Array.isArray(lex.deterministic_guards) || lex.deterministic_guards.length < 68) {
      errors.push(`2.3A deterministic_guards must include at least 68 guards (found ${lex.deterministic_guards?.length ?? 0})`);
    }
    if (!Array.isArray(lex.advisory_checks) || lex.advisory_checks.length < 45) {
      errors.push(`2.3A advisory_checks must include at least 45 checks (found ${lex.advisory_checks?.length ?? 0})`);
    }
    if (!Array.isArray(lex.trilingual_equivalence_matrix) || lex.trilingual_equivalence_matrix.length < 130) {
      errors.push(`2.3A trilingual_equivalence_matrix must include at least 130 entries (found ${lex.trilingual_equivalence_matrix?.length ?? 0})`);
    } else {
      for (const entry of lex.trilingual_equivalence_matrix) {
        if (!entry?.id || !entry?.ar?.trim() || !entry?.fr?.trim() || !entry?.en?.trim()) {
          errors.push(`Incomplete trilingual entry in 2.3A: ${entry?.id || 'UNKNOWN'}`);
        }
      }
    }
    if (!Array.isArray(lex.few_shot_contrast_pairs) || lex.few_shot_contrast_pairs.length < 56) {
      errors.push(`2.3A few_shot_contrast_pairs must include at least 56 pairs (found ${lex.few_shot_contrast_pairs?.length ?? 0})`);
    }
  }

  // 6b. V7.0 Charter 2.21 existence and silent POST identity check
  const charter221Path = path.join(constitutionDir, '02_Editorial_Layer/2.21_Editorial_Formats_And_Opinion_Charter.md');
  if (!fs.existsSync(charter221Path)) {
    errors.push('Missing 02_Editorial_Layer/2.21_Editorial_Formats_And_Opinion_Charter.md');
  } else {
    const charterContent = fs.readFileSync(charter221Path, 'utf8');
    if (!charterContent.includes('POST') || !charterContent.includes('editorial_opinion')) {
      errors.push('2.21 charter must specify silent POST compliance and editorial_opinion rules');
    }
  }

  // 6c. Breaking News & Live Broadcast SOP (2.22) and 5.2 §8 Attribution Shield check
  const sop222Path = path.join(constitutionDir, '02_Editorial_Layer/2.22_Breaking_News_And_Live_Broadcast_SOP.md');
  if (!fs.existsSync(sop222Path)) {
    errors.push('Missing 02_Editorial_Layer/2.22_Breaking_News_And_Live_Broadcast_SOP.md');
  } else {
    const sop222Content = fs.readFileSync(sop222Path, 'utf8');
    for (const token of ['L1', 'L2', 'L3', '14', 'ANIRAV', '48 ساعة']) {
      if (!sop222Content.includes(token)) {
        errors.push(`2.22 Breaking News SOP missing required token "${token}"`);
      }
    }
  }
  const factCheck52Path = path.join(constitutionDir, '05_Legal_Regulatory_Layer/5.2_Source_FactChecking_Policy.md');
  if (fs.existsSync(factCheck52Path)) {
    const fcContent = fs.readFileSync(factCheck52Path, 'utf8');
    if (!fcContent.includes('## 8. تدرّج الإسناد الثنائي والشهادات الميدانية')) {
      errors.push('5.2_Source_FactChecking_Policy.md must include §8 Attribution & Local Testimony Shield');
    }
  }

  // 7. Compiled AI Policy Pack integrity check
  const aiPackPath = path.join(constitutionDir, '00_AI_Policy_Pack.json');
  if (!fs.existsSync(aiPackPath)) {
    errors.push('Missing 00_AI_Policy_Pack.json (run npm run compile:policy)');
  } else {
    try {
      const pack = JSON.parse(fs.readFileSync(aiPackPath, 'utf8'));
      if (!Array.isArray(pack.strategic_dossiers) || pack.strategic_dossiers.length !== 5) {
        errors.push('00_AI_Policy_Pack.json must contain all 5 strategic_dossiers from 2.19');
      }
      if (!Array.isArray(pack?.lexicon?.diplomatic) || pack.lexicon.diplomatic.length < 6) {
        errors.push('00_AI_Policy_Pack.json missing compiled diplomatic lexicon rows from 2.3 §6');
      }
      if (!Array.isArray(pack?.lexicon?.domain_glossaries) || pack.lexicon.domain_glossaries.length < 22) {
        errors.push('00_AI_Policy_Pack.json missing 22 compiled domain_glossaries (run npm run compile:policy)');
      }
      if (!Array.isArray(pack?.lexicon?.trilingual_matrix) || pack.lexicon.trilingual_matrix.length < 130) {
        errors.push('00_AI_Policy_Pack.json missing 130 compiled trilingual_matrix terms (run npm run compile:policy)');
      }
      if (!Array.isArray(pack.tier_a_sectoral_sources) || pack.tier_a_sectoral_sources.length < 5) {
        errors.push('00_AI_Policy_Pack.json missing sectoral Tier-A sources from 5.2 §6');
      }
      if (!Array.isArray(pack.dynamic_facts_digest) || pack.dynamic_facts_digest.length < 12) {
        errors.push('00_AI_Policy_Pack.json missing dynamic_facts_digest (>= 12 facts from 00_Dynamic_Facts.json)');
      }
    } catch (err) {
      errors.push(`Invalid JSON in 00_AI_Policy_Pack.json: ${err instanceof Error ? err.message : String(err)}`);
    }
  }

  // 7b. Dynamic Facts Registry (00_Dynamic_Facts.json) integrity & expiry check
  const dynamicFactsPath = path.join(constitutionDir, '00_Dynamic_Facts.json');
  if (!fs.existsSync(dynamicFactsPath)) {
    errors.push('Missing 00_Dynamic_Facts.json');
  } else {
    try {
      const df = JSON.parse(fs.readFileSync(dynamicFactsPath, 'utf8'));
      const validStatuses = new Set(['active', 'pending_publication', 'concluded', 'watch']);
      const validCategories = new Set(['legislative', 'mandate', 'infrastructure', 'macro_econ', 'institutional']);
      if (!Array.isArray(df.facts) || df.facts.length < 12) {
        errors.push(`00_Dynamic_Facts.json must contain at least 12 facts (found ${df.facts?.length ?? 0})`);
      } else {
        const seenIds = new Set();
        const isoRe = /^\d{4}-\d{2}-\d{2}$/;
        for (const fact of df.facts) {
          const id = String(fact?.id || '').trim();
          if (!/^FACT-\d{3}$/.test(id)) {
            errors.push(`Invalid fact id "${id}" in 00_Dynamic_Facts.json`);
          } else if (seenIds.has(id)) {
            errors.push(`Duplicate fact id "${id}" in 00_Dynamic_Facts.json`);
          }
          seenIds.add(id);

          if (!validCategories.has(String(fact?.category || ''))) {
            errors.push(`Invalid category "${fact?.category}" for ${id} in 00_Dynamic_Facts.json`);
          }
          if (!validStatuses.has(String(fact?.status || ''))) {
            errors.push(`Invalid status "${fact?.status}" for ${id} in 00_Dynamic_Facts.json`);
          }
          if (!String(fact?.subject_ar || '').trim() || !String(fact?.canonical_statement_ar || '').trim()) {
            errors.push(`Missing subject_ar or canonical_statement_ar for ${id} in 00_Dynamic_Facts.json`);
          }
          if (!String(fact?.source_ref || '').trim()) {
            errors.push(`Missing source_ref for ${id} in 00_Dynamic_Facts.json`);
          }
          const eff = String(fact?.effective_date || '').trim();
          const exp = String(fact?.expires_at || '').trim();
          if (!isoRe.test(eff) || Number.isNaN(new Date(`${eff}T00:00:00Z`).getTime())) {
            errors.push(`Invalid effective_date "${eff}" for ${id} in 00_Dynamic_Facts.json`);
          }
          if (!isoRe.test(exp) || Number.isNaN(new Date(`${exp}T00:00:00Z`).getTime())) {
            errors.push(`Invalid expires_at "${exp}" for ${id} in 00_Dynamic_Facts.json`);
          } else {
            const expDate = new Date(`${exp}T00:00:00Z`);
            if (expDate.getTime() < now.getTime()) {
              warnings.push(`Dynamic fact expired (${exp}): ${id} — ${fact.subject_ar}`);
            }
          }
        }
      }
    } catch (err) {
      errors.push(`Invalid JSON in 00_Dynamic_Facts.json: ${err instanceof Error ? err.message : String(err)}`);
    }
  }

  // 8. Phase 2 Synthetic Media SOP (4.5) <-> Debunking Prompt (2.16) mutual link check
  const sop45Path = path.join(constitutionDir, '04_Visual_Production_Layer/4.5_Synthetic_Media_Visual_Verification_SOP.md');
  const debunk216Path = path.join(constitutionDir, '02_Editorial_Layer/2.16_AI_Debunking_Prompt.md');
  if (!fs.existsSync(sop45Path)) {
    errors.push('Missing 04_Visual_Production_Layer/4.5_Synthetic_Media_Visual_Verification_SOP.md');
  } else {
    const sop45Content = fs.readFileSync(sop45Path, 'utf8');
    if (!sop45Content.includes('2.16_AI_Debunking_Prompt.md')) {
      errors.push('4.5 must cross-reference 2.16_AI_Debunking_Prompt.md');
    }
    if (!sop45Content.includes('تصميم توضيحي مولّد رقمياً')) {
      errors.push('4.5 must specify the required disclosure label "تصميم توضيحي مولّد رقمياً"');
    }
    if (!/دورية المراجعة:\*\*\s*ربع سنوي/.test(sop45Content)) {
      errors.push('4.5 must specify quarterly review cycle ("ربع سنوي")');
    }
  }
  if (fs.existsSync(debunk216Path)) {
    const debunkContent = fs.readFileSync(debunk216Path, 'utf8');
    if (!debunkContent.includes('4.5_Synthetic_Media_Visual_Verification_SOP.md')) {
      errors.push('2.16 must cross-reference 4.5_Synthetic_Media_Visual_Verification_SOP.md');
    }
  }

  // 9. Phase 4 Channel Voice Matrix numeric parity across 2.3, 2.4, and 2.14
  const voiceMatrixTokens = ['22–28', '10–14', '14–18', '16–22'];
  for (const relDoc of [
    '02_Editorial_Layer/2.3_Style_Guide.md',
    '02_Editorial_Layer/2.4_Editorial_Templates.md',
    '02_Editorial_Layer/2.14_AI_Master_Prompt.md',
  ]) {
    const docPath = path.join(constitutionDir, relDoc);
    if (!fs.existsSync(docPath)) {
      errors.push(`Missing ${relDoc} for Channel Voice Matrix parity check`);
      continue;
    }
    const text = fs.readFileSync(docPath, 'utf8');
    for (const tok of voiceMatrixTokens) {
      if (!text.includes(tok)) {
        errors.push(`Channel Voice Matrix token "${tok}" missing from ${relDoc}`);
      }
    }
  }

  // 10. Phase 5 Editorial Sandbox (3.7) 12 corrected field case studies check
  const sandbox37Path = path.join(constitutionDir, '03_Operational_Layer/3.7_Editorial_Sandbox_SOP.md');
  if (!fs.existsSync(sandbox37Path)) {
    errors.push('Missing 03_Operational_Layer/3.7_Editorial_Sandbox_SOP.md');
  } else {
    const s37 = fs.readFileSync(sandbox37Path, 'utf8');
    if (!s37.includes('دراسات حالة ميدانية مصحّحة')) {
      errors.push('3.7 must include section "دراسات حالة ميدانية مصحّحة"');
    }
    for (let i = 1; i <= 12; i += 1) {
      const marker = `| **${String(i).padStart(2, '0')}** |`;
      if (!s37.includes(marker)) {
        errors.push(`3.7 missing corrected field case study ${String(i).padStart(2, '0')}`);
      }
    }
  }

  // 11. Wave 2 modular lexicon shards (editorial-lexicon/) <-> compiled 2.3A parity & unique ID check
  const shardSync = verifyLexiconShardsSync(baseDir);
  if (!shardSync.ok) {
    for (const err of shardSync.errors) {
      errors.push(err);
    }
  }

  return {
    ok: errors.length === 0,
    errors,
    warnings,
    checkedCount: allFiles.length,
  };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const result = validateConstitution();
  if (!result.ok) {
    console.error(`Constitution validation failed (${result.errors.length} issues across ${result.checkedCount} files):`);
    for (const err of result.errors) {
      console.error(` - ${err}`);
    }
    process.exit(1);
  }
  if (result.warnings.length > 0) {
    console.warn(`Constitution validation warnings (${result.warnings.length}):`);
    for (const warn of result.warnings) {
      console.warn(` ! ${warn}`);
    }
  }
  console.log(`Constitution validation passed: ${result.checkedCount} governance files verified with 0 errors.`);
}
