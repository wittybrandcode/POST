import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { loadEditorialConstitutionRules } from '../../server/constitutionLoader';
import {
  countConstitutionSummary,
  extractMarkdownToc,
  extractRelatedRules,
  extractRuleMetadata,
  getCleanReaderTitle,
  getFlatOrderedReaderDocs,
  getPreviousAndNextRules,
  getReaderDocCode,
  groupRulesByLayer,
  isDocMetadataParagraph,
  parseDesignTokensForReader,
  parseLexiconForReader,
  searchConstitutionDocs,
} from './constitutionReader';

const rules = loadEditorialConstitutionRules(path.resolve(process.cwd()));

test('groupRulesByLayer orders layers cleanly and countConstitutionSummary matches Injection 2', () => {
  const groups = groupRulesByLayer(rules);
  assert.ok(groups.length >= 6);
  assert.equal(groups[0].id, '00_governance');

  const summary = countConstitutionSummary(rules);
  assert.equal(summary.totalDocs, rules.length);
  assert.equal(summary.domainCount, 23);
  assert.equal(summary.trilingualCount, 158);
  assert.equal(summary.guardCount, 80);
  assert.equal(summary.contrastCount, 74);
});

test('extractMarkdownToc builds Arabic-safe anchor IDs and skips duplicate leading subtitle', () => {
  const doc56 = rules.find((r) => r.filename === '5.6_Legislative_Reference_Matrix.md');
  assert.ok(doc56);
  const cleanTitle = getCleanReaderTitle(doc56);
  const toc = extractMarkdownToc(doc56.content, cleanTitle);
  assert.ok(toc.length >= 3);
  assert.ok(toc.every((item) => item.id.startsWith('sec-') && item.text.length > 0));
  assert.equal(new Set(toc.map((t) => t.id)).size, toc.length);
  assert.equal(toc[0].text.includes('Legislative Reference Matrix'), false);
});

test('extractRuleMetadata cleans markdown backticks and avoids duplicating JSON titles', () => {
  const doc220 = rules.find((r) => r.filename === '2.20_Universal_Topic_And_Register_Protocol.md');
  assert.ok(doc220);
  const meta220 = extractRuleMetadata(doc220);
  assert.equal(meta220.version, '1.0');
  assert.equal(meta220.lastReviewed, '2026-12-26');
  assert.ok(meta220.readingMinutes >= 1);

  const doc56 = rules.find((r) => r.filename === '5.6_Legislative_Reference_Matrix.md');
  assert.ok(doc56);
  const meta56 = extractRuleMetadata(doc56);
  assert.ok(meta56.purpose);
  assert.equal(meta56.purpose.includes('`'), false);
  assert.equal(meta56.purpose.includes('**'), false);

  const doc23a = rules.find((r) => r.filename === '2.3A_Sovereign_Lexicon_Guardrails.json');
  assert.ok(doc23a);
  const meta23a = extractRuleMetadata(doc23a);
  assert.equal(meta23a.purpose, null);

  assert.equal(isDocMetadataParagraph('الإصدار: 1.1 تاريخ آخر مراجعة: 2026-12-26 الغرض: توثيق'), true);
  assert.equal(isDocMetadataParagraph('هذه فقرة تحليلية عادية تشرح القانون الإعلامي.'), false);
});

test('searchConstitutionDocs finds matches inside both Markdown and JSON shards with Arabic normalization', () => {
  const wilayaHits = searchConstitutionDocs(rules, 'بوسعاده');
  assert.ok(wilayaHits.length >= 1);
  assert.ok(wilayaHits.some((h) => h.rule.filename === '5.6_Legislative_Reference_Matrix.md'));

  const aniravHits = searchConstitutionDocs(rules, 'ANIRAV');
  assert.ok(aniravHits.length >= 2);
});

test('getReaderDocCode, getCleanReaderTitle, extractRelatedRules and prev/next navigation work reliably', () => {
  const ordered = getFlatOrderedReaderDocs(rules);
  assert.equal(ordered.length, rules.length);

  const doc23a = rules.find((r) => r.filename === '2.3A_Sovereign_Lexicon_Guardrails.json');
  assert.ok(doc23a);
  assert.equal(getReaderDocCode(doc23a), '2.3A');

  const doc56 = rules.find((r) => r.filename === '5.6_Legislative_Reference_Matrix.md');
  assert.ok(doc56);
  const cleanTitle = getCleanReaderTitle(doc56);
  assert.ok(cleanTitle.length > 4);
  const related = extractRelatedRules(doc56, rules);
  assert.ok(related.length >= 2);
  assert.equal(related.some((r) => r.id === doc56.id), false);

  const nav = getPreviousAndNextRules(ordered, ordered[0].id);
  assert.equal(nav.prev, null);
  assert.ok(nav.next);
});

test('parseLexiconForReader and parseDesignTokensForReader return clean structured objects', () => {
  const lexRule = rules.find((r) => r.filename === '2.3A_Sovereign_Lexicon_Guardrails.json');
  assert.ok(lexRule);
  const lex = parseLexiconForReader(lexRule.content);
  assert.ok(lex);
  assert.equal(lex.version, '1.0');
  assert.equal(lex.domains.length, 23);

  const tokRule = rules.find((r) => r.filename === '7.3_Design_Tokens.json');
  assert.ok(tokRule);
  const tokens = parseDesignTokensForReader(tokRule.content);
  assert.ok(tokens);
  assert.ok(tokens.swatches.length >= 3);
});
