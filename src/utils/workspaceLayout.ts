export const MIN_SIDEBAR_WIDTH = 216;
export const MAX_SIDEBAR_WIDTH = 480;
export const DEFAULT_SIDEBAR_WIDTH = 296;
export const SIDEBAR_COLLAPSE_THRESHOLD = 120;

export const MIN_COMPOSER_HEIGHT = 92;
export const MAX_COMPOSER_HEIGHT = 440;
export const DEFAULT_COMPOSER_HEIGHT = 116;
export const COMPOSER_COLLAPSE_THRESHOLD = 68;

export const MIN_SPLIT_RATIO_PCT = 30;
export const MAX_SPLIT_RATIO_PCT = 70;
export const DEFAULT_SPLIT_RATIO_PCT = 50;

export function clampSidebarWidth(
  rawWidth: number,
  viewportWidth = 1440,
): number {
  if (!Number.isFinite(rawWidth)) return DEFAULT_SIDEBAR_WIDTH;
  const maxAllowed = Math.max(
    MIN_SIDEBAR_WIDTH,
    Math.min(MAX_SIDEBAR_WIDTH, Math.floor(viewportWidth * 0.45)),
  );
  return Math.round(Math.min(maxAllowed, Math.max(MIN_SIDEBAR_WIDTH, rawWidth)));
}

export function shouldCollapseSidebarOnDrag(rawWidth: number): boolean {
  return Number.isFinite(rawWidth) && rawWidth < SIDEBAR_COLLAPSE_THRESHOLD;
}

export function clampComposerHeight(
  rawHeight: number,
  viewportHeight = 900,
): number {
  if (!Number.isFinite(rawHeight)) return DEFAULT_COMPOSER_HEIGHT;
  const maxAllowed = Math.max(
    MIN_COMPOSER_HEIGHT,
    Math.min(MAX_COMPOSER_HEIGHT, Math.floor(viewportHeight * 0.56)),
  );
  return Math.round(
    Math.min(maxAllowed, Math.max(MIN_COMPOSER_HEIGHT, rawHeight)),
  );
}

export function shouldCollapseComposerOnDrag(rawHeight: number): boolean {
  return Number.isFinite(rawHeight) && rawHeight < COMPOSER_COLLAPSE_THRESHOLD;
}

export function clampSplitRatioPercent(rawRatio: number): number {
  if (!Number.isFinite(rawRatio)) return DEFAULT_SPLIT_RATIO_PCT;
  return Math.round(
    Math.min(MAX_SPLIT_RATIO_PCT, Math.max(MIN_SPLIT_RATIO_PCT, rawRatio)),
  );
}
