import React from 'react';
import {
  BookOpen,
  Check,
  Copy,
  ExternalLink,
  Globe2,
  Layers,
  ShieldCheck,
  Tag,
  X,
} from 'lucide-react';
import {
  APP_RELEASES_URL,
  APP_RELEASE_LABEL,
  APP_REPO_SLUG,
  APP_REPO_URL,
  APP_SEMVER,
  formatReleaseCopyText,
  getAppBuildNumber,
} from '../constants/version';
import { isDesktopRuntime } from '../utils/apiBase';
import { openExternalSafeUrl } from '../utils/desktopGoogleAuth';
import { PostLogo } from './PostLogo';
import { UpdateCheckerCard } from './UpdateCheckerCard';

interface AboutProjectModalProps {
  open: boolean;
  onClose: () => void;
}

const PLATFORM_STATS = [
  { value: '25', label: 'وضعاً تحريرياً' },
  { value: '34', label: 'زاوية متخصصة' },
  { value: '158', label: 'مصطلحاً ثلاثي اللغات' },
  { value: '80', label: 'حارساً مصطلحياً' },
] as const;

const CAPABILITIES = [
  {
    icon: BookOpen,
    title: 'الدستور التحريري والمعاجم',
    description:
      '23 معجماً قطاعياً و18 قاعدة دبلوماسية و74 زوج مقارنة و15 مرجعية قانونية و49 فحصاً استشارياً تضمن دقة المصطلح واتساق النبرة.',
  },
  {
    icon: Layers,
    title: '25 وضعاً و34 زاوية متوافقة',
    description:
      'من المقال المعمّق والتحقيق والافتتاحية وملخص الوثائق إلى تفكيك الخطابات والبودكاست، مع مفضلة وبحث سريع وعدسات مخصصة لكل نمط.',
  },
  {
    icon: Globe2,
    title: 'تدقيق حيّ ومخرجان متزامنان',
    description:
      'بحث ويب في المصادر الرسمية، تقييم جودة QA، تحرير جزئي وتصحيح دفعي مع التبديل الفوري بين «نشر صافي» و«بتدقيق الوثائق» ومقارنة النسخ.',
  },
  {
    icon: ShieldCheck,
    title: 'خصوصية وتصدير وتشغيل مرن',
    description:
      'حفظ محلي آمن للمسودات والمفاتيح مع دعم عدة مزوّدين بالتعرّف التلقائي، قراءة صوتية محلية، وتصدير ملفات Word و Markdown.',
  },
] as const;

export function AboutProjectModal({ open, onClose }: AboutProjectModalProps) {
  const [copiedVersion, setCopiedVersion] = React.useState(false);

  React.useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  React.useEffect(() => {
    if (!copiedVersion) return;
    const timer = window.setTimeout(() => setCopiedVersion(false), 1800);
    return () => window.clearTimeout(timer);
  }, [copiedVersion]);

  if (!open) return null;

  const handleOpenExternal =
    (url: string) => (e: React.MouseEvent<HTMLAnchorElement>) => {
      if (!isDesktopRuntime()) return;
      e.preventDefault();
      void openExternalSafeUrl(url);
    };

  const handleCopyVersion = async () => {
    const text = formatReleaseCopyText(
      APP_SEMVER,
      APP_REPO_URL,
      getAppBuildNumber(),
    );
    try {
      await navigator.clipboard.writeText(text);
      setCopiedVersion(true);
    } catch {
      setCopiedVersion(false);
    }
  };

  return (
    <div
      className="post-backdrop-in fixed inset-0 z-[70] flex items-center justify-center bg-[#18181B]/75 dark:bg-black/80 p-3 sm:p-5"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby="about-project-title"
      data-testid="about-project-modal"
    >
      <div
        dir="rtl"
        onClick={(e) => e.stopPropagation()}
        className="post-modal-in w-full max-w-xl max-h-[90vh] flex flex-col bg-white dark:bg-[#202024] border border-[#E4E4E2] dark:border-[#2C2C33] shadow-2xl overflow-hidden"
      >
        {/* Header */}
        <div className="px-5 py-4 border-b border-[#E4E4E2] dark:border-[#2C2C33] flex items-start justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3.5 min-w-0">
            <PostLogo
              size="md"
              className="!w-14 !h-14 !gap-1 [&_svg]:!w-6 [&_svg]:!h-6 [&_span]:!text-[11px]"
            />
            <div className="space-y-1 min-w-0">
              <h2
                id="about-project-title"
                className="text-[16px] font-extrabold text-[#18181B] dark:text-white leading-tight"
              >
                منصة POST التحريرية
              </h2>
              <p className="text-[11.5px] font-semibold text-[#52525B] dark:text-[#A1A1AA]">
                غرفة تحرير ذكية — {APP_RELEASE_LABEL}
              </p>
            </div>
          </div>

          <button
            type="button"
            data-testid="about-project-close-btn"
            onClick={onClose}
            aria-label="إغلاق نافذة فكرة المشروع"
            className="post-press w-7 h-7 inline-flex items-center justify-center bg-[#EBEBEA] dark:bg-[#313138] hover:bg-[#18181B] dark:hover:bg-white text-[#18181B] dark:text-white hover:text-white dark:hover:text-[#18181B] border-0 rounded-none shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          <div className="p-3.5 bg-[#FEF2F2] dark:bg-[#261618] border-s-4 border-[#F40009]">
            <p className="text-[13px] font-extrabold leading-relaxed text-[#18181B] dark:text-white">
              تمكين الصحفي من إنتاج وتحرير ومراجعة المواد الصحفية وفق الخط
              التحريري للدولة الجزائرية، مع إبقاء القرار النهائي بيد المحرر.
            </p>
          </div>

          {/* Key Metrics Strip */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-px bg-[#E4E4E2] dark:bg-[#2C2C33] border border-[#E4E4E2] dark:border-[#2C2C33]">
            {PLATFORM_STATS.map((stat) => (
              <div
                key={stat.label}
                className="px-3 py-2.5 text-center bg-[#F6F6F5] dark:bg-[#18181B]"
              >
                <div className="text-[18px] font-extrabold text-[#18181B] dark:text-white tabular-nums leading-none">
                  {stat.value}
                </div>
                <div className="mt-1 text-[10.5px] font-semibold text-[#52525B] dark:text-[#A1A1AA]">
                  {stat.label}
                </div>
              </div>
            ))}
          </div>

          {/* Capabilities Grid */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {CAPABILITIES.map(({ icon: Icon, title, description }) => (
              <div
                key={title}
                className="flex flex-col gap-1.5 p-3 bg-[#F6F6F5] dark:bg-[#18181B] border border-[#E4E4E2] dark:border-[#2C2C33]"
              >
                <div className="flex items-center gap-2">
                  <Icon className="w-4 h-4 text-[#F40009] shrink-0" />
                  <h3 className="text-[12px] font-extrabold text-[#18181B] dark:text-white">
                    {title}
                  </h3>
                </div>
                <p className="text-[11px] leading-relaxed text-[#52525B] dark:text-[#A1A1AA]">
                  {description}
                </p>
              </div>
            ))}
          </div>

          {/* Official Repository & Release Strip */}
          <div
            data-testid="about-repo-strip"
            className="p-3 bg-[#F6F6F5] dark:bg-[#18181B] border border-[#E4E4E2] dark:border-[#2C2C33] flex flex-wrap items-center justify-between gap-2.5"
          >
            <div className="min-w-0 space-y-0.5">
              <div className="text-[10.5px] font-bold text-[#71717A] dark:text-[#A1A1AA]">
                المستودع الرسمي والإصدار المعتمد
              </div>
              <div className="flex flex-wrap items-center gap-2 text-[11.5px] font-mono">
                <span
                  dir="ltr"
                  data-testid="about-version-value"
                  className="font-extrabold text-[#18181B] dark:text-white tabular-nums"
                >
                  v{APP_SEMVER}
                </span>
                <span className="text-[#D4D4D0] dark:text-[#3F3F46]">·</span>
                <a
                  href={APP_REPO_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  data-testid="about-repo-link"
                  onClick={handleOpenExternal(APP_REPO_URL)}
                  className="inline-flex items-center gap-1 font-bold text-[#18181B] dark:text-white hover:text-[#F40009] dark:hover:text-[#F40009] transition-colors"
                >
                  <ExternalLink className="w-3 h-3 shrink-0" />
                  <span dir="ltr">{APP_REPO_SLUG}</span>
                </a>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <a
                href={APP_RELEASES_URL}
                target="_blank"
                rel="noopener noreferrer"
                data-testid="about-releases-link"
                onClick={handleOpenExternal(APP_RELEASES_URL)}
                className="post-press h-7 px-2.5 inline-flex items-center gap-1.5 bg-[#EBEBEA] dark:bg-[#313138] hover:bg-[#DCDCD9] dark:hover:bg-[#3F3F46] text-[#18181B] dark:text-white text-[10.5px] font-bold border-0 rounded-none whitespace-nowrap"
              >
                <Tag className="w-3 h-3 shrink-0" />
                <span>الإصدارات الرسمية</span>
              </a>

              <button
                type="button"
                data-testid="about-copy-version-btn"
                onClick={() => void handleCopyVersion()}
                className="post-press h-7 px-2.5 inline-flex items-center gap-1.5 bg-[#18181B] dark:bg-white hover:bg-[#313138] dark:hover:bg-[#E4E4E2] text-white dark:text-[#18181B] text-[10.5px] font-bold border-0 rounded-none whitespace-nowrap"
              >
                {copiedVersion ? (
                  <Check className="w-3 h-3 shrink-0 text-[#34D399] dark:text-[#047857]" />
                ) : (
                  <Copy className="w-3 h-3 shrink-0" />
                )}
                <span>{copiedVersion ? 'تم النسخ' : 'نسخ بيانات النسخة'}</span>
              </button>
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="px-5 py-3 bg-[#F6F6F5] dark:bg-[#18181B] border-t border-[#E4E4E2] dark:border-[#2C2C33] flex flex-wrap items-center justify-between gap-2 shrink-0">
          <div className="flex flex-wrap items-center gap-3">
            <span className="text-[10.5px] font-semibold text-[#71717A] dark:text-[#A1A1AA]">
              اختصارات سريعة:{' '}
              <span dir="ltr" className="font-mono text-[#18181B] dark:text-white">
                Ctrl+K
              </span>{' '}
              للأنماط ·{' '}
              <span dir="ltr" className="font-mono text-[#18181B] dark:text-white">
                Ctrl+F
              </span>{' '}
              للبحث
            </span>
            <UpdateCheckerCard variant="compact" />
          </div>

          <button
            type="button"
            onClick={onClose}
            className="post-press h-8 px-4 bg-[#18181B] dark:bg-white text-white dark:text-[#18181B] hover:bg-[#313138] dark:hover:bg-[#E4E4E2] text-[11.5px] font-bold border-0 rounded-none"
          >
            فهمت، إغلاق
          </button>
        </div>
      </div>
    </div>
  );
}
