export type BackdropKind = 'photo' | 'procedural' | 'gradient' | 'solid';
export type BackdropPool = 'all' | BackdropKind;
export type RotationMode = 'fixed' | 'interval' | 'on_open';
export type RotationIntervalSec = 30 | 60 | 300 | 900 | 3600;
export type ProceduralVariant =
  | 'editorial_glyphs'
  | 'dot_matrix'
  | 'research_citations'
  | 'typesetter_lines'
  | 'letterpress_radar'
  | 'ink_constellation';

export interface BackdropItem {
  id: string;
  titleAr: string;
  kind: BackdropKind;
  proceduralVariant?: ProceduralVariant;
  darkCss?: string;
  lightCss?: string;
  imageUrl?: string;
  pageUrl?: string;
  photographer?: string;
  license?: string;
  sourceLabel?: string;
  sourceType?: 'local' | 'bing' | 'wikimedia';
}

export interface BackdropPreferences {
  activeId: string;
  pool: BackdropPool;
  rotationMode: RotationMode;
  intervalSec: RotationIntervalSec;
  overlayDim: number;
  blurPx: number;
  paused: boolean;
}

export const BACKDROP_STORAGE_KEY = 'post_studio_backdrop_v1';

export const ROTATION_INTERVAL_OPTIONS: readonly RotationIntervalSec[] = [
  30, 60, 300, 900, 3600,
] as const;

export const STUDIO_BACKDROPS: readonly BackdropItem[] = [
  // Curated photographic wallpapers (local ES-imported assets via backdropMedia.ts)
  {
    id: 'photo_algiers_bay',
    titleAr: 'خليج الجزائر عند الغسق',
    kind: 'photo',
    sourceType: 'local',
  },
  {
    id: 'photo_sahara_twilight',
    titleAr: 'كثبان الصحراء وقت الغروب',
    kind: 'photo',
    sourceType: 'local',
  },
  {
    id: 'photo_atlas_mist',
    titleAr: 'جبال الأطلس في الضباب',
    kind: 'photo',
    sourceType: 'local',
  },
  {
    id: 'photo_newsroom_desk',
    titleAr: 'مكتب التحرير فجراً',
    kind: 'photo',
    sourceType: 'local',
  },
  {
    id: 'photo_library_shadows',
    titleAr: 'قاعة القراءة الحجرية',
    kind: 'photo',
    sourceType: 'local',
  },
  {
    id: 'photo_ink_paper',
    titleAr: 'ورق أرشيفي بضوء جانبي',
    kind: 'photo',
    sourceType: 'local',
  },

  // Calm editorial, writing & research-themed HiDPI Canvas 2D generative backdrops
  {
    id: 'proc_editorial_glyphs',
    titleAr: 'حروف ومخطوطات عربية',
    kind: 'procedural',
    proceduralVariant: 'editorial_glyphs',
  },
  {
    id: 'proc_dot_matrix',
    titleAr: 'مصفوفة النقاط الهادئة',
    kind: 'procedural',
    proceduralVariant: 'dot_matrix',
  },
  {
    id: 'proc_research_citations',
    titleAr: 'خريطة المراجع والتوثيق',
    kind: 'procedural',
    proceduralVariant: 'research_citations',
  },
  {
    id: 'proc_typesetter_lines',
    titleAr: 'سطور المحرر والمطبعة',
    kind: 'procedural',
    proceduralVariant: 'typesetter_lines',
  },
  {
    id: 'proc_letterpress_radar',
    titleAr: 'عدسة البحث والفهرسة',
    kind: 'procedural',
    proceduralVariant: 'letterpress_radar',
  },
  {
    id: 'proc_ink_constellation',
    titleAr: 'كوكبة النقاط والحبر',
    kind: 'procedural',
    proceduralVariant: 'ink_constellation',
  },

  // Curated gradients
  {
    id: 'grad_midnight_slate',
    titleAr: 'تدرج السليت الليلي',
    kind: 'gradient',
    darkCss:
      'radial-gradient(120% 90% at 18% 12%, #2B3445 0%, #191E28 48%, #101319 100%)',
    lightCss:
      'radial-gradient(120% 90% at 18% 12%, #FFFFFF 0%, #EDF0F4 52%, #DDE3EC 100%)',
  },
  {
    id: 'grad_desert_dusk',
    titleAr: 'تدرج غسق الصحراء',
    kind: 'gradient',
    darkCss:
      'linear-gradient(160deg, #161820 0%, #242126 52%, #3D2B24 100%)',
    lightCss:
      'linear-gradient(160deg, #FAF8F5 0%, #EFEAE2 54%, #E3D7C8 100%)',
  },
  {
    id: 'grad_nordic_steel',
    titleAr: 'تدرج الفولاذ الهادئ',
    kind: 'gradient',
    darkCss:
      'linear-gradient(135deg, #15181C 0%, #222931 55%, #161B21 100%)',
    lightCss:
      'linear-gradient(135deg, #F8F9FA 0%, #E7ECF0 55%, #F2F4F6 100%)',
  },
  {
    id: 'grad_algiers_indigo',
    titleAr: 'تدرج نيلي المتوسط',
    kind: 'gradient',
    darkCss:
      'radial-gradient(110% 85% at 82% 88%, #283A56 0%, #161D2C 52%, #0F1219 100%)',
    lightCss:
      'radial-gradient(110% 85% at 82% 88%, #D6E1F0 0%, #ECEFF4 52%, #F8F9FA 100%)',
  },

  // Curated flat solids
  {
    id: 'solid_default',
    titleAr: 'اللون الأساسي للمنصة',
    kind: 'solid',
    darkCss: '#18181B',
    lightCss: '#F6F6F5',
  },
  {
    id: 'solid_obsidian_ink',
    titleAr: 'حبر الليل العميق',
    kind: 'solid',
    darkCss: '#0E1014',
    lightCss: '#ECEDE9',
  },
  {
    id: 'solid_warm_archive',
    titleAr: 'رمادي الأرشيف الدافئ',
    kind: 'solid',
    darkCss: '#1F1D1B',
    lightCss: '#F3EFE8',
  },
] as const;

export const DEFAULT_BACKDROP_PREFS: BackdropPreferences = {
  activeId: 'photo_algiers_bay',
  pool: 'photo',
  rotationMode: 'on_open',
  intervalSec: 300,
  overlayDim: 38,
  blurPx: 0,
  paused: false,
};

const VALID_POOLS = new Set<BackdropPool>([
  'all',
  'photo',
  'procedural',
  'gradient',
  'solid',
]);
const VALID_MODES = new Set<RotationMode>(['fixed', 'interval', 'on_open']);
const VALID_INTERVALS = new Set<number>(ROTATION_INTERVAL_OPTIONS);
const VALID_IDS = new Set<string>(STUDIO_BACKDROPS.map((b) => b.id));
const REMOTE_ID_REGEX = /^(bing|wiki)_[A-Za-z0-9_-]{3,40}$/;

function clampNumber(value: unknown, min: number, max: number, fallback: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  return Math.min(max, Math.max(min, Math.round(value)));
}

export function getSafeExternalHttpsUrl(rawUrl?: string): string | null {
  if (typeof rawUrl !== 'string') return null;
  const trimmed = rawUrl.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:') return null;
    if (!parsed.hostname || parsed.hostname.includes(' ')) return null;
    return parsed.toString();
  } catch {
    return null;
  }
}

export function isRemoteBackdropId(id: string): boolean {
  return REMOTE_ID_REGEX.test(id);
}

export function getAllBackdrops(
  remoteBackdrops: readonly BackdropItem[] = [],
): BackdropItem[] {
  if (remoteBackdrops.length === 0) return [...STUDIO_BACKDROPS];
  const seen = new Set<string>(STUDIO_BACKDROPS.map((item) => item.id));
  const safeRemote: BackdropItem[] = [];
  for (const item of remoteBackdrops) {
    if (!item || item.kind !== 'photo') continue;
    if (seen.has(item.id)) continue;
    if (!getSafeExternalHttpsUrl(item.imageUrl)) continue;
    seen.add(item.id);
    safeRemote.push(item);
  }
  if (safeRemote.length === 0) return [...STUDIO_BACKDROPS];
  const localPhotos = STUDIO_BACKDROPS.filter((item) => item.kind === 'photo');
  const others = STUDIO_BACKDROPS.filter((item) => item.kind !== 'photo');
  return [...safeRemote, ...localPhotos, ...others];
}

export function getBackdropsByPool(
  pool: BackdropPool,
  remoteBackdrops: readonly BackdropItem[] = [],
): BackdropItem[] {
  const catalog = getAllBackdrops(remoteBackdrops);
  if (pool === 'all') return catalog;
  if (pool === 'gradient') {
    return catalog.filter(
      (item) => item.kind === 'gradient' || item.kind === 'solid',
    );
  }
  return catalog.filter((item) => item.kind === pool);
}

export function getBackdropById(
  id: string,
  remoteBackdrops: readonly BackdropItem[] = [],
): BackdropItem {
  const catalog = getAllBackdrops(remoteBackdrops);
  return catalog.find((item) => item.id === id) ?? STUDIO_BACKDROPS[0];
}

export function pickAdjacentBackdropId(
  currentId: string,
  pool: BackdropPool,
  step: 1 | -1,
  remoteBackdrops: readonly BackdropItem[] = [],
): string {
  const candidates = getBackdropsByPool(pool, remoteBackdrops);
  if (candidates.length === 0) return STUDIO_BACKDROPS[0].id;
  if (candidates.length === 1) return candidates[0].id;

  const idx = candidates.findIndex((item) => item.id === currentId);
  if (idx === -1) {
    return step === 1 ? candidates[0].id : candidates[candidates.length - 1].id;
  }
  const nextIdx = (idx + step + candidates.length) % candidates.length;
  return candidates[nextIdx].id;
}

export function pickNextOnOpenBackdropId(
  currentId: string,
  pool: BackdropPool,
  randomValue = Math.random(),
  remoteBackdrops: readonly BackdropItem[] = [],
): string {
  const candidates = getBackdropsByPool(pool, remoteBackdrops);
  if (candidates.length === 0) return STUDIO_BACKDROPS[0].id;
  if (candidates.length === 1) return candidates[0].id;

  const filtered = candidates.filter((item) => item.id !== currentId);
  const safePool = filtered.length > 0 ? filtered : candidates;
  const normalized = Number.isFinite(randomValue)
    ? Math.min(0.999999, Math.max(0, randomValue))
    : 0;
  return safePool[Math.floor(normalized * safePool.length)].id;
}

export function sanitizeBackdropPrefs(raw: unknown): BackdropPreferences {
  if (!raw || typeof raw !== 'object') {
    return { ...DEFAULT_BACKDROP_PREFS };
  }
  const input = raw as Partial<Record<keyof BackdropPreferences, unknown>>;
  const activeId =
    typeof input.activeId === 'string' &&
    (VALID_IDS.has(input.activeId) || isRemoteBackdropId(input.activeId))
      ? input.activeId
      : DEFAULT_BACKDROP_PREFS.activeId;
  const pool =
    typeof input.pool === 'string' && VALID_POOLS.has(input.pool as BackdropPool)
      ? (input.pool as BackdropPool)
      : DEFAULT_BACKDROP_PREFS.pool;
  const rotationMode =
    typeof input.rotationMode === 'string' &&
    VALID_MODES.has(input.rotationMode as RotationMode)
      ? (input.rotationMode as RotationMode)
      : DEFAULT_BACKDROP_PREFS.rotationMode;
  const intervalSec =
    typeof input.intervalSec === 'number' &&
    VALID_INTERVALS.has(input.intervalSec)
      ? (input.intervalSec as RotationIntervalSec)
      : DEFAULT_BACKDROP_PREFS.intervalSec;

  return {
    activeId,
    pool,
    rotationMode,
    intervalSec,
    overlayDim: clampNumber(
      input.overlayDim,
      0,
      75,
      DEFAULT_BACKDROP_PREFS.overlayDim,
    ),
    blurPx: clampNumber(input.blurPx, 0, 12, DEFAULT_BACKDROP_PREFS.blurPx),
    paused: typeof input.paused === 'boolean' ? input.paused : false,
  };
}

export function loadBackdropPrefs(
  storage?: Pick<Storage, 'getItem'>,
): BackdropPreferences {
  const target =
    storage ?? (typeof window !== 'undefined' ? window.localStorage : undefined);
  if (!target) return { ...DEFAULT_BACKDROP_PREFS };
  try {
    const raw = target.getItem(BACKDROP_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_BACKDROP_PREFS };
    return sanitizeBackdropPrefs(JSON.parse(raw));
  } catch {
    return { ...DEFAULT_BACKDROP_PREFS };
  }
}

export function saveBackdropPrefs(
  prefs: BackdropPreferences,
  storage?: Pick<Storage, 'setItem'>,
): void {
  const target =
    storage ?? (typeof window !== 'undefined' ? window.localStorage : undefined);
  if (!target) return;
  try {
    target.setItem(BACKDROP_STORAGE_KEY, JSON.stringify(prefs));
  } catch {
    // Ignore storage quota or private browsing errors
  }
}

export function formatIntervalLabel(sec: RotationIntervalSec): string {
  switch (sec) {
    case 30:
      return '30 ث';
    case 60:
      return '1 د';
    case 300:
      return '5 د';
    case 900:
      return '15 د';
    case 3600:
      return '1 س';
  }
}

export function formatPoolLabel(pool: BackdropPool): string {
  switch (pool) {
    case 'all':
      return 'الكل';
    case 'photo':
      return 'الصور';
    case 'procedural':
      return 'المبرمجة';
    case 'gradient':
    case 'solid':
      return 'الألوان والتدرجات';
  }
}
