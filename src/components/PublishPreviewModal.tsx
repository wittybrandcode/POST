import React from 'react';
import {
  Check,
  Code2,
  Download,
  Eye,
  Globe,
  Pencil,
  RotateCcw,
  Share2,
  X,
} from 'lucide-react';
import {
  buildNewsArticleJsonLd,
  countEditorialWords,
  extractFirstImageFromMarkdown,
  extractPrimaryHeadline,
  markdownToStandaloneHtmlPage,
  rebuildArticleWithPublishPackage,
  type PublishPackageData,
} from '../utils/publishToolkit';
import { clampSplitRatioPercent } from '../utils/workspaceLayout';
import {
  loadPreviewSplitPct,
  savePreviewSplitPct,
} from '../utils/preferencesStorage';
import { downloadArticleAsDocx } from '../utils/wordExport';
import { MarkdownRenderer } from './MarkdownRenderer';
import { WordDownloadIcon } from './WordIcon';
import { LiveEditSplitPane } from './publish-preview/LiveEditSplitPane';
import {
  SeoPreviewPane,
  SocialPreviewPane,
  type PreviewTab,
} from './publish-preview/PreviewTabViews';

interface PublishPreviewModalProps {
  open: boolean;
  articleMarkdown: string;
  publishPackage: PublishPackageData;
  onClose: () => void;
  onApplyEdit?: (rebuiltFullMarkdown: string) => void;
}

export function PublishPreviewModal({
  open,
  articleMarkdown,
  publishPackage,
  onClose,
  onApplyEdit,
}: PublishPreviewModalProps) {
  const [activeTab, setActiveTab] = React.useState<PreviewTab>('article');
  const [copiedKey, setCopiedKey] = React.useState<string | null>(null);
  const [isLiveEditing, setIsLiveEditing] = React.useState(false);
  const [splitRatioPct, setSplitRatioPct] = React.useState<number>(() =>
    loadPreviewSplitPct(),
  );
  const [isDesktop, setIsDesktop] = React.useState(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 1024 : true,
  );
  const splitContainerRef = React.useRef<HTMLDivElement | null>(null);

  const [draftArticle, setDraftArticle] = React.useState(articleMarkdown);
  const [draftSeoTitle, setDraftSeoTitle] = React.useState(
    publishPackage.seoTitle ?? '',
  );
  const [draftMetaDesc, setDraftMetaDesc] = React.useState(
    publishPackage.metaDescription ?? '',
  );
  const [draftSocialPost, setDraftSocialPost] = React.useState(
    publishPackage.socialPost ?? '',
  );
  const [justApplied, setJustApplied] = React.useState(false);

  React.useEffect(() => {
    const onResize = () => setIsDesktop(window.innerWidth >= 1024);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  React.useEffect(() => {
    savePreviewSplitPct(splitRatioPct);
  }, [splitRatioPct]);

  React.useEffect(() => {
    if (!open) return;
    setDraftArticle(articleMarkdown);
    setDraftSeoTitle(publishPackage.seoTitle ?? '');
    setDraftMetaDesc(publishPackage.metaDescription ?? '');
    setDraftSocialPost(publishPackage.socialPost ?? '');
    setIsLiveEditing(false);
    setJustApplied(false);
  }, [
    open,
    articleMarkdown,
    publishPackage.seoTitle,
    publishPackage.metaDescription,
    publishPackage.socialPost,
  ]);

  React.useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const liveWordCount = countEditorialWords(draftArticle);
  const liveHeadline =
    extractPrimaryHeadline(draftArticle) ?? publishPackage.headline;
  const effectivePackage: PublishPackageData = {
    ...publishPackage,
    headline: liveHeadline,
    wordCount: liveWordCount,
    readTimeMinutes: Math.max(1, Math.round(liveWordCount / 180)),
    seoTitle: draftSeoTitle.trim() || undefined,
    metaDescription: draftMetaDesc.trim() || undefined,
    socialPost: draftSocialPost.trim() || undefined,
  };

  const hasUnsavedChanges =
    draftArticle.trim() !== articleMarkdown.trim() ||
    draftSeoTitle.trim() !== (publishPackage.seoTitle ?? '').trim() ||
    draftMetaDesc.trim() !== (publishPackage.metaDescription ?? '').trim() ||
    draftSocialPost.trim() !== (publishPackage.socialPost ?? '').trim();

  const jsonLd = buildNewsArticleJsonLd(draftArticle, effectivePackage);
  const firstImg = extractFirstImageFromMarkdown(draftArticle);
  const seoTitleText =
    effectivePackage.seoTitle || effectivePackage.headline || 'عنوان المقال';
  const seoDescText =
    effectivePackage.metaDescription ||
    'ملخص تعريفي للمادة التحريرية سيظهر هنا عند توفر وصف الميتا.';

  const handleCopy = async (key: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      window.setTimeout(() => {
        setCopiedKey((prev) => (prev === key ? null : prev));
      }, 2000);
    } catch {
      // Ignore clipboard failures
    }
  };

  const handleDownloadHtml = () => {
    const html = markdownToStandaloneHtmlPage(draftArticle, effectivePackage);
    const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `post-publish-${Date.now()}.html`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const handleDownloadDocx = () => {
    void downloadArticleAsDocx(
      rebuildArticleWithPublishPackage(draftArticle, effectivePackage),
      { includePublishPackage: true },
    );
  };

  const handleResetDraft = () => {
    setDraftArticle(articleMarkdown);
    setDraftSeoTitle(publishPackage.seoTitle ?? '');
    setDraftMetaDesc(publishPackage.metaDescription ?? '');
    setDraftSocialPost(publishPackage.socialPost ?? '');
  };

  const handleApplyChanges = () => {
    if (!onApplyEdit) return;
    const rebuilt = rebuildArticleWithPublishPackage(
      draftArticle,
      effectivePackage,
    );
    onApplyEdit(rebuilt);
    setJustApplied(true);
    window.setTimeout(() => {
      setJustApplied(false);
    }, 2000);
  };

  const handleSplitPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    const onPointerMove = (moveEvent: PointerEvent) => {
      const container = splitContainerRef.current;
      if (!container) return;
      const rect = container.getBoundingClientRect();
      if (rect.width <= 0) return;
      // RTL: editor pane is anchored on the right edge
      const rawPct = ((rect.right - moveEvent.clientX) / rect.width) * 100;
      setSplitRatioPct(clampSplitRatioPercent(rawPct));
    };
    const onPointerUp = () => {
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
    };
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="معاينة النشر النهائي"
      data-testid="publish-preview-modal"
      className="post-backdrop-in fixed inset-0 z-50 bg-[#18181B]/65 dark:bg-black/80 flex items-center justify-center p-2.5 sm:p-4"
    >
      <div className="post-modal-in w-full max-w-6xl max-h-[94vh] bg-[#F6F6F5] dark:bg-[#18181B] flex flex-col overflow-hidden shadow-2xl">
        <div className="px-4 py-2.5 bg-white dark:bg-[#202024] border-b border-[#E4E4E2] dark:border-[#2C2C33] flex flex-wrap items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2">
            <Eye className="w-3.5 h-3.5 text-[#52525B] dark:text-[#A1A1AA]" />
            <h2 className="text-[13px] font-extrabold text-[#18181B] dark:text-white">
              معاينة وتحرير النشر الصحفي النهائي
            </h2>
            <span className="text-[10.5px] font-semibold text-[#52525B] dark:text-[#A1A1AA] tabular-nums">
              · {liveWordCount.toLocaleString('en-US')} كلمة
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-1">
            <button
              type="button"
              data-testid="toggle-live-edit-btn"
              aria-pressed={isLiveEditing}
              onClick={() => setIsLiveEditing((prev) => !prev)}
              className={`post-press border-0 inline-flex items-center gap-1 h-7 px-2.5 text-[11px] font-bold ${
                isLiveEditing
                  ? 'bg-[#18181B] dark:bg-white text-white dark:text-[#18181B]'
                  : 'bg-[#EBEBEA] dark:bg-[#313138] text-[#18181B] dark:text-white hover:bg-[#DCDCD9] dark:hover:bg-[#3D3D46]'
              }`}
            >
              <Pencil className="w-3 h-3" />
              <span>{isLiveEditing ? 'إغلاق التحرير المباشر' : 'تحرير مباشر'}</span>
            </button>

            <button
              type="button"
              onClick={() => void handleCopy('jsonld', jsonLd)}
              className="post-press border-0 inline-flex items-center gap-1 h-7 px-2.5 text-[11px] font-semibold bg-[#EBEBEA] dark:bg-[#313138] hover:bg-[#DCDCD9] dark:hover:bg-[#3D3D46] text-[#18181B] dark:text-white"
            >
              {copiedKey === 'jsonld' ? (
                <>
                  <Check className="post-btn-pop w-3 h-3 text-[#047857] dark:text-[#34D399]" />
                  <span>نُسخ JSON-LD</span>
                </>
              ) : (
                <>
                  <Code2 className="w-3 h-3" />
                  <span>نسخ Schema SEO</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={handleDownloadHtml}
              className="post-press border-0 inline-flex items-center gap-1 h-7 px-2.5 text-[11px] font-bold bg-[#18181B] dark:bg-white text-white dark:text-[#18181B] hover:bg-[#313138] dark:hover:bg-[#E4E4E2]"
            >
              <Download className="w-3 h-3" />
              <span>تصدير HTML جاهز</span>
            </button>

            <button
              type="button"
              data-testid="preview-export-docx-btn"
              onClick={handleDownloadDocx}
              className="post-press border-0 inline-flex items-center gap-1 h-7 px-2.5 text-[11px] font-bold bg-[#F40009] hover:bg-[#D60008] text-white"
            >
              <WordDownloadIcon className="w-3 h-3" />
              <span>تحميل Word (.docx)</span>
            </button>

            <button
              type="button"
              onClick={onClose}
              aria-label="إغلاق المعاينة"
              className="post-press border-0 inline-flex items-center justify-center w-7 h-7 bg-[#EBEBEA] dark:bg-[#313138] hover:bg-[#18181B] dark:hover:bg-white text-[#18181B] dark:text-white hover:text-white dark:hover:text-[#18181B]"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        <div className="px-4 py-1.5 bg-[#F6F6F5] dark:bg-[#202024] border-b border-[#E4E4E2] dark:border-[#2C2C33] flex flex-wrap items-center justify-between gap-1.5 shrink-0">
          <div className="flex flex-wrap items-center gap-1">
            <button
              type="button"
              onClick={() => setActiveTab('article')}
              className={`border-0 inline-flex items-center gap-1 h-7 px-2.5 text-[11px] font-bold transition-colors ${
                activeTab === 'article'
                  ? 'bg-[#18181B] text-white dark:bg-white dark:text-[#18181B]'
                  : 'bg-[#EBEBEA] dark:bg-[#313138] text-[#52525B] dark:text-[#D4D4D8] hover:bg-[#DCDCD9] dark:hover:bg-[#3D3D46] hover:text-[#18181B] dark:hover:text-white'
              }`}
            >
              <Eye className="w-3 h-3" />
              <span>نسخة القراءة الصحفية</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('seo')}
              className={`border-0 inline-flex items-center gap-1 h-7 px-2.5 text-[11px] font-bold transition-colors ${
                activeTab === 'seo'
                  ? 'bg-[#18181B] text-white dark:bg-white dark:text-[#18181B]'
                  : 'bg-[#EBEBEA] dark:bg-[#313138] text-[#52525B] dark:text-[#D4D4D8] hover:bg-[#DCDCD9] dark:hover:bg-[#3D3D46] hover:text-[#18181B] dark:hover:text-white'
              }`}
            >
              <Globe className="w-3 h-3" />
              <span>معاينة Google و Schema</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('social')}
              className={`border-0 inline-flex items-center gap-1 h-7 px-2.5 text-[11px] font-bold transition-colors ${
                activeTab === 'social'
                  ? 'bg-[#18181B] text-white dark:bg-white dark:text-[#18181B]'
                  : 'bg-[#EBEBEA] dark:bg-[#313138] text-[#52525B] dark:text-[#D4D4D8] hover:bg-[#DCDCD9] dark:hover:bg-[#3D3D46] hover:text-[#18181B] dark:hover:text-white'
              }`}
            >
              <Share2 className="w-3 h-3" />
              <span>معاينة البطاقة الاجتماعية</span>
            </button>
          </div>

          {onApplyEdit && (hasUnsavedChanges || justApplied) && (
            <div className="flex items-center gap-1">
              {hasUnsavedChanges && (
                <button
                  type="button"
                  onClick={handleResetDraft}
                  className="border-0 inline-flex items-center gap-1 h-7 px-2.5 text-[11px] font-semibold bg-[#EBEBEA] dark:bg-[#313138] hover:bg-[#DCDCD9] dark:hover:bg-[#3D3D46] text-[#18181B] dark:text-white transition-colors"
                >
                  <RotateCcw className="w-2.5 h-2.5" />
                  <span>تراجع</span>
                </button>
              )}
              <button
                type="button"
                data-testid="apply-live-edit-btn"
                onClick={handleApplyChanges}
                className="border-0 inline-flex items-center gap-1 h-7 px-3 text-[11px] font-bold bg-[#F40009] hover:bg-[#D60008] text-white transition-colors"
              >
                <Check className="w-3 h-3" />
                <span>
                  {justApplied ? 'تم حفظ التعديلات' : 'اعتماد التعديلات في المقال'}
                </span>
              </button>
            </div>
          )}
        </div>

        <div className="flex-1 overflow-y-auto p-3 sm:p-4">
          {isLiveEditing ? (
            <LiveEditSplitPane
              activeTab={activeTab}
              splitContainerRef={splitContainerRef}
              isDesktop={isDesktop}
              splitRatioPct={splitRatioPct}
              onSplitPointerDown={handleSplitPointerDown}
              onResetSplitRatio={setSplitRatioPct}
              liveHeadline={liveHeadline}
              draftArticle={draftArticle}
              draftSeoTitle={draftSeoTitle}
              draftMetaDesc={draftMetaDesc}
              draftSocialPost={draftSocialPost}
              onChangeArticle={setDraftArticle}
              onChangeSeoTitle={setDraftSeoTitle}
              onChangeMetaDesc={setDraftMetaDesc}
              onChangeSocialPost={setDraftSocialPost}
              effectivePackage={effectivePackage}
              seoTitleText={seoTitleText}
              seoDescText={seoDescText}
              jsonLd={jsonLd}
              firstImg={firstImg}
            />
          ) : (
            <div key={activeTab} className="post-tab-panel-in">
              {activeTab === 'article' && (
                <div className="max-w-3xl mx-auto bg-white dark:bg-[#202024] p-4 sm:p-7">
                  <MarkdownRenderer content={draftArticle} />
                </div>
              )}

              {activeTab === 'seo' && (
                <SeoPreviewPane
                  seoTitleText={seoTitleText}
                  seoDescText={seoDescText}
                  jsonLd={jsonLd}
                  copiedKey={copiedKey}
                  onCopyJsonLd={() => void handleCopy('jsonld-code', jsonLd)}
                />
              )}

              {activeTab === 'social' && (
                <SocialPreviewPane
                  effectivePackage={effectivePackage}
                  seoTitleText={seoTitleText}
                  firstImg={firstImg}
                />
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
