import { Check, Copy, Download, Loader2, Sparkles } from 'lucide-react';
import type {
  ArticleOutputFormat,
  EditorialAngle,
  EditorialMode,
} from '../../types/editorial';
import { getAngleLabelAr, getModeLabelAr } from '../../utils/editorialRules';
import type { WordExportMetadata } from '../../utils/wordExport';
import { WordDocIcon, WordDownloadIcon } from '../WordIcon';

interface ArticleExportActionsProps {
  messageId: string;
  messageText: string;
  messageIndex: number;
  exportableText: string;
  mode: EditorialMode;
  angle?: string;
  customAngle?: string;
  activeViewMode: ArticleOutputFormat;
  messageHasAudit: boolean;
  hasAlternativeHeadlines: boolean;
  copiedId: string | null;
  wordCopiedId: string | null;
  wordExportingId: string | null;
  isCurrentSessionBusy: boolean;
  hasGlobalActiveJob: boolean;
  onCopy: (id: string, text: string) => void;
  onCopyWord: (id: string, text: string, meta: WordExportMetadata) => void;
  onDownloadMarkdown: (
    text: string,
    index: number,
    suffix: string,
  ) => void;
  onDownloadDocx: (id: string, text: string, meta: WordExportMetadata) => void;
  onConvertArticleMode: (
    sourceText: string,
    targetFormat: ArticleOutputFormat,
  ) => void;
}

export function ArticleExportActions({
  messageId,
  messageText,
  messageIndex,
  exportableText,
  mode,
  angle,
  customAngle,
  activeViewMode,
  messageHasAudit,
  hasAlternativeHeadlines,
  copiedId,
  wordCopiedId,
  wordExportingId,
  isCurrentSessionBusy,
  hasGlobalActiveJob,
  onCopy,
  onCopyWord,
  onDownloadMarkdown,
  onDownloadDocx,
  onConvertArticleMode,
}: ArticleExportActionsProps) {
  const buildWordMeta = (): WordExportMetadata => ({
    modeLabel: getModeLabelAr(mode),
    angleLabel:
      angle && angle !== 'auto'
        ? getAngleLabelAr(angle as EditorialAngle, customAngle)
        : undefined,
    viewLabel: activeViewMode === 'clean' ? 'نشر صافي' : 'بتدقيق الوثائق',
    includePublishPackage: activeViewMode !== 'clean',
  });

  return (
    <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
      <button
        type="button"
        onClick={() => onCopy(messageId, exportableText)}
        className="post-press inline-flex items-center gap-1 h-6 px-2 text-[10.5px] font-semibold text-[#18181B] dark:text-white bg-[#EBEBEA] dark:bg-[#2E2E35] hover:bg-[#DCDCD9] dark:hover:bg-[#3C3C45] border-0 rounded-none transition-colors whitespace-nowrap shrink-0"
      >
        {copiedId === messageId ? (
          <>
            <Check className="w-3 h-3 text-[#047857] dark:text-[#34D399]" />
            <span className="text-[#047857] dark:text-[#34D399] font-bold">تم النسخ</span>
          </>
        ) : (
          <>
            <Copy className="w-3 h-3" />
            <span>
              {activeViewMode === 'clean' ? 'نسخ المقال الصافي' : 'نسخ النص الكامل'}
            </span>
          </>
        )}
      </button>

      <button
        type="button"
        data-testid="article-copy-word-btn"
        onClick={() => onCopyWord(messageId, exportableText, buildWordMeta())}
        title="نسخ المقال بتنسيق غني جاهز للصق في Microsoft Word"
        className="post-press inline-flex items-center gap-1 h-6 px-2 text-[10.5px] font-semibold text-[#18181B] dark:text-white bg-[#EBEBEA] dark:bg-[#2E2E35] hover:bg-[#DCDCD9] dark:hover:bg-[#3C3C45] border-0 rounded-none transition-colors whitespace-nowrap shrink-0"
      >
        {wordCopiedId === messageId ? (
          <>
            <Check className="w-3 h-3 text-[#047857] dark:text-[#34D399]" />
            <span className="text-[#047857] dark:text-[#34D399] font-bold">تم النسخ لوورد</span>
          </>
        ) : (
          <>
            <WordDocIcon className="w-3 h-3 text-[#52525B] dark:text-[#D4D4D8]" />
            <span>نسخ لوورد</span>
          </>
        )}
      </button>

      <button
        type="button"
        onClick={() =>
          onDownloadMarkdown(
            exportableText,
            messageIndex,
            activeViewMode === 'clean' ? 'clean-article' : 'editorial',
          )
        }
        className="post-press inline-flex items-center gap-1 h-6 px-2 text-[10.5px] font-semibold text-[#18181B] dark:text-white bg-[#EBEBEA] dark:bg-[#2E2E35] hover:bg-[#DCDCD9] dark:hover:bg-[#3C3C45] border-0 rounded-none transition-colors whitespace-nowrap shrink-0"
      >
        <Download className="w-3 h-3" />
        <span>تصدير Markdown</span>
      </button>

      <button
        type="button"
        data-testid="article-export-docx-btn"
        disabled={wordExportingId === messageId}
        onClick={() => onDownloadDocx(messageId, exportableText, buildWordMeta())}
        title="تنزيل المقال كملف Microsoft Word احترافي (.docx)"
        className="post-press inline-flex items-center gap-1 h-6 px-2 text-[10.5px] font-bold text-white bg-[#18181B] dark:bg-white dark:text-[#18181B] hover:bg-[#3F3F46] dark:hover:bg-[#E4E4E7] disabled:opacity-50 border-0 rounded-none transition-colors whitespace-nowrap shrink-0"
      >
        {wordExportingId === messageId ? (
          <Loader2 className="w-3 h-3 animate-spin" />
        ) : (
          <WordDownloadIcon className="w-3 h-3" />
        )}
        <span>تحميل Word (.docx)</span>
      </button>

      {messageHasAudit && !hasAlternativeHeadlines && (
        <button
          type="button"
          disabled={isCurrentSessionBusy || hasGlobalActiveJob}
          onClick={() => onConvertArticleMode(messageText, 'clean')}
          className="post-press inline-flex items-center gap-1 h-6 px-2 text-[10.5px] font-bold text-white bg-[#F40009] hover:bg-[#D60008] disabled:opacity-45 disabled:cursor-not-allowed border-0 rounded-none transition-colors whitespace-nowrap shrink-0"
        >
          <Sparkles className="w-3 h-3" />
          <span>تحرير مقال نقي + حزمة النشر</span>
        </button>
      )}
    </div>
  );
}
