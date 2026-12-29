import { Check, Copy, Lock } from 'lucide-react';
import type { PublicAiProviderOption } from '../../types/editorial';
import { ENV_TEMPLATE } from './types';

interface EnvKeysGuideTabProps {
  providers: PublicAiProviderOption[];
  copiedId: string | null;
  onCopyText: (id: string, value: string) => void;
}

export function EnvKeysGuideTab({
  providers,
  copiedId,
  onCopyText,
}: EnvKeysGuideTabProps) {
  return (
    <div className="space-y-3" data-testid="keys-guide-panel">
      <div className="bg-white dark:bg-[#202024] border-r-2 border-r-[#F40009] p-3 space-y-1 text-[11px] text-[#52525B] dark:text-[#D4D4D8] leading-relaxed">
        <div className="font-extrabold text-[#18181B] dark:text-white flex items-center gap-1.5">
          <Lock className="w-3.5 h-3.5 text-[#F40009] shrink-0" />
          <span>لماذا لا توجد خانة لكتابة المفتاح السري داخل الصفحة؟</span>
        </div>
        <p>
          كتابة المفاتيح السرية داخل صفحات الويب أو حفظها في المتصفح يعرّض حسابك
          ورصيدك المالي للسرقة لأي مستخدم يفتح رابط التطبيق. لذلك يعمل{' '}
          <strong className="text-[#18181B] dark:text-white">
            Google Gemini
          </strong>{' '}
          تلقائياً عبر الخادم، وتُضاف مفاتيح أي مزود آخر حصراً في خزينة أسرار
          الخادم المحمية.
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
        <div className="bg-white dark:bg-[#202024] p-3 space-y-1.5">
          <div className="text-[11px] font-extrabold text-[#18181B] dark:text-white">
            الطريقة 1 · داخل المنصة الحالية (AI Studio Secrets)
          </div>
          <ol className="list-decimal pr-4 space-y-1 text-[11px] text-[#52525B] dark:text-[#D4D4D8] leading-relaxed">
            <li>
              من شريط المنصة الجانبي أو العلوي، افتح قسم{' '}
              <strong
                dir="ltr"
                className="font-mono text-[#18181B] dark:text-white"
              >
                Secrets
              </strong>{' '}
              (أيقونة المفتاح) أو{' '}
              <strong
                dir="ltr"
                className="font-mono text-[#18181B] dark:text-white"
              >
                Settings &gt; Environment variables
              </strong>
              .
            </li>
            <li>
              انسخ اسم المتغير للمزود الذي تريده من الجدول أدناه، ثم الصق مفتاحك
              السري في خانة القيمة واحفظ.
            </li>
            <li>
              عُد هنا واضغط <strong>«تحديث الحالة»</strong> ثم انتقل لتبويب{' '}
              <strong>المحركات والنماذج</strong> واضغط{' '}
              <strong>«فحص الاتصال»</strong>.
            </li>
          </ol>
        </div>

        <div className="bg-white dark:bg-[#202024] p-3 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <div className="text-[11px] font-extrabold text-[#18181B] dark:text-white">
              الطريقة 2 · عند التشغيل على خادمك الخاص
            </div>
            <button
              type="button"
              onClick={() => onCopyText('env-tpl', ENV_TEMPLATE)}
              className="border-0 inline-flex items-center gap-1 h-6 px-2 text-[10px] font-bold bg-[#EBEBEA] dark:bg-[#313138] hover:bg-[#DCDCD9] dark:hover:bg-[#3D3D46] text-[#18181B] dark:text-white transition-colors"
            >
              {copiedId === 'env-tpl' ? (
                <>
                  <Check className="w-2.5 h-2.5 text-[#F40009]" />
                  <span>نُسخ القالب</span>
                </>
              ) : (
                <>
                  <Copy className="w-2.5 h-2.5" />
                  <span>نسخ قالب env</span>
                </>
              )}
            </button>
          </div>
          <p className="text-[11px] text-[#52525B] dark:text-[#D4D4D8] leading-relaxed">
            أنشئ ملفاً باسم{' '}
            <code
              dir="ltr"
              className="font-mono font-bold bg-[#F6F6F5] dark:bg-[#18181B] px-1 py-0 text-[#18181B] dark:text-white"
            >
              .env
            </code>{' '}
            بجوار ملف الخادم وضع فيه فقط مفتاح المزود الذي تستخدمه، ثم أعد تشغيل
            التطبيق.
          </p>
          <pre
            dir="ltr"
            className="p-2.5 text-[10.5px] font-mono bg-[#18181B] text-[#E4E4E7] whitespace-pre-wrap break-all"
          >
            {ENV_TEMPLATE}
          </pre>
        </div>
      </div>

      <div className="bg-white dark:bg-[#202024] overflow-hidden">
        <div className="px-3 py-2 bg-[#EBEBEA] dark:bg-[#27272C] text-[11px] font-extrabold text-[#18181B] dark:text-white">
          أسماء المفاتيح المدعومة وحالتها الآن على الخادم
        </div>
        <div className="divide-y divide-[#E4E4E2] dark:divide-[#2C2C33]">
          {providers.map((p) => (
            <div
              key={p.id}
              className="px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-[11px]"
            >
              <div className="min-w-0 space-y-0.5">
                <div className="flex items-center gap-1.5 flex-wrap">
                  <span className="font-bold text-[#18181B] dark:text-white">
                    {p.label}
                  </span>
                  <code
                    dir="ltr"
                    className="font-mono text-[10.5px] font-bold bg-[#F6F6F5] dark:bg-[#18181B] px-1.5 py-0 text-[#18181B] dark:text-white"
                  >
                    {p.secretEnvName}
                  </code>
                  <span
                    className={`px-1.5 py-0 text-[9.5px] font-bold ${
                      p.configured
                        ? 'bg-[#EBEBEA] text-[#18181B] dark:bg-[#313138] dark:text-white'
                        : 'bg-[#F6F6F5] text-[#71717A] dark:bg-[#27272C] dark:text-[#A1A1AA]'
                    }`}
                  >
                    {p.configured ? 'مفعّل' : 'غير مضاف'}
                  </span>
                </div>
                <div className="text-[10.5px] text-[#52525B] dark:text-[#A1A1AA]">
                    {p.id === 'gemini'
                    ? 'المزود الافتراضي للمنصة (باقة مجانية عبر Google AI Studio).'
                    : p.id === 'openai'
                      ? 'متوافق مع OpenAI و Groq و Cerebras و SambaNova و GitHub Models و Hugging Face و Mistral و NVIDIA و Cohere و DeepSeek و xAI و Together و Fireworks و SiliconFlow و Ollama.'
                      : p.id === 'anthropic'
                        ? 'لتشغيل نماذج Claude من شركة Anthropic.'
                        : 'بوابة موحدة لعشرات النماذج المجانية (:free) والمدفوعة عبر مفتاح واحد.'}
                </div>
              </div>

              {p.secretEnvName && (
                <button
                  type="button"
                  onClick={() => onCopyText(p.id, p.secretEnvName!)}
                  className="border-0 inline-flex items-center gap-1 h-6 px-2 text-[10.5px] font-bold bg-[#EBEBEA] dark:bg-[#313138] hover:bg-[#DCDCD9] dark:hover:bg-[#3D3D46] text-[#18181B] dark:text-white transition-colors shrink-0"
                >
                  {copiedId === p.id ? (
                    <>
                      <Check className="w-2.5 h-2.5 text-[#F40009]" />
                      <span>نُسخ الاسم</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-2.5 h-2.5" />
                      <span>نسخ الاسم</span>
                    </>
                  )}
                </button>
              )}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
