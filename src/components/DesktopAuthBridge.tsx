import React from 'react';
import { GoogleAuthProvider, signInWithPopup } from 'firebase/auth';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  Loader2,
  LogIn,
} from 'lucide-react';
import firebaseConfig from '../../firebase-applet-config.json';
import { auth, googleProvider } from '../firebase';
import {
  buildAuthorizedBridgeUrl,
  parseValidLoopbackPort,
} from '../utils/desktopGoogleAuth';
import { formatFirebaseAuthErrorAr } from '../utils/firebaseAuthError';
import { PostLogo } from './PostLogo';

const RECOVERABLE_POPUP_ERROR_CODES = new Set([
  'auth/popup-closed-by-user',
  'auth/cancelled-popup-request',
  'auth/popup-blocked',
  'auth/unauthorized-domain',
  'auth/network-request-failed',
]);

function submitLoopbackFormFallback(
  port: number,
  payload: {
    sessionId: string;
    idToken: string | null;
    accessToken: string | null;
  },
): void {
  const form = document.createElement('form');
  form.method = 'POST';
  form.action = `http://127.0.0.1:${port}/api/auth/desktop/complete-form`;
  form.style.display = 'none';

  const appendField = (name: string, value: string) => {
    const input = document.createElement('input');
    input.type = 'hidden';
    input.name = name;
    input.value = value;
    form.appendChild(input);
  };

  appendField('sessionId', payload.sessionId);
  if (payload.idToken) appendField('idToken', payload.idToken);
  if (payload.accessToken) appendField('accessToken', payload.accessToken);

  document.body.appendChild(form);
  form.submit();
}

/**
 * Focused RTL system-browser OAuth bridge rendered at `/desktop-auth?session=<nonce>`.
 * Works both directly on `http://localhost:<port>` (when `localhost` is authorized in Firebase)
 * and via the authorized HTTPS bridge (`?session=<nonce>&port=<port>`) relaying one-time tokens
 * strictly back to `http://127.0.0.1:<port>`.
 */
export function DesktopAuthBridge() {
  const params = React.useMemo(() => {
    if (typeof window === 'undefined') return new URLSearchParams();
    return new URLSearchParams(window.location.search);
  }, []);

  const isDoneParam = params.get('done') === '1';
  const isRelayErrorParam = params.get('relayError') === '1';
  const sessionId = params.get('session')?.trim() ?? '';
  const relayPort = React.useMemo(
    () => parseValidLoopbackPort(params.get('port')),
    [params],
  );
  const currentHost =
    typeof window !== 'undefined' && window.location.hostname
      ? window.location.hostname
      : 'localhost';
  const currentPort =
    typeof window !== 'undefined' ? window.location.port : '';
  const isLocalHost = currentHost === 'localhost' || currentHost === '127.0.0.1';
  const authorizedBridgeUrl = React.useMemo(
    () =>
      isLocalHost && sessionId
        ? buildAuthorizedBridgeUrl(sessionId, currentPort)
        : null,
    [currentPort, isLocalHost, sessionId],
  );

  const firebaseProjectId =
    (firebaseConfig as { projectId?: string }).projectId?.trim() ?? '';
  const firebaseAuthSettingsUrl = firebaseProjectId
    ? `https://console.firebase.google.com/project/${encodeURIComponent(firebaseProjectId)}/authentication/settings`
    : 'https://console.firebase.google.com/';

  const [state, setState] = React.useState<'idle' | 'working' | 'done' | 'error'>(
    isDoneParam ? 'done' : isRelayErrorParam || !sessionId ? 'error' : 'idle',
  );
  const [errorCode, setErrorCode] = React.useState<string>('');
  const [errorMsg, setErrorMsg] = React.useState<string | null>(
    isDoneParam
      ? null
      : isRelayErrorParam
        ? 'انتهت صلاحية جلسة الدخول المحلية أو تم استخدامها مسبقاً. ابدأ الدخول مجدداً من تطبيق POST.'
        : sessionId
          ? null
          : 'رابط جلسة تسجيل الدخول غير مكتمل. أعد المحاولة من تطبيق POST.',
  );
  const [copiedDomain, setCopiedDomain] = React.useState(false);

  const completeEndpointBase = relayPort
    ? `http://127.0.0.1:${relayPort}`
    : '';

  const reportErrorToDesktop = React.useCallback(
    async (code: string, message: string) => {
      if (!sessionId) return;
      try {
        await fetch(`${completeEndpointBase}/api/auth/desktop/complete`, {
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
    [completeEndpointBase, sessionId],
  );

  const handleCopyDomain = React.useCallback(() => {
    if (!navigator.clipboard?.writeText) return;
    void navigator.clipboard
      .writeText(currentHost)
      .then(() => {
        setCopiedDomain(true);
        window.setTimeout(() => setCopiedDomain(false), 1800);
      })
      .catch(() => {
        // Ignore clipboard denial
      });
  }, [currentHost]);

  const handleContinue = React.useCallback(async () => {
    if (!sessionId) return;
    setState('working');
    setErrorCode('');
    setErrorMsg(null);
    try {
      const result = await signInWithPopup(auth, googleProvider);
      const credential = GoogleAuthProvider.credentialFromResult(result);
      const idToken = credential?.idToken ?? null;
      const accessToken = credential?.accessToken ?? null;

      if (!idToken && !accessToken) {
        const msg = 'لم يُرجع Google رمز تحقق صالحاً. حاول مرة أخرى.';
        setErrorCode('auth/missing-credential');
        setErrorMsg(msg);
        setState('error');
        await reportErrorToDesktop('auth/missing-credential', msg);
        return;
      }

      try {
        const res = await fetch(`${completeEndpointBase}/api/auth/desktop/complete`, {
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
          setErrorCode('auth/relay-failed');
          setErrorMsg(msg);
          setState('error');
          return;
        }

        setState('done');
      } catch (fetchErr) {
        // If browser blocked HTTPS -> 127.0.0.1 fetch (PNA/CORS), use zero-CORS loopback form POST
        if (relayPort) {
          submitLoopbackFormFallback(relayPort, {
            sessionId,
            idToken,
            accessToken,
          });
          return;
        }
        throw fetchErr;
      }
    } catch (err) {
      const code =
        err && typeof err === 'object' && 'code' in err
          ? String((err as { code?: unknown }).code)
          : '';
      const formatted = formatFirebaseAuthErrorAr(code, true);
      if (!formatted) {
        setState('idle');
        return;
      }
      setErrorCode(code);
      setErrorMsg(formatted);
      setState('error');
      if (!RECOVERABLE_POPUP_ERROR_CODES.has(code)) {
        await reportErrorToDesktop(code || 'auth/desktop-failed', formatted);
      }
    }
  }, [completeEndpointBase, relayPort, reportErrorToDesktop, sessionId]);

  const isUnauthorizedDomain = errorCode === 'auth/unauthorized-domain';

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
                data-testid="desktop-auth-error"
                className="p-3 bg-[#FEF2F2] dark:bg-[#2A1618] border border-[#FECACA] dark:border-[#5C2024] text-[11.5px] text-[#991B1B] dark:text-[#FCA5A5] leading-relaxed space-y-2.5"
              >
                <div className="flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{errorMsg}</span>
                </div>

                {isUnauthorizedDomain && (
                  <div className="pt-2 border-t border-[#FECACA] dark:border-[#5C2024] space-y-2.5 text-[11px] text-[#7F1D1D] dark:text-[#FECACA]">
                    {authorizedBridgeUrl && (
                      <div className="space-y-1.5">
                        <div className="font-bold text-[#18181B] dark:text-white">
                          حل فوري دون تعديل إعدادات Firebase:
                        </div>
                        <a
                          href={authorizedBridgeUrl}
                          data-testid="desktop-auth-bridge-link"
                          className="post-press w-full h-9 px-3 inline-flex items-center justify-center gap-2 bg-[#F40009] hover:bg-[#D60008] text-white text-[12px] font-extrabold transition-colors"
                        >
                          <ExternalLink className="w-3.5 h-3.5 shrink-0" />
                          <span>إكمال الدخول فوراً عبر جسر POST المصرّح به</span>
                        </a>
                      </div>
                    )}

                    <div className="pt-1.5 border-t border-[#FECACA]/60 dark:border-[#5C2024]/60 space-y-2">
                      <div>
                        أو أضف النطاق{' '}
                        <code
                          dir="ltr"
                          className="px-1.5 py-0.5 font-mono font-bold bg-white/80 dark:bg-black/30"
                        >
                          {currentHost}
                        </code>{' '}
                        مرة واحدة داخل{' '}
                        <strong className="font-mono" dir="ltr">
                          Authorized domains
                        </strong>{' '}
                        في مشروع Firebase{' '}
                        {firebaseProjectId ? (
                          <code dir="ltr" className="font-mono font-bold">
                            {firebaseProjectId}
                          </code>
                        ) : null}
                        :
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <button
                          type="button"
                          data-testid="desktop-auth-copy-domain-btn"
                          onClick={handleCopyDomain}
                          className="post-press h-7 px-2.5 inline-flex items-center gap-1 bg-white dark:bg-[#18181B] text-[#18181B] dark:text-white border border-[#FECACA] dark:border-[#5C2024] text-[10.5px] font-bold"
                        >
                          {copiedDomain ? (
                            <Check className="w-3 h-3 text-[#047857] dark:text-[#34D399]" />
                          ) : (
                            <Copy className="w-3 h-3" />
                          )}
                          <span>{copiedDomain ? 'تم النسخ' : `نسخ ${currentHost}`}</span>
                        </button>
                        <a
                          href={firebaseAuthSettingsUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          data-testid="desktop-auth-firebase-link"
                          className="post-press h-7 px-2.5 inline-flex items-center gap-1 bg-[#991B1B] hover:bg-[#7F1D1D] text-white text-[10.5px] font-bold"
                        >
                          <ExternalLink className="w-3 h-3" />
                          <span>فتح إعدادات Firebase Auth</span>
                        </a>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            )}

            <button
              type="button"
              data-testid="desktop-auth-continue-btn"
              disabled={state === 'working' || !sessionId || isRelayErrorParam}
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
