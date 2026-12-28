import type {
  ArticleOutputFormat,
  ChatMessage,
  ChatSession,
  EditorialAngle,
  EditorialMode,
} from '../types/editorial';

export const CLOUD_ID_PATTERN = /^[a-zA-Z0-9_-]+$/;
export const CLOUD_LIMITS = {
  idMax: 128,
  displayNameMax: 160,
  emailMax: 254,
  photoUrlMax: 512,
  titleMax: 240,
  angleMax: 64,
  customAngleMax: 300,
  previewMax: 320,
  messageTextMax: 200000,
  providerMax: 64,
  modelMax: 128,
  errorMax: 1000,
  attachmentNamesMax: 5,
  attachmentNameMax: 120,
  sessionsListLimit: 50,
  messagesListLimit: 120,
} as const;

const VALID_MODES = new Set<EditorialMode>([
  'auto',
  'article',
  'debunk',
  'short_video',
  'infographic',
  'quick_post',
  'interview',
  'foresight',
  'strategic_inference',
  'grey_zone',
  'qa_audit',
  'crisis_response',
]);

export function sanitizeFirestoreId(raw: string, fallbackPrefix = 'id'): string {
  const cleaned = (raw || '')
    .replace(/[^a-zA-Z0-9_-]/g, '_')
    .slice(0, CLOUD_LIMITS.idMax);
  if (cleaned.length > 0 && CLOUD_ID_PATTERN.test(cleaned)) {
    return cleaned;
  }
  return `${fallbackPrefix}_${Date.now().toString(36)}`;
}

export function clampString(value: string | undefined | null, maxLen: number): string {
  if (!value) return '';
  return String(value).slice(0, maxLen);
}

export interface CloudSessionPayload {
  ownerId: string;
  id: string;
  title: string;
  mode: EditorialMode;
  angle?: string;
  customAngle?: string;
  articleFormat?: ArticleOutputFormat;
  messageCount: number;
  lastPreview: string;
  clientCreatedAt: number;
  clientUpdatedAt: number;
}

export interface CloudMessagePayload {
  ownerId: string;
  id: string;
  sessionId: string;
  role: 'user' | 'model';
  text: string;
  mode?: string;
  angle?: string;
  customAngle?: string;
  articleFormat?: ArticleOutputFormat;
  provider?: string;
  model?: string;
  webSearchEnabled?: boolean;
  error?: string;
  attachmentNames?: string[];
  clientCreatedAt: number;
}

/**
 * Builds a schema-validated Firestore session metadata payload matching
 * firebase-blueprint.json strictly (no shadow fields, no oversized strings).
 */
export function buildCloudSessionPayload(
  ownerId: string,
  session: ChatSession,
): CloudSessionPayload {
  const safeMode: EditorialMode = VALID_MODES.has(session.mode)
    ? session.mode
    : 'article';
  const lastMsg = session.messages[session.messages.length - 1];
  const rawPreview = (lastMsg?.text || session.title || '')
    .replace(/\s+/g, ' ')
    .trim();

  const payload: CloudSessionPayload = {
    ownerId: sanitizeFirestoreId(ownerId, 'uid'),
    id: sanitizeFirestoreId(session.id, 'sess'),
    title: clampString(session.title.trim() || 'جلسة بدون عنوان', CLOUD_LIMITS.titleMax),
    mode: safeMode,
    messageCount: Math.max(0, Math.floor(session.messages.length)),
    lastPreview: clampString(rawPreview, CLOUD_LIMITS.previewMax),
    clientCreatedAt: Math.max(0, Math.floor(session.createdAt || Date.now())),
    clientUpdatedAt: Math.max(0, Math.floor(session.updatedAt || Date.now())),
  };

  if (session.angle) {
    payload.angle = clampString(session.angle, CLOUD_LIMITS.angleMax);
  }
  if (session.customAngle) {
    payload.customAngle = clampString(session.customAngle, CLOUD_LIMITS.customAngleMax);
  }
  if (session.articleFormat === 'clean' || session.articleFormat === 'audited') {
    payload.articleFormat = session.articleFormat;
  }

  return payload;
}

/**
 * Builds a schema-validated Firestore message payload matching
 * firebase-blueprint.json strictly.
 */
export function buildCloudMessagePayload(
  ownerId: string,
  sessionId: string,
  msg: ChatMessage,
): CloudMessagePayload {
  const payload: CloudMessagePayload = {
    ownerId: sanitizeFirestoreId(ownerId, 'uid'),
    id: sanitizeFirestoreId(msg.id, 'msg'),
    sessionId: sanitizeFirestoreId(sessionId, 'sess'),
    role: msg.role === 'user' ? 'user' : 'model',
    text: clampString(msg.text, CLOUD_LIMITS.messageTextMax),
    clientCreatedAt: Math.max(0, Math.floor(msg.createdAt || Date.now())),
  };

  if (msg.mode) {
    payload.mode = clampString(msg.mode, CLOUD_LIMITS.angleMax);
  }
  if (msg.angle) {
    payload.angle = clampString(msg.angle, CLOUD_LIMITS.angleMax);
  }
  if (msg.customAngle) {
    payload.customAngle = clampString(msg.customAngle, CLOUD_LIMITS.customAngleMax);
  }
  if (msg.articleFormat === 'clean' || msg.articleFormat === 'audited') {
    payload.articleFormat = msg.articleFormat;
  }
  if (msg.provider) {
    payload.provider = clampString(msg.provider, CLOUD_LIMITS.providerMax);
  }
  if (msg.model) {
    payload.model = clampString(msg.model, CLOUD_LIMITS.modelMax);
  }
  if (typeof msg.webSearchEnabled === 'boolean') {
    payload.webSearchEnabled = msg.webSearchEnabled;
  }
  if (msg.error) {
    payload.error = clampString(msg.error, CLOUD_LIMITS.errorMax);
  }
  if (Array.isArray(msg.attachments) && msg.attachments.length > 0) {
    payload.attachmentNames = msg.attachments
      .slice(0, CLOUD_LIMITS.attachmentNamesMax)
      .map((a) => clampString(a.name, CLOUD_LIMITS.attachmentNameMax));
  }

  return payload;
}

/**
 * Merges local and cloud sessions deterministically by ID.
 * Keeps the newer version when both exist, preserving locally loaded messages
 * when the cloud summary does not yet have messages fetched.
 */
export function mergeLocalAndCloudSessions(
  localSessions: ChatSession[],
  cloudSessions: CloudSessionPayload[],
): ChatSession[] {
  const byId = new Map<string, ChatSession>();

  for (const local of localSessions) {
    byId.set(local.id, local);
  }

  for (const remote of cloudSessions) {
    const existing = byId.get(remote.id);
    if (!existing) {
      byId.set(remote.id, {
        id: remote.id,
        title: remote.title,
        mode: remote.mode,
        angle: remote.angle as EditorialAngle | undefined,
        customAngle: remote.customAngle,
        articleFormat: remote.articleFormat,
        messages: [],
        createdAt: remote.clientCreatedAt,
        updatedAt: remote.clientUpdatedAt,
      });
      continue;
    }

    if (remote.clientUpdatedAt > existing.updatedAt) {
      byId.set(remote.id, {
        ...existing,
        title: remote.title,
        mode: remote.mode,
        angle: (remote.angle as EditorialAngle | undefined) ?? existing.angle,
        customAngle: remote.customAngle ?? existing.customAngle,
        articleFormat: remote.articleFormat ?? existing.articleFormat,
        updatedAt: remote.clientUpdatedAt,
      });
    }
  }

  return Array.from(byId.values()).sort((a, b) => b.updatedAt - a.updatedAt);
}

/**
 * Converts a Firestore message record back into a local ChatMessage.
 */
export function cloudMessageToLocal(msg: CloudMessagePayload): ChatMessage {
  const local: ChatMessage = {
    id: msg.id,
    role: msg.role,
    text: msg.text,
    createdAt: msg.clientCreatedAt,
  };
  if (msg.mode && VALID_MODES.has(msg.mode as EditorialMode)) {
    local.mode = msg.mode as EditorialMode;
  }
  if (msg.angle) local.angle = msg.angle as EditorialAngle;
  if (msg.customAngle) local.customAngle = msg.customAngle;
  if (msg.articleFormat) local.articleFormat = msg.articleFormat;
  if (msg.provider) local.provider = msg.provider;
  if (msg.model) local.model = msg.model;
  if (typeof msg.webSearchEnabled === 'boolean') {
    local.webSearchEnabled = msg.webSearchEnabled;
  }
  if (msg.error) local.error = msg.error;
  if (Array.isArray(msg.attachmentNames) && msg.attachmentNames.length > 0) {
    local.attachments = msg.attachmentNames.map((name, idx) => ({
      id: `cloud-att-${msg.id}-${idx}`,
      name,
      kind: name.toLowerCase().endsWith('.pdf')
        ? 'pdf'
        : name.toLowerCase().endsWith('.docx')
          ? 'docx'
          : 'text',
      text: '',
      charCount: 0,
    }));
  }
  return local;
}
