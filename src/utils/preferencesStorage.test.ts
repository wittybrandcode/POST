import assert from 'node:assert/strict';
import test from 'node:test';
import {
  DEFAULT_SPEECH_RATE,
} from './articleSpeech.ts';
import {
  DEFAULT_COMPOSER_HEIGHT,
  DEFAULT_SIDEBAR_WIDTH,
  DEFAULT_SPLIT_RATIO_PCT,
} from './workspaceLayout.ts';
import {
  loadAudioPrefs,
  loadComposerCollapsed,
  loadComposerHeight,
  loadPreviewSplitPct,
  loadSidebarCollapsed,
  loadSidebarTab,
  loadSidebarWidth,
  loadUiTheme,
  PREF_KEYS,
  saveAudioPrefs,
  saveComposerCollapsed,
  saveComposerHeight,
  savePreviewSplitPct,
  saveSidebarCollapsed,
  saveSidebarTab,
  saveSidebarWidth,
  saveUiTheme,
  type StorageLike,
} from './preferencesStorage.ts';

function createMemoryStorage(): StorageLike {
  const map = new Map<string, string>();
  return {
    getItem: (key) => map.get(key) ?? null,
    setItem: (key, value) => {
      map.set(key, value);
    },
    removeItem: (key) => {
      map.delete(key);
    },
  };
}

function createThrowingStorage(): StorageLike {
  return {
    getItem: () => {
      throw new Error('blocked');
    },
    setItem: () => {
      throw new Error('quota');
    },
    removeItem: () => {
      throw new Error('blocked');
    },
  };
}

test('preferencesStorage roundtrips UI theme, sidebar, composer, and preview split', () => {
  const store = createMemoryStorage();

  assert.equal(loadUiTheme(store), 'dark');
  assert.equal(saveUiTheme('light', store), true);
  assert.equal(loadUiTheme(store), 'light');

  assert.equal(loadSidebarCollapsed(store), false);
  saveSidebarCollapsed(true, store);
  assert.equal(loadSidebarCollapsed(store), true);

  assert.equal(loadSidebarTab(store), 'sessions');
  saveSidebarTab('constitution', store);
  assert.equal(loadSidebarTab(store), 'constitution');
  store.setItem(PREF_KEYS.SIDEBAR_TAB, 'invalid-tab');
  assert.equal(loadSidebarTab(store), 'sessions');

  assert.equal(loadSidebarWidth(1440, store), DEFAULT_SIDEBAR_WIDTH);
  saveSidebarWidth(340, store);
  assert.equal(loadSidebarWidth(1440, store), 340);
  saveSidebarWidth(9999, store);
  assert.ok(loadSidebarWidth(1440, store) < 1440);

  assert.equal(loadComposerHeight(900, store), DEFAULT_COMPOSER_HEIGHT);
  saveComposerHeight(240, store);
  assert.equal(loadComposerHeight(900, store), 240);

  assert.equal(loadComposerCollapsed(store), false);
  saveComposerCollapsed(true, store);
  assert.equal(loadComposerCollapsed(store), true);

  assert.equal(loadPreviewSplitPct(store), DEFAULT_SPLIT_RATIO_PCT);
  savePreviewSplitPct(55, store);
  assert.equal(loadPreviewSplitPct(store), 55);
  savePreviewSplitPct(5, store);
  assert.ok(loadPreviewSplitPct(store) >= 30);
});

test('loadAudioPrefs validates rate and recovers from corrupt JSON', () => {
  const store = createMemoryStorage();

  assert.deepEqual(loadAudioPrefs(store), {
    rate: DEFAULT_SPEECH_RATE,
    voiceByLang: {},
  });

  saveAudioPrefs(
    { rate: 1.25, voiceByLang: { ar: 'Voice AR' } },
    store,
  );
  assert.deepEqual(loadAudioPrefs(store), {
    rate: 1.25,
    voiceByLang: { ar: 'Voice AR' },
  });

  store.setItem(PREF_KEYS.AUDIO_PREFS, JSON.stringify({ rate: 99, voiceByLang: [] }));
  assert.deepEqual(loadAudioPrefs(store), {
    rate: DEFAULT_SPEECH_RATE,
    voiceByLang: {},
  });

  store.setItem(PREF_KEYS.AUDIO_PREFS, '{broken-json');
  assert.deepEqual(loadAudioPrefs(store), {
    rate: DEFAULT_SPEECH_RATE,
    voiceByLang: {},
  });
});

test('preferencesStorage handles unavailable or throwing storage cleanly', () => {
  const throwing = createThrowingStorage();
  assert.equal(loadUiTheme(throwing), 'dark');
  assert.equal(saveUiTheme('light', throwing), false);
  assert.equal(loadSidebarWidth(1440, null), DEFAULT_SIDEBAR_WIDTH);
  assert.equal(saveSidebarCollapsed(true, null), false);
  assert.deepEqual(loadAudioPrefs(throwing), {
    rate: DEFAULT_SPEECH_RATE,
    voiceByLang: {},
  });
});
