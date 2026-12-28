import assert from 'node:assert/strict';
import test from 'node:test';
import type { EditorialRuleFile } from '../types/editorial';
import {
  MAX_RULE_VERSIONS,
  appendRuleVersionSnapshot,
  auditConstitutionConflicts,
  computeRuleQuickFilterCounts,
  deleteRuleVersionSnapshot,
  matchesRuleQuickFilter,
  type RuleVersionsMap,
} from './constitutionHealth';

function makeRule(overrides: Partial<EditorialRuleFile> = {}): EditorialRuleFile {
  return {
    id: 'r-1',
    filename: '2.1_Editorial_Angles.md',
    relativePath: '02_Editorial_Layer/2.1_Editorial_Angles.md',
    layerId: '02_editorial',
    layerLabel: 'التحريري',
    priority: 2,
    title: 'الزوايا التحريرية',
    content: '# الزوايا\nمحتوى تحريري سليم.',
    enabled: true,
    isDefault: true,
    updatedAt: 1_700_000_000_000,
    ...overrides,
  };
}

test('appendRuleVersionSnapshot prepends newest, enforces cap, and deletes cleanly', () => {
  let map: RuleVersionsMap = {};
  for (let i = 0; i < MAX_RULE_VERSIONS + 3; i += 1) {
    map = appendRuleVersionSnapshot(
      map,
      'r-1',
      `v${i}`,
      i === 1 ? '   ' : `سبب ${i}`,
      1000 + i,
      () => `id-${i}`,
    );
  }
  assert.equal(map['r-1'].length, MAX_RULE_VERSIONS);
  assert.equal(map['r-1'][0].content, `v${MAX_RULE_VERSIONS + 2}`);
  assert.equal(map['r-1'][0].note, `سبب ${MAX_RULE_VERSIONS + 2}`);

  const trimmed = appendRuleVersionSnapshot({}, 'r-2', 'abc', '  ', 500, () => 'x');
  assert.equal(trimmed['r-2'][0].note, 'نسخة محفوظة يدوياً');

  const afterDel = deleteRuleVersionSnapshot(trimmed, 'r-2', 'x');
  assert.equal(afterDel['r-2'], undefined);
});

test('computeRuleQuickFilterCounts and matchesRuleQuickFilter classify rules accurately', () => {
  const rules = [
    makeRule({ id: 'r-ok' }),
    makeRule({ id: 'r-off', enabled: false }),
    makeRule({ id: 'r-cust', isDefault: false, layerId: 'custom' }),
    makeRule({
      id: 'r-edited',
      content: '# معدّل',
    }),
  ];
  const editedMap = { 'r-edited': '# معدّل' };

  const counts = computeRuleQuickFilterCounts(rules, editedMap);
  assert.equal(counts.all, 4);
  assert.equal(counts.disabled, 1);
  assert.equal(counts.custom, 1);
  assert.equal(counts.edited, 1);

  assert.equal(matchesRuleQuickFilter(rules[1], 'disabled', editedMap), true);
  assert.equal(matchesRuleQuickFilter(rules[2], 'custom', editedMap), true);
  assert.equal(matchesRuleQuickFilter(rules[3], 'edited', editedMap), true);
  assert.equal(matchesRuleQuickFilter(rules[0], 'edited', editedMap), false);
});

test('auditConstitutionConflicts detects JSON syntax, regex, duplicate IDs, safe_swap self-triggers, approved_term conflicts, and legal overrides', () => {
  const brokenJson = makeRule({
    id: 'j-bad',
    filename: '7.3_Design_Tokens.json',
    relativePath: '07_Brand/7.3_Design_Tokens.json',
    content: '{ invalid json',
  });

  const lexicon = makeRule({
    id: 'lex',
    filename: '2.3A_Sovereign_Lexicon_Guardrails.json',
    relativePath: '02_Editorial_Layer/2.3A_Sovereign_Lexicon_Guardrails.json',
    content: JSON.stringify({
      deterministic_guards: [
        { id: 'LEX-1', pattern: 'تعبير محظور', safe_swap: 'مصطلح ممنوع' },
        { id: 'LEX-2', pattern: 'مصطلح ممنوع', safe_swap: 'توصيف محايد' },
        { id: 'LEX-1', pattern: 'تعبير محظور', safe_swap: 'بديل' },
        { id: 'LEX-BAD', pattern: '[unclosed', safe_swap: 'آمن' },
      ],
      domain_glossaries: [
        {
          id: 'DOM-TEST',
          entries: [{ approved_term: 'هذا تعبير محظور معتمد' }],
        },
      ],
    }),
  });

  const legalDisabled = makeRule({
    id: 'leg-1',
    filename: '5.1_Publishing_Compliance_Policy.md',
    relativePath: '05_Legal_Regulatory_Layer/5.1_Publishing_Compliance_Policy.md',
    layerId: '05_legal',
    enabled: false,
  });

  const legalEdited = makeRule({
    id: 'leg-2',
    filename: '5.2_Source_FactChecking_Policy.md',
    relativePath: '05_Legal_Regulatory_Layer/5.2_Source_FactChecking_Policy.md',
    layerId: '05_legal',
    enabled: true,
  });

  const dupCustom = makeRule({
    id: 'dup-leg',
    filename: '5.1_Publishing_Compliance_Policy.md',
    relativePath: 'custom/5.1_Publishing_Compliance_Policy.md',
    isDefault: false,
    layerId: 'custom',
  });

  const report = auditConstitutionConflicts(
    [brokenJson, lexicon, legalDisabled, legalEdited, dupCustom],
    { 'leg-2': 'updated' },
  );

  const kinds = new Set(report.issues.map((i) => i.kind));
  assert.equal(kinds.has('json_syntax'), true);
  assert.equal(kinds.has('duplicate_id'), true);
  assert.equal(kinds.has('duplicate_pattern'), true);
  assert.equal(kinds.has('invalid_regex'), true);
  assert.equal(kinds.has('safe_swap_conflict'), true);
  assert.equal(kinds.has('approved_term_conflict'), true);
  assert.equal(kinds.has('legal_disabled'), true);
  assert.equal(kinds.has('legal_edited'), true);
  assert.equal(kinds.has('duplicate_filename'), true);
  assert.ok(report.errorCount >= 4);
  assert.ok(report.warningCount >= 4);
});
