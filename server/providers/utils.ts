import type { ProviderErrorCode } from '../../src/utils/apiKeyManager.ts';
import {
  canContinueFallbackChain,
  classifyFailoverError,
} from './failover.ts';

export function sanitizeRequestedModelName(rawModel: unknown): string | undefined {
  if (typeof rawModel !== 'string') return undefined;
  const trimmed = rawModel.trim();
  if (!trimmed || trimmed.length < 2 || trimmed.length > 140) return undefined;
  if (!/^[a-zA-Z0-9][a-zA-Z0-9._:/-]{1,139}$/.test(trimmed)) return undefined;
  return trimmed;
}

export function isTransientProviderError(err: unknown): boolean {
  return canContinueFallbackChain(err);
}

export function getAnthropicMaxTokens(model: string): number {
  const lower = model.trim().toLowerCase();
  if (/^claude-3-(?:opus|haiku)(?:-|$)/.test(lower)) {
    return 4096;
  }
  return 8192;
}

export async function consumeSseLines(
  body: ReadableStream<Uint8Array>,
  abortSignal: AbortSignal,
  onDataLine: (dataPayload: string) => void,
): Promise<void> {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';

  while (true) {
    if (abortSignal.aborted) break;
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });

    const lines = buffer.split(/\r?\n/);
    buffer = lines.pop() ?? '';

    for (const rawLine of lines) {
      const line = rawLine.trim();
      if (!line.startsWith('data:')) continue;
      const payload = line.slice(5).trim();
      if (!payload || payload === '[DONE]') continue;
      onDataLine(payload);
    }
  }
}

export function formatProviderErrorMessage(err: unknown): {
  status: number;
  errorCode: ProviderErrorCode;
  message: string;
} {
  const raw = err instanceof Error ? err.message : String(err);
  if (raw === 'NO_PROVIDER_CONFIGURED') {
    return {
      status: 500,
      errorCode: 'missing_key',
      message:
        'لا يوجد أي مزود ذكاء اصطناعي مفعّل حالياً. أضف مفتاح API من نافذة «إعدادات الذكاء والمفاتيح» للبدء فوراً.',
    };
  }
  if (/PERMISSION_DENIED|API_KEY_INVALID|API key not valid|key not valid|invalid_api_key|unauthorized|\b401\b|\b403\b/i.test(raw)) {
    return {
      status: 403,
      errorCode: 'invalid_key',
      message:
        'مفتاح API غير صالح أو لا يملك الصلاحية المطلوبة. تحقق من المفتاح في «إعدادات الذكاء والمفاتيح» ثم أعد المحاولة.',
    };
  }
  if (/RESOURCE_EXHAUSTED|rate.?limit|too many requests|\b429\b/i.test(raw)) {
    return {
      status: 429,
      errorCode: 'quota_exceeded',
      message:
        'تم تجاوز حد الطلبات المسموح به أو نفاد الحصة المجانية لدى المزود حالياً. انتظر قليلاً أو اختر نموذجاً/مفتاحاً بديلاً.',
    };
  }
  const kind = classifyFailoverError(err);
  if (kind === 'overload') {
    return {
      status: 503,
      errorCode: 'server_error',
      message:
        'خادم الذكاء الاصطناعي يشهد ضغطاً مؤقتاً حالياً. أعد المحاولة بعد لحظات أو اختر نموذجاً بديلاً من «إعدادات الذكاء والمفاتيح».',
    };
  }
  if (
    kind === 'timeout' ||
    /AbortError|aborted|timed?\s*out|DEADLINE_EXCEEDED/i.test(raw)
  ) {
    return {
      status: 504,
      errorCode: 'timeout',
      message:
        'استغرقت استجابة النموذج وقتاً أطول من المعتاد. أعد المحاولة الآن أو اختر نموذجاً أسرع.',
    };
  }
  if (/ECONNREFUSED|connection refused/i.test(raw)) {
    return {
      status: 502,
      errorCode: 'local_offline',
      message:
        'تعذر الاتصال بخادم المزود. تحقق من عنوان الخادم، وإذا كنت تستخدم Ollama أو LM Studio فتأكد من تشغيله محلياً.',
    };
  }
  if (/NOT_FOUND|\b404\b/i.test(raw)) {
    return {
      status: 404,
      errorCode: 'model_unavailable',
      message:
        'النموذج المحدد غير متاح لدى مزود الذكاء الاصطناعي. اختر نموذجاً آخر من القائمة.',
    };
  }
  if (/INVALID_ARGUMENT|\b400\b/i.test(raw)) {
    return {
      status: 400,
      errorCode: 'bad_request',
      message:
        'رفض المزود الطلب أو معاملات النموذج المحدد (HTTP 400). جرّب اختيار نموذج آخر متاح.',
    };
  }
  if (/ENOTFOUND|EAI_AGAIN|fetch failed/i.test(raw)) {
    return {
      status: 502,
      errorCode: 'network',
      message:
        'تعذر الوصول إلى خادم المزود عبر الشبكة. تحقق من اتصال الإنترنت ومن عنوان الـ API ثم أعد المحاولة.',
    };
  }
  return {
    status: 500,
    errorCode: 'server_error',
    message:
      'حدث خطأ أثناء الاتصال بمحرك التحرير الذكي. يرجى المحاولة مرة أخرى.',
  };
}
