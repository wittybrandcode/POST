import test from 'node:test';
import assert from 'node:assert/strict';
import {
  clampComposerHeight,
  clampSidebarWidth,
  clampSplitRatioPercent,
  DEFAULT_COMPOSER_HEIGHT,
  DEFAULT_SIDEBAR_WIDTH,
  DEFAULT_SPLIT_RATIO_PCT,
  MAX_COMPOSER_HEIGHT,
  MAX_SIDEBAR_WIDTH,
  MIN_COMPOSER_HEIGHT,
  MIN_SIDEBAR_WIDTH,
  shouldCollapseComposerOnDrag,
  shouldCollapseSidebarOnDrag,
} from './workspaceLayout';

test('clampSidebarWidth respects bounds and viewport ceiling', () => {
  assert.equal(clampSidebarWidth(Number.NaN, 1440), DEFAULT_SIDEBAR_WIDTH);
  assert.equal(clampSidebarWidth(120, 1440), MIN_SIDEBAR_WIDTH);
  assert.equal(clampSidebarWidth(700, 1440), MAX_SIDEBAR_WIDTH);
  assert.equal(clampSidebarWidth(360, 1440), 360);
  // 45% of 800px viewport = 360px cap
  assert.equal(clampSidebarWidth(480, 800), 360);
});

test('shouldCollapseSidebarOnDrag detects narrow collapse drag', () => {
  assert.equal(shouldCollapseSidebarOnDrag(110), true);
  assert.equal(shouldCollapseSidebarOnDrag(180), false);
});

test('clampComposerHeight respects vertical bounds and viewport cap', () => {
  assert.equal(clampComposerHeight(Number.NaN, 900), DEFAULT_COMPOSER_HEIGHT);
  assert.equal(clampComposerHeight(60, 900), MIN_COMPOSER_HEIGHT);
  assert.equal(clampComposerHeight(650, 900), MAX_COMPOSER_HEIGHT);
  assert.equal(clampComposerHeight(260, 900), 260);
  // 56% of 500px = 280px cap
  assert.equal(clampComposerHeight(400, 500), 280);
});

test('shouldCollapseComposerOnDrag detects slim collapse drag', () => {
  assert.equal(shouldCollapseComposerOnDrag(60), true);
  assert.equal(shouldCollapseComposerOnDrag(140), false);
});

test('clampSplitRatioPercent stays between 30% and 70%', () => {
  assert.equal(clampSplitRatioPercent(Number.NaN), DEFAULT_SPLIT_RATIO_PCT);
  assert.equal(clampSplitRatioPercent(12), 30);
  assert.equal(clampSplitRatioPercent(88), 70);
  assert.equal(clampSplitRatioPercent(58.6), 59);
});
