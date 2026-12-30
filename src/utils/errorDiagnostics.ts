export type ErrorDiagnosticCode =
  | 'INVALID_API_KEY'
  | 'QUOTA_EXCEEDED'
  | 'MODEL_NOT_FOUND'
  | 'LOCAL_LLM_UNREACHABLE'
  | 'LOCAL_LLM_BLOCKED'
  | 'NETWORK_OFFLINE'
  | 'TIMEOUT'
  | 'SERVER_ERROR'
  | 'UNKNOWN';

export interface DiagnosticResult {
  code: ErrorDiagnosticCode;
  messageAr: string;
  hintAr: string;
}

/**
 * Translates raw HTTP statuses and provider/network error text into clear,
 * actionable Arabic diagnostics without leaking sensitive keys or payloads.
 */
export function diagnoseRuntimeError(
  rawMessage: string | null | undefined,
  httpStatus?: number,
): DiagnosticResult {
  const msg = (rawMessage ?? '').trim();
  const lower = msg.toLowerCase();

  if (
    httpStatus === 401 ||
    httpStatus === 403 ||
    /invalid api key|api_key_invalid|unauthorized|authentication failed|incorrect api key|permission denied/i.test(
      lower,
    )
  ) {
    return {
      code: 'INVALID_API_KEY',
      messageAr: 'مفتاح API غير صالح أو لا يملك الصلاحية المطلوبة.',
      hintAr: 'تأكد من نسخ المفتاح كاملاً وتفعيله من لوحة تحكم المزوّد ثم أعد الفحص.',
    };
  }

  if (
    httpStatus === 429 ||
    /quota|rate limit|too many requests|resource_exhausted|insufficient_quota|billing/i.test(
      lower,
    )
  ) {
    return {
      code: 'QUOTA_EXCEEDED',
      messageAr: 'تم بلوغ حد الطلبات أو نفاد الحصة المجانية للمفتاح.',
      hintAr: 'انتظر دقيقة ثم أعد المحاولة، أو اختر نموذجاً بديلاً من «إعدادات الذكاء».',
    };
  }

  if (
    httpStatus === 404 ||
    /model .* not found|does not exist|unknown model|not supported for generatecontent|deprecated model/i.test(
      lower,
    )
  ) {
    return {
      code: 'MODEL_NOT_FOUND',
      messageAr: 'النموذج المحدد غير متاح لهذا المفتاح أو تم تغيير اسمه.',
      hintAr: 'اضغط «فحص» في نافذة «إعدادات الذكاء» لاختيار نموذج متاح.',
    };
  }

  if (/allow_local_llm|local.*blocked|localhost.*not allowed|loopback/i.test(lower)) {
    return {
      code: 'LOCAL_LLM_BLOCKED',
      messageAr: 'الاتصال بخادم الذكاء الاصطناعي المحلي غير مفعّل في هذا النشر العام.',
      hintAr: 'لربط Ollama أو vLLM محلياً، شغّل النسخة الذاتية مع تفعيل متغير ALLOW_LOCAL_LLM=true.',
    };
  }

  if (
    /econnrefused|11434|ollama.*unreachable|failed to fetch.*localhost|connect econnrefused/i.test(
      lower,
    )
  ) {
    return {
      code: 'LOCAL_LLM_UNREACHABLE',
      messageAr: 'تعذر الوصول إلى خادم النموذج المحلي (مثل Ollama).',
      hintAr: 'تحقق من تشغيل الخدمة المحلية وصحة عنوان Base URL والمنفذ ثم أعد المحاولة.',
    };
  }

  if (/timeout|timed out|aborterror|deadline exceeded/i.test(lower)) {
    return {
      code: 'TIMEOUT',
      messageAr: 'استغرق الاتصال بالخادم وقتاً أطول من المسموح به.',
      hintAr: 'أعد المحاولة الآن، أو جرّب نموذجاً أسرع للمسودات الأولية.',
    };
  }

  if (/failed to fetch|networkerror|enotfound|offline|network/i.test(lower)) {
    return {
      code: 'NETWORK_OFFLINE',
      messageAr: 'تعذر الاتصال بالشبكة أو بالخادم في الوقت الحالي.',
      hintAr: 'تحقق من اتصال الإنترنت — ستبقى مسوداتك محفوظة محلياً على جهازك.',
    };
  }

  if (
    (typeof httpStatus === 'number' && httpStatus >= 500) ||
    /unavailable|overloaded|high demand|ضغطاً مؤقتاً|\b503\b/i.test(lower)
  ) {
    return {
      code: 'SERVER_ERROR',
      messageAr: 'يشهد مزوّد الذكاء الاصطناعي ضغطاً مؤقتاً حالياً.',
      hintAr: 'أعد المحاولة بعد لحظات أو اختر نموذجاً بديلاً من «إعدادات الذكاء».',
    };
  }

  const hasArabicSentence = Boolean(msg && /[\u0600-\u06FF]/.test(msg));
  return {
    code: 'UNKNOWN',
    messageAr: hasArabicSentence ? msg : 'تعذر إتمام الطلب في الوقت الحالي.',
    hintAr:
      hasArabicSentence && /[.!؟]|المحاولة|إعدادات/.test(msg)
        ? ''
        : 'تحقق من إعدادات المفتاح والاتصال ثم أعد المحاولة.',
  };
}

/** Formats a diagnostic into a single concise Arabic sentence for inline banners. */
export function formatDiagnosticArabic(
  rawMessage: string | null | undefined,
  httpStatus?: number,
): string {
  const result = diagnoseRuntimeError(rawMessage, httpStatus);
  return `${result.messageAr} ${result.hintAr}`.trim();
}
