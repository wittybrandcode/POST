import type { SpeechChunk, SpeechLang } from '../../utils/articleSpeech';

export interface ArticleAudioTrack {
  id: string;
  title: string;
  markdown: string;
}

export type ArticleAudioStatus = 'idle' | 'playing' | 'paused' | 'ended';

export interface ArticleSpeechController {
  isSupported: boolean;
  activeTrack: (ArticleAudioTrack & { lang: SpeechLang }) | null;
  chunks: SpeechChunk[];
  currentIndex: number;
  status: ArticleAudioStatus;
  rate: number;
  voices: SpeechSynthesisVoice[];
  selectedVoiceName: string;
  hasMatchingVoice: boolean;
  isUsingBuiltInArabic: boolean;
  isLoadingChunk: boolean;
  totalChars: number;
  remainingChars: number;
  error: string | null;
  playArticle: (track: ArticleAudioTrack) => void;
  togglePlayPause: () => void;
  stop: () => void;
  close: () => void;
  jumpToChunk: (index: number) => void;
  prevChunk: () => void;
  nextChunk: () => void;
  cycleRate: () => void;
  setRate: (nextRate: number) => void;
  setSelectedVoiceName: (name: string) => void;
}

export function getSpeechSynthesisSafe(): SpeechSynthesis | null {
  if (typeof window === 'undefined') return null;
  if (
    !('speechSynthesis' in window) ||
    typeof SpeechSynthesisUtterance === 'undefined'
  ) {
    return null;
  }
  return window.speechSynthesis;
}

export function getLanguageLabelAr(lang: SpeechLang): string {
  if (lang === 'ar') return 'العربية';
  if (lang === 'fr') return 'الفرنسية';
  return 'الإنجليزية';
}
