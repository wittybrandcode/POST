import React from 'react';
import { GoogleAuthProvider, signInWithPopup } from 'firebase/auth';
import { CheckCircle2, AlertCircle, Loader2, LogIn } from 'lucide-react';
import { auth, googleProvider } from '../firebase';
import { formatFirebaseAuthErrorAr } from '../utils/firebaseAuthError';
import { PostLogo } from './PostLogo';

/**
 * Focused RTL system-browser OAuth bridge rendered at `/desktop-auth?session=<nonce>`.
 * Runs inside the user's real browser (Chrome/Edge/Firefox) so Google OAuth popups
 * succeed cleanly, then relays short-lived tokens strictly back to the local loopback sidecar.
 */
export function DesktopAuthBridge() {
  const sessionId = React.useMemo(() => {
    if (typeof window === 'undefined') return '';
    return new URLSearchParams(window.location.search).get('session')?.trim() ?? '';
  }, []);

  const [state, setState] = React.useState<'idle' | 'working' | 'done' | 'error'>(
    sessionId ? 'idle' : 'error',
  );
  const [errorMsg, setErrorMsg] = React.useState<string | null>(
    sessionId ? null : 'رابط جلسة تسجيل الدخول غير مكتمل. أعد المحاولة من تطبيق POST.',
  );

  const reportErrorToDesktop = React.useCallback(
    async (code: string, message: string) => {
      if (!sessionId) return;
      try {
        await fetch('/api/auth/desktop/complete', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            sessionId,
            errorCode: code,
            errorMessage: message,
          }),
        });
      } catch {
        // Ignore reporting errors when desktop window is already closed
      }
    },
    [sessionId],
  );

  const handleContinue = React.useCallback(async () => {
    if (!sessionId) return;
    setState('working');
    setErrorMsg(null);
    try {
      const result = await signInWithPopup(auth, googleProvider);
      const credential = GoogleAuthProvider.credentialFromResult(result);
      const idToken = credential?.idToken ?? null;
      const accessToken = credential?.accessToken ?? null;

      if (!idToken && !accessToken) {
        const msg = 'لم يُرجع Google رمز تحقق صالحاً. حاول مرة أخرى.';
        setErrorMsg(msg);
        setState('error');
        await reportErrorToDesktop('auth/missing-credential', msg);
        return;
      }

      const res = await fetch('/api/auth/desktop/complete', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          sessionId,
          idToken,
          accessToken,
        }),
      });

      if (!res.ok) {
        const payload = (await res.json().catch(() => ({}))) as { error?: string };
        const msg =
          payload.error || 'تعذر إرسال تأكيد الدخول إلى تطبيق POST. أعد المحاولة.';
        setErrorMsg(msg);
        setState('error');
        return;
      }

      setState('done');
    } catch (err) {
      const code =
        err && typeof err === 'object' && 'code' in err
          ? String((err as { code?: unknown }).code)
          : '';
      const formatted = formatFirebaseAuthErrorAr(code, false);
      if (!formatted) {
        // User cancelled popup — notify desktop cleanly and return to idle button
        setState('idle');
        await reportErrorToDesktop('auth/popup-closed-by-user', '');
        return;
      }
      setErrorMsg(formatted);
      setState('error');
      await reportErrorToDesktop(code || 'auth/desktop-failed', formatted);
    }
  }, [reportErrorToDesktop, sessionId]);

  return (
    <div
      dir="rtl"
      className="min-h-screen w-full bg-[#F6F6F5] dark:bg-[#111114] text-[#18181B] dark:text-[#F4F4F5] flex items-center justify-center p-6"
    >
      <div className="w-full max-w-md bg-white dark:bg-[#18181B] border border-[#E4E4E2] dark:border-[#2A2A32] p-6 space-y-5">
        <div className="flex items-center gap-3 border-b border-[#E4E4E2] dark:border-[#2A2A32] pb-4">
          <PostLogo size="inline" className="!h-9 !px-2.5 shrink-0" />
          <div>
            <h1 className="text-[15px] font-extrabold leading-tight">
              تسجيل الدخول لتطبيق POST لسطح المكتب
            </h1>
            <p className="text-[11.5px] text-[#52525B] dark:text-[#A1A1AA]">
              المصادقة الرسمية الآمنة عبر متصفحك الافتراضي بحساب Google / Gmail
            </p>
          </div>
        </div>

        {state === 'done' ? (
          <div
            data-testid="desktop-auth-success"
            className="space-y-3 py-2 text-center"
          >
            <CheckCircle2 className="w-10 h-10 text-[#047857] dark:text-[#34D399] mx-auto" />
            <div className="text-[14px] font-bold">
              تم تسجيل الدخول بنجاح!
            </div>
            <p className="text-[12px] text-[#52525B] dark:text-[#A1A1AA] leading-relaxed">
              تم ربط حسابك بتطبيق <strong>POST</strong> على جهازك. يمكنك إغلاق
              هذه النافذة الآن والعودة إلى غرفة التحرير.
            </p>
          </div>
        ) : (
          <div className="space-y-4">
            <p className="text-[12px] leading-relaxed text-[#52525B] dark:text-[#A1A1AA]">
              اضغط الزر أدناه لاختيار حسابك في <strong>Google</strong> والموافقة
              على المزامنة الاختيارية (الأرشيف ومساحة التطبيق المخفية فقط). لا
              يُحفظ أي رمز مرور على القرص.
            </p>

            {errorMsg && (
              <div
                role="alert"
                className="flex items-start gap-2 p-3 bg-[#FEF2F2] dark:bg-[#2A1618] border border-[#FECACA] dark:border-[#5C2024] text-[11.5px] text-[#991B1B] dark:text-[#FCA5A5] leading-relaxed"
              >
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{errorMsg}</span>
              </div>
            )}

            <button
              type="button"
              data-testid="desktop-auth-continue-btn"
              disabled={state === 'working' || !sessionId}
              onClick={() => void handleContinue()}
              className="post-press w-full h-10 inline-flex items-center justify-center gap-2 bg-[#18181B] dark:bg-white text-white dark:text-[#18181B] hover:bg-[#3F3F46] dark:hover:bg-[#E4E4E7] disabled:opacity-50 text-[12.5px] font-extrabold transition-colors"
            >
              {state === 'working' ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                  <span>جارٍ فتح نافذة Google...</span>
                </>
              ) : (
                <>
                  <LogIn className="w-4 h-4 shrink-0" />
                  <span>متابعة الدخول بحساب Google / Gmail</span>
                </>
              )}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
