export interface OfflineQueueItem<TPayload = Record<string, unknown>> {
  id: string;
  entityId: string;
  action: 'upsert' | 'delete' | 'sync';
  payload: TPayload;
  createdAt: number;
  attempts: number;
  lastError?: string;
}

export const OFFLINE_QUEUE_STORAGE_KEY = 'post_offline_queue_v1';
const MAX_QUEUE_SIZE = 100;

/** Appends or coalesces an offline mutation by entityId so repeated edits keep only the latest payload. */
export function enqueueQueueItem<TPayload>(
  queue: OfflineQueueItem<TPayload>[],
  item: Omit<OfflineQueueItem<TPayload>, 'attempts'>,
): OfflineQueueItem<TPayload>[] {
  const withoutExisting = queue.filter((q) => q.entityId !== item.entityId);
  const next: OfflineQueueItem<TPayload> = {
    ...item,
    attempts: 0,
  };
  return [next, ...withoutExisting].slice(0, MAX_QUEUE_SIZE);
}

/** Processes queued mutations sequentially, keeping failed items with incremented retry counts. */
export async function drainOfflineQueue<TPayload>(
  queue: OfflineQueueItem<TPayload>[],
  handler: (item: OfflineQueueItem<TPayload>) => Promise<void>,
  maxAttempts = 5,
): Promise<{
  processedCount: number;
  remaining: OfflineQueueItem<TPayload>[];
  droppedCount: number;
}> {
  let processedCount = 0;
  let droppedCount = 0;
  const remaining: OfflineQueueItem<TPayload>[] = [];

  for (const item of queue) {
    try {
      await handler(item);
      processedCount += 1;
    } catch (err) {
      const nextAttempts = item.attempts + 1;
      if (nextAttempts >= maxAttempts) {
        droppedCount += 1;
      } else {
        remaining.push({
          ...item,
          attempts: nextAttempts,
          lastError: err instanceof Error ? err.message : String(err),
        });
      }
    }
  }

  return { processedCount, remaining, droppedCount };
}

export function loadOfflineQueue<TPayload = Record<string, unknown>>(): OfflineQueueItem<TPayload>[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(OFFLINE_QUEUE_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as OfflineQueueItem<TPayload>[]) : [];
  } catch {
    return [];
  }
}

export function saveOfflineQueue<TPayload = Record<string, unknown>>(
  queue: OfflineQueueItem<TPayload>[],
): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(
      OFFLINE_QUEUE_STORAGE_KEY,
      JSON.stringify(queue.slice(0, MAX_QUEUE_SIZE)),
    );
  } catch {
    // Ignore storage quota errors safely
  }
}

export function clearOfflineQueue(): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(OFFLINE_QUEUE_STORAGE_KEY);
  } catch {
    // Ignore storage errors safely
  }
}
