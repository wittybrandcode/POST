import type {
  AiProviderSelection,
  ArticleOutputFormat,
  AttachedEditorialDocument,
  CorroboratedFigure,
  EditorialAngle,
  EditorialMode,
  EditorialRuleFile,
  EvidenceTelemetry,
  SourceContradiction,
  SourceLang,
  WebGroundingSource,
} from '../../types/editorial';
import {
  buildAuthorizedHeaders,
  notifyAccessGateRequired,
} from '../../utils/accessGate';
import { resolveApiUrl } from '../../utils/apiBase';

export type EditorialSseEvent =
  | { type: 'chunk'; text: string }
  | { type: 'sources'; sources: WebGroundingSource[] }
  | {
      type: 'evidence';
      sources: WebGroundingSource[];
      telemetry: EvidenceTelemetry;
    }
  | { type: 'meta'; provider: string; model: string; cachedTokens?: number }
  | { type: 'reset' }
  | { type: 'error'; message?: string };

export interface EditorialChatRequestParams {
  apiMessages: Array<{ role: 'user' | 'model'; text: string }>;
  attachments: AttachedEditorialDocument[];
  mode: EditorialMode;
  angle: EditorialAngle;
  customAngle?: string;
  articleFormat: ArticleOutputFormat;
  provider: AiProviderSelection;
  model?: string;
  compatiblePreset?: string;
  includeImages: boolean;
  enableWebSearch: boolean;
  disabledRuleIds: string[];
  editedRules: Record<string, string>;
  customRules: EditorialRuleFile[];
  signal: AbortSignal;
}

export async function postEditorialChatRequest(
  params: EditorialChatRequestParams,
): Promise<Response> {
  const response = await fetch(resolveApiUrl('/api/editorial/chat'), {
    method: 'POST',
    headers: buildAuthorizedHeaders({
      'Content-Type': 'application/json',
    }),
    body: JSON.stringify({
      messages: params.apiMessages,
      attachments:
        params.attachments.length > 0 ? params.attachments : undefined,
      mode: params.mode,
      angle: params.angle,
      customAngle: params.customAngle || undefined,
      articleFormat: params.articleFormat,
      provider: params.provider,
      model: params.model,
      compatiblePreset: params.compatiblePreset,
      includeImages: params.includeImages,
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

  if (response.status === 401 || response.status === 403) {
    const errBody = (await response
      .clone()
      .json()
      .catch(() => ({}))) as { errorCode?: string };
    if (!errBody.errorCode || errBody.errorCode === 'ACCESS_GATE_REQUIRED') {
      notifyAccessGateRequired();
    }
  }

  return response;
}

/**
 * Parses a raw SSE block buffer into typed editorial stream events and
 * returns any trailing incomplete chunk for the next read cycle.
 */
export function parseSseBuffer(buffer: string): {
  events: EditorialSseEvent[];
  remainder: string;
} {
  const rawEvents = buffer.split('\n\n');
  const remainder = rawEvents.pop() ?? '';
  const events: EditorialSseEvent[] = [];

  for (const rawEvent of rawEvents) {
    const line = rawEvent.split('\n').find((l) => l.startsWith('data: '));
    if (!line) continue;

    const payloadStr = line.slice(6).trim();
    if (!payloadStr) continue;

    let parsed: {
      type?: string;
      text?: string;
      message?: string;
      provider?: string;
      model?: string;
      sources?: WebGroundingSource[];
      corroborated?: CorroboratedFigure[];
      contradictions?: SourceContradiction[];
      activeEngines?: string[];
      durationMs?: number;
      cacheHit?: boolean;
      retractedCount?: number;
      secondHopTriggered?: boolean;
      languagesUsed?: SourceLang[];
      researchTimedOut?: boolean;
      cachedTokens?: number;
    };
    try {
      parsed = JSON.parse(payloadStr) as typeof parsed;
    } catch {
      continue;
    }

    const filterValidSources = (list?: WebGroundingSource[]) =>
      Array.isArray(list)
        ? list.filter(
            (s): s is WebGroundingSource =>
              typeof s === 'object' &&
              s !== null &&
              typeof s.url === 'string' &&
              typeof s.title === 'string' &&
              /^https?:\/\//i.test(s.url),
          )
        : [];

    if (parsed.type === 'chunk' && parsed.text) {
      events.push({ type: 'chunk', text: parsed.text });
    } else if (parsed.type === 'evidence') {
      const validSources = filterValidSources(parsed.sources);
      const researchTimedOut = Boolean(parsed.researchTimedOut);
      if (validSources.length > 0 || researchTimedOut) {
        events.push({
          type: 'evidence',
          sources: validSources,
          telemetry: {
            corroborated: Array.isArray(parsed.corroborated)
              ? parsed.corroborated
              : [],
            contradictions: Array.isArray(parsed.contradictions)
              ? parsed.contradictions
              : [],
            activeEngines: Array.isArray(parsed.activeEngines)
              ? parsed.activeEngines
              : [],
            durationMs:
              typeof parsed.durationMs === 'number' ? parsed.durationMs : 0,
            cacheHit: Boolean(parsed.cacheHit),
            retractedCount:
              typeof parsed.retractedCount === 'number'
                ? parsed.retractedCount
                : 0,
            secondHopTriggered: Boolean(parsed.secondHopTriggered),
            languagesUsed: Array.isArray(parsed.languagesUsed)
              ? parsed.languagesUsed
              : [],
            ...(researchTimedOut ? { researchTimedOut: true } : {}),
          },
        });
      }
    } else if (parsed.type === 'sources') {
      const validSources = filterValidSources(parsed.sources);
      if (validSources.length > 0) {
        events.push({ type: 'sources', sources: validSources });
      }
    } else if (parsed.type === 'meta' && parsed.provider && parsed.model) {
      events.push({
        type: 'meta',
        provider: parsed.provider,
        model: parsed.model,
        ...(typeof parsed.cachedTokens === 'number' && parsed.cachedTokens > 0
          ? { cachedTokens: parsed.cachedTokens }
          : {}),
      });
    } else if (parsed.type === 'reset') {
      events.push({ type: 'reset' });
    } else if (parsed.type === 'error') {
      events.push({ type: 'error', message: parsed.message });
    }
  }

  return { events, remainder };
}
