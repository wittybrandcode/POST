import { FileText, Pause, Volume2 } from 'lucide-react';
import type {
  ArticleOutputFormat,
  ChatMessage,
  EditorialAngle,
  EditorialMode,
} from '../../types/editorial';
import { getAngleLabelAr, getModeLabelAr } from '../../utils/editorialRules';

interface ModelArticleHeaderProps {
  message: ChatMessage;
  normalizedMode: EditorialMode;
  articleMarkdown: string;
  activeViewMode: ArticleOutputFormat;
  messageHasAudit: boolean;
  isCurrentlyStreaming: boolean;
  isCurrentSessionBusy: boolean;
  hasGlobalActiveJob: boolean;
  audioActiveMessageId: string | null;
  isAudioPlaying: boolean;
  onToggleAudioMessage?: (track: {
    id: string;
    title: string;
    markdown: string;
  }) => void;
  onSelectArticleViewMode: (
    messageId: string,
    viewMode: ArticleOutputFormat,
    sourceText: string,
    hasAudit: boolean,
  ) => void;
}

export function ModelArticleHeader({
  message,
  normalizedMode,
  articleMarkdown,
  activeViewMode,
  messageHasAudit,
  isCurrentlyStreaming,
  isCurrentSessionBusy,
  hasGlobalActiveJob,
  audioActiveMessageId,
  isAudioPlaying,
  onToggleAudioMessage,
  onSelectArticleViewMode,
}: ModelArticleHeaderProps) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-1.5 pb-1.5 mb-3">
      <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-[#52525B] dark:text-[#A1A1AA]">
        <FileText className="w-3 h-3 text-[#F40009]" />
        <span className="font-bold text-[#18181B] dark:text-white">
          محرر POST
        </span>
        {message.mode && (
          <>
            <span aria-hidden="true">·</span>
            <span>{getModeLabelAr(normalizedMode)}</span>
          </>
        )}
        {message.angle && message.angle !== 'auto' && (
          <>
            <span aria-hidden="true">·</span>
            <span>
              {getAngleLabelAr(
                message.angle as EditorialAngle,
                message.customAngle,
              )}
            </span>
          </>
        )}
        {Boolean(message.text) && !message.error && (
          <>
            <span aria-hidden="true">·</span>
            <span
              className={
                activeViewMode === 'clean'
                  ? 'text-[#18181B] dark:text-white font-bold'
                  : 'text-[#F40009] font-semibold'
              }
            >
              {activeViewMode === 'clean' ? 'نشر صافي' : 'بتدقيق الوثائق'}
            </span>
          </>
        )}
        {message.model && !isCurrentlyStreaming && (
          <>
            <span aria-hidden="true">·</span>
            <span
              dir="ltr"
              className="text-[10px] font-mono text-[#71717A] dark:text-[#A1A1AA]"
            >
              {message.model}
            </span>
          </>
        )}
        {isCurrentlyStreaming && (
          <>
            <span aria-hidden="true">·</span>
            <span className="text-[#F40009] font-bold">
              جارٍ التطبيق والصياغة…
            </span>
          </>
        )}
      </div>

      {!isCurrentlyStreaming && !message.error && Boolean(articleMarkdown) && (
        <div className="inline-flex items-center gap-1.5 shrink-0">
          {onToggleAudioMessage && (
            <button
              type="button"
              data-testid="article-audio-read-btn"
              aria-pressed={audioActiveMessageId === message.id}
              onClick={() =>
                onToggleAudioMessage({
                  id: message.id,
                  title: getModeLabelAr(normalizedMode),
                  markdown: articleMarkdown,
                })
              }
              title={
                audioActiveMessageId === message.id && isAudioPlaying
                  ? 'إيقاف القراءة الصوتية مؤقتاً'
                  : 'الاستماع للمقال صوتياً (محلي بدون اشتراك)'
              }
              className={`inline-flex items-center gap-1 h-6 px-2 text-[10px] font-bold border-0 rounded-none transition-colors whitespace-nowrap shrink-0 ${
                audioActiveMessageId === message.id
                  ? 'bg-[#F40009] text-white hover:bg-[#D60008]'
                  : 'bg-[#EBEBEA] dark:bg-[#27272C] text-[#18181B] dark:text-white hover:bg-[#18181B] hover:text-white dark:hover:bg-white dark:hover:text-[#18181B]'
              }`}
            >
              {audioActiveMessageId === message.id && isAudioPlaying ? (
                <>
                  <Pause className="w-3 h-3 fill-current shrink-0" />
                  <span>إيقاف مؤقت</span>
                </>
              ) : (
                <>
                  <Volume2 className="w-3 h-3 shrink-0" />
                  <span>استماع</span>
                </>
              )}
            </button>
          )}

          <div
            role="group"
            aria-label="وضع عرض المقال"
            data-testid="article-view-mode-switcher"
            className="inline-flex items-center bg-[#EBEBEA] dark:bg-[#27272C] p-0.5 rounded-none shrink-0"
          >
            <button
              type="button"
              data-testid="article-view-clean-btn"
              disabled={isCurrentSessionBusy}
              aria-pressed={activeViewMode === 'clean'}
              onClick={() =>
                onSelectArticleViewMode(
                  message.id,
                  'clean',
                  message.text,
                  messageHasAudit,
                )
              }
              title="عرض النص الصحفي الصافي الجاهز للنشر"
              className={`h-5 px-2 text-[10px] font-bold border-0 rounded-none transition-colors whitespace-nowrap disabled:opacity-45 disabled:cursor-not-allowed ${
                activeViewMode === 'clean'
                  ? 'bg-[#18181B] dark:bg-white text-white dark:text-[#18181B]'
                  : 'bg-transparent text-[#52525B] dark:text-[#A1A1AA] hover:text-[#18181B] dark:hover:text-white'
              }`}
            >
              نشر صافي
            </button>
            <button
              type="button"
              data-testid="article-view-audited-btn"
              disabled={
                isCurrentSessionBusy || (hasGlobalActiveJob && !messageHasAudit)
              }
              aria-pressed={activeViewMode === 'audited'}
              onClick={() =>
                onSelectArticleViewMode(
                  message.id,
                  'audited',
                  message.text,
                  messageHasAudit,
                )
              }
              title={
                hasGlobalActiveJob && !messageHasAudit
                  ? 'توجد عملية تحليل جارية في جلسة أخرى — لا يمكن دفع عملية جديدة الآن'
                  : messageHasAudit
                    ? 'عرض بطاقة التوجيه التحريري ومصفوفة الأدلة وروابط الدستور التحريري'
                    : 'إنشاء وعرض نسخة التدقيق بالوثائق لهذا المقال'
              }
              className={`h-5 px-2 text-[10px] font-bold border-0 rounded-none transition-colors whitespace-nowrap disabled:opacity-45 disabled:cursor-not-allowed ${
                activeViewMode === 'audited'
                  ? 'bg-[#18181B] dark:bg-white text-white dark:text-[#18181B]'
                  : 'bg-transparent text-[#52525B] dark:text-[#A1A1AA] hover:text-[#18181B] dark:hover:text-white'
              }`}
            >
              بتدقيق الوثائق
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
