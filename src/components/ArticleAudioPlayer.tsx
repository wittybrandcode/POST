import React from 'react';
import {
  Pause,
  Play,
  SkipBack,
  SkipForward,
  Square,
  Volume2,
  X,
} from 'lucide-react';
import {
  BUILTIN_AR_VOICE_ID,
  formatSpeechDuration,
  sortVoicesForLanguage,
} from '../utils/articleSpeech';
import {
  getLanguageLabelAr,
  type ArticleAudioStatus,
  type ArticleAudioTrack,
  type ArticleSpeechController,
} from './article-audio/types';
export { useArticleSpeech } from './article-audio/useArticleSpeech';
export type {
  ArticleAudioStatus,
  ArticleAudioTrack,
  ArticleSpeechController,
};

interface ArticleAudioPlayerBarProps {
  controller: ArticleSpeechController;
}

export function ArticleAudioPlayerBar({
  controller,
}: ArticleAudioPlayerBarProps) {
  const {
    isSupported,
    activeTrack,
    chunks,
    currentIndex,
    status,
    rate,
    voices,
    selectedVoiceName,
    hasMatchingVoice,
    isUsingBuiltInArabic,
    isLoadingChunk,
    totalChars,
    remainingChars,
    error,
    togglePlayPause,
    stop,
    close,
    jumpToChunk,
    prevChunk,
    nextChunk,
    cycleRate,
    setSelectedVoiceName,
  } = controller;

  if (!activeTrack) return null;

  const isPlaying = status === 'playing';
  const currentChunk = chunks[currentIndex] ?? null;
  const totalChunks = chunks.length;
  const progressPct =
    totalChunks > 0
      ? Math.round(
          ((status === 'ended' ? totalChunks : currentIndex + (isPlaying ? 0.5 : 0)) /
            totalChunks) *
            100,
        )
      : 0;

  const sortedVoices = sortVoicesForLanguage(voices, activeTrack.lang);
  const showBuiltInArabicOption = activeTrack.lang === 'ar';
  const showNoVoiceHint =
    isUsingBuiltInArabic
      ? null
      : isSupported && voices.length === 0
        ? 'لا توجد أصوات محلية مثبّتة في هذا المتصفح حالياً'
        : isSupported && !hasMatchingVoice
          ? `لا يوجد صوت محلي مخصّص لـ${getLanguageLabelAr(activeTrack.lang)} — يُستخدَم الصوت الافتراضي للنظام`
          : null;

  const handleSeekClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (totalChunks === 0) return;
    const rect = e.currentTarget.getBoundingClientRect();
    if (rect.width <= 0) return;
    // RTL: right edge is 0%, left edge is 100%
    const offsetFromRight = rect.right - e.clientX;
    const ratio = Math.max(0, Math.min(1, offsetFromRight / rect.width));
    const targetIdx = Math.min(totalChunks - 1, Math.floor(ratio * totalChunks));
    jumpToChunk(targetIdx);
  };

  return (
    <div
      dir="rtl"
      data-testid="article-audio-player"
      className="post-bar-slide shrink-0 bg-[#F6F6F5] dark:bg-[#1C1C20] border-b border-[#E4E4E2] dark:border-[#2A2A32] px-3 sm:px-5 lg:px-6 py-2"
    >
      <div className="max-w-[960px] mx-auto flex flex-col gap-1.5">
        <div className="flex flex-wrap sm:flex-nowrap items-center gap-1.5 sm:gap-2">
          {/* Core transport buttons — flush sharp squares */}
          <div className="flex items-center gap-0 shrink-0">
            <button
              type="button"
              data-testid="audio-play-pause-btn"
              disabled={!isSupported || totalChunks === 0}
              onClick={togglePlayPause}
              aria-label={isPlaying ? 'إيقاف القراءة مؤقتاً' : 'تشغيل القراءة الصوتية'}
              title={isPlaying ? 'إيقاف مؤقت' : 'تشغيل'}
              className={`post-press w-8 h-8 inline-flex items-center justify-center rounded-none border-0 disabled:opacity-45 disabled:cursor-not-allowed ${
                isPlaying
                  ? 'bg-[#F40009] hover:bg-[#D60008] text-white'
                  : 'bg-[#18181B] dark:bg-white text-white dark:text-[#18181B] hover:bg-[#313138] dark:hover:bg-[#E4E4E2]'
              }`}
            >
              {isPlaying ? (
                <Pause className="w-3.5 h-3.5 fill-current" aria-hidden="true" />
              ) : (
                <Play className="w-3.5 h-3.5 fill-current" aria-hidden="true" />
              )}
            </button>

            <button
              type="button"
              data-testid="audio-prev-btn"
              disabled={currentIndex <= 0}
              onClick={prevChunk}
              aria-label="الجملة السابقة"
              title="الجملة السابقة"
              className="w-8 h-8 inline-flex items-center justify-center rounded-none border-0 bg-transparent text-[#18181B] dark:text-white hover:bg-[#FFFFFF] dark:hover:bg-[#2A2A32] hover:text-[#18181B] dark:hover:text-white disabled:opacity-35 disabled:cursor-not-allowed transition-colors"
            >
              <SkipForward className="w-3.5 h-3.5" aria-hidden="true" />
            </button>

            <button
              type="button"
              data-testid="audio-next-btn"
              disabled={currentIndex >= totalChunks - 1}
              onClick={nextChunk}
              aria-label="الجملة التالية"
              title="الجملة التالية"
              className="w-8 h-8 inline-flex items-center justify-center rounded-none border-0 bg-transparent text-[#18181B] dark:text-white hover:bg-[#FFFFFF] dark:hover:bg-[#2A2A32] hover:text-[#18181B] dark:hover:text-white disabled:opacity-35 disabled:cursor-not-allowed transition-colors"
            >
              <SkipBack className="w-3.5 h-3.5" aria-hidden="true" />
            </button>

            <button
              type="button"
              data-testid="audio-stop-btn"
              disabled={status === 'idle'}
              onClick={stop}
              aria-label="إيقاف القراءة وإعادة البداية"
              title="إيقاف وإعادة البداية"
              className="post-press w-8 h-8 inline-flex items-center justify-center rounded-none border-0 bg-transparent text-[#18181B] dark:text-white hover:bg-[#FFFFFF] dark:hover:bg-[#2A2A32] disabled:opacity-35 disabled:cursor-not-allowed"
            >
              <Square className="w-3 h-3 fill-current" aria-hidden="true" />
            </button>
          </div>

          {/* Current spoken chunk & interactive progress bar */}
          <div className="flex-1 min-w-[10rem] flex flex-col gap-1">
            <div className="flex items-center justify-between gap-2 text-[11px] leading-tight">
              <div className="flex items-center gap-1.5 min-w-0">
                <Volume2
                  className={`w-3.5 h-3.5 shrink-0 ${
                    isLoadingChunk
                      ? 'text-[#F40009] animate-pulse'
                      : isPlaying
                        ? 'text-[#F40009]'
                        : 'text-[#52525B] dark:text-[#A1A1AA]'
                  }`}
                  aria-hidden="true"
                />
                <span
                  data-testid="audio-current-text"
                  className="truncate font-semibold text-[#18181B] dark:text-white"
                  title={currentChunk?.text ?? activeTrack.title}
                >
                  {currentChunk?.text ?? activeTrack.title}
                </span>
              </div>

              <div
                dir="ltr"
                className="flex items-center gap-2 text-[10px] font-mono tabular-nums text-[#52525B] dark:text-[#A1A1AA] shrink-0"
              >
                <span data-testid="audio-chunk-counter">
                  {totalChunks > 0 ? `${currentIndex + 1}/${totalChunks}` : '0/0'}
                </span>
                <span aria-hidden="true">·</span>
                <span title="الوقت المتبقي / الإجمالي">
                  {formatSpeechDuration(remainingChars, rate)} /{' '}
                  {formatSpeechDuration(totalChars, rate)}
                </span>
              </div>
            </div>

            <div
              role="slider"
              tabIndex={0}
              aria-label="شريط التقدم الصوتي"
              aria-valuemin={1}
              aria-valuemax={Math.max(1, totalChunks)}
              aria-valuenow={Math.min(totalChunks, currentIndex + 1)}
              data-testid="audio-progress-bar"
              onClick={handleSeekClick}
              onKeyDown={(e) => {
                if (e.key === 'ArrowLeft') {
                  e.preventDefault();
                  nextChunk();
                } else if (e.key === 'ArrowRight') {
                  e.preventDefault();
                  prevChunk();
                }
              }}
              className="w-full h-1.5 bg-[#DCDCD9] dark:bg-[#313138] cursor-pointer relative overflow-hidden"
            >
              <div
                className={`absolute inset-y-0 right-0 transition-all duration-150 ${
                  isPlaying ? 'bg-[#F40009]' : 'bg-[#18181B] dark:bg-white'
                }`}
                style={{ width: `${progressPct}%` }}
              />
            </div>
          </div>

          {/* Speed & local voice controls */}
          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              data-testid="audio-rate-btn"
              onClick={cycleRate}
              aria-label="تغيير سرعة القراءة الصوتية"
              title="سرعة القراءة"
              dir="ltr"
              className="h-8 px-2 text-[11px] font-mono font-bold tabular-nums bg-[#FFFFFF] dark:bg-[#27272C] hover:bg-[#18181B] dark:hover:bg-white text-[#18181B] dark:text-white hover:text-white dark:hover:text-[#18181B] border-0 rounded-none transition-colors shrink-0"
            >
              {rate}x
            </button>

            {(showBuiltInArabicOption || voices.length > 0) && (
              <select
                data-testid="audio-voice-select"
                aria-label="اختيار صوت القراءة"
                value={selectedVoiceName}
                onChange={(e) => setSelectedVoiceName(e.target.value)}
                className="h-8 max-w-[11.5rem] px-2 text-[11px] font-semibold bg-[#FFFFFF] dark:bg-[#27272C] text-[#18181B] dark:text-white border-0 rounded-none focus:outline-none truncate"
              >
                {(showBuiltInArabicOption || sortedVoices.matching.length > 0) && (
                  <optgroup label={`أصوات ${getLanguageLabelAr(activeTrack.lang)}`}>
                    {showBuiltInArabicOption && (
                      <option value={BUILTIN_AR_VOICE_ID}>
                        العربية — صوت مدمج
                      </option>
                    )}
                    {sortedVoices.matching.map((voice) => (
                      <option key={`${voice.name}-${voice.lang}`} value={voice.name}>
                        {voice.name} ({voice.lang})
                      </option>
                    ))}
                  </optgroup>
                )}
                {!showBuiltInArabicOption && sortedVoices.others.length > 0 && (
                  <optgroup label="أصوات أخرى متاحة">
                    {sortedVoices.others.map((voice) => (
                      <option key={`${voice.name}-${voice.lang}`} value={voice.name}>
                        {voice.name} ({voice.lang})
                      </option>
                    ))}
                  </optgroup>
                )}
              </select>
            )}

            <button
              type="button"
              data-testid="audio-close-btn"
              onClick={close}
              aria-label="إغلاق القارئ الصوتي"
              title="إغلاق القارئ الصوتي"
              className="post-press w-8 h-8 inline-flex items-center justify-center rounded-none border-0 bg-transparent text-[#18181B] dark:text-white hover:bg-[#FFFFFF] dark:hover:bg-[#2A2A32] shrink-0"
            >
              <X className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          </div>
        </div>

        {(error || showNoVoiceHint) && (
          <div
            role="status"
            data-testid="audio-player-notice"
            className={`text-[10.5px] font-semibold px-2 py-1 border ${
              error
                ? 'bg-[#FEF2F2] dark:bg-[#261618] border-[#FECACA] dark:border-[#522328] text-[#991B1B] dark:text-[#FCA5A5]'
                : 'bg-[#EBEBEA] dark:bg-[#27272C] border-transparent text-[#52525B] dark:text-[#A1A1AA]'
            }`}
          >
            {error ?? showNoVoiceHint}
          </div>
        )}
      </div>
    </div>
  );
}
