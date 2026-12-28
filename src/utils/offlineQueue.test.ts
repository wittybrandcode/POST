import assert from 'node:assert/strict';
import test from 'node:test';
import { drainOfflineQueue, enqueueQueueItem } from './offlineQueue.ts';

test('enqueueQueueItem coalesces repeated mutations for the same entityId', () => {
  let queue = enqueueQueueItem([], {
    id: 'q1',
    entityId: 'session-1',
    action: 'upsert',
    payload: { title: 'Draft v1' },
    createdAt: 100,
  });
  queue = enqueueQueueItem(queue, {
    id: 'q2',
    entityId: 'session-1',
    action: 'upsert',
    payload: { title: 'Draft v2' },
    createdAt: 200,
  });
  assert.equal(queue.length, 1);
  assert.equal(queue[0].payload.title, 'Draft v2');
});

test('drainOfflineQueue processes successes, retries failures, and drops exhausted items', async () => {
  const queue = [
    {
      id: 'ok1',
      entityId: 'e1',
      action: 'upsert' as const,
      payload: {},
      createdAt: 1,
      attempts: 0,
    },
    {
      id: 'retry1',
      entityId: 'e2',
      action: 'upsert' as const,
      payload: {},
      createdAt: 2,
      attempts: 0,
    },
    {
      id: 'drop1',
      entityId: 'e3',
      action: 'upsert' as const,
      payload: {},
      createdAt: 3,
      attempts: 4,
    },
  ];

  const result = await drainOfflineQueue(
    queue,
    async (item) => {
      if (item.id !== 'ok1') throw new Error('network offline');
    },
    5,
  );
  assert.equal(result.processedCount, 1);
  assert.equal(result.remaining.length, 1);
  assert.equal(result.remaining[0].id, 'retry1');
  assert.equal(result.remaining[0].attempts, 1);
  assert.equal(result.droppedCount, 1);
});
