import type { ByokProfile, ByokProviderId } from './byokStorage';

export type ProviderErrorCode =
  | 'ok'
  | 'invalid_key'
  | 'quota_exceeded'
  | 'model_unavailable'
  | 'local_blocked'
  | 'local_offline'
  | 'bad_request'
  | 'missing_key'
  | 'timeout'
  | 'network'
  | 'server_error';

export type KeyHealthStatus =
  | 'verified'
  | 'invalid'
  | 'quota'
  | 'model_error'
  | 'offline'
  | 'unverified';

export interface KeyHealthMeta {
  status: KeyHealthStatus;
  lastCheckedAt: number;
  latencyMs?: number;
  modelsCount?: number;
  lastError?: string;
  lastModel?: string;
}

export interface ConnectProviderResponse {
  ok: boolean;
  configured: boolean;
  errorCode: ProviderErrorCode;
  provider: ByokProviderId;
  selectedModel?: string;
  latencyMs?: number;
  models: string[];
  editorialModelsCount: number;
  totalModelsCount: number;
  message: string;
}

export const KEY_HEALTH_STORAGE_KEY = 'post_key_health_v1';

/** Displays a safe masked preview of an API key (never revealing the full secret). */
export function maskApiKey(rawKey: string): string {
  const key = rawKey.trim();
  if (!key) return 'بدون مفتاح (محلي)';
  if (key.length <= 10) return '••••••';
  return `${key.slice(0, 4)}••••${key.slice(-4)}`;
}

/**
 * Generates a short deterministic non-reversible fingerprint so health metadata
 * can be keyed in localStorage without storing plaintext secrets.
 */
export function buildConnectionFingerprint(
  provider: string,
  baseUrl: string,
  apiKey: string,
): string {
  const input = `${provider.trim().toLowerCase()}|${baseUrl.trim().replace(/\/+$/, '')}|${apiKey.trim()}`;
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b1;
  for (let i = 0; i < input.length; i += 1) {
    const ch = input.charCodeAt(i);
    h1 ^= ch;
    h1 = Math.imul(h1, 0x01000193) >>> 0;
    h2 ^= ch + (i << 1);
    h2 = Math.imul(h2, 0x85ebca6b) >>> 0;
  }
  return `conn_${h1.toString(16).padStart(8, '0')}${h2.toString(16).padStart(8, '0')}`;
}

export function mapErrorCodeToHealthStatus(
  errorCode: ProviderErrorCode | undefined,
  httpStatus?: number,
): KeyHealthStatus {
  if (errorCode === 'ok') return 'verified';
  if (errorCode === 'invalid_key' || httpStatus === 401 || httpStatus === 403) {
    return 'invalid';
  }
  if (errorCode === 'quota_exceeded' || httpStatus === 429) return 'quota';
  if (errorCode === 'model_unavailable' || errorCode === 'bad_request') {
    return 'model_error';
  }
  if (
    errorCode === 'local_offline' ||
    errorCode === 'local_blocked' ||
    errorCode === 'network' ||
    errorCode === 'timeout'
  ) {
    return 'offline';
  }
  return 'unverified';
}

export function upsertSavedProfile(
  profiles: ByokProfile[],
  incoming: Omit<ByokProfile, 'id' | 'updatedAt'> & { id?: string },
  maxProfiles: number,
): { profiles: ByokProfile[]; activeId: string } {
  const normBase = (incoming.baseUrl ?? '').trim().replace(/\/+$/, '');
  const normKey = incoming.apiKey.trim();
  const existingIdx = profiles.findIndex(
    (p) =>
      p.provider === incoming.provider &&
      (p.baseUrl ?? '').trim().replace(/\/+$/, '') === normBase &&
      p.apiKey.trim() === normKey,
  );

  const now = Date.now();
  if (existingIdx >= 0) {
    const existing = profiles[existingIdx];
    const updated: ByokProfile = {
      ...existing,
      label: incoming.label.trim() || existing.label,
      model: incoming.model?.trim() || existing.model,
      baseUrl: normBase || undefined,
      updatedAt: now,
    };
    const rest = profiles.filter((_, i) => i !== existingIdx);
    return {
      profiles: [updated, ...rest].slice(0, maxProfiles),
      activeId: updated.id,
    };
  }

  const created: ByokProfile = {
    id: incoming.id || `conn_${now}_${Math.random().toString(36).slice(2, 6)}`,
    label: incoming.label.trim() || incoming.provider,
    provider: incoming.provider,
    apiKey: normKey,
    baseUrl: normBase || undefined,
    model: incoming.model?.trim() || undefined,
    updatedAt: now,
  };
  return {
    profiles: [created, ...profiles].slice(0, maxProfiles),
    activeId: created.id,
  };
}

export function loadKeyHealthMap(): Record<string, KeyHealthMeta> {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage.getItem(KEY_HEALTH_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    return parsed as Record<string, KeyHealthMeta>;
  } catch {
    return {};
  }
}

export function saveKeyHealthMap(map: Record<string, KeyHealthMeta>): void {
  if (typeof window === 'undefined') return;
  try {
    const entries = Object.entries(map).slice(-60);
    window.localStorage.setItem(
      KEY_HEALTH_STORAGE_KEY,
      JSON.stringify(Object.fromEntries(entries)),
    );
  } catch {
    // Ignore storage quota errors safely
  }
}

export function clearKeyHealthMap(): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(KEY_HEALTH_STORAGE_KEY);
  } catch {
    // Ignore storage errors safely
  }
}
