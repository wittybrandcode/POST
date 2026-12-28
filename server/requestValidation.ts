import type {
  ArticleOutputFormat,
  EditorialAngle,
  EditorialMode,
  EditorialRuleFile,
  PartialRewriteAction,
} from '../src/types/editorial.ts';
import {
  ALL_EDITORIAL_ANGLES,
  ALL_EDITORIAL_MODES,
  normalizeEditorialSelection,
} from '../src/utils/editorialRules.ts';

export const MAX_MESSAGES_PER_REQUEST = 24;
export const MAX_MESSAGE_CHARS = 28_000;
export const MAX_CUSTOM_RULES = 20;
export const MAX_RULE_CONTENT_CHARS = 120_000;
export const MAX_SEGMENT_CHARS = 6_000;
export const MAX_IMAGE_QUERY_CHARS = 200;

export interface IncomingMessage {
  role: 'user' | 'model';
  text: string;
}

export interface CustomRulePayload {
  id: string;
  filename: string;
  relativePath?: string;
  title?: string;
  content: string;
  enabled?: boolean;
}

export interface RuleOverrideBody {
  disabledRuleIds?: unknown;
  editedRules?: unknown;
  customRules?: unknown;
}

export interface ChatRequestBody extends RuleOverrideBody {
  messages?: unknown;
  mode?: unknown;
  angle?: unknown;
  customAngle?: unknown;
  articleFormat?: unknown;
  provider?: unknown;
  model?: unknown;
  compatiblePreset?: unknown;
  includeImages?: unknown;
  enableWebSearch?: unknown;
  attachments?: unknown;
}

export interface RewriteRequestBody extends RuleOverrideBody {
  targetSegment?: unknown;
  surroundingBefore?: unknown;
  surroundingAfter?: unknown;
  action?: unknown;
  guidanceContext?: unknown;
  customInstruction?: unknown;
  mode?: unknown;
  angle?: unknown;
  customAngle?: unknown;
  provider?: unknown;
  model?: unknown;
  compatiblePreset?: unknown;
  enableWebSearch?: unknown;
}

export interface ParsedEditorialSelection {
  mode: EditorialMode;
  articleFormat: ArticleOutputFormat;
  angle: EditorialAngle;
  customAngle: string;
  requestedProvider: string;
  requestedModel?: string;
  compatiblePreset?: string;
}

export interface ParsedRewriteRequest {
  targetSegment: string;
  action: PartialRewriteAction;
  surroundingBefore: string;
  surroundingAfter: string;
  guidanceContext: string;
  customInstruction: string;
  selection: ParsedEditorialSelection;
  enableWebSearch: boolean;
}

const VALID_PARTIAL_ACTIONS = new Set<PartialRewriteAction>([
  'deepen_numbers',
  'simplify',
  'diplomatic',
  'apply_guidance',
  'humanize_newsroom',
  'silent_chief_editor',
]);

const VALID_MODES = new Set<EditorialMode>(ALL_EDITORIAL_MODES);
const VALID_ANGLES = new Set<EditorialAngle>(ALL_EDITORIAL_ANGLES);

export function clampTrimmedString(value: unknown, maxLen: number): string {
  return typeof value === 'string' ? value.trim().slice(0, maxLen) : '';
}

export function parseMessages(raw: unknown): IncomingMessage[] | null {
  if (!Array.isArray(raw) || raw.length === 0) {
    return null;
  }
  const bounded = raw.slice(-MAX_MESSAGES_PER_REQUEST);
  const parsed: IncomingMessage[] = [];
  for (const item of bounded) {
    if (
      typeof item !== 'object' ||
      item === null ||
      !('role' in item) ||
      !('text' in item)
    ) {
      return null;
    }
    const role = (item as { role: unknown }).role;
    const text = (item as { text: unknown }).text;
    if (
      (role !== 'user' && role !== 'model') ||
      typeof text !== 'string' ||
      !text.trim()
    ) {
      return null;
    }
    parsed.push({
      role,
      text: text.trim().slice(0, MAX_MESSAGE_CHARS),
    });
  }
  return parsed;
}

export function resolveEffectiveRules(
  baseRules: EditorialRuleFile[],
  body: RuleOverrideBody,
): EditorialRuleFile[] {
  const disabledSet = new Set<string>(
    Array.isArray(body.disabledRuleIds)
      ? body.disabledRuleIds.filter((id): id is string => typeof id === 'string')
      : [],
  );

  const editedMap = new Map<string, string>();
  if (body.editedRules && typeof body.editedRules === 'object') {
    for (const [key, value] of Object.entries(
      body.editedRules as Record<string, unknown>,
    )) {
      if (typeof value === 'string') {
        editedMap.set(key, value.slice(0, MAX_RULE_CONTENT_CHARS));
      }
    }
  }

  const effectiveBase = baseRules.map((rule) => ({
    ...rule,
    enabled: !disabledSet.has(rule.id),
    content: editedMap.get(rule.id) ?? rule.content,
  }));

  const customList: EditorialRuleFile[] = [];
  if (Array.isArray(body.customRules)) {
    for (const raw of body.customRules.slice(0, MAX_CUSTOM_RULES)) {
      if (typeof raw !== 'object' || raw === null) continue;
      const item = raw as CustomRulePayload;
      if (
        typeof item.id !== 'string' ||
        typeof item.filename !== 'string' ||
        typeof item.content !== 'string' ||
        !item.content.trim()
      ) {
        continue;
      }
      customList.push({
        id: item.id.slice(0, 120),
        filename: item.filename.slice(0, 120),
        relativePath: (item.relativePath ?? item.filename).slice(0, 180),
        layerId: 'custom',
        layerLabel: 'ملفات مضافة يدوياً',
        priority: 0,
        title: (item.title ?? item.filename).slice(0, 140),
        content: item.content.slice(0, MAX_RULE_CONTENT_CHARS),
        enabled: item.enabled !== false && !disabledSet.has(item.id),
        isDefault: false,
        updatedAt: Date.now(),
      });
    }
  }

  return [...customList, ...effectiveBase];
}

export function parseEditorialSelection(
  body: Pick<
    ChatRequestBody,
    'mode' | 'articleFormat' | 'angle' | 'customAngle' | 'provider' | 'model' | 'compatiblePreset'
  >,
  fallbackMode: EditorialMode,
): ParsedEditorialSelection {
  const normalized = normalizeEditorialSelection(
    body.mode,
    body.articleFormat,
    body.angle,
    body.customAngle,
  );
  const mode: EditorialMode = VALID_MODES.has(normalized.mode)
    ? normalized.mode
    : fallbackMode;
  const angle: EditorialAngle = VALID_ANGLES.has(normalized.angle)
    ? normalized.angle
    : 'auto';
  const customAngle = angle === 'custom' ? normalized.customAngle : '';

  const requestedProvider =
    typeof body.provider === 'string' && body.provider.trim()
      ? body.provider.trim().toLowerCase().slice(0, 64)
      : 'auto';
  const requestedModel =
    typeof body.model === 'string' && body.model.trim()
      ? body.model.trim().slice(0, 120)
      : undefined;
  const compatiblePreset =
    typeof body.compatiblePreset === 'string' && body.compatiblePreset.trim()
      ? body.compatiblePreset.trim().toLowerCase().slice(0, 64)
      : undefined;

  return {
    mode,
    articleFormat: normalized.articleFormat,
    angle,
    customAngle,
    requestedProvider,
    requestedModel,
    compatiblePreset,
  };
}

export function parseRewriteRequestBody(
  body: RewriteRequestBody,
): ParsedRewriteRequest | null {
  const targetSegment = clampTrimmedString(body.targetSegment, MAX_SEGMENT_CHARS);
  if (targetSegment.length < 4) {
    return null;
  }

  const action: PartialRewriteAction =
    typeof body.action === 'string' &&
    VALID_PARTIAL_ACTIONS.has(body.action as PartialRewriteAction)
      ? (body.action as PartialRewriteAction)
      : 'diplomatic';

  return {
    targetSegment,
    action,
    surroundingBefore: clampTrimmedString(body.surroundingBefore, 800),
    surroundingAfter: clampTrimmedString(body.surroundingAfter, 800),
    guidanceContext: clampTrimmedString(body.guidanceContext, 1400),
    customInstruction: clampTrimmedString(body.customInstruction, 300),
    selection: parseEditorialSelection(
      {
        mode: body.mode,
        articleFormat: 'clean',
        angle: body.angle,
        customAngle: body.customAngle,
        provider: body.provider,
        model: body.model,
        compatiblePreset: body.compatiblePreset,
      },
      'article',
    ),
    enableWebSearch: body.enableWebSearch !== false,
  };
}

export function parseProviderTestBody(body: unknown): {
  provider: string;
  model?: string;
  compatiblePreset?: string;
} {
  const safeBody = (body && typeof body === 'object' ? body : {}) as {
    provider?: unknown;
    model?: unknown;
    compatiblePreset?: unknown;
  };
  return {
    provider: clampTrimmedString(safeBody.provider, 64).toLowerCase(),
    model:
      typeof safeBody.model === 'string' && safeBody.model.trim()
        ? safeBody.model.trim().slice(0, 120)
        : undefined,
    compatiblePreset:
      typeof safeBody.compatiblePreset === 'string' &&
      safeBody.compatiblePreset.trim()
        ? safeBody.compatiblePreset.trim().toLowerCase().slice(0, 64)
        : undefined,
  };
}

export function parseImageSearchQuery(raw: unknown): string {
  return clampTrimmedString(raw, MAX_IMAGE_QUERY_CHARS);
}

export function decodeUploadFilename(rawHeader: string | undefined): string {
  if (!rawHeader) return 'document.txt';
  let decoded = rawHeader;
  try {
    decoded = decodeURIComponent(rawHeader);
  } catch {
    decoded = rawHeader;
  }
  const baseName = decoded.split(/[\\/]/).pop() ?? 'document.txt';
  const cleaned = baseName
    .split('')
    .filter((ch) => ch.charCodeAt(0) >= 0x20 && ch.charCodeAt(0) !== 0x7f)
    .join('')
    .trim()
    .slice(0, 180);
  return cleaned || 'document.txt';
}
