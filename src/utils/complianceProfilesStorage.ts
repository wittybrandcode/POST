import {
  COMPLIANCE_PROFILES,
  COMPLIANCE_PROFILE_MAP,
  DEFAULT_COMPLIANCE_PROFILE_ID,
  type ComplianceCategory,
  type ComplianceProfileDefinition,
  type ComplianceProfileId,
} from './complianceAuditor';

export const CUSTOM_COMPLIANCE_PROFILES_STORAGE_KEY =
  'post_custom_compliance_profiles_v1';
export const ACTIVE_COMPLIANCE_PROFILE_STORAGE_KEY =
  'post_active_compliance_profile_v1';

export const MAX_CUSTOM_COMPLIANCE_PROFILES = 30;
export const MAX_CUSTOM_FORBIDDEN_PHRASES = 25;

const ORDERED_CATEGORIES: readonly ComplianceCategory[] = [
  'redline',
  'lexicon',
  'accuracy',
  'independence',
  'craft',
];

/**
 * Normalizes any 5 non-negative category weights into integers summing to exactly 100
 * using the largest-remainder method.
 */
export function normalizeProfileWeights(
  weights: Record<ComplianceCategory, number>,
): Record<ComplianceCategory, number> {
  const sanitized = ORDERED_CATEGORIES.map((cat) => {
    const raw = Number(weights[cat]);
    return Number.isFinite(raw) && raw > 0 ? raw : 0;
  });
  const total = sanitized.reduce((a, b) => a + b, 0);

  if (total <= 0) {
    return {
      redline: 25,
      lexicon: 20,
      accuracy: 25,
      independence: 15,
      craft: 15,
    };
  }

  const exact = sanitized.map((v) => (v / total) * 100);
  const floored = exact.map((v) => Math.floor(v));
  let remainder = 100 - floored.reduce((a, b) => a + b, 0);

  const byFraction = exact
    .map((v, idx) => ({ idx, frac: v - Math.floor(v) }))
    .sort((a, b) => b.frac - a.frac);

  for (let i = 0; i < byFraction.length && remainder > 0; i++) {
    floored[byFraction[i].idx] += 1;
    remainder -= 1;
  }

  return {
    redline: floored[0],
    lexicon: floored[1],
    accuracy: floored[2],
    independence: floored[3],
    craft: floored[4],
  };
}

export function parseCustomForbiddenPhrases(raw: string): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const part of raw.split(/[\n،,;]+/)) {
    const clean = part.trim().slice(0, 80);
    if (clean.length < 2) continue;
    const key = clean.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(clean);
    if (out.length >= MAX_CUSTOM_FORBIDDEN_PHRASES) break;
  }
  return out;
}

export interface CustomComplianceDraft {
  id?: string;
  labelAr: string;
  shortLabelAr?: string;
  descriptionAr?: string;
  weights: Record<ComplianceCategory, number>;
  warnPenalty?: number;
  errorPenalty?: number;
  forbiddenPhrasesRaw?: string;
  forbiddenPhrases?: string[];
  customPhraseSeverity?: 'warn' | 'error';
  guidanceNoteAr?: string;
}

function clampNumber(val: number, min: number, max: number, fallback: number): number {
  if (!Number.isFinite(val)) return fallback;
  return Math.max(min, Math.min(max, Math.round(val)));
}

export function createCustomComplianceProfile(
  draft: CustomComplianceDraft,
): ComplianceProfileDefinition {
  const labelAr = draft.labelAr.trim().slice(0, 60);
  if (!labelAr) {
    throw new Error('اسم ملف الامتثال مطلوب.');
  }

  const shortCandidate = (draft.shortLabelAr ?? '').trim();
  const shortLabelAr = (shortCandidate || labelAr).slice(0, 22);
  const descriptionAr =
    (draft.descriptionAr ?? '').trim().slice(0, 180) ||
    'ملف امتثال تحريري مخصّص بأوزان ومعايير يحددها المحرر يدوياً.';

  const id =
    draft.id && draft.id.startsWith('custom_')
      ? draft.id
      : `custom_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;

  const forbiddenPhrases = Array.isArray(draft.forbiddenPhrases)
    ? parseCustomForbiddenPhrases(draft.forbiddenPhrases.join('\n'))
    : draft.forbiddenPhrasesRaw
      ? parseCustomForbiddenPhrases(draft.forbiddenPhrasesRaw)
      : [];

  return {
    id,
    labelAr,
    shortLabelAr,
    descriptionAr,
    categoryId: 'custom',
    weights: normalizeProfileWeights(draft.weights),
    warnPenalty: clampNumber(Number(draft.warnPenalty), 1, 15, 5),
    errorPenalty: clampNumber(Number(draft.errorPenalty), 5, 35, 16),
    isCustom: true,
    forbiddenPhrases: forbiddenPhrases.length > 0 ? forbiddenPhrases : undefined,
    customPhraseSeverity: draft.customPhraseSeverity === 'error' ? 'error' : 'warn',
    guidanceNoteAr: (draft.guidanceNoteAr ?? '').trim().slice(0, 200) || undefined,
  };
}

function isValidStoredProfile(val: unknown): val is ComplianceProfileDefinition {
  if (!val || typeof val !== 'object') return false;
  const obj = val as Partial<ComplianceProfileDefinition>;
  if (typeof obj.id !== 'string' || !obj.id.startsWith('custom_')) return false;
  if (typeof obj.labelAr !== 'string' || !obj.labelAr.trim()) return false;
  if (!obj.weights || typeof obj.weights !== 'object') return false;
  return true;
}

export function loadCustomComplianceProfiles(): ComplianceProfileDefinition[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(CUSTOM_COMPLIANCE_PROFILES_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(isValidStoredProfile)
      .slice(0, MAX_CUSTOM_COMPLIANCE_PROFILES)
      .map((p) =>
        createCustomComplianceProfile({
          id: p.id,
          labelAr: p.labelAr,
          shortLabelAr: p.shortLabelAr,
          descriptionAr: p.descriptionAr,
          weights: p.weights,
          warnPenalty: p.warnPenalty,
          errorPenalty: p.errorPenalty,
          forbiddenPhrases: p.forbiddenPhrases,
          customPhraseSeverity: p.customPhraseSeverity,
          guidanceNoteAr: p.guidanceNoteAr,
        }),
      );
  } catch {
    return [];
  }
}

export function saveCustomComplianceProfiles(
  profiles: readonly ComplianceProfileDefinition[],
): void {
  if (typeof window === 'undefined') return;
  try {
    const sanitized = profiles
      .filter((p) => p.isCustom && p.id.startsWith('custom_'))
      .slice(0, MAX_CUSTOM_COMPLIANCE_PROFILES);
    window.localStorage.setItem(
      CUSTOM_COMPLIANCE_PROFILES_STORAGE_KEY,
      JSON.stringify(sanitized),
    );
  } catch {
    // Ignore storage quota / sandboxed errors
  }
}

export function getAllComplianceProfiles(
  customProfiles: readonly ComplianceProfileDefinition[] = [],
): ComplianceProfileDefinition[] {
  return [...customProfiles, ...COMPLIANCE_PROFILES];
}

export function resolveComplianceProfileById(
  id: string | undefined | null,
  customProfiles: readonly ComplianceProfileDefinition[] = [],
): ComplianceProfileDefinition {
  if (id) {
    const customMatch = customProfiles.find((p) => p.id === id);
    if (customMatch) return customMatch;
    const builtInMatch = COMPLIANCE_PROFILE_MAP[id];
    if (builtInMatch) return builtInMatch;
  }
  return COMPLIANCE_PROFILE_MAP[DEFAULT_COMPLIANCE_PROFILE_ID];
}

export function loadActiveComplianceProfileId(
  customProfiles: readonly ComplianceProfileDefinition[] = [],
): ComplianceProfileId {
  if (typeof window === 'undefined') return DEFAULT_COMPLIANCE_PROFILE_ID;
  try {
    const raw = window.localStorage.getItem(ACTIVE_COMPLIANCE_PROFILE_STORAGE_KEY);
    if (!raw) return DEFAULT_COMPLIANCE_PROFILE_ID;
    return resolveComplianceProfileById(raw, customProfiles).id;
  } catch {
    return DEFAULT_COMPLIANCE_PROFILE_ID;
  }
}

export function saveActiveComplianceProfileId(id: ComplianceProfileId): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(ACTIVE_COMPLIANCE_PROFILE_STORAGE_KEY, id);
  } catch {
    // Ignore storage quota / sandboxed errors
  }
}

export const COMPLIANCE_PROFILES_PACK_SCHEMA = 'post_compliance_profiles_v1';
export const COMPLIANCE_PROFILES_UPDATED_EVENT = 'post:compliance-profiles-updated';

export interface ComplianceProfilesExportPack {
  schema: typeof COMPLIANCE_PROFILES_PACK_SCHEMA;
  exportedAt: string;
  profiles: ComplianceProfileDefinition[];
}

export function exportCustomComplianceProfilesJson(
  profiles: readonly ComplianceProfileDefinition[],
  exportedAt = new Date().toISOString(),
): string {
  const sanitized = profiles
    .filter((p) => p.isCustom && p.id.startsWith('custom_'))
    .slice(0, MAX_CUSTOM_COMPLIANCE_PROFILES);
  const pack: ComplianceProfilesExportPack = {
    schema: COMPLIANCE_PROFILES_PACK_SCHEMA,
    exportedAt,
    profiles: sanitized,
  };
  return JSON.stringify(pack, null, 2);
}

export function sanitizeIncomingCustomProfiles(
  rawList: unknown,
): ComplianceProfileDefinition[] {
  if (!Array.isArray(rawList)) return [];
  const out: ComplianceProfileDefinition[] = [];
  for (const item of rawList) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as Partial<ComplianceProfileDefinition>;
    if (typeof obj.labelAr !== 'string' || !obj.labelAr.trim()) continue;
    if (!obj.weights || typeof obj.weights !== 'object') continue;
    try {
      out.push(
        createCustomComplianceProfile({
          id: typeof obj.id === 'string' && obj.id.startsWith('custom_') ? obj.id : undefined,
          labelAr: obj.labelAr,
          shortLabelAr: obj.shortLabelAr,
          descriptionAr: obj.descriptionAr,
          weights: obj.weights,
          warnPenalty: obj.warnPenalty,
          errorPenalty: obj.errorPenalty,
          forbiddenPhrases: Array.isArray(obj.forbiddenPhrases)
            ? obj.forbiddenPhrases.filter((x): x is string => typeof x === 'string')
            : undefined,
          customPhraseSeverity: obj.customPhraseSeverity,
          guidanceNoteAr: obj.guidanceNoteAr,
        }),
      );
    } catch {
      // Skip malformed entries
    }
    if (out.length >= MAX_CUSTOM_COMPLIANCE_PROFILES) break;
  }
  return out;
}

export function mergeCustomComplianceProfiles(
  localProfiles: readonly ComplianceProfileDefinition[],
  incomingProfiles: readonly ComplianceProfileDefinition[],
): ComplianceProfileDefinition[] {
  const byId = new Map<string, ComplianceProfileDefinition>();
  for (const p of localProfiles) {
    if (p.isCustom && p.id.startsWith('custom_')) byId.set(p.id, p);
  }
  for (const p of incomingProfiles) {
    if (p.isCustom && p.id.startsWith('custom_')) byId.set(p.id, p);
  }
  return Array.from(byId.values()).slice(0, MAX_CUSTOM_COMPLIANCE_PROFILES);
}

export function importCustomComplianceProfilesJson(
  rawJson: string,
):
  | { ok: true; profiles: ComplianceProfileDefinition[] }
  | { ok: false; error: string } {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJson);
  } catch {
    return { ok: false, error: 'تعذّر قراءة ملف JSON — يرجى التأكد من سلامة التنسيق.' };
  }

  let candidateList: unknown = null;
  if (Array.isArray(parsed)) {
    candidateList = parsed;
  } else if (parsed && typeof parsed === 'object') {
    const obj = parsed as Partial<ComplianceProfilesExportPack>;
    if (obj.schema && obj.schema !== COMPLIANCE_PROFILES_PACK_SCHEMA) {
      return {
        ok: false,
        error: 'إصدار حزمة ملفات الامتثال غير متوافق مع هذه النسخة.',
      };
    }
    candidateList = obj.profiles;
  }

  const sanitized = sanitizeIncomingCustomProfiles(candidateList);
  if (sanitized.length === 0) {
    return {
      ok: false,
      error: 'لم يُعثر على ملفات امتثال صالحة داخل هذا الملف.',
    };
  }
  return { ok: true, profiles: sanitized };
}
