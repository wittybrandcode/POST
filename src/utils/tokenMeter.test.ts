import assert from 'node:assert/strict';
import test from 'node:test';
import {
  estimateCostUsd,
  estimateTokens,
  summarizeTokenUsage,
} from './tokenMeter.ts';

test('estimateTokens handles empty, Arabic, and mixed text cleanly', () => {
  assert.equal(estimateTokens(''), 0);
  const arTokens = estimateTokens('أعلنت الوزارة عن مؤشرات اقتصادية جديدة للربع الرابع');
  const enTokens = estimateTokens('The ministry announced new quarterly indicators');
  assert.ok(arTokens > 10);
  assert.ok(enTokens > 8);
});

test('estimateCostUsd treats local Ollama models as zero cost and cloud models positively', () => {
  assert.equal(estimateCostUsd('qwen2.5:14b', 10000, 5000), 0);
  assert.ok(estimateCostUsd('gemini-2.5-flash', 100000, 20000) > 0);
  assert.ok(
    estimateCostUsd('claude-sonnet-4-20250514', 100000, 20000) >
      estimateCostUsd('gemini-2.5-flash', 100000, 20000),
  );
});

test('summarizeTokenUsage aggregates entries accurately', () => {
  const summary = summarizeTokenUsage([
    {
      timestamp: 100,
      model: 'gemini-2.5-flash',
      inputTokens: 1000,
      outputTokens: 500,
      estimatedCostUsd: 0.00045,
    },
    {
      timestamp: 200,
      model: 'gpt-4o',
      inputTokens: 2000,
      outputTokens: 1000,
      cachedTokens: 1500,
      estimatedCostUsd: 0.015,
    },
  ]);
  assert.equal(summary.totalRequests, 2);
  assert.equal(summary.totalInputTokens, 3000);
  assert.equal(summary.totalOutputTokens, 1500);
  assert.equal(summary.totalCachedTokens, 1500);
  assert.equal(summary.lastUpdated, 200);
  assert.ok(summary.totalCostUsd > 0.015);
});
