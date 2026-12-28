import type { EditorialRuleFile, GovernanceLayerId } from '../types/editorial';
import { clampString, sanitizeFirestoreId } from './cloudSync';

export const RULES_CLOUD_LIMITS = {
  disabledRuleIdsMax: 200,
  ruleIdMax: 128,
  originalRuleIdMax: 160,
  filenameMax: 160,
  relativePathMax: 240,
  layerLabelMax: 120,
  titleMax: 240,
  contentMax: 120000,
  customRulesListLimit: 50,
  editedRulesListLimit: 100,
} as const;

export const RULES_STATE_DOC_ID = 'default';

const VALID_LAYERS = new Set<GovernanceLayerId>([
  '05_legal',
  '02_editorial',
  '03_operational',
  '01_strategic',
  '00_governance',
  '07_brand',
  '04_visual',
  '06_analytical',
  'custom',
]);

export interface CloudRulesStatePayload {
  ownerId: string;
  id: string;
  disabledRuleIds: string[];
  clientUpdatedAt: number;
}

export interface CloudCustomRulePayload {
  ownerId: string;
  id: string;
  originalRuleId: string;
  filename: string;
  relativePath: string;
  layerId: GovernanceLayerId;
  layerLabel: string;
  priority: number;
  title: string;
  content: string;
  enabled: boolean;
  clientUpdatedAt: number;
}

export interface CloudEditedRulePayload {
  ownerId: string;
  id: string;
  originalRuleId: string;
  content: string;
  clientUpdatedAt: number;
}

/**
 * Deterministic safe Firestore document ID for a rule ID (handles dots/slashes cleanly
 * without collisions by appending a tiny stable hash when characters are sanitized).
 */
export function toCloudRuleDocId(rawRuleId: string): string {
  const sanitized = sanitizeFirestoreId(rawRuleId, 'rule');
  if (sanitized === rawRuleId) {
    return sanitized;
  }
  let hash = 2166136261;
  for (let i = 0; i < rawRuleId.length; i += 1) {
    hash ^= rawRuleId.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  const suffix = (hash >>> 0).toString(36).slice(0, 7);
  const head = sanitized.slice(0, Math.max(1, RULES_CLOUD_LIMITS.ruleIdMax - suffix.length - 1));
  return `${head}_${suffix}`;
}

export function buildCloudRulesStatePayload(
  ownerId: string,
  disabledRuleIds: string[],
  clientUpdatedAt: number,
): CloudRulesStatePayload {
  const uniqueBounded = Array.from(
    new Set(
      disabledRuleIds
        .map((id) => clampString(id, RULES_CLOUD_LIMITS.ruleIdMax).trim())
        .filter(Boolean),
    ),
  ).slice(0, RULES_CLOUD_LIMITS.disabledRuleIdsMax);

  return {
    ownerId: sanitizeFirestoreId(ownerId, 'uid'),
    id: RULES_STATE_DOC_ID,
    disabledRuleIds: uniqueBounded,
    clientUpdatedAt: Math.max(0, Math.floor(clientUpdatedAt || Date.now())),
  };
}

export function buildCloudCustomRulePayload(
  ownerId: string,
  rule: EditorialRuleFile,
): CloudCustomRulePayload {
  const safeLayer: GovernanceLayerId = VALID_LAYERS.has(rule.layerId)
    ? rule.layerId
    : 'custom';
  const originalRuleId = clampString(
    rule.id || rule.filename || 'custom_rule',
    RULES_CLOUD_LIMITS.originalRuleIdMax,
  );
  return {
    ownerId: sanitizeFirestoreId(ownerId, 'uid'),
    id: toCloudRuleDocId(originalRuleId),
    originalRuleId,
    filename: clampString(rule.filename || 'custom.md', RULES_CLOUD_LIMITS.filenameMax),
    relativePath: clampString(
      rule.relativePath || rule.filename || 'custom.md',
      RULES_CLOUD_LIMITS.relativePathMax,
    ),
    layerId: safeLayer,
    layerLabel: clampString(rule.layerLabel || 'قواعد مخصصة', RULES_CLOUD_LIMITS.layerLabelMax),
    priority: Number.isFinite(rule.priority) ? Math.floor(rule.priority) : 99,
    title: clampString((rule.title || rule.filename || 'قاعدة مخصصة').trim(), RULES_CLOUD_LIMITS.titleMax),
    content: clampString(rule.content, RULES_CLOUD_LIMITS.contentMax),
    enabled: Boolean(rule.enabled),
    clientUpdatedAt: Math.max(0, Math.floor(rule.updatedAt || Date.now())),
  };
}

export function buildCloudEditedRulePayload(
  ownerId: string,
  originalRuleId: string,
  content: string,
  clientUpdatedAt: number,
): CloudEditedRulePayload {
  const safeOriginalId = clampString(originalRuleId, RULES_CLOUD_LIMITS.originalRuleIdMax);
  return {
    ownerId: sanitizeFirestoreId(ownerId, 'uid'),
    id: toCloudRuleDocId(safeOriginalId),
    originalRuleId: safeOriginalId,
    content: clampString(content, RULES_CLOUD_LIMITS.contentMax),
    clientUpdatedAt: Math.max(0, Math.floor(clientUpdatedAt || Date.now())),
  };
}

export function cloudCustomRuleToLocal(doc: CloudCustomRulePayload): EditorialRuleFile {
  return {
    id: doc.originalRuleId || doc.id,
    filename: doc.filename,
    relativePath: doc.relativePath || doc.filename,
    layerId: VALID_LAYERS.has(doc.layerId) ? doc.layerId : 'custom',
    layerLabel: doc.layerLabel || 'قواعد مخصصة',
    priority: Number.isFinite(doc.priority) ? Math.floor(doc.priority) : 99,
    title: doc.title || doc.filename,
    content: doc.content,
    enabled: Boolean(doc.enabled),
    isDefault: false,
    updatedAt: Number(doc.clientUpdatedAt || Date.now()),
  };
}

export function mergeCustomRules(
  localRules: EditorialRuleFile[],
  cloudRules: CloudCustomRulePayload[],
): EditorialRuleFile[] {
  const byId = new Map<string, EditorialRuleFile>();
  for (const rule of localRules) {
    byId.set(rule.id, rule);
  }
  for (const remote of cloudRules) {
    const incoming = cloudCustomRuleToLocal(remote);
    const existing = byId.get(incoming.id);
    if (!existing || incoming.updatedAt > existing.updatedAt) {
      byId.set(incoming.id, incoming);
    }
  }
  return Array.from(byId.values()).sort((a, b) => a.priority - b.priority || b.updatedAt - a.updatedAt);
}

export function mergeEditedRules(
  localEdited: Record<string, string>,
  localTimestamps: Record<string, number>,
  cloudEdited: CloudEditedRulePayload[],
): { edited: Record<string, string>; timestamps: Record<string, number> } {
  const nextEdited: Record<string, string> = { ...localEdited };
  const nextTimestamps: Record<string, number> = { ...localTimestamps };

  for (const remote of cloudEdited) {
    const key = remote.originalRuleId || remote.id;
    const localTs = nextTimestamps[key] ?? 0;
    if (!(key in nextEdited) || remote.clientUpdatedAt > localTs) {
      nextEdited[key] = remote.content;
      nextTimestamps[key] = remote.clientUpdatedAt;
    }
  }

  return { edited: nextEdited, timestamps: nextTimestamps };
}
