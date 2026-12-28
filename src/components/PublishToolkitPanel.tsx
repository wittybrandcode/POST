import React from 'react';
import {
  Check,
  ChevronDown,
  Copy,
  Download,
  Eye,
  FileCode2,
  Loader2,
  Lock,
  Newspaper,
  Sparkles,
} from 'lucide-react';
import type {
  EditorialAngle,
  EditorialMode,
  Gate0OverrideRecord,
  WebGroundingSource,
} from '../types/editorial';
import {
  buildEditorialEvidencePack,
  formatEvidencePackMarkdown,
} from '../utils/evidencePack';
import { getAngleLabelAr, getModeLabelAr } from '../utils/editorialRules';
import type { ArticleQaScorecard } from '../utils/policyGuardrails';
import {
  rebuildArticleWithPublishPackage,
  type PublishPackageData,
} from '../utils/publishToolkit';
import {
  copyArticleAsWordRichFormat,
  downloadArticleAsDocx,
} from '../utils/wordExport';
import { WordDocIcon, WordDownloadIcon } from './WordIcon';
import {
  copyRichArticleToClipboard,
  downloadTextBlob,
} from './publish-toolkit/clipboard';
import { Gate0LockBanner } from './publish-toolkit/Gate0LockBanner';
import { PublishDetailsDrawer } from './publish-toolkit/PublishDetailsDrawer';
import { WorkflowCmsPanel } from './publish-toolkit/WorkflowCmsPanel';

const LazyPublishPreviewModal = React.lazy(() =>
  import('./PublishPreviewModal').then((m) => ({
    default: m.PublishPreviewModal,
  })),
);

export { copyRichArticleToClipboard } from './publish-toolkit/clipboard';

interface PublishToolkitPanelProps {
  articleMarkdown: string;
  publishPackage: PublishPackageData;
  hasAudit?: boolean;
  qaScorecard?: ArticleQaScorecard | null;
  sources?: WebGroundingSource[];
  mode?: EditorialMode;
  angle?: EditorialAngle;
  sessionId?: string;
  messageId?: string;
  gate0Override?: Gate0OverrideRecord | null;
  onSignGate0Override?: (reason: string) => void;
  onClearGate0Override?: () => void;
  onAutoFixGuardrails?: () => void;
  onSelectHeadline?: (newHeadline: string) => void;
  onApplyEditedArticle?: (rebuiltFullMarkdown: string) => void;
  onGenerateCleanPackage?: () => void;
  interactionLocked?: boolean;
  globalJobLocked?: boolean;
}

export function PublishToolkitPanel({
  articleMarkdown,
  publishPackage,
  hasAudit = false,
  qaScorecard,
  sources = [],
  mode = 'article',
  angle = 'auto',
  sessionId,
  messageId,
  gate0Override,
  onSignGate0Override,
  onClearGate0Override,
  onAutoFixGuardrails,
  onSelectHeadline,
  onApplyEditedArticle,
  onGenerateCleanPackage,
  interactionLocked = false,
  globalJobLocked = false,
}: PublishToolkitPanelProps) {
  const [copiedField, setCopiedField] = React.useState<string | null>(null);
  const [exportingDocx, setExportingDocx] = React.useState(false);
  const [previewOpen, setPreviewOpen] = React.useState(false);
  const [evidenceMenuOpen, setEvidenceMenuOpen] = React.useState(false);
  const [detailsExpanded, setDetailsExpanded] = React.useState(false);

  const gate0NeedsAttention = Boolean(
    qaScorecard && (!qaScorecard.gate0Passed || qaScorecard.qa004Capped),
  );
  const isPublishLocked = gate0NeedsAttention && !gate0Override;
  const hasAutoFixable = Boolean(
    qaScorecard?.guardrailAudit.findings.some((f) => Boolean(f.matchedText)),
  );

  const markCopied = (key: string) => {
    setCopiedField(key);
    window.setTimeout(() => {
      setCopiedField((prev) => (prev === key ? null : prev));
    }, 2000);
  };

  const handleCopyText = async (key: string, value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      markCopied(key);
    } catch {
      // Clipboard may be restricted
    }
  };

  const handleCopyRichCms = async () => {
    if (isPublishLocked) return;
    const ok = await copyRichArticleToClipboard(articleMarkdown);
    if (ok) markCopied('cms-html');
  };

  const fullWordSourceMarkdown = React.useMemo(
    () =>
      hasAudit
        ? rebuildArticleWithPublishPackage(articleMarkdown, publishPackage)
        : articleMarkdown,
    [articleMarkdown, hasAudit, publishPackage],
  );

  const wordExportMeta = React.useMemo(
    () => ({
      modeLabel: getModeLabelAr(mode),
      angleLabel: angle !== 'auto' ? getAngleLabelAr(angle) : undefined,
      viewLabel: hasAudit ? 'بتدقيق الوثائق' : 'نشر صافي',
      includePublishPackage: hasAudit,
    }),
    [angle, hasAudit, mode],
  );

  const handleCopyWord = async () => {
    if (interactionLocked) return;
    const ok = await copyArticleAsWordRichFormat(
      fullWordSourceMarkdown,
      wordExportMeta,
    );
    if (ok) markCopied('word-rich');
  };

  const handleDownloadWord = async () => {
    if (interactionLocked || exportingDocx) return;
    setExportingDocx(true);
    try {
      await downloadArticleAsDocx(fullWordSourceMarkdown, wordExportMeta);
    } finally {
      setExportingDocx(false);
    }
  };

  const handleExportEvidencePack = (format: 'md' | 'json') => {
    if (!qaScorecard) return;
    const pack = buildEditorialEvidencePack({
      sessionId,
      messageId,
      articleMarkdown,
      mode,
      angle,
      sources,
      qaScorecard,
      gate0Override: gate0Override ?? null,
    });
    if (format === 'json') {
      downloadTextBlob(
        `post-evidence-pack-2.9-${Date.now()}.json`,
        JSON.stringify(pack, null, 2),
        'application/json;charset=utf-8',
      );
    } else {
      downloadTextBlob(
        `post-evidence-pack-2.9-${Date.now()}.md`,
        formatEvidencePackMarkdown(pack),
        'text/markdown;charset=utf-8',
      );
    }
    setEvidenceMenuOpen(false);
  };

  const hasToolsDetails =
    publishPackage.alternativeHeadlines.length > 0 ||
    Boolean(publishPackage.seoTitle) ||
    Boolean(publishPackage.metaDescription) ||
    Boolean(publishPackage.socialPost) ||
    publishPackage.tags.length > 0;

  return (
    <section
      data-testid="publish-toolkit-panel"
      aria-label="أدوات النشر وصياغة المحتوى"
      className="mt-3 bg-[#FFFFFF] dark:bg-[#202024] rounded-none"
    >
      <div className="bg-[#EBEBEA] dark:bg-[#27272C] px-2.5 py-1.5 flex flex-wrap items-center justify-between gap-1.5">
        <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
          <Newspaper className="w-3 h-3 text-[#52525B] dark:text-[#A1A1AA] shrink-0" />
          <span className="font-bold text-[#18181B] dark:text-white">
            أدوات النشر وصياغة المحتوى
          </span>
          <span aria-hidden="true" className="text-[#71717A]">
            ·
          </span>
          <span className="text-[#52525B] dark:text-[#A1A1AA] font-semibold tabular-nums">
            {publishPackage.wordCount.toLocaleString('en-US')} كلمة · ~
            {publishPackage.readTimeMinutes} د قراءة
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-1">
          {publishPackage.headline && (
            <button
              type="button"
              onClick={() =>
                void handleCopyText('main-headline', publishPackage.headline!)
              }
              className="post-press inline-flex items-center gap-1 h-6 px-2 text-[10.5px] font-semibold bg-[#FFFFFF] dark:bg-[#313138] hover:bg-[#DCDCD9] dark:hover:bg-[#3D3D46] text-[#18181B] dark:text-white border-0 rounded-none whitespace-nowrap"
            >
              {copiedField === 'main-headline' ? (
                <>
                  <Check className="post-btn-pop w-2.5 h-2.5 text-[#047857] dark:text-[#34D399]" />
                  <span className="text-[#047857] dark:text-[#34D399] font-bold">نُسخ العنوان</span>
                </>
              ) : (
                <>
                  <Copy className="w-2.5 h-2.5" />
                  <span>نسخ العنوان الرئيسي</span>
                </>
              )}
            </button>
          )}

          {qaScorecard && (
            <button
              type="button"
              data-testid="toggle-evidence-pack-btn"
              aria-expanded={evidenceMenuOpen}
              onClick={() => setEvidenceMenuOpen((prev) => !prev)}
              title="تصدير حزمة الأدلة والإسناد الرسمية (2.9 Evidence Pack)"
              className={`post-press inline-flex items-center gap-1 h-6 px-2 text-[10.5px] font-bold border-0 rounded-none whitespace-nowrap ${
                evidenceMenuOpen
                  ? 'bg-[#18181B] dark:bg-white text-white dark:text-[#18181B]'
                  : 'bg-[#FFFFFF] dark:bg-[#313138] hover:bg-[#DCDCD9] dark:hover:bg-[#3D3D46] text-[#18181B] dark:text-white'
              }`}
            >
              <Download className="w-2.5 h-2.5" />
              <span>حزمة الأدلة (2.9)</span>
            </button>
          )}

          <button
            type="button"
            data-testid="toolkit-copy-word-btn"
            disabled={interactionLocked}
            onClick={() => void handleCopyWord()}
            title="نسخ المقال بتنسيق غني جاهز للصق في Microsoft Word"
            className="post-press inline-flex items-center gap-1 h-6 px-2 text-[10.5px] font-semibold bg-[#FFFFFF] dark:bg-[#313138] hover:bg-[#DCDCD9] dark:hover:bg-[#3D3D46] text-[#18181B] dark:text-white border-0 rounded-none whitespace-nowrap disabled:opacity-45 disabled:cursor-not-allowed"
          >
            {copiedField === 'word-rich' ? (
              <>
                <Check className="post-btn-pop w-2.5 h-2.5 text-[#047857] dark:text-[#34D399]" />
                <span className="text-[#047857] dark:text-[#34D399] font-bold">تم النسخ لوورد</span>
              </>
            ) : (
              <>
                <WordDocIcon className="w-2.5 h-2.5" />
                <span>نسخ لوورد</span>
              </>
            )}
          </button>

          <button
            type="button"
            data-testid="toolkit-export-docx-btn"
            disabled={interactionLocked || exportingDocx}
            onClick={() => void handleDownloadWord()}
            title="تحميل المقال بصيغة Microsoft Word احترافية (.docx)"
            className="post-press inline-flex items-center gap-1 h-6 px-2 text-[10.5px] font-bold bg-[#18181B] dark:bg-white text-white dark:text-[#18181B] hover:bg-[#313138] dark:hover:bg-[#E4E4E2] border-0 rounded-none whitespace-nowrap disabled:opacity-45 disabled:cursor-not-allowed"
          >
            {exportingDocx ? (
              <Loader2 className="w-2.5 h-2.5 animate-spin" />
            ) : (
              <WordDownloadIcon className="w-2.5 h-2.5" />
            )}
            <span>تحميل Word</span>
          </button>

          <button
            type="button"
            data-testid="open-publish-preview-btn"
            disabled={isPublishLocked || interactionLocked}
            onClick={() => setPreviewOpen(true)}
            title={
              interactionLocked
                ? 'الجلسة قيد المعالجة حالياً — المعاينة والتحرير معلّقان حتى اكتمال التحليل'
                : isPublishLocked
                  ? 'مقفل ببوابة Gate-0: عالج المخالفات أو وقّع تجاوز رئيس التحرير أولاً'
                  : 'معاينة المقال في شكل صحيفة، نتيجة Google، وبطاقة التواصل مع تصدير HTML و JSON-LD'
            }
            className="post-press inline-flex items-center gap-1 h-6 px-2 text-[10.5px] font-bold bg-[#FFFFFF] dark:bg-[#313138] hover:bg-[#DCDCD9] dark:hover:bg-[#3D3D46] text-[#18181B] dark:text-white border-0 rounded-none whitespace-nowrap disabled:opacity-45 disabled:cursor-not-allowed"
          >
            {isPublishLocked ? (
              <Lock className="w-2.5 h-2.5 text-[#991B1B] dark:text-[#FCA5A5]" />
            ) : (
              <Eye className="w-2.5 h-2.5" />
            )}
            <span>معاينة النشر</span>
          </button>

          <button
            type="button"
            data-testid="copy-cms-rich-btn"
            disabled={isPublishLocked || interactionLocked}
            onClick={() => void handleCopyRichCms()}
            title={
              interactionLocked
                ? 'الجلسة قيد المعالجة حالياً — النسخ المنسق معلّق حتى اكتمال التحليل'
                : isPublishLocked
                  ? 'النشر مقفل ببوابة Gate-0 (5.1 / 5.5): عالج المخالفات أو أدخل توقيع رئيس التحرير'
                  : 'نسخ المقال منسقاً بالعناوين والفقرات والروابط للصق المباشر في WordPress أو Ghost أو محررات النشر'
            }
            className="post-press inline-flex items-center gap-1 h-6 px-2 text-[10.5px] font-bold bg-[#F40009] hover:bg-[#D60008] text-white border-0 rounded-none whitespace-nowrap disabled:bg-[#A1A1AA] dark:disabled:bg-[#3F3F46] disabled:text-white/80 disabled:cursor-not-allowed"
          >
            {isPublishLocked ? (
              <>
                <Lock className="w-2.5 h-2.5" />
                <span>النشر مقفل (Gate-0)</span>
              </>
            ) : copiedField === 'cms-html' ? (
              <>
                <Check className="post-btn-pop w-2.5 h-2.5" />
                <span>تم النسخ المنسّق</span>
              </>
            ) : (
              <>
                <FileCode2 className="w-2.5 h-2.5" />
                <span>نسخ منسّق للمحرر (CMS)</span>
              </>
            )}
          </button>

          {hasToolsDetails && (
            <button
              type="button"
              data-testid="toggle-publish-details-btn"
              aria-expanded={detailsExpanded}
              onClick={() => setDetailsExpanded((prev) => !prev)}
              title={
                detailsExpanded
                  ? 'طي بدائل العناوين وإعدادات SEO والمنشور والوسوم'
                  : 'عرض بدائل العناوين وإعدادات SEO والمنشور والوسوم'
              }
              className={`post-press inline-flex items-center gap-1 h-6 px-2 text-[10.5px] font-bold border-0 rounded-none whitespace-nowrap ${
                detailsExpanded
                  ? 'bg-[#18181B] dark:bg-white text-white dark:text-[#18181B]'
                  : 'bg-[#FFFFFF] dark:bg-[#313138] hover:bg-[#DCDCD9] dark:hover:bg-[#3D3D46] text-[#18181B] dark:text-white'
              }`}
            >
              <span>{detailsExpanded ? 'طي الحزمة' : 'تفصيل الحزمة'}</span>
              <ChevronDown
                className={`post-chevron w-3 h-3 ${detailsExpanded ? 'rotate-180' : ''}`}
              />
            </button>
          )}
        </div>
      </div>

      {qaScorecard && (
        <div className="post-accordion" data-open={evidenceMenuOpen ? 'true' : 'false'}>
          <div className="post-accordion-inner">
            <div
              data-testid="evidence-pack-panel"
              className="px-3 py-2 bg-[#F6F6F5] dark:bg-[#18181B] flex flex-wrap items-center justify-between gap-1.5 text-[11px]"
            >
              <div className="text-[#18181B] dark:text-white">
                <span className="font-bold">حزمة الإسناد والأدلة (2.9): </span>
                <span className="text-[#52525B] dark:text-[#D4D4D8]">
                  تتضمن جدول الأرقام المرصودة، تصنيف المصادر (Tier-A/B)، وحالة الحارس الحتمي.
                </span>
              </div>
              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  data-testid="export-evidence-pack-md-btn"
                  onClick={() => handleExportEvidencePack('md')}
                  className="post-press inline-flex items-center gap-1 h-6 px-2 text-[10.5px] font-bold bg-[#18181B] dark:bg-white text-white dark:text-[#18181B] hover:bg-[#313138] dark:hover:bg-[#E4E4E2] border-0 rounded-none"
                >
                  <Download className="w-2.5 h-2.5" />
                  <span>تنزيل Markdown</span>
                </button>
                <button
                  type="button"
                  data-testid="export-evidence-pack-json-btn"
                  onClick={() => handleExportEvidencePack('json')}
                  className="post-press inline-flex items-center gap-1 h-6 px-2 text-[10.5px] font-bold bg-[#FFFFFF] dark:bg-[#313138] text-[#18181B] dark:text-white hover:bg-[#18181B] dark:hover:bg-white hover:text-white dark:hover:text-[#18181B] border-0 rounded-none"
                >
                  <Download className="w-2.5 h-2.5" />
                  <span>تنزيل JSON</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      <Gate0LockBanner
        gate0NeedsAttention={gate0NeedsAttention}
        isPublishLocked={isPublishLocked}
        hasAutoFixable={hasAutoFixable}
        interactionLocked={interactionLocked}
        gate0Override={gate0Override}
        onAutoFixGuardrails={onAutoFixGuardrails}
        onSignGate0Override={onSignGate0Override}
        onClearGate0Override={onClearGate0Override}
      />

      {hasToolsDetails ? (
        <div className="post-accordion" data-open={detailsExpanded ? 'true' : 'false'}>
          <div className="post-accordion-inner">
            <PublishDetailsDrawer
              publishPackage={publishPackage}
              copiedField={copiedField}
              interactionLocked={interactionLocked}
              onCopyText={(key, value) => void handleCopyText(key, value)}
              onSelectHeadline={onSelectHeadline}
            />
          </div>
        </div>
      ) : (
        onGenerateCleanPackage && (
          <div className="px-3 py-1.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-[11px]">
            <span className="text-[#52525B] dark:text-[#A1A1AA] min-w-0 leading-snug">
              {hasAudit
                ? 'يمكن إعادة تحرير هذه المسودة إلى مقال نقي خالٍ من التعبيرات التوجيهية مع 3 عناوين بديلة وحزمة نشر.'
                : 'يمكن استخلاص 3 عناوين بديلة، وصف SEO، ومنشور ترويجي جاهز لمرافقة هذا المقال.'}
            </span>
            <button
              type="button"
              data-testid="generate-clean-publish-btn"
              disabled={interactionLocked || globalJobLocked}
              title={
                interactionLocked || globalJobLocked
                  ? 'لا يمكن بدء عملية جديدة أثناء وجود جلسة قيد التحليل'
                  : undefined
              }
              onClick={onGenerateCleanPackage}
              className="post-press inline-flex items-center gap-1 h-6 px-2.5 text-[10.5px] font-bold bg-[#18181B] dark:bg-white text-white dark:text-[#18181B] hover:bg-[#313138] dark:hover:bg-[#E4E4E2] disabled:opacity-45 disabled:cursor-not-allowed border-0 rounded-none whitespace-nowrap shrink-0 self-start sm:self-auto"
            >
              <Sparkles className="w-2.5 h-2.5" />
              <span>
                {hasAudit
                  ? 'تحرير مقال نقي + حزمة النشر'
                  : 'توليد العناوين وحزمة النشر'}
              </span>
            </button>
          </div>
        )
      )}

      <WorkflowCmsPanel
        articleId={messageId ?? sessionId ?? 'article'}
        headline={publishPackage.headline ?? ''}
        summary={publishPackage.metaDescription ?? ''}
        articleMarkdown={articleMarkdown}
        tags={publishPackage.tags}
        sources={sources}
      />

      {previewOpen && (
        <React.Suspense fallback={null}>
          <LazyPublishPreviewModal
            open={previewOpen}
            articleMarkdown={articleMarkdown}
            publishPackage={publishPackage}
            onClose={() => setPreviewOpen(false)}
            onApplyEdit={onApplyEditedArticle}
          />
        </React.Suspense>
      )}
    </section>
  );
}
