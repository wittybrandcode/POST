import { buildByokHeaders } from './byokStorage';

let inMemoryAccessKey = '';
const listeners = new Set<() => void>();

export function getInMemoryAccessKey(): string {
  return inMemoryAccessKey;
}

export function setInMemoryAccessKey(nextKey: string): void {
  inMemoryAccessKey = nextKey.trim();
}

export function buildAuthorizedHeaders(
  extra: Record<string, string> = {},
): Record<string, string> {
  const byokHeaders = buildByokHeaders();
  if (!inMemoryAccessKey) {
    return {
      ...byokHeaders,
      ...extra,
    };
  }
  return {
    ...byokHeaders,
    ...extra,
    'x-editorial-token': inMemoryAccessKey,
  };
}

export function subscribeAccessGateRequired(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function notifyAccessGateRequired(): void {
  for (const listener of listeners) {
    listener();
  }
}
