import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  buildCloudCustomRulePayload,
  buildCloudEditedRulePayload,
  buildCloudRulesStatePayload,
  mergeCustomRules,
  mergeEditedRules,
  RULES_CLOUD_LIMITS,
  toCloudRuleDocId,
} from './cloudRulesSync';
import type { EditorialRuleFile } from '../types/editorial';

test('toCloudRuleDocId produces deterministic safe IDs for paths with slashes and dots', () => {
  const a = toCloudRuleDocId('02_editorial/2.1_angles.md');
  const b = toCloudRuleDocId('02_editorial/2.1_angles.md');
  const c = toCloudRuleDocId('02_editorial_2_1_angles_md');
  assert.equal(a, b);
  assert.notEqual(a, c);
  assert.match(a, /^[a-zA-Z0-9_-]+$/);
  assert.ok(a.length <= RULES_CLOUD_LIMITS.ruleIdMax);
});

test('buildCloudRulesStatePayload deduplicates and caps disabledRuleIds', () => {
  const ids = ['a', 'a', ...Array.from({ length: 220 }, (_, i) => `rule_${i}`)];
  const payload = buildCloudRulesStatePayload('uid_1', ids, 1000);
  assert.equal(payload.id, 'default');
  assert.equal(payload.disabledRuleIds.length, RULES_CLOUD_LIMITS.disabledRuleIdsMax);
  assert.equal(payload.disabledRuleIds[0], 'a');
});

test('buildCloudCustomRulePayload clamps content and preserves valid layer', () => {
  const rule: EditorialRuleFile = {
    id: 'custom/my.rule',
    filename: 'my.rule.md',
    relativePath: 'custom/my.rule.md',
    layerId: 'custom',
    layerLabel: 'قواعد مخصصة',
    priority: 99,
    title: 'قاعدة اختبار',
    content: 'أ'.repeat(130000),
    enabled: true,
    isDefault: false,
    updatedAt: 5000,
  };
  const payload = buildCloudCustomRulePayload('uid_1', rule);
  assert.equal(payload.content.length, RULES_CLOUD_LIMITS.contentMax);
  assert.equal(payload.originalRuleId, 'custom/my.rule');
  assert.equal(payload.layerId, 'custom');
  assert.match(payload.id, /^[a-zA-Z0-9_-]+$/);
});

test('mergeCustomRules keeps newer timestamp and preserves local-only rules', () => {
  const local: EditorialRuleFile[] = [
    {
      id: 'r1',
      filename: 'r1.md',
      relativePath: 'r1.md',
      layerId: 'custom',
      layerLabel: 'مخصصة',
      priority: 10,
      title: 'Old local',
      content: 'old',
      enabled: true,
      isDefault: false,
      updatedAt: 100,
    },
    {
      id: 'r2',
      filename: 'r2.md',
      relativePath: 'r2.md',
      layerId: 'custom',
      layerLabel: 'مخصصة',
      priority: 20,
      title: 'Local only',
      content: 'keep',
      enabled: true,
      isDefault: false,
      updatedAt: 200,
    },
  ];
  const merged = mergeCustomRules(local, [
    buildCloudCustomRulePayload('uid_1', {
      ...local[0],
      title: 'New cloud',
      content: 'new',
      updatedAt: 500,
    }),
  ]);
  assert.equal(merged.length, 2);
  assert.equal(merged.find((r) => r.id === 'r1')?.title, 'New cloud');
  assert.equal(merged.find((r) => r.id === 'r2')?.title, 'Local only');
});

test('mergeEditedRules hydrates missing rules and resolves conflicts by clientUpdatedAt', () => {
  const remoteNewer = buildCloudEditedRulePayload('uid_1', '02/a.md', 'remote-newer', 900);
  const remoteOlder = buildCloudEditedRulePayload('uid_1', '02/b.md', 'remote-older', 100);
  const remoteAdded = buildCloudEditedRulePayload('uid_1', '02/c.md', 'remote-added', 300);

  const { edited, timestamps } = mergeEditedRules(
    { '02/a.md': 'local-older', '02/b.md': 'local-newer' },
    { '02/a.md': 200, '02/b.md': 500 },
    [remoteNewer, remoteOlder, remoteAdded],
  );
  assert.equal(edited['02/a.md'], 'remote-newer');
  assert.equal(edited['02/b.md'], 'local-newer');
  assert.equal(edited['02/c.md'], 'remote-added');
  assert.equal(timestamps['02/a.md'], 900);
});
