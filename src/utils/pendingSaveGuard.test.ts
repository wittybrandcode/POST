import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createSafeCloseHandler } from './pendingSaveGuard';

test('capabilities/default.json includes mandatory core:window:allow-close and allow-destroy permissions', () => {
  const capPath = path.join(process.cwd(), 'src-tauri', 'capabilities', 'default.json');
  const raw = fs.readFileSync(capPath, 'utf8');
  const cap = JSON.parse(raw) as { permissions?: unknown[] };
  assert.ok(Array.isArray(cap.permissions), 'permissions must be an array');
  assert.ok(
    cap.permissions.includes('core:window:allow-close'),
    'Missing core:window:allow-close in src-tauri/capabilities/default.json',
  );
  assert.ok(
    cap.permissions.includes('core:window:allow-destroy'),
    'Missing core:window:allow-destroy in src-tauri/capabilities/default.json',
  );
});

test('createSafeCloseHandler returns immediately when no writes are pending', async () => {
  let prevented = false;
  let flushed = false;
  let destroyed = false;

  const onClose = createSafeCloseHandler({
    hasPendingWrites: () => false,
    flushWrites: async () => {
      flushed = true;
    },
    destroyWindow: async () => {
      destroyed = true;
    },
    fallbackClose: async () => {},
  });

  await onClose({
    preventDefault() {
      prevented = true;
    },
  });

  assert.equal(prevented, false);
  assert.equal(flushed, false);
  assert.equal(destroyed, false);
});

test('createSafeCloseHandler flushes, destroys, and invokes fallbackClose if destroyWindow rejects', async () => {
  const order: string[] = [];
  let preventedCount = 0;

  const onClose = createSafeCloseHandler({
    hasPendingWrites: () => true,
    flushWrites: async () => {
      order.push('flush');
    },
    destroyWindow: async () => {
      order.push('destroy_attempt');
      throw new Error('destroy denied');
    },
    fallbackClose: async () => {
      order.push('fallback_close');
    },
  });

  await onClose({
    preventDefault() {
      preventedCount += 1;
    },
  });

  assert.equal(preventedCount, 1);
  assert.deepEqual(order, ['flush', 'destroy_attempt', 'fallback_close']);

  // Verify lock was released in finally so a subsequent close attempt executes
  await onClose({
    preventDefault() {
      preventedCount += 1;
    },
  });
  assert.equal(preventedCount, 2);
  assert.equal(order.filter((e) => e === 'fallback_close').length, 2);
});
