import React from 'react';
import {
  CheckCircle2,
  ClipboardPaste,
  HardDrive,
  KeyRound,
  ShieldCheck,
  Sparkles,
  X,
} from 'lucide-react';
import {
  BYOK_PRESETS,
  detectProviderFromApiKey,
  loadByokConfig,
  normalizeApiKeyInput,
  saveByokConfig,
} from '../utils/byokStorage';

export const ONBOARDING_COMPLETED_KEY = 'post_onboarding_done_v1';

interface OnboardingModalProps {
  open: boolean;
  onClose: () => void;
  onCompleted?: () => void;
}

export function OnboardingModal({
  open,
  onClose,
  onCompleted,
}: OnboardingModalProps) {
  const [step, setStep] = React.useState<1 | 2>(1);
  const [apiKey, setApiKey] = React.useState(() => loadByokConfig().apiKey);
  const [detectedLabel, setDetectedLabel] = React.useState<string | null>(null);
  const [notice, setNotice] = React.useState<string | null>(null);

  React.useEffect(() => {
    if (!open) return;
    setStep(1);
    setNotice(null);
    const current = loadByokConfig().apiKey;
    setApiKey(current);
    setDetectedLabel(detectProviderFromApiKey(current)?.label ?? null);
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const handleKeyChange = (val: string) => {
    const cleaned = normalizeApiKeyInput(val);
    setApiKey(cleaned);
    setNotice(null);
    setDetectedLabel(detectProviderFromApiKey(cleaned)?.label ?? null);
  };

  const handlePaste = async () => {
    try {
      const text = await navigator.clipboard.readText();
      if (text.trim()) {
        handleKeyChange(text);
      }
    } catch {
      setNotice('اضغط Ctrl+V داخل الحقل للصق المفتاح.');
    }
  };

  const handleSaveStepOne = () => {
    const trimmed = normalizeApiKeyInput(apiKey);
    if (trimmed) {
      const current = loadByokConfig();
      const detected = detectProviderFromApiKey(trimmed) ?? BYOK_PRESETS[0];
      saveByokConfig({
        ...current,
        enabled: true,
        apiKey: trimmed,
        activeProvider: detected.provider,
        baseUrl: detected.baseUrl,
        model: detected.defaultModel,
      });
    }
    setStep(2);
  };

  const handleFinish = () => {
    try {
      window.localStorage.setItem(ONBOARDING_COMPLETED_KEY, '1');
    } catch {
      // Ignore storage errors
    }
    onCompleted?.();
    onClose();
  };

  return (
    <div
      className="post-backdrop-in fixed inset-0 z-[60] flex items-center justify-center bg-[#18181B]/70 dark:bg-black/80 p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby="onboarding-title"
      data-testid="onboarding-modal"
    >
      <div
        dir="rtl"
        onClick={(e) => e.stopPropagation()}
        className="post-modal-in w-full max-w-lg bg-white dark:bg-[#202024] border border-[#E4E4E2] dark:border-[#2C2C33] shadow-2xl overflow-hidden"
      >
        <div className="px-4 py-3 border-b border-[#E4E4E2] dark:border-[#2C2C33] flex items-center justify-between gap-2">
          <div>
            <h2
              id="onboarding-title"
              className="text-[13.5px] font-extrabold text-[#18181B] dark:text-white"
            >
              الإعداد السريع (خطوتان فقط)
            </h2>
            <p className="text-[10.5px] text-[#52525B] dark:text-[#A1A1AA]">
              الخطوة {step} من 2
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق المعالج"
            className="w-7 h-7 inline-flex items-center justify-center bg-[#EBEBEA] dark:bg-[#313138] border-0 text-[#18181B] dark:text-white"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="p-4 space-y-3">
          {step === 1 ? (
            <>
              <div className="flex items-start gap-2.5">
                <KeyRound className="w-4 h-4 text-[#18181B] dark:text-white shrink-0 mt-0.5" />
                <div className="space-y-1">
                  <div className="text-[12px] font-extrabold text-[#18181B] dark:text-white">
                    أضف مفتاح الذكاء الاصطناعي الخاص بك (بلا تسجيل دخول)
                  </div>
                  <p className="text-[11px] leading-relaxed text-[#52525B] dark:text-[#A1A1AA]">
                    يعمل التطبيق محلياً بالكامل على جهازك. ألصق مفتاح أي منصة — مجانية
                    أو مدفوعة مثل Google Gemini أو OpenRouter (:free) أو Groq أو
                    Cerebras أو Claude أو OpenAI — وسنتعرّف عليه تلقائياً.
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-1.5">
                <input
                  type="password"
                  dir="ltr"
                  data-testid="onboarding-key-input"
                  value={apiKey}
                  onChange={(e) => handleKeyChange(e.target.value)}
                  placeholder="AIza... / sk-or-... / gsk_... / csk-... / sk-ant-... / sk-..."
                  className="flex-1 h-9 px-3 text-[11.5px] font-mono bg-[#F6F6F5] dark:bg-[#18181B] border border-[#D4D4D2] dark:border-[#3F3F46] text-[#18181B] dark:text-white focus:outline-none focus:border-[#18181B] dark:focus:border-white"
                />
                <button
                  type="button"
                  onClick={() => void handlePaste()}
                  className="post-press h-9 px-3 inline-flex items-center gap-1.5 bg-[#EBEBEA] dark:bg-[#2E2E35] text-[#18181B] dark:text-white text-[11px] font-bold border-0 shrink-0"
                >
                  <ClipboardPaste className="w-3.5 h-3.5" />
                  <span>لصق</span>
                </button>
              </div>

              {detectedLabel && (
                <div className="inline-flex items-center gap-1.5 text-[11px] font-bold text-[#047857] dark:text-[#34D399]">
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>تم التعرّف تلقائياً: {detectedLabel}</span>
                </div>
              )}
              {notice && (
                <div className="text-[11px] font-semibold text-[#B45309] dark:text-[#FBBF24]">
                  {notice}
                </div>
              )}

              <div className="p-2.5 bg-[#ECFDF5] dark:bg-[#12261F] border border-[#A7F3D0] dark:border-[#1E4738] flex items-center gap-2 text-[10.5px] text-[#065F46] dark:text-[#A7F3D0]">
                <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
                <span>مفتاحك ومقالاتك تُحفظ محلياً على جهازك فقط بلا أي حساب.</span>
              </div>
            </>
          ) : (
            <>
              <div className="flex items-start gap-2.5">
                <HardDrive className="w-4 h-4 text-[#18181B] dark:text-white shrink-0 mt-0.5" />
                <div className="space-y-1">
                  <div className="text-[12px] font-extrabold text-[#18181B] dark:text-white">
                    مكان حفظ مسوداتك وأرشيفك
                  </div>
                  <p className="text-[11px] leading-relaxed text-[#52525B] dark:text-[#A1A1AA]">
                    تُحفظ جميع جلساتك ومقالاتك افتراضياً على هذا الجهاز فقط عبر
                    متصفحك وتبقى متاحة حتى عند انقطاع الإنترنت. يمكنك أيضاً تصدير
                    نسخ احتياطية JSON موثّقة ببصمة سلامة في أي وقت.
                  </p>
                </div>
              </div>

              <div className="p-3 bg-[#F6F6F5] dark:bg-[#18181B] border border-[#E4E4E2] dark:border-[#2C2C33] flex items-center gap-2.5 text-[11px] text-[#18181B] dark:text-white">
                <CheckCircle2 className="w-4 h-4 text-[#047857] dark:text-[#34D399] shrink-0" />
                <span className="font-bold">الحفظ المحلي مفعّل وجاهز للعمل الفوري</span>
              </div>
            </>
          )}
        </div>

        <div className="px-4 py-2.5 bg-[#F6F6F5] dark:bg-[#18181B] border-t border-[#E4E4E2] dark:border-[#2C2C33] flex items-center justify-between gap-2">
          {step === 2 ? (
            <button
              type="button"
              onClick={() => setStep(1)}
              className="h-7 px-3 text-[11px] font-bold bg-[#EBEBEA] dark:bg-[#313138] text-[#18181B] dark:text-white border-0"
            >
              السابق
            </button>
          ) : (
            <button
              type="button"
              onClick={() => setStep(2)}
              className="h-7 px-3 text-[11px] font-bold bg-transparent text-[#52525B] dark:text-[#A1A1AA] hover:underline border-0"
            >
              تخطي مؤقتاً
            </button>
          )}

          {step === 1 ? (
            <button
              type="button"
              data-testid="onboarding-next-btn"
              onClick={handleSaveStepOne}
              className="h-7 px-4 text-[11px] font-bold text-white bg-[#F40009] hover:bg-[#D60008] border-0"
            >
              متابعة
            </button>
          ) : (
            <button
              type="button"
              data-testid="onboarding-finish-btn"
              onClick={handleFinish}
              className="h-7 px-4 text-[11px] font-bold text-white bg-[#F40009] hover:bg-[#D60008] border-0"
            >
              ابدأ التحرير الآن
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
