import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { loadEditorialConstitutionRules } from '../../server/constitutionLoader';
import { runExternalComplianceAudit } from './complianceAuditor';
import {
  COMPLIANCE_PROFILES_PACK_SCHEMA,
  createCustomComplianceProfile,
  exportCustomComplianceProfilesJson,
  getAllComplianceProfiles,
  importCustomComplianceProfilesJson,
  mergeCustomComplianceProfiles,
  normalizeProfileWeights,
  parseCustomForbiddenPhrases,
  resolveComplianceProfileById,
} from './complianceProfilesStorage';

const rules = loadEditorialConstitutionRules(path.resolve(process.cwd()));

test('normalizeProfileWeights returns exact integers summing to 100 for arbitrary positive inputs', () => {
  const cases = [
    { redline: 1, lexicon: 1, accuracy: 1, independence: 1, craft: 1 },
    { redline: 10, lexicon: 20, accuracy: 30, independence: 15, craft: 5 },
    { redline: 0, lexicon: 0, accuracy: 0, independence: 0, craft: 0 },
    { redline: 33, lexicon: 33, accuracy: 33, independence: 1, craft: 2 },
  ];
  for (const input of cases) {
    const normalized = normalizeProfileWeights(input);
    const sum = Object.values(normalized).reduce((a, b) => a + b, 0);
    assert.equal(sum, 100, `Expected normalized sum 100, got ${sum}`);
    for (const val of Object.values(normalized)) {
      assert.equal(Number.isInteger(val), true);
      assert.ok(val >= 0);
    }
  }
});

test('parseCustomForbiddenPhrases splits newlines and Arabic/Latin commas while deduplicating', () => {
  const parsed = parseCustomForbiddenPhrases('مصادر سرية\nربما مؤكد، مصادر سرية, س، غير موثوق; ');
  assert.deepEqual(parsed, ['مصادر سرية', 'ربما مؤكد', 'غير موثوق']);
});

test('createCustomComplianceProfile builds valid normalized profile and integrates with resolveComplianceProfileById', () => {
  const custom = createCustomComplianceProfile({
    labelAr: 'نشرة الطاقة والتصدير',
    shortLabelAr: 'طاقة وتصدير',
    weights: { redline: 2, lexicon: 1, accuracy: 3, independence: 1, craft: 1 },
    warnPenalty: 8,
    errorPenalty: 22,
    forbiddenPhrasesRaw: 'تسعيرة غير رسمية\nتوقعات خيالية',
    customPhraseSeverity: 'error',
    guidanceNoteAr: 'اعتماد أرقام وزارة الطاقة أو سوناطراك الرسمية فقط.',
  });

  assert.ok(custom.id.startsWith('custom_'));
  assert.equal(custom.isCustom, true);
  assert.equal(custom.categoryId, 'custom');
  assert.equal(Object.values(custom.weights).reduce((a, b) => a + b, 0), 100);
  assert.deepEqual(custom.forbiddenPhrases, ['تسعيرة غير رسمية', 'توقعات خيالية']);
  assert.equal(custom.customPhraseSeverity, 'error');

  const all = getAllComplianceProfiles([custom]);
  assert.equal(all.length, 15);
  assert.equal(resolveComplianceProfileById(custom.id, [custom]).id, custom.id);
  assert.equal(resolveComplianceProfileById('non_existent_id', [custom]).id, 'broadcast_intl');
});

test('runExternalComplianceAudit detects custom forbidden phrases as CUSTOM-### violations with configured severity', () => {
  const custom = createCustomComplianceProfile({
    labelAr: 'ملف الطاقة الخاص',
    weights: { redline: 25, lexicon: 15, accuracy: 35, independence: 15, craft: 10 },
    forbiddenPhrasesRaw: 'توقعات خيالية\nمصادر مقهى',
    customPhraseSeverity: 'error',
    guidanceNoteAr: 'استبدلها بتقديرات رسمية مؤرخة.',
  });

  const sample = 'أظهرت توقعات خيالية اليوم ارتفاعاً كبيراً في صادرات الغاز وفق معطيات 2026.';
  const report = runExternalComplianceAudit(sample, {
    rules,
    profile: custom,
    customProfiles: [custom],
  });

  const customHit = report.violations.find((v) => v.id === 'CUSTOM-001');
  assert.ok(customHit, 'Expected CUSTOM-001 violation to be detected');
  assert.equal(customHit.severity, 'error');
  assert.equal(customHit.matchedText, 'توقعات خيالية');
  assert.equal(customHit.recommendation, 'استبدلها بتقديرات رسمية مؤرخة.');
  assert.equal(report.profileId, custom.id);
  assert.equal(report.errorCount >= 1, true);
});

test('exportCustomComplianceProfilesJson and importCustomComplianceProfilesJson round-trip custom profiles and reject invalid packs', () => {
  const customA = createCustomComplianceProfile({
    id: 'custom_pack_alpha',
    labelAr: 'ملف التحقيق الاقتصادي',
    weights: { redline: 25, lexicon: 20, accuracy: 35, independence: 10, craft: 10 },
    forbiddenPhrasesRaw: 'مصدر مجهول',
  });
  const builtInLike = { ...customA, id: 'broadcast_intl', isCustom: false };

  const json = exportCustomComplianceProfilesJson(
    [customA, builtInLike],
    '2026-12-28T00:00:00.000Z',
  );
  const parsed = JSON.parse(json) as { schema: string; profiles: unknown[] };
  assert.equal(parsed.schema, COMPLIANCE_PROFILES_PACK_SCHEMA);
  assert.equal(parsed.profiles.length, 1);

  const okImport = importCustomComplianceProfilesJson(json);
  assert.equal(okImport.ok, true);
  if (okImport.ok) {
    assert.equal(okImport.profiles.length, 1);
    assert.equal(okImport.profiles[0].id, 'custom_pack_alpha');
    assert.equal(okImport.profiles[0].labelAr, 'ملف التحقيق الاقتصادي');
  }

  const badJson = importCustomComplianceProfilesJson('{not valid json');
  assert.equal(badJson.ok, false);

  const wrongSchema = importCustomComplianceProfilesJson(
    JSON.stringify({ schema: 'other_schema_v9', profiles: [customA] }),
  );
  assert.equal(wrongSchema.ok, false);

  const emptyPack = importCustomComplianceProfilesJson(
    JSON.stringify({ schema: COMPLIANCE_PROFILES_PACK_SCHEMA, profiles: [] }),
  );
  assert.equal(emptyPack.ok, false);
});

test('mergeCustomComplianceProfiles preserves local items and updates matching IDs', () => {
  const localOne = createCustomComplianceProfile({
    id: 'custom_one',
    labelAr: 'محلي أول',
    weights: { redline: 30, lexicon: 20, accuracy: 20, independence: 15, craft: 15 },
  });
  const localTwo = createCustomComplianceProfile({
    id: 'custom_two',
    labelAr: 'محلي ثانٍ',
    weights: { redline: 25, lexicon: 25, accuracy: 25, independence: 15, craft: 10 },
  });
  const incomingOneUpdated = createCustomComplianceProfile({
    id: 'custom_one',
    labelAr: 'محلي أول محدّث',
    weights: { redline: 40, lexicon: 20, accuracy: 20, independence: 10, craft: 10 },
  });
  const incomingThree = createCustomComplianceProfile({
    id: 'custom_three',
    labelAr: 'مستورد ثالث',
    weights: { redline: 20, lexicon: 20, accuracy: 30, independence: 15, craft: 15 },
  });

  const merged = mergeCustomComplianceProfiles(
    [localOne, localTwo],
    [incomingOneUpdated, incomingThree],
  );
  assert.equal(merged.length, 3);
  assert.equal(merged.find((p) => p.id === 'custom_one')?.labelAr, 'محلي أول محدّث');
  assert.equal(merged.find((p) => p.id === 'custom_two')?.labelAr, 'محلي ثانٍ');
  assert.equal(merged.find((p) => p.id === 'custom_three')?.labelAr, 'مستورد ثالث');
});
