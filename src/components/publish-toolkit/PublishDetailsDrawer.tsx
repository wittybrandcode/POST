import { Check, Copy, Hash, Share2, Tag } from 'lucide-react';
import type { PublishPackageData } from '../../utils/publishToolkit';

interface PublishDetailsDrawerProps {
  publishPackage: PublishPackageData;
  copiedField: string | null;
  interactionLocked: boolean;
  onCopyText: (key: string, value: string) => void;
  onSelectHeadline?: (newHeadline: string) => void;
}

export function PublishDetailsDrawer({
  publishPackage,
  copiedField,
  interactionLocked,
  onCopyText,
  onSelectHeadline,
}: PublishDetailsDrawerProps) {
  return (
    <div data-testid="publish-toolkit-details" className="p-2.5 space-y-2.5">
      {publishPackage.alternativeHeadlines.length > 0 && (
        <div>
          <div className="text-[10.5px] font-bold text-[#52525B] dark:text-[#A1A1AA] mb-1.5">
            بدائل العناوين المقترحة (انقر لاعتماد العنوان مباشرة داخل المقال)
          </div>
          <ul className="space-y-1">
            {publishPackage.alternativeHeadlines.map((item, idx) => {
              const isCurrent =
                publishPackage.headline?.trim() === item.text.trim();
              const copyKey = `alt-h-${idx}`;
              return (
                <li
                  key={`${copyKey}-${item.text}`}
                  className={`flex flex-wrap items-center justify-between gap-1.5 px-2.5 py-1.5 rounded-none text-[11px] border transition-colors ${
                    isCurrent
                      ? 'bg-[#ECFDF5] dark:bg-[#12261F] border-[#A7F3D0] dark:border-[#1F4D3C]'
                      : 'bg-[#F6F6F5] dark:bg-[#27272C] border-transparent'
                  }`}
                >
                  <div className="flex items-center gap-1.5 min-w-0 flex-1">
                    {item.styleLabel && (
                      <span className="px-1.5 py-0 text-[9.5px] font-bold bg-[#FFFFFF] dark:bg-[#18181B] text-[#52525B] dark:text-[#D4D4D8] rounded-none shrink-0">
                        {item.styleLabel}
                      </span>
                    )}
                    <span className="font-bold text-[#18181B] dark:text-white leading-snug">
                      {item.text}
                    </span>
                  </div>

                  <div className="flex items-center gap-1 shrink-0">
                    {onSelectHeadline && (
                      <button
                        type="button"
                        disabled={isCurrent || interactionLocked}
                        data-testid={`apply-alt-headline-${idx}`}
                        onClick={() => onSelectHeadline(item.text)}
                        className={`post-press inline-flex items-center gap-1 h-6 px-2 text-[10px] font-bold rounded-none border-0 whitespace-nowrap disabled:opacity-70 disabled:cursor-not-allowed ${
                          isCurrent
                            ? 'bg-[#047857] dark:bg-[#059669] text-white cursor-default'
                            : 'bg-[#FFFFFF] dark:bg-[#313138] text-[#18181B] dark:text-white hover:bg-[#18181B] dark:hover:bg-white hover:text-white dark:hover:text-[#18181B]'
                        }`}
                      >
                        {isCurrent ? (
                          <>
                            <Check className="w-2.5 h-2.5" />
                            <span>العنوان المعتمد</span>
                          </>
                        ) : (
                          <span>اعتماد كعنوان</span>
                        )}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => onCopyText(copyKey, item.text)}
                      aria-label="نسخ العنوان البديل"
                      className="post-press inline-flex items-center justify-center w-6 h-6 bg-[#FFFFFF] dark:bg-[#313138] hover:bg-[#18181B] dark:hover:bg-white text-[#52525B] dark:text-[#D4D4D8] hover:text-white dark:hover:text-[#18181B] border-0 rounded-none"
                    >
                      {copiedField === copyKey ? (
                        <Check className="post-btn-pop w-2.5 h-2.5 text-[#047857] dark:text-[#34D399]" />
                      ) : (
                        <Copy className="w-2.5 h-2.5" />
                      )}
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        </div>
      )}

      {(publishPackage.seoTitle ||
        publishPackage.metaDescription ||
        publishPackage.socialPost) && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
          {(publishPackage.seoTitle || publishPackage.metaDescription) && (
            <div className="p-2.5 bg-[#F6F6F5] dark:bg-[#27272C] rounded-none space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1 text-[10.5px] font-bold text-[#18181B] dark:text-white">
                  <Tag className="w-3 h-3 text-[#52525B] dark:text-[#A1A1AA]" />
                  <span>عنوان SEO ووصف الميتا</span>
                </span>
                <button
                  type="button"
                  onClick={() =>
                    onCopyText(
                      'seo-block',
                      [publishPackage.seoTitle, publishPackage.metaDescription]
                        .filter(Boolean)
                        .join('\n'),
                    )
                  }
                  className="post-press inline-flex items-center gap-1 h-5 px-2 text-[9.5px] font-bold bg-[#FFFFFF] dark:bg-[#313138] hover:bg-[#18181B] dark:hover:bg-white text-[#18181B] dark:text-white hover:text-white dark:hover:text-[#18181B] border-0 rounded-none"
                >
                  {copiedField === 'seo-block' ? (
                    <>
                      <Check className="post-btn-pop w-2.5 h-2.5 text-[#047857] dark:text-[#34D399]" />
                      <span>تم النسخ</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-2.5 h-2.5" />
                      <span>نسخ</span>
                    </>
                  )}
                </button>
              </div>
              {publishPackage.seoTitle && (
                <div className="space-y-0.5">
                  <div className="text-[11px] font-bold text-[#18181B] dark:text-white">
                    {publishPackage.seoTitle}
                  </div>
                  <div
                    className={`text-[9.5px] font-semibold tabular-nums ${
                      publishPackage.seoTitle.length <= 60
                        ? 'text-[#047857] dark:text-[#34D399]'
                        : 'text-[#B45309] dark:text-[#FBBF24]'
                    }`}
                  >
                    طول العنوان: {publishPackage.seoTitle.length} / 60 حرفاً
                  </div>
                </div>
              )}
              {publishPackage.metaDescription && (
                <div className="space-y-0.5">
                  <p className="text-[11px] text-[#3F3F46] dark:text-[#D4D4D8] leading-relaxed">
                    {publishPackage.metaDescription}
                  </p>
                  <div
                    className={`text-[9.5px] font-semibold tabular-nums ${
                      publishPackage.metaDescription.length <= 165
                        ? 'text-[#047857] dark:text-[#34D399]'
                        : 'text-[#B45309] dark:text-[#FBBF24]'
                    }`}
                  >
                    وصف الميتا: {publishPackage.metaDescription.length} / 160 حرفاً
                  </div>
                </div>
              )}
            </div>
          )}

          {publishPackage.socialPost && (
            <div className="p-2.5 bg-[#F6F6F5] dark:bg-[#27272C] rounded-none space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1 text-[10.5px] font-bold text-[#18181B] dark:text-white">
                  <Share2 className="w-3 h-3 text-[#52525B] dark:text-[#A1A1AA]" />
                  <span>منشور ترويجي جاهز للمشاركة</span>
                </span>
                <button
                  type="button"
                  onClick={() =>
                    onCopyText(
                      'social-post',
                      publishPackage.tags.length > 0
                        ? `${publishPackage.socialPost}\n\n${publishPackage.tags.join(' ')}`
                        : publishPackage.socialPost!,
                    )
                  }
                  className="post-press inline-flex items-center gap-1 h-5 px-2 text-[9.5px] font-bold bg-[#FFFFFF] dark:bg-[#313138] hover:bg-[#18181B] dark:hover:bg-white text-[#18181B] dark:text-white hover:text-white dark:hover:text-[#18181B] border-0 rounded-none"
                >
                  {copiedField === 'social-post' ? (
                    <>
                      <Check className="post-btn-pop w-2.5 h-2.5 text-[#047857] dark:text-[#34D399]" />
                      <span>تم النسخ</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-2.5 h-2.5" />
                      <span>نسخ المنشور</span>
                    </>
                  )}
                </button>
              </div>
              <p className="text-[11px] text-[#27272A] dark:text-[#E4E4E7] leading-relaxed whitespace-pre-wrap">
                {publishPackage.socialPost}
              </p>
            </div>
          )}
        </div>
      )}

      {publishPackage.tags.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-1.5 pt-2 border-t border-[#E4E4E2] dark:border-[#2C2C33]">
          <div className="flex flex-wrap items-center gap-1">
            <Hash className="w-3 h-3 text-[#71717A]" />
            {publishPackage.tags.map((tag) => (
              <span
                key={tag}
                className="px-1.5 py-0 text-[10px] font-semibold bg-[#EBEBEA] dark:bg-[#27272C] text-[#18181B] dark:text-[#E4E4E7] rounded-none"
              >
                {tag}
              </span>
            ))}
          </div>
          <button
            type="button"
            onClick={() => onCopyText('tags', publishPackage.tags.join(' '))}
            className="post-press inline-flex items-center gap-1 h-6 px-2 text-[10px] font-semibold bg-[#EBEBEA] dark:bg-[#313138] hover:bg-[#18181B] dark:hover:bg-white text-[#18181B] dark:text-white hover:text-white dark:hover:text-[#18181B] border-0 rounded-none"
          >
            {copiedField === 'tags' ? (
              <>
                <Check className="post-btn-pop w-2.5 h-2.5 text-[#047857] dark:text-[#34D399]" />
                <span>نُسخت الوسوم</span>
              </>
            ) : (
              <>
                <Copy className="w-2.5 h-2.5" />
                <span>نسخ الوسوم</span>
              </>
            )}
          </button>
        </div>
      )}
    </div>
  );
}
