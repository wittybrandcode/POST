/**
 * Maps Firebase Auth error codes to concise, actionable Arabic diagnostics.
 */
export function formatFirebaseAuthErrorAr(
  rawCode: string,
  isDesktop = false,
): string | null {
  const code = rawCode.trim();
  if (
    code === 'auth/popup-closed-by-user' ||
    code === 'auth/cancelled-popup-request'
  ) {
    return null;
  }

  if (code === 'auth/popup-blocked') {
    return 'حظر المتصفح نافذة تسجيل الدخول — اسمح بالنوافذ المنبثقة ثم أعد المحاولة.';
  }

  if (code === 'auth/network-request-failed') {
    return 'تعذر الاتصال بخوادم Google — تحقق من اتصال الإنترنت ثم أعد المحاولة.';
  }

  if (code === 'auth/unauthorized-domain') {
    return isDesktop
      ? 'تأكد من تفعيل النطاق localhost في Firebase Auth (Authorized Domains) ثم أعد المحاولة.'
      : 'هذا النطاق غير مصرّح له في إعدادات Firebase Auth (Authorized Domains).';
  }

  if (code === 'auth/invalid-credential') {
    return 'تعذر التحقق من رمز Google المُرجع. أعد محاولة تسجيل الدخول.';
  }

  if (
    code === 'auth/operation-not-supported-in-this-environment' ||
    (isDesktop && code === 'auth/internal-error')
  ) {
    return 'تسجيل الدخول المنبثق عبر Google غير مدعوم مباشرة داخل WebView؛ استخدم متصفحك الافتراضي لإكمال الدخول.';
  }

  if (code) {
    return `تعذر تسجيل الدخول بحساب Google (${code}). حاول مرة أخرى.`;
  }

  return 'تعذر تسجيل الدخول بحساب Google حالياً. حاول مرة أخرى.';
}
