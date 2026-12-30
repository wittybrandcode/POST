import type {
  AiProviderSelection,
  ChatMessage,
  ChatSession,
  EditorialAngle,
  EditorialMode,
  EditorialRuleFile,
  PartialRewriteAction,
  WebGroundingSource,
} from '../../types/editorial';
import {
  buildAuthorizedHeaders,
  notifyAccessGateRequired,
} from '../../utils/accessGate';
import { formatDiagnosticArabic } from '../../utils/errorDiagnostics';
import { estimateTokens, recordTokenUsage } from '../../utils/tokenMeter';
import { resolveApiUrl } from '../../utils/apiBase';

export interface SegmentRewriteRequestParams {
  targetSegment: string;
  surroundingBefore: string;
  surroundingAfter: string;
  action: PartialRewriteAction;
  guidanceContext?: string;
  mode: EditorialMode;
  angle: EditorialAngle;
  customAngle?: string;
  provider: AiProviderSelection;
  model: string | undefined;
  compatiblePreset?: string;
  enableWebSearch: boolean;
  disabledRuleIds: string[];
  editedRules: Record<string, string>;
  customRules: EditorialRuleFile[];
  signal: AbortSignal;
}

export interface SegmentRewriteResponse {
  ok: boolean;
  rewrittenText?: string;
  sources: WebGroundingSource[];
  error?: string;
}

/**
 * Shared client request for `/api/editorial/rewrite-segment` used by both
 * single-segment rewrites and multi-segment batch repair runs.
 */
export async function requestSegmentRewrite(
  params: SegmentRewriteRequestParams,
): Promise<SegmentRewriteResponse> {
  const res = await fetch(resolveApiUrl('/api/editorial/rewrite-segment'), {
    method: 'POST',
    headers: buildAuthorizedHeaders({
      'Content-Type': 'application/json',
    }),
    body: JSON.stringify({
      targetSegment: params.targetSegment,
      surroundingBefore: params.surroundingBefore,
      surroundingAfter: params.surroundingAfter,
      action: params.action,
      guidanceContext: params.guidanceContext,
      mode: params.mode,
      angle: params.angle,
      customAngle:
        params.angle === 'custom' ? params.customAngle : undefined,
      provider: params.provider,
      model: params.model,
      compatiblePreset: params.compatiblePreset,
      enableWebSearch: params.enableWebSearch,
      disabledRuleIds: params.disabledRuleIds,
      editedRules: params.editedRules,
      customRules: params.customRules.map((r) => ({
        id: r.id,
        filename: r.filename,
        relativePath: r.relativePath,
        title: r.title,
        content: r.content,
        enabled: r.enabled,
      })),
    }),
    signal: params.signal,
  });

  const data = (await res.json().catch(() => ({}))) as {
    rewrittenText?: string;
    sources?: WebGroundingSource[];
    error?: string;
    errorCode?: string;
  };

  if (
    (res.status === 401 || res.status === 403) &&
    (!data.errorCode || data.errorCode === 'ACCESS_GATE_REQUIRED')
  ) {
    notifyAccessGateRequired();
  }

  if (!res.ok || !data.rewrittenText) {
    return {
      ok: false,
      sources: [],
      error: formatDiagnosticArabic(data.error, res.status),
    };
  }

  recordTokenUsage(
    params.model || params.provider,
    estimateTokens(params.targetSegment + params.surroundingBefore + params.surroundingAfter),
    estimateTokens(data.rewrittenText),
  );
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new Event('post:token-usage-updated'));
  }

  return {
    ok: true,
    rewrittenText: data.rewrittenText,
    sources: Array.isArray(data.sources) ? data.sources : [],
  };
}

export function mergeGroundingSources(
  existing: WebGroundingSource[] | undefined,
  incoming: WebGroundingSource[],
  maxCount = 12,
): WebGroundingSource[] {
  if (incoming.length === 0) return existing ?? [];
  const seen = new Set((existing ?? []).map((src) => src.url));
  return [
    ...(existing ?? []),
    ...incoming.filter((src) => !seen.has(src.url)),
  ].slice(0, maxCount);
}

export function mapSessionMessage(
  sessions: ChatSession[],
  sessionId: string,
  messageId: string,
  updater: (msg: ChatMessage) => ChatMessage,
): ChatSession[] {
  return sessions.map((session) =>
    session.id === sessionId
      ? {
          ...session,
          updatedAt: Date.now(),
          messages: session.messages.map((m) =>
            m.id === messageId ? updater(m) : m,
          ),
        }
      : session,
  );
}
