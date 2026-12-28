import {
  canContinueFallbackChain,
  classifyFailoverError,
} from './failover.ts';

export function sanitizeRequestedModelName(rawModel: unknown): string | undefined {
  if (typeof rawModel !== 'string') return undefined;
  const trimmed = rawModel.trim();
  if (!trimmed || trimmed.length < 2 || trimmed.length > 80) return undefined;
  if (!/^[a-zA-Z0-9][a-zA-Z0-9._:/-]{1,79}$/.test(trimmed)) return undefined;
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
  message: string;
} {
  const raw = err instanceof Error ? err.message : String(err);
  if (raw === 'NO_PROVIDER_CONFIGURED') {
    return {
      status: 500,
      message:
        'لا يوجد أي مزود ذكاء اصطناعي مفعّل على الخادم. يرجى ضبط مفتاح واحد على الأقل (مثل GEMINI_API_KEY أو OPENAI_API_KEY أو ANTHROPIC_API_KEY) في لوحة Secrets.',
    };
  }
  if (/PERMISSION_DENIED|API_KEY_INVALID|401|403|invalid_api_key/i.test(raw)) {
    return {
      status: 403,
      message:
        'تعذر التحقق من مفتاح API لدى مزود الذكاء الاصطناعي. يرجى مراجعة المفاتيح في لوحة Settings > Secrets.',
    };
  }
  if (/RESOURCE_EXHAUSTED|429/i.test(raw)) {
    return {
      status: 429,
      message:
        'تم تجاوز حد الطلبات المسموح به لدى المزود حالياً. يرجى المحاولة بعد قليل أو اختيار مزود بديل مفعّل.',
    };
  }
  const kind = classifyFailoverError(err);
  if (kind === 'overload') {
    return {
      status: 503,
      message:
        'خادم الذكاء الاصطناعي يشهد ضغطاً مؤقتاً حالياً. أعد المحاولة بعد لحظات أو اختر نموذجاً بديلاً من نافذة «إعدادات الذكاء».',
    };
  }
  if (kind === 'timeout') {
    return {
      status: 504,
      message:
        'استغرقت استجابة النموذج وقتاً أطول من المعتاد. أعد المحاولة الآن أو اختر نموذجاً أسرع من «إعدادات الذكاء».',
    };
  }
  if (/NOT_FOUND|404/i.test(raw)) {
    return {
      status: 404,
      message: 'تعذر الوصول إلى النموذج المحدد لدى مزود الذكاء الاصطناعي.',
    };
  }
  return {
    status: 500,
    message:
      'حدث خطأ أثناء الاتصال بمحرك التحرير الذكي. يرجى المحاولة مرة أخرى.',
  };
}
