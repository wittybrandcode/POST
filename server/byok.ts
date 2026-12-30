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

export type ByokHeaderErrorCode =
  | 'INVALID_PROVIDER'
  | 'LOCAL_LLM_BLOCKED'
  | 'INVALID_BASE_URL'
  | 'MISSING_KEY';

export interface ByokInspectionResult {
  byok: ByokOverride | null;
  error?: {
    code: ByokHeaderErrorCode;
    status: number;
    message: string;
  };
}

const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '::1', '[::1]']);

export function isLocalLlmAllowed(): boolean {
  return process.env.ALLOW_LOCAL_LLM?.trim().toLowerCase() === 'true';
}

function isLoopbackHost(rawUrl: string): boolean {
  try {
    return LOCAL_HOSTS.has(new URL(rawUrl.trim()).hostname.toLowerCase());
  } catch {
    return false;
  }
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
  // External endpoints carrying user API keys must use HTTPS strictly
  if (parsed.protocol !== 'https:') {
    return false;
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

export function sanitizeHeaderSecret(raw: string): string {
  let cleaned = raw.replace(/[\r\n\t\0]/g, '').trim();
  for (let i = 0; i < 2; i += 1) {
    if (
      (cleaned.startsWith('"') && cleaned.endsWith('"')) ||
      (cleaned.startsWith("'") && cleaned.endsWith("'"))
    ) {
      cleaned = cleaned.slice(1, -1).trim();
    }
    cleaned = cleaned.replace(/^Bearer\s+/i, '').trim();
  }
  if (!cleaned || cleaned.length > 512) return '';
  return cleaned;
}

export function inspectByokHeaders(
  headers: IncomingHttpHeaders,
): ByokInspectionResult {
  const rawProvider = readSingleHeader(headers, 'x-byok-provider').toLowerCase();
  const rawBaseUrl = readSingleHeader(headers, 'x-byok-base-url').replace(/\/+$/, '');
  const rawKeyHeader = readSingleHeader(headers, 'x-byok-key');

  if (!rawProvider) {
    if (rawBaseUrl || rawKeyHeader) {
      return {
        byok: null,
        error: {
          code: 'INVALID_PROVIDER',
          status: 400,
          message: 'يرجى اختيار مزود الذكاء الاصطناعي قبل إرسال المفتاح.',
        },
      };
    }
    return { byok: null };
  }

  if (!VALID_PROVIDER_IDS.includes(rawProvider as AiProviderId)) {
    return {
      byok: null,
      error: {
        code: 'INVALID_PROVIDER',
        status: 400,
        message: 'معرّف مزود الذكاء الاصطناعي غير صالح.',
      },
    };
  }

  const provider = rawProvider as AiProviderId;
  const isLocalCandidate = Boolean(rawBaseUrl && isLoopbackHost(rawBaseUrl));
  if (rawBaseUrl && !isAllowedByokBaseUrl(rawBaseUrl)) {
    if (isLocalCandidate && !isLocalLlmAllowed()) {
      return {
        byok: null,
        error: {
          code: 'LOCAL_LLM_BLOCKED',
          status: 403,
          message:
            'الاتصال بخادم محلي (Ollama / LM Studio / vLLM) معطّل في هذا الخادم حالياً. فعّل ALLOW_LOCAL_LLM=true في النسخة المحلية/الذاتية أو استخدم مزوداً سحابياً.',
        },
      };
    }
    return {
      byok: null,
      error: {
        code: 'INVALID_BASE_URL',
        status: 400,
        message:
          'عنوان خادم المزود غير صالح أو غير مشفّر (يجب أن يبدأ بـ https:// للخوادم الخارجية).',
      },
    };
  }

  const baseUrl = rawBaseUrl || undefined;
  const isLocalEndpoint = Boolean(baseUrl && isLocalCandidate);
  const cleanedKey = sanitizeHeaderSecret(rawKeyHeader);

  if (rawKeyHeader && !cleanedKey) {
    return {
      byok: null,
      error: {
        code: 'MISSING_KEY',
        status: 400,
        message: 'صيغة مفتاح API غير صالحة أو فارغة بعد التنظيف.',
      },
    };
  }

  // Local LLM servers (Ollama / LM Studio) frequently require no API key.
  const apiKey = cleanedKey || (isLocalEndpoint && isLocalLlmAllowed() ? 'local-llm' : '');
  if (!apiKey) {
    if (baseUrl && !isLocalEndpoint) {
      return {
        byok: null,
        error: {
          code: 'MISSING_KEY',
          status: 400,
          message: 'يرجى إدخال مفتاح API للاتصال بهذا المزود.',
        },
      };
    }
    return { byok: null };
  }

  const model = sanitizeRequestedModelName(
    readSingleHeader(headers, 'x-byok-model'),
  );

  return {
    byok: {
      provider,
      apiKey,
      ...(baseUrl ? { baseUrl } : {}),
      ...(model ? { model } : {}),
    },
  };
}

export function parseByokHeaders(
  headers: IncomingHttpHeaders,
): ByokOverride | null {
  return inspectByokHeaders(headers).byok;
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
  let list: unknown[] = [];
  if (Array.isArray(payload)) {
    list = payload;
  } else if (payload && typeof payload === 'object') {
    const data = (payload as { data?: unknown; models?: unknown }).data;
    if (Array.isArray(data)) {
      list = data;
    } else if (Array.isArray((payload as { models?: unknown }).models)) {
      list = (payload as { models: unknown[] }).models;
    }
  }
  const ids: string[] = [];
  for (const item of list) {
    if (item && typeof item === 'object') {
      const rec = item as { id?: unknown; name?: unknown };
      const rawId = typeof rec.id === 'string' ? rec.id : typeof rec.name === 'string' ? rec.name : '';
      if (rawId) {
        const safe = sanitizeRequestedModelName(rawId);
        if (safe) ids.push(safe);
      }
    }
  }
  return sortIdsFreeFirst(Array.from(new Set(ids))).slice(0, 400);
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
  return Array.from(new Set(ids)).slice(0, 400);
}

export function resolveModelsEndpointUrl(
  provider: AiProviderId,
  baseUrl?: string,
): { url: string; isLocal: boolean; errorMessage?: string } {
  if (provider === 'gemini') {
    return {
      url: 'https://generativelanguage.googleapis.com/v1beta/models?pageSize=1000',
      isLocal: false,
    };
  }
  if (provider === 'anthropic') {
    const base = (baseUrl || 'https://api.anthropic.com').replace(/\/+$/, '');
    if (!isAllowedByokBaseUrl(base)) {
      return {
        url: '',
        isLocal: false,
        errorMessage: 'عنوان خادم المزود غير مسموح به أمنياً.',
      };
    }
    return {
      url: `${base}/v1/models`,
      isLocal: isLoopbackHost(base),
    };
  }

  const defaultBase =
    provider === 'openrouter'
      ? 'https://openrouter.ai/api/v1'
      : 'https://api.openai.com/v1';
  const base = (baseUrl || defaultBase).replace(/\/+$/, '');
  if (!isAllowedByokBaseUrl(base)) {
    const localBlocked = isLoopbackHost(base) && !isLocalLlmAllowed();
    return {
      url: '',
      isLocal: false,
      errorMessage: localBlocked
        ? 'الاتصال بخادم محلي (Ollama / LM Studio / vLLM) معطّل في هذا الخادم حالياً. فعّل ALLOW_LOCAL_LLM=true في النسخة المحلية/الذاتية.'
        : 'عنوان الخادم غير مسموح به أمنياً.',
    };
  }

  // GitHub Models inference endpoint returns plain-text "OK" on /models; use catalog API instead.
  if (/^https:\/\/models\.github\.ai\/inference$/i.test(base)) {
    return {
      url: 'https://models.github.ai/catalog/models',
      isLocal: false,
    };
  }

  return {
    url: `${base}/models`,
    isLocal: isLoopbackHost(base),
  };
}

export function parseModelsPayloadSafely(
  provider: AiProviderId,
  rawText: string,
): { ok: boolean; models: string[]; nonJson?: boolean } {
  let json: unknown;
  try {
    json = JSON.parse(rawText);
  } catch {
    return { ok: false, models: [], nonJson: true };
  }
  const models =
    provider === 'gemini'
      ? extractGeminiModelIds(json)
      : extractOpenAiModelIds(json);
  return { ok: true, models };
}

async function fetchModelsResponse(
  url: string,
  headers: Record<string, string>,
  isLocal: boolean,
  signal: AbortSignal,
): Promise<Response | null> {
  if (isLocal && isLocalLlmAllowed()) {
    const resp = await fetch(url, { headers, redirect: 'manual', signal });
    if (resp.status >= 300 && resp.status < 400) {
      return null;
    }
    return resp;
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
    const resolved = resolveModelsEndpointUrl(params.provider, params.baseUrl);
    if (!resolved.url) {
      return {
        ok: false,
        models: [],
        message: resolved.errorMessage || 'عنوان خادم المزود غير صالح.',
      };
    }

    const headers: Record<string, string> = {
      Accept: 'application/json',
      'User-Agent': 'POST-Newsroom/1.0',
    };

    if (params.provider === 'gemini') {
      headers['x-goog-api-key'] = params.apiKey;
    } else if (params.provider === 'anthropic') {
      headers['x-api-key'] = params.apiKey;
      headers['anthropic-version'] = '2023-06-01';
    } else if (params.apiKey && params.apiKey !== 'local-llm') {
      headers.Authorization = `Bearer ${params.apiKey}`;
    }

    const resp = await fetchModelsResponse(
      resolved.url,
      headers,
      resolved.isLocal,
      effectiveSignal,
    );
    if (!resp) {
      return { ok: false, models: [], message: 'تعذر الوصول إلى خادم المزود أو العنوان محظور أمنياً.' };
    }
    if (!resp.ok) {
      const errBody = await resp.text().catch(() => '');
      if (
        resp.status === 401 ||
        resp.status === 403 ||
        (resp.status === 400 &&
          /API_KEY_INVALID|API key not valid|key not valid|invalid_api_key/i.test(errBody))
      ) {
        return {
          ok: false,
          models: [],
          message:
            params.provider === 'gemini'
              ? 'مفتاح Google Gemini غير صالح أو غير مفعّل.'
              : 'المفتاح غير صالح أو لا يملك صلاحية عرض النماذج.',
        };
      }
      if (resp.status === 429) {
        return { ok: false, models: [], message: 'تم تجاوز حد الطلبات لدى المزود مؤقتاً.' };
      }
      return { ok: false, models: [], message: `رفض المزود جلب النماذج (HTTP ${resp.status}).` };
    }

    const rawText = await resp.text();
    const parsed = parseModelsPayloadSafely(params.provider, rawText);
    if (parsed.nonJson) {
      return {
        ok: false,
        models: [],
        message: 'أعاد المزود استجابة غير JSON لقائمة النماذج. يمكنك إدخال اسم النموذج يدوياً والضغط على «حفظ».',
      };
    }

    if (parsed.models.length === 0) {
      return {
        ok: true,
        models: [],
        message: 'تم التحقق من الاتصال، لكن المزود لم يُعد قائمة نماذج قابلة للاستخدام.',
      };
    }
    return {
      ok: true,
      models: parsed.models,
      message: `تم جلب ${parsed.models.length} نموذج بنجاح من حسابك.`,
    };
  } catch (err) {
    const rawMsg = err instanceof Error ? err.message : String(err);
    if (/ECONNREFUSED|connection refused/i.test(rawMsg)) {
      return {
        ok: false,
        models: [],
        message: 'تعذر الاتصال بالخادم المحلي. تأكد من تشغيل Ollama أو LM Studio أو vLLM ثم أعد المحاولة.',
      };
    }
    return {
      ok: false,
      models: [],
      message: `تعذر جلب النماذج: ${sanitizeTextForLog(rawMsg)}`,
    };
  } finally {
    clearTimeout(timeout);
  }
}
