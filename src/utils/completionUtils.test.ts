import assert from 'node:assert/strict';
import test from 'node:test';
import {
  diagnoseRuntimeError,
  formatDiagnosticArabic,
} from './errorDiagnostics.ts';
import { computeNewsroomKpis } from './newsroomKpis.ts';
import { checkMultilingualGlossary } from './multilingualGlossary.ts';
import { runIdbSchemaMigrations } from './indexedDbStorage.ts';

test('diagnoseRuntimeError maps HTTP and provider errors to clear Arabic messages', () => {
  assert.equal(diagnoseRuntimeError('Invalid API key', 401).code, 'INVALID_API_KEY');
  assert.equal(diagnoseRuntimeError('RESOURCE_EXHAUSTED quota', 429).code, 'QUOTA_EXCEEDED');
  assert.equal(diagnoseRuntimeError('model foo not found', 404).code, 'MODEL_NOT_FOUND');
  assert.equal(diagnoseRuntimeError('ALLOW_LOCAL_LLM is disabled').code, 'LOCAL_LLM_BLOCKED');
  assert.equal(diagnoseRuntimeError('connect ECONNREFUSED 127.0.0.1:11434').code, 'LOCAL_LLM_UNREACHABLE');
  assert.equal(diagnoseRuntimeError('Request timed out').code, 'TIMEOUT');
  assert.equal(diagnoseRuntimeError('Failed to fetch').code, 'NETWORK_OFFLINE');
  assert.equal(diagnoseRuntimeError('Internal error', 503).code, 'SERVER_ERROR');

  const formatted = formatDiagnosticArabic('quota exceeded', 429);
  assert.ok(formatted.includes('الحصة'));
});

test('computeNewsroomKpis aggregates completed articles, grounding rate, and word counts', () => {
  const summary = computeNewsroomKpis([
    {
      id: 's1',
      messages: [
        { role: 'user', text: 'اكتب تقريراً' },
        {
          role: 'model',
          text: 'هذا مقال تجريبي أول يحتوي على عدة كلمات واضحة.',
          sources: [{ url: 'https://example.com/a' }, { url: 'https://example.com/b' }],
        },
        { role: 'model', text: 'مقال بدون مصادر موثقة بعد.', sources: [] },
        { role: 'model', text: '', error: 'خطأ' },
      ],
    },
  ]);

  assert.equal(summary.totalSessions, 1);
  assert.equal(summary.completedArticles, 2);
  assert.equal(summary.errorCount, 1);
  assert.equal(summary.sourcedArticles, 1);
  assert.equal(summary.sourcedRatePercent, 50);
  assert.equal(summary.totalSourcesCited, 2);
  assert.ok(summary.averageWordsPerArticle > 0);
});

test('checkMultilingualGlossary flags non-preferred Arabic terminology variants', () => {
  const violations = checkMultilingualGlossary(
    'ناقش التقرير تطورات الذكاء الصناعي مع هيئة الأمم وبيانات الذكاء الصناعي الحديثة.',
  );
  assert.equal(violations.length, 2);
  assert.equal(violations[0].preferredTerm, 'الأمم المتحدة');
  assert.equal(violations[1].preferredTerm, 'الذكاء الاصطناعي');
  assert.equal(violations[1].count, 2);
});

test('runIdbSchemaMigrations applies only versions newer than oldVersion in order', () => {
  const createdStores: string[] = [];
  const fakeDb = {
    objectStoreNames: {
      contains: (name: string) => createdStores.includes(name),
    },
    createObjectStore: (name: string) => {
      createdStores.push(name);
    },
  } as unknown as IDBDatabase;

  const firstRun = runIdbSchemaMigrations(fakeDb, 0);
  assert.deepEqual(firstRun, [1, 2, 3]);
  assert.deepEqual(createdStores, ['workspace_kv', 'meta_kv', 'fact_ledger']);

  const secondRun = runIdbSchemaMigrations(fakeDb, 1);
  assert.deepEqual(secondRun, [2, 3]);

  const thirdRun = runIdbSchemaMigrations(fakeDb, 2);
  assert.deepEqual(thirdRun, [3]);

  const noOp = runIdbSchemaMigrations(fakeDb, 3);
  assert.deepEqual(noOp, []);
});
