import type { SpeechLang } from './articleSpeech';
import {
  DEFAULT_SPEECH_RATE,
  SPEECH_RATE_OPTIONS,
} from './articleSpeech';
import {
  clampComposerHeight,
  clampSidebarWidth,
  clampSplitRatioPercent,
  DEFAULT_COMPOSER_HEIGHT,
  DEFAULT_SIDEBAR_WIDTH,
  DEFAULT_SPLIT_RATIO_PCT,
} from './workspaceLayout';

export const PREF_KEYS = {
  UI_THEME: 'post_ui_theme_v1',
  SIDEBAR_COLLAPSED: 'post_sidebar_collapsed_v1',
  SIDEBAR_WIDTH: 'post_sidebar_width_v1',
  SIDEBAR_TAB: 'post_sidebar_tab_v1',
  COMPOSER_HEIGHT: 'post_composer_height_v1',
  COMPOSER_COLLAPSED: 'post_composer_collapsed_v1',
  PREVIEW_SPLIT_PCT: 'post_preview_split_pct_v1',
  AUDIO_PREFS: 'post_audio_prefs_v1',
} as const;

export type UiTheme = 'dark' | 'light';
export type SidebarTabPreference =
  | 'sessions'
  | 'constitution'
  | 'attachments'
  | 'console';

export interface AudioPrefs {
  rate: number;
  voiceByLang: Partial<Record<SpeechLang, string>>;
}

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

function getDefaultStorage(): StorageLike | null {
  if (typeof window === 'undefined') return null;
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

export function readStringPref(
  key: string,
  storage: StorageLike | null = getDefaultStorage(),
): string | null {
  if (!storage) return null;
  try {
    return storage.getItem(key);
  } catch {
    return null;
  }
}

export function writeStringPref(
  key: string,
  value: string,
  storage: StorageLike | null = getDefaultStorage(),
): boolean {
  if (!storage) return false;
  try {
    storage.setItem(key, value);
    return true;
  } catch {
    return false;
  }
}

export function readBooleanFlag(
  key: string,
  fallback = false,
  storage: StorageLike | null = getDefaultStorage(),
): boolean {
  const raw = readStringPref(key, storage);
  if (raw === null) return fallback;
  return raw === '1' || raw === 'true';
}

export function writeBooleanFlag(
  key: string,
  value: boolean,
  storage: StorageLike | null = getDefaultStorage(),
): boolean {
  return writeStringPref(key, value ? '1' : '0', storage);
}

export function readNumberPref(
  key: string,
  fallback: number,
  clamp?: (value: number) => number,
  storage: StorageLike | null = getDefaultStorage(),
): number {
  const raw = readStringPref(key, storage);
  if (!raw) return fallback;
  const parsed = Number(raw);
  if (!Number.isFinite(parsed) || parsed <= 0) return fallback;
  return clamp ? clamp(parsed) : parsed;
}

export function writeNumberPref(
  key: string,
  value: number,
  storage: StorageLike | null = getDefaultStorage(),
): boolean {
  if (!Number.isFinite(value)) return false;
  return writeStringPref(key, String(value), storage);
}

export function readJsonPref<T>(
  key: string,
  storage: StorageLike | null = getDefaultStorage(),
): T | null {
  const raw = readStringPref(key, storage);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

export function writeJsonPref(
  key: string,
  value: unknown,
  storage: StorageLike | null = getDefaultStorage(),
): boolean {
  try {
    return writeStringPref(key, JSON.stringify(value), storage);
  } catch {
    return false;
  }
}

export function loadUiTheme(storage?: StorageLike | null): UiTheme {
  return readStringPref(PREF_KEYS.UI_THEME, storage) === 'light'
    ? 'light'
    : 'dark';
}

export function saveUiTheme(
  theme: UiTheme,
  storage?: StorageLike | null,
): boolean {
  return writeStringPref(PREF_KEYS.UI_THEME, theme, storage);
}

export function loadSidebarCollapsed(storage?: StorageLike | null): boolean {
  return readBooleanFlag(PREF_KEYS.SIDEBAR_COLLAPSED, false, storage);
}

export function saveSidebarCollapsed(
  collapsed: boolean,
  storage?: StorageLike | null,
): boolean {
  return writeBooleanFlag(PREF_KEYS.SIDEBAR_COLLAPSED, collapsed, storage);
}

export function loadSidebarWidth(
  viewportWidth?: number,
  storage?: StorageLike | null,
): number {
  const vw =
    viewportWidth ?? (typeof window !== 'undefined' ? window.innerWidth : 1440);
  return readNumberPref(
    PREF_KEYS.SIDEBAR_WIDTH,
    DEFAULT_SIDEBAR_WIDTH,
    (v) => clampSidebarWidth(v, vw),
    storage,
  );
}

export function saveSidebarWidth(
  width: number,
  storage?: StorageLike | null,
): boolean {
  return writeNumberPref(PREF_KEYS.SIDEBAR_WIDTH, width, storage);
}

const VALID_SIDEBAR_TABS = new Set<SidebarTabPreference>([
  'sessions',
  'constitution',
  'attachments',
  'console',
]);

export function loadSidebarTab(
  storage?: StorageLike | null,
): SidebarTabPreference {
  const saved = readStringPref(
    PREF_KEYS.SIDEBAR_TAB,
    storage,
  ) as SidebarTabPreference | null;
  if (saved && VALID_SIDEBAR_TABS.has(saved)) {
    return saved;
  }
  return 'sessions';
}

export function saveSidebarTab(
  tab: SidebarTabPreference,
  storage?: StorageLike | null,
): boolean {
  return writeStringPref(PREF_KEYS.SIDEBAR_TAB, tab, storage);
}

export function loadComposerHeight(
  viewportHeight?: number,
  storage?: StorageLike | null,
): number {
  const vh =
    viewportHeight ?? (typeof window !== 'undefined' ? window.innerHeight : 900);
  return readNumberPref(
    PREF_KEYS.COMPOSER_HEIGHT,
    DEFAULT_COMPOSER_HEIGHT,
    (v) => clampComposerHeight(v, vh),
    storage,
  );
}

export function saveComposerHeight(
  height: number,
  storage?: StorageLike | null,
): boolean {
  return writeNumberPref(PREF_KEYS.COMPOSER_HEIGHT, height, storage);
}

export function loadComposerCollapsed(storage?: StorageLike | null): boolean {
  return readBooleanFlag(PREF_KEYS.COMPOSER_COLLAPSED, false, storage);
}

export function saveComposerCollapsed(
  collapsed: boolean,
  storage?: StorageLike | null,
): boolean {
  return writeBooleanFlag(PREF_KEYS.COMPOSER_COLLAPSED, collapsed, storage);
}

export function loadPreviewSplitPct(storage?: StorageLike | null): number {
  return readNumberPref(
    PREF_KEYS.PREVIEW_SPLIT_PCT,
    DEFAULT_SPLIT_RATIO_PCT,
    (v) => clampSplitRatioPercent(v),
    storage,
  );
}

export function savePreviewSplitPct(
  pct: number,
  storage?: StorageLike | null,
): boolean {
  return writeNumberPref(PREF_KEYS.PREVIEW_SPLIT_PCT, pct, storage);
}

export function loadAudioPrefs(storage?: StorageLike | null): AudioPrefs {
  const parsed = readJsonPref<Partial<AudioPrefs>>(
    PREF_KEYS.AUDIO_PREFS,
    storage,
  );
  if (!parsed || typeof parsed !== 'object') {
    return { rate: DEFAULT_SPEECH_RATE, voiceByLang: {} };
  }
  const rate =
    typeof parsed.rate === 'number' &&
    SPEECH_RATE_OPTIONS.includes(
      parsed.rate as (typeof SPEECH_RATE_OPTIONS)[number],
    )
      ? parsed.rate
      : DEFAULT_SPEECH_RATE;
  return {
    rate,
    voiceByLang:
      parsed.voiceByLang &&
      typeof parsed.voiceByLang === 'object' &&
      !Array.isArray(parsed.voiceByLang)
        ? parsed.voiceByLang
        : {},
  };
}

export function saveAudioPrefs(
  prefs: AudioPrefs,
  storage?: StorageLike | null,
): boolean {
  return writeJsonPref(PREF_KEYS.AUDIO_PREFS, prefs, storage);
}
