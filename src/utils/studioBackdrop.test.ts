import assert from 'node:assert/strict';
import test from 'node:test';
import {
  DEFAULT_BACKDROP_PREFS,
  STUDIO_BACKDROPS,
  formatIntervalLabel,
  getAllBackdrops,
  getBackdropById,
  getBackdropsByPool,
  getSafeExternalHttpsUrl,
  pickAdjacentBackdropId,
  pickNextOnOpenBackdropId,
  sanitizeBackdropPrefs,
} from './studioBackdrop';

test('catalog contains 6 photos, 6 procedural, 4 gradients, and 3 solids', () => {
  assert.equal(STUDIO_BACKDROPS.filter((b) => b.kind === 'photo').length, 6);
  assert.equal(STUDIO_BACKDROPS.filter((b) => b.kind === 'procedural').length, 6);
  assert.equal(STUDIO_BACKDROPS.filter((b) => b.kind === 'gradient').length, 4);
  assert.equal(STUDIO_BACKDROPS.filter((b) => b.kind === 'solid').length, 3);
  assert.equal(STUDIO_BACKDROPS.length, 19);
});

test('getBackdropsByPool groups gradients and solids together for the color tab', () => {
  assert.equal(getBackdropsByPool('photo').length, 6);
  assert.equal(getBackdropsByPool('procedural').length, 6);
  assert.equal(getBackdropsByPool('gradient').length, 7);
  assert.equal(getBackdropsByPool('all').length, 19);
});

test('pickAdjacentBackdropId wraps forward and backward within active pool', () => {
  const photos = getBackdropsByPool('photo');
  const first = photos[0].id;
  const last = photos[photos.length - 1].id;

  assert.equal(pickAdjacentBackdropId(last, 'photo', 1), first);
  assert.equal(pickAdjacentBackdropId(first, 'photo', -1), last);
  assert.equal(pickAdjacentBackdropId('solid_default', 'photo', 1), first);
  assert.equal(pickAdjacentBackdropId('solid_default', 'photo', -1), last);
});

test('pickNextOnOpenBackdropId avoids immediate repeat when pool has > 1 item', () => {
  const photos = getBackdropsByPool('photo');
  const current = photos[0].id;

  for (const r of [0, 0.25, 0.5, 0.75, 0.99]) {
    const picked = pickNextOnOpenBackdropId(current, 'photo', r);
    assert.notEqual(picked, current);
    assert.equal(getBackdropById(picked).kind, 'photo');
  }
});

test('sanitizeBackdropPrefs validates enums and clamps dim/blur ranges', () => {
  assert.deepEqual(sanitizeBackdropPrefs(null), DEFAULT_BACKDROP_PREFS);

  const sanitized = sanitizeBackdropPrefs({
    activeId: 'missing_id',
    pool: 'invalid',
    rotationMode: 'bogus',
    intervalSec: 42,
    overlayDim: 140,
    blurPx: -5,
    paused: true,
  });

  assert.equal(sanitized.activeId, DEFAULT_BACKDROP_PREFS.activeId);
  assert.equal(sanitized.pool, DEFAULT_BACKDROP_PREFS.pool);
  assert.equal(sanitized.rotationMode, DEFAULT_BACKDROP_PREFS.rotationMode);
  assert.equal(sanitized.intervalSec, DEFAULT_BACKDROP_PREFS.intervalSec);
  assert.equal(sanitized.overlayDim, 75);
  assert.equal(sanitized.blurPx, 0);
  assert.equal(sanitized.paused, true);
});

test('formatIntervalLabel returns crisp Arabic labels for all supported intervals', () => {
  assert.equal(formatIntervalLabel(30), '30 ث');
  assert.equal(formatIntervalLabel(60), '1 د');
  assert.equal(formatIntervalLabel(300), '5 د');
  assert.equal(formatIntervalLabel(900), '15 د');
  assert.equal(formatIntervalLabel(3600), '1 س');
});

test('getSafeExternalHttpsUrl only allows valid https URLs', () => {
  assert.equal(
    getSafeExternalHttpsUrl('https://www.bing.com/th?id=OHR.Test.jpg'),
    'https://www.bing.com/th?id=OHR.Test.jpg',
  );
  assert.equal(getSafeExternalHttpsUrl('http://www.bing.com/test.jpg'), null);
  assert.equal(getSafeExternalHttpsUrl('javascript:alert(1)'), null);
  assert.equal(getSafeExternalHttpsUrl('data:image/png;base64,abc'), null);
  assert.equal(getSafeExternalHttpsUrl(undefined), null);
});

test('getAllBackdrops merges valid remote photos and sanitizeBackdropPrefs preserves bing/wiki IDs', () => {
  const remote = [
    {
      id: 'bing_20261226',
      titleAr: 'Sahara Dusk',
      kind: 'photo' as const,
      imageUrl: 'https://www.bing.com/th?id=OHR.Sahara.jpg',
      pageUrl: 'https://www.bing.com',
      photographer: 'Alice',
      sourceLabel: 'Bing',
      sourceType: 'bing' as const,
    },
    {
      id: 'wiki_unsafe',
      titleAr: 'Bad',
      kind: 'photo' as const,
      imageUrl: 'javascript:alert(1)',
    },
  ];
  assert.equal(getAllBackdrops(remote).length, 20);
  assert.equal(getBackdropsByPool('photo', remote).length, 7);
  assert.equal(getBackdropById('bing_20261226', remote).photographer, 'Alice');
  assert.equal(
    sanitizeBackdropPrefs({ activeId: 'bing_20261226' }).activeId,
    'bing_20261226',
  );
  assert.equal(
    sanitizeBackdropPrefs({ activeId: 'wiki_998877' }).activeId,
    'wiki_998877',
  );
  assert.equal(
    sanitizeBackdropPrefs({ activeId: 'unknown_id' }).activeId,
    DEFAULT_BACKDROP_PREFS.activeId,
  );
});
