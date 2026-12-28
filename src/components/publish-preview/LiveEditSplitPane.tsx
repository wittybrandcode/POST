import React from 'react';
import { GripVertical } from 'lucide-react';
import {
  replaceArticleHeadline,
  type PublishPackageData,
} from '../../utils/publishToolkit';
import { DEFAULT_SPLIT_RATIO_PCT } from '../../utils/workspaceLayout';
import { MarkdownRenderer } from '../MarkdownRenderer';
import {
  SeoPreviewPane,
  SocialPreviewPane,
  type PreviewTab,
} from './PreviewTabViews';

interface LiveEditSplitPaneProps {
  activeTab: PreviewTab;
  splitContainerRef: React.RefObject<HTMLDivElement | null>;
  isDesktop: boolean;
  splitRatioPct: number;
  onSplitPointerDown: (e: React.PointerEvent<HTMLDivElement>) => void;
  onResetSplitRatio: (pct: number) => void;
  liveHeadline: string | null | undefined;
  draftArticle: string;
  draftSeoTitle: string;
  draftMetaDesc: string;
  draftSocialPost: string;
  onChangeArticle: React.Dispatch<React.SetStateAction<string>>;
  onChangeSeoTitle: (value: string) => void;
  onChangeMetaDesc: (value: string) => void;
  onChangeSocialPost: (value: string) => void;
  effectivePackage: PublishPackageData;
  seoTitleText: string;
  seoDescText: string;
  jsonLd: string;
  firstImg: { url: string; alt: string } | null;
}

export function LiveEditSplitPane({
  activeTab,
  splitContainerRef,
  isDesktop,
  splitRatioPct,
  onSplitPointerDown,
  onResetSplitRatio,
  liveHeadline,
  draftArticle,
  draftSeoTitle,
  draftMetaDesc,
  draftSocialPost,
  onChangeArticle,
  onChangeSeoTitle,
  onChangeMetaDesc,
  onChangeSocialPost,
  effectivePackage,
  seoTitleText,
  seoDescText,
  jsonLd,
  firstImg,
}: LiveEditSplitPaneProps) {
  return (
    <div
      ref={splitContainerRef}
      data-testid="live-edit-workspace"
      className="flex flex-col lg:flex-row items-stretch gap-3 lg:gap-0 h-full"
    >
      <div
        style={isDesktop ? { width: `${splitRatioPct}%` } : undefined}
        className="bg-white dark:bg-[#27272C] p-3.5 space-y-2.5 shrink-0"
      >
        <div>
          <label
            htmlFor="live-edit-headline"
            className="block text-[10.5px] font-bold text-[#18181B] dark:text-white mb-1"
          >
            العنوان الرئيسي للمقال (#)
          </label>
          <input
            id="live-edit-headline"
            data-testid="live-edit-headline-input"
            type="text"
            value={liveHeadline ?? ''}
            onChange={(e) =>
              onChangeArticle((prev) =>
                replaceArticleHeadline(prev, e.target.value),
              )
            }
            className="w-full h-8 px-2.5 text-xs font-bold text-[#18181B] dark:text-white bg-[#F6F6F5] dark:bg-[#18181B] border border-[#E4E4E2] dark:border-[#3A3A44] focus:border-[#18181B] dark:focus:border-white focus:outline-none transition-colors"
          />
        </div>

        <div>
          <label
            htmlFor="live-edit-body"
            className="block text-[10.5px] font-bold text-[#18181B] dark:text-white mb-1"
          >
            نص المقال الكامل (Markdown)
          </label>
          <textarea
            id="live-edit-body"
            data-testid="live-edit-body-textarea"
            rows={12}
            value={draftArticle}
            onChange={(e) => onChangeArticle(e.target.value)}
            className="w-full p-2.5 text-xs leading-relaxed text-[#18181B] dark:text-white bg-[#F6F6F5] dark:bg-[#18181B] border border-[#E4E4E2] dark:border-[#3A3A44] focus:border-[#18181B] dark:focus:border-white focus:outline-none transition-colors"
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          <div>
            <div className="flex items-center justify-between mb-1">
              <label
                htmlFor="live-edit-seo-title"
                className="text-[10.5px] font-bold text-[#18181B] dark:text-white"
              >
                عنوان SEO
              </label>
              <span
                className={`text-[9.5px] font-bold tabular-nums ${
                  draftSeoTitle.length <= 60
                    ? 'text-[#52525B] dark:text-[#A1A1AA]'
                    : 'text-[#B45309] dark:text-[#FBBF24]'
                }`}
              >
                {draftSeoTitle.length} / 60
              </span>
            </div>
            <input
              id="live-edit-seo-title"
              data-testid="live-edit-seo-title-input"
              type="text"
              value={draftSeoTitle}
              onChange={(e) => onChangeSeoTitle(e.target.value)}
              className="w-full h-8 px-2 text-xs text-[#18181B] dark:text-white bg-[#F6F6F5] dark:bg-[#18181B] border border-[#E4E4E2] dark:border-[#3A3A44] focus:border-[#18181B] dark:focus:border-white focus:outline-none transition-colors"
            />
          </div>

          <div>
            <div className="flex items-center justify-between mb-1">
              <label
                htmlFor="live-edit-meta-desc"
                className="text-[10.5px] font-bold text-[#18181B] dark:text-white"
              >
                وصف الميتا
              </label>
              <span
                className={`text-[9.5px] font-bold tabular-nums ${
                  draftMetaDesc.length <= 165
                    ? 'text-[#52525B] dark:text-[#A1A1AA]'
                    : 'text-[#B45309] dark:text-[#FBBF24]'
                }`}
              >
                {draftMetaDesc.length} / 160
              </span>
            </div>
            <input
              id="live-edit-meta-desc"
              type="text"
              value={draftMetaDesc}
              onChange={(e) => onChangeMetaDesc(e.target.value)}
              className="w-full h-8 px-2 text-xs text-[#18181B] dark:text-white bg-[#F6F6F5] dark:bg-[#18181B] border border-[#E4E4E2] dark:border-[#3A3A44] focus:border-[#18181B] dark:focus:border-white focus:outline-none transition-colors"
            />
          </div>
        </div>

        <div>
          <label
            htmlFor="live-edit-social"
            className="block text-[10.5px] font-bold text-[#18181B] dark:text-white mb-1"
          >
            نص المنشور الترويجي
          </label>
          <textarea
            id="live-edit-social"
            rows={3}
            value={draftSocialPost}
            onChange={(e) => onChangeSocialPost(e.target.value)}
            className="w-full p-2 text-xs leading-relaxed text-[#18181B] dark:text-white bg-[#F6F6F5] dark:bg-[#18181B] border border-[#E4E4E2] dark:border-[#3A3A44] focus:border-[#18181B] dark:focus:border-white focus:outline-none transition-colors"
          />
        </div>
      </div>

      {/* Movable Vertical Splitter (Desktop) */}
      <div
        role="separator"
        aria-orientation="vertical"
        aria-label="تحريك الفاصل العمودي لتوسيع المعاينة"
        data-testid="preview-split-resizer"
        onPointerDown={onSplitPointerDown}
        onDoubleClick={() => onResetSplitRatio(DEFAULT_SPLIT_RATIO_PCT)}
        title="اسحب يميناً أو يساراً لتوسيع لوحة المعاينة (نقر مزدوج لإعادة التوازن)"
        className="hidden lg:flex items-center justify-center w-3 cursor-col-resize group shrink-0 select-none"
      >
        <span className="w-[3px] h-14 bg-[#DCDCD9] dark:bg-[#3D3D46] group-hover:bg-[#18181B] dark:group-hover:bg-white transition-colors flex items-center justify-center">
          <GripVertical className="w-3 h-3 text-[#71717A] group-hover:text-white dark:group-hover:text-[#18181B] opacity-0 group-hover:opacity-100 transition-opacity" />
        </span>
      </div>

      <div className="flex-1 min-w-0 bg-white dark:bg-[#202024] p-4 overflow-y-auto max-h-[72vh]">
        <div className="text-[10.5px] font-bold text-[#52525B] dark:text-[#A1A1AA] pb-2 mb-3 border-b border-[#E4E4E2] dark:border-[#2C2C33]">
          {activeTab === 'article'
            ? 'معاينة فورية للقراءة الصحفية'
            : activeTab === 'seo'
              ? 'معاينة فورية لنتيجة Google و JSON-LD'
              : 'معاينة فورية للبطاقة الاجتماعية'}
        </div>

        {activeTab === 'article' && <MarkdownRenderer content={draftArticle} />}

        {activeTab === 'seo' && (
          <SeoPreviewPane
            seoTitleText={seoTitleText}
            seoDescText={seoDescText}
            jsonLd={jsonLd}
            compact
          />
        )}

        {activeTab === 'social' && (
          <SocialPreviewPane
            effectivePackage={effectivePackage}
            seoTitleText={seoTitleText}
            firstImg={firstImg}
            compact
          />
        )}
      </div>
    </div>
  );
}
