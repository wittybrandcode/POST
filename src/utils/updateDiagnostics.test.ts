import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildDiagnosticsSummary,
  getChannelLabelAr,
  getVerificationLevelLabelAr,
} from './updateDiagnostics';
import {
  buildFallbackReleaseNotes,
  extractChangelogSection,
} from '../../scripts/lib/changelog.mjs';

test('buildDiagnosticsSummary formats a secret-free Arabic diagnostic report', () => {
  const report = buildDiagnosticsSummary({
    currentVersion: '1.1.0-beta.1',
    buildNumber: 24,
    isDesktop: true,
    channel: 'beta',
    autoCheckOnStartup: true,
    canAutoInstall: true,
    verificationLevel: 'signed_and_hashed',
    lastCheckedAt: Date.UTC(2027, 0, 1, 10, 30, 0),
    errorKind: 'network',
    errorMessageAr: 'Bearer secret_token_123456 failed sk-abc1234567890',
    storageLabel: 'archive.post.json',
    health: { ok: true, version: 'POST V1.1.0-beta.1', rulesCount: 58 },
  });

  assert.ok(report.includes('v1.1.0-beta.1 (#24)'));
  assert.ok(report.includes(getChannelLabelAr('beta')));
  assert.ok(report.includes(getVerificationLevelLabelAr('signed_and_hashed')));
  assert.ok(report.includes('58 وثيقة دستورية'));
  assert.ok(report.includes('archive.post.json'));
  assert.ok(!report.includes('secret_token_123456'));
  assert.ok(!report.includes('sk-abc1234567890'));
  assert.ok(report.includes('[REDACTED]'));
});

test('extractChangelogSection extracts matching prerelease and stable sections cleanly', () => {
  const md = [
    '# CHANGELOG',
    '',
    '## [Unreleased]',
    '- pending',
    '',
    '---',
    '',
    '## [1.1.0-beta.1] — 2027-01-01',
    '### Added',
    '- مبدّل قناة التحديث (مستقرة / تجريبية).',
    '- تقرير تشخيص سريع قابل للنسخ.',
    '',
    '---',
    '',
    '## [1.0.3] — 2027-01-01',
    '- اختبار التحديث.',
  ].join('\n');

  const beta = extractChangelogSection(md, 'v1.1.0-beta.1');
  assert.equal(beta.found, true);
  assert.equal(beta.version, '1.1.0-beta.1');
  assert.ok(beta.body.includes('مبدّل قناة التحديث'));
  assert.ok(!beta.body.includes('اختبار التحديث'));

  const stable = extractChangelogSection(md, '1.0.3');
  assert.equal(stable.found, true);
  assert.ok(stable.body.includes('اختبار التحديث'));

  const missing = extractChangelogSection(md, '9.9.9');
  assert.equal(missing.found, false);
  assert.equal(missing.body, buildFallbackReleaseNotes('9.9.9'));
});
