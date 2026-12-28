import React from 'react';
import { Copy } from 'lucide-react';
import type { PublishPackageData } from '../../utils/publishToolkit';

export type PreviewTab = 'article' | 'seo' | 'social';

interface SeoPreviewPaneProps {
  seoTitleText: string;
  seoDescText: string;
  jsonLd: string;
  compact?: boolean;
  copiedKey?: string | null;
  onCopyJsonLd?: () => void;
}

export function SeoPreviewPane({
  seoTitleText,
  seoDescText,
  jsonLd,
  compact = false,
  copiedKey,
  onCopyJsonLd,
}: SeoPreviewPaneProps) {
  if (compact) {
    return (
      <div className="space-y-3">
        <div className="p-3 bg-[#F6F6F5] dark:bg-[#27272C] space-y-1">
          <div
            dir="ltr"
            className="text-left text-[11px] text-[#52525B] dark:text-[#A1A1AA] font-mono"
          >
            https://post.news/analysis/editorial-piece
          </div>
          <div className="text-sm font-bold text-[#18181B] dark:text-white leading-snug">
            {seoTitleText}
          </div>
          <p className="text-[11px] text-[#52525B] dark:text-[#D4D4D8] leading-relaxed">
            {seoDescText}
          </p>
        </div>
        <pre
          dir="ltr"
          className="text-left text-[10.5px] bg-[#18181B] text-[#E4E4E7] p-3 whitespace-pre-wrap break-words font-mono"
        >
          {jsonLd}
        </pre>
      </div>
    );
  }

  return (
    <div className="max-w-3xl mx-auto space-y-3.5">
      <div className="bg-white dark:bg-[#202024] p-4 space-y-1.5">
        <div className="text-[10.5px] font-bold text-[#71717A] dark:text-[#A1A1AA]">
          محاكاة نتيجة البحث في Google
        </div>
        <div
          dir="ltr"
          className="text-left text-[11px] text-[#52525B] dark:text-[#A1A1AA] font-mono"
        >
          https://post.news/analysis/editorial-piece
        </div>
        <div className="text-base font-bold text-[#18181B] dark:text-white leading-snug">
          {seoTitleText}
        </div>
        <p className="text-xs text-[#52525B] dark:text-[#D4D4D8] leading-relaxed">
          {seoDescText}
        </p>
        <div className="pt-1.5 flex flex-wrap gap-3 text-[10.5px] text-[#52525B] dark:text-[#A1A1AA] tabular-nums">
          <span>طول عنوان SEO: {seoTitleText.length} / 60 حرفاً</span>
          <span>طول وصف الميتا: {seoDescText.length} / 160 حرفاً</span>
        </div>
      </div>

      <div className="bg-white dark:bg-[#202024] p-4 space-y-2">
        <div className="flex items-center justify-between">
          <span className="text-xs font-bold text-[#18181B] dark:text-white">
            بيانات NewsArticle المنظّمة (JSON-LD)
          </span>
          {onCopyJsonLd && (
            <button
              type="button"
              onClick={onCopyJsonLd}
              className="border-0 inline-flex items-center gap-1 h-6 px-2 text-[10.5px] font-bold bg-[#EBEBEA] dark:bg-[#313138] hover:bg-[#DCDCD9] dark:hover:bg-[#3D3D46] text-[#18181B] dark:text-white transition-colors"
            >
              <Copy className="w-2.5 h-2.5" />
              <span>{copiedKey === 'jsonld-code' ? 'تم النسخ' : 'نسخ الكود'}</span>
            </button>
          )}
        </div>
        <pre
          dir="ltr"
          className="text-left text-[10.5px] bg-[#18181B] text-[#E4E4E7] p-3 whitespace-pre-wrap break-words font-mono leading-relaxed"
        >
          {jsonLd}
        </pre>
      </div>
    </div>
  );
}

interface SocialPreviewPaneProps {
  effectivePackage: PublishPackageData;
  seoTitleText: string;
  firstImg: { url: string; alt: string } | null;
  compact?: boolean;
}

export function SocialPreviewPane({
  effectivePackage,
  seoTitleText,
  firstImg,
  compact = false,
}: SocialPreviewPaneProps) {
  if (compact) {
    return (
      <div className="bg-[#F6F6F5] dark:bg-[#27272C]">
        <div className="p-3 bg-white dark:bg-[#202024] border-b border-[#E4E4E2] dark:border-[#2C2C33] space-y-1.5">
          <div className="text-[11px] font-bold text-[#18181B] dark:text-white">
            POST · غرفة الأخبار
          </div>
          <p className="text-[11px] text-[#52525B] dark:text-[#D4D4D8] leading-relaxed whitespace-pre-wrap">
            {effectivePackage.socialPost ||
              effectivePackage.metaDescription ||
              seoTitleText}
          </p>
        </div>
        {firstImg && (
          <img
            src={firstImg.url}
            alt={firstImg.alt}
            className="w-full max-h-52 object-cover"
          />
        )}
        <div className="p-3">
          <div className="text-[10.5px] text-[#71717A] dark:text-[#A1A1AA]">
            post.news
          </div>
          <div className="text-xs font-bold text-[#18181B] dark:text-white">
            {effectivePackage.headline || seoTitleText}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-xl mx-auto bg-white dark:bg-[#202024] overflow-hidden">
      <div className="p-5 border-b border-[#E4E4E2] dark:border-[#2C2C33] space-y-2">
        <div className="text-xs font-bold text-[#18181B] dark:text-white">
          POST · غرفة الأخبار
        </div>
        <p className="text-xs sm:text-[13px] text-[#52525B] dark:text-[#D4D4D8] leading-relaxed whitespace-pre-wrap">
          {effectivePackage.socialPost ||
            effectivePackage.metaDescription ||
            seoTitleText}
        </p>
        {effectivePackage.tags.length > 0 && (
          <div className="text-xs font-semibold text-[#F40009]">
            {effectivePackage.tags.join(' ')}
          </div>
        )}
      </div>

      {firstImg && (
        <img
          src={firstImg.url}
          alt={firstImg.alt}
          className="w-full max-h-64 object-cover"
        />
      )}

      <div className="p-4 bg-[#F6F6F5] dark:bg-[#27272C]">
        <div className="text-[11px] text-[#71717A] dark:text-[#A1A1AA]">
          post.news
        </div>
        <div className="text-sm font-bold text-[#18181B] dark:text-white mt-0.5">
          {effectivePackage.headline || seoTitleText}
        </div>
      </div>
    </div>
  );
}
