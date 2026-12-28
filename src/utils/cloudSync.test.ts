import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildCloudMessagePayload,
  buildCloudSessionPayload,
  CLOUD_LIMITS,
  cloudMessageToLocal,
  mergeLocalAndCloudSessions,
  sanitizeFirestoreId,
} from './cloudSync.ts';
import type { ChatSession } from '../types/editorial.ts';

test('sanitizeFirestoreId strips disallowed characters and caps length', () => {
  assert.equal(sanitizeFirestoreId('sess:123/abc!'), 'sess_123_abc_');
  const veryLong = 'a'.repeat(300);
  assert.equal(sanitizeFirestoreId(veryLong).length, CLOUD_LIMITS.idMax);
});

test('buildCloudSessionPayload clamps title/preview and validates mode', () => {
  const session: ChatSession = {
    id: 'sess-1',
    title: 'ع'.repeat(400),
    mode: 'article',
    angle: 'geo',
    articleFormat: 'clean',
    createdAt: 1000,
    updatedAt: 2000,
    messages: [
      {
        id: 'm-1',
        role: 'model',
        text: 'مقال تجريبي '.repeat(60),
        createdAt: 1500,
      },
    ],
  };

  const payload = buildCloudSessionPayload('user-1', session);
  assert.equal(payload.ownerId, 'user-1');
  assert.equal(payload.title.length, CLOUD_LIMITS.titleMax);
  assert.ok(payload.lastPreview.length <= CLOUD_LIMITS.previewMax);
  assert.equal(payload.messageCount, 1);
  assert.equal(payload.articleFormat, 'clean');
});

test('buildCloudMessagePayload bounds attachmentNames to 5 items', () => {
  const msg = buildCloudMessagePayload('user-1', 'sess-1', {
    id: 'msg-1',
    role: 'user',
    text: 'نص تجريبي',
    createdAt: 1234,
    attachments: Array.from({ length: 8 }, (_, i) => ({
      id: `att-${i}`,
      name: `file-${i}.pdf`,
      kind: 'pdf' as const,
      text: 'raw text',
      charCount: 8,
    })),
  });

  assert.equal(msg.attachmentNames?.length, 5);
  const back = cloudMessageToLocal(msg);
  assert.equal(back.attachments?.length, 5);
  assert.equal(back.attachments?.[0]?.kind, 'pdf');
});

test('mergeLocalAndCloudSessions keeps newer timestamps and preserves local messages', () => {
  const local: ChatSession[] = [
    {
      id: 'sess-shared',
      title: 'نسخة محلية قديمة',
      mode: 'article',
      createdAt: 100,
      updatedAt: 200,
      messages: [
        { id: 'm1', role: 'user', text: 'مرحباً', createdAt: 100 },
      ],
    },
    {
      id: 'sess-local-only',
      title: 'محلي فقط',
      mode: 'quick_post',
      createdAt: 150,
      updatedAt: 300,
      messages: [],
    },
  ];

  const cloud = [
    {
      ownerId: 'uid-1',
      id: 'sess-shared',
      title: 'نسخة سحابية أحدث',
      mode: 'article' as const,
      messageCount: 2,
      lastPreview: '...',
      clientCreatedAt: 100,
      clientUpdatedAt: 500,
    },
    {
      ownerId: 'uid-1',
      id: 'sess-cloud-only',
      title: 'سحابي فقط',
      mode: 'debunk' as const,
      messageCount: 1,
      lastPreview: '...',
      clientCreatedAt: 400,
      clientUpdatedAt: 600,
    },
  ];

  const merged = mergeLocalAndCloudSessions(local, cloud);
  assert.equal(merged.length, 3);
  assert.equal(merged[0]?.id, 'sess-cloud-only');
  const shared = merged.find((s) => s.id === 'sess-shared');
  assert.equal(shared?.title, 'نسخة سحابية أحدث');
  assert.equal(shared?.messages.length, 1);
});
