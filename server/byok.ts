import type { IncomingHttpHeaders } from 'node:http';
import {
  fetchPublicUrlSafe,
  isSafePublicHttpUrl,
  sanitizeTextForLog,
} from './security.ts';
import {
  VALID_PROVIDER_IDS,
  type AiProviderId,
} from './providers/types.ts';
import { sanitizeRequestedModelName } from './providers/utils.ts';

export interface ByokOverride {
  provider: AiProviderId;
  apiKey: string;
  baseUrl?: string;
  model?: string;
}

const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '::1', '[::1]']);

export function isLocalLlmAllowed(): boolean {
  return process.env.ALLOW_LOCAL_LLM?.trim().toLowerCase() === 'true';
}

export function isAllowedByokBaseUrl(rawUrl: string): boolean {
  const trimmed = rawUrl.trim();
  if (!trimmed || trimmed.length > 512) return false;
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return false;
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return false;
  }
  if (parsed.username || parsed.password) {
    return false;
  }
  const host = parsed.hostname.toLowerCase();
  if (LOCAL_HOSTS.has(host)) {
    return isLocalLlmAllowed();
  }
  return isSafePublicHttpUrl(trimmed);
}

function readSingleHeader(
  headers: IncomingHttpHeaders,
  name: string,
): string {
  const raw = headers[name.toLowerCase()];
  if (typeof raw === 'string') return raw.trim();
  if (Array.isArray(raw) && typeof raw[0] === 'string') return raw[0].trim();
  return '';
}

function sanitizeHeaderSecret(raw: string): string {
  const cleaned = raw.replace(/[\r\n\t\0]/g, '').trim();
  if (!cleaned || cleaned.length > 512) return '';
  return cleaned;
}

export function parseByokHeaders(
  headers: IncomingHttpHeaders,
): ByokOverride | null {
  const rawProvider = readSingleHeader(headers, 'x-byok-provider').toLowerCase();
  if (!rawProvider || !VALID_PROVIDER_IDS.includes(rawProvider as AiProviderId)) {
    return null;
  }
  const provider = rawProvider as AiProviderId;
  const rawBaseUrl = readSingleHeader(headers, 'x-byok-base-url').replace(/\/+$/, '');
  const baseUrl =
    rawBaseUrl && isAllowedByokBaseUrl(rawBaseUrl) ? rawBaseUrl : undefined;

  if (rawBaseUrl && !baseUrl) {
    return null;
  }

  const isLocalEndpoint = (() => {
    if (!baseUrl) return false;
    try {
      return LOCAL_HOSTS.has(new URL(baseUrl).hostname.toLowerCase());
    } catch {
      return false;
    }
  })();

  const rawKey = sanitizeHeaderSecret(readSingleHeader(headers, 'x-byok-key'));
  // Local LLM servers (Ollama / LM Studio) frequently require no API key.
  const apiKey = rawKey || (isLocalEndpoint && isLocalLlmAllowed() ? 'local-llm' : '');
  if (!apiKey) {
    return null;
  }

  const model = sanitizeRequestedModelName(
    readSingleHeader(headers, 'x-byok-model'),
  );

  return {
    provider,
    apiKey,
    ...(baseUrl ? { baseUrl } : {}),
    ...(model ? { model } : {}),
  };
}

function sortIdsFreeFirst(ids: string[]): string[] {
  return [...ids].sort((a, b) => {
    const aFree = /:free$/i.test(a) || a.toLowerCase().includes(':free');
    const bFree = /:free$/i.test(b) || b.toLowerCase().includes(':free');
    if (aFree !== bFree) return aFree ? -1 : 1;
    return 0;
  });
}

function extractOpenAiModelIds(payload: unknown): string[] {
  if (!payload || typeof payload !== 'object') return [];
  const data = (payload as { data?: unknown }).data;
  if (!Array.isArray(data)) return [];
  const ids: string[] = [];
  for (const item of data) {
    if (item && typeof item === 'object' && typeof (item as { id?: unknown }).id === 'string') {
      const safe = sanitizeRequestedModelName((item as { id: string }).id);
      if (safe) ids.push(safe);
    }
  }
  return sortIdsFreeFirst(Array.from(new Set(ids))).slice(0, 100);
}

function extractGeminiModelIds(payload: unknown): string[] {
  if (!payload || typeof payload !== 'object') return [];
  const models = (payload as { models?: unknown }).models;
  if (!Array.isArray(models)) return [];
  const ids: string[] = [];
  for (const item of models) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as { name?: unknown; supportedGenerationMethods?: unknown };
    if (typeof obj.name !== 'string') continue;
    if (
      Array.isArray(obj.supportedGenerationMethods) &&
      !obj.supportedGenerationMethods.includes('generateContent')
    ) {
      continue;
    }
    const stripped = obj.name.replace(/^models\//, '').trim();
    const safe = sanitizeRequestedModelName(stripped);
    if (safe) ids.push(safe);
  }
  return Array.from(new Set(ids)).slice(0, 100);
}

async function fetchModelsResponse(
  url: string,
  headers: Record<string, string>,
  isLocal: boolean,
  signal: AbortSignal,
): Promise<Response | null> {
  if (isLocal && isLocalLlmAllowed()) {
    return fetch(url, { headers, signal });
  }
  return fetchPublicUrlSafe(url, {
    timeoutMs: 8000,
    headers,
    maxRedirects: 2,
  });
}

export async function listModelsForProvider(params: {
  provider: AiProviderId;
  apiKey: string;
  baseUrl?: string;
  signal?: AbortSignal;
}): Promise<{ ok: boolean; models: string[]; message: string }> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 9000);
  const effectiveSignal = params.signal ?? controller.signal;

  try {
    let url = '';
    const headers: Record<string, string> = {
      Accept: 'application/json',
      'User-Agent': 'POST-Newsroom/1.0',
    };
    let isLocal = false;

    if (params.provider === 'gemini') {
      url = 'https://generativelanguage.googleapis.com/v1beta/models?pageSize=100';
      headers['x-goog-api-key'] = params.apiKey;
    } else if (params.provider === 'anthropic') {
      const base = (params.baseUrl || 'https://api.anthropic.com').replace(/\/+$/, '');
      if (!isAllowedByokBaseUrl(base)) {
        return { ok: false, models: [], message: 'عنوان خادم المزود غير مسموح به أمنياً.' };
      }
      isLocal = LOCAL_HOSTS.has(new URL(base).hostname.toLowerCase());
      url = `${base}/v1/models`;
      headers['x-api-key'] = params.apiKey;
      headers['anthropic-version'] = '2023-06-01';
    } else {
      const defaultBase =
        params.provider === 'openrouter'
          ? 'https://openrouter.ai/api/v1'
          : 'https://api.openai.com/v1';
      const base = (params.baseUrl || defaultBase).replace(/\/+$/, '');
      if (!isAllowedByokBaseUrl(base)) {
        return {
          ok: false,
          models: [],
          message:
            'عنوان الخادم غير مسموح به (في النشر العام تُحظر العناوين المحلية/الخاصة؛ فعّل ALLOW_LOCAL_LLM=true للاستضافة الذاتية).',
        };
      }
      isLocal = LOCAL_HOSTS.has(new URL(base).hostname.toLowerCase());
      url = `${base}/models`;
      if (params.apiKey && params.apiKey !== 'local-llm') {
        headers.Authorization = `Bearer ${params.apiKey}`;
      }
    }

    const resp = await fetchModelsResponse(url, headers, isLocal, effectiveSignal);
    if (!resp) {
      return { ok: false, models: [], message: 'تعذر الوصول إلى خادم المزود أو العنوان محظور أمنياً.' };
    }
    if (!resp.ok) {
      if (resp.status === 401 || resp.status === 403) {
        return { ok: false, models: [], message: 'المفتاح غير صالح أو لا يملك صلاحية عرض النماذج.' };
      }
      if (resp.status === 429) {
        return { ok: false, models: [], message: 'تم تجاوز حد الطلبات لدى المزود مؤقتاً.' };
      }
      return { ok: false, models: [], message: `رفض المزود جلب النماذج (HTTP ${resp.status}).` };
    }

    const json = (await resp.json()) as unknown;
    const models =
      params.provider === 'gemini'
        ? extractGeminiModelIds(json)
        : extractOpenAiModelIds(json);

    if (models.length === 0) {
      return {
        ok: true,
        models: [],
        message: 'تم التحقق من الاتصال، لكن المزود لم يُعد قائمة نماذج قابلة للاستخدام.',
      };
    }
    return {
      ok: true,
      models,
      message: `تم جلب ${models.length} نموذج بنجاح من حسابك.`,
    };
  } catch (err) {
    return {
      ok: false,
      models: [],
      message: `تعذر جلب النماذج: ${sanitizeTextForLog(err instanceof Error ? err.message : String(err))}`,
    };
  } finally {
    clearTimeout(timeout);
  }
}
