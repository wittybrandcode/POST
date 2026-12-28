import React from 'react';
import {
  DEFAULT_SPEECH_RATE,
  SPEECH_RATE_OPTIONS,
  detectSpeechLanguage,
  pickPreferredVoice,
  splitArticleIntoSpeechChunks,
  type SpeechChunk,
  type SpeechLang,
} from '../../utils/articleSpeech';
import {
  loadAudioPrefs,
  saveAudioPrefs,
  type AudioPrefs,
} from '../../utils/preferencesStorage';
import {
  getSpeechSynthesisSafe,
  type ArticleAudioStatus,
  type ArticleAudioTrack,
  type ArticleSpeechController,
} from './types';

export function useArticleSpeech(): ArticleSpeechController {
  const synth = getSpeechSynthesisSafe();
  const isSupported = synth !== null;

  const initialPrefs = React.useMemo<AudioPrefs>(() => {
    if (typeof window === 'undefined') {
      return { rate: DEFAULT_SPEECH_RATE, voiceByLang: {} };
    }
    return loadAudioPrefs();
  }, []);

  const [prefs, setPrefs] = React.useState<AudioPrefs>(initialPrefs);
  const [voices, setVoices] = React.useState<SpeechSynthesisVoice[]>([]);
  const [activeTrack, setActiveTrack] = React.useState<
    (ArticleAudioTrack & { lang: SpeechLang }) | null
  >(null);
  const [chunks, setChunks] = React.useState<SpeechChunk[]>([]);
  const [currentIndex, setCurrentIndex] = React.useState(0);
  const [status, setStatus] = React.useState<ArticleAudioStatus>('idle');
  const [error, setError] = React.useState<string | null>(null);

  const playbackTokenRef = React.useRef(0);
  const chunksRef = React.useRef<SpeechChunk[]>([]);
  const activeTrackRef = React.useRef<
    (ArticleAudioTrack & { lang: SpeechLang }) | null
  >(null);
  const currentIndexRef = React.useRef(0);
  const statusRef = React.useRef<ArticleAudioStatus>('idle');
  const prefsRef = React.useRef<AudioPrefs>(prefs);
  const voicesRef = React.useRef<SpeechSynthesisVoice[]>(voices);

  chunksRef.current = chunks;
  activeTrackRef.current = activeTrack;
  currentIndexRef.current = currentIndex;
  statusRef.current = status;
  prefsRef.current = prefs;
  voicesRef.current = voices;

  // Load local/system voices (handles async voiceschanged in Chromium)
  React.useEffect(() => {
    const s = getSpeechSynthesisSafe();
    if (!s) return;

    const syncVoices = () => {
      try {
        const list = s.getVoices();
        if (Array.isArray(list)) {
          setVoices(list);
        }
      } catch {
        // Ignore browser voice enumeration errors
      }
    };

    syncVoices();
    s.addEventListener?.('voiceschanged', syncVoices);
    return () => {
      s.removeEventListener?.('voiceschanged', syncVoices);
    };
  }, []);

  // Cancel any active speech when unmounting the app
  React.useEffect(() => {
    return () => {
      playbackTokenRef.current += 1;
      try {
        getSpeechSynthesisSafe()?.cancel();
      } catch {
        // Ignore cleanup errors
      }
    };
  }, []);

  const cancelPlayback = React.useCallback(() => {
    playbackTokenRef.current += 1;
    try {
      getSpeechSynthesisSafe()?.cancel();
    } catch {
      // Ignore cancel errors
    }
  }, []);

  const speakFromIndex = React.useCallback(
    (index: number, overrideRate?: number, overrideVoiceName?: string) => {
      const s = getSpeechSynthesisSafe();
      const list = chunksRef.current;
      const track = activeTrackRef.current;

      if (!s) {
        setError('القراءة الصوتية المحلية غير مدعومة في هذا المتصفح.');
        setStatus('idle');
        return;
      }

      if (!track || list.length === 0) {
        setStatus('idle');
        return;
      }

      const safeIndex = Math.max(0, Math.min(index, list.length - 1));
      const chunk = list[safeIndex];
      if (!chunk) return;

      playbackTokenRef.current += 1;
      const token = playbackTokenRef.current;

      try {
        s.cancel();
      } catch {
        // Ignore
      }

      currentIndexRef.current = safeIndex;
      setCurrentIndex(safeIndex);
      setError(null);
      setStatus('playing');

      const chosenVoiceName =
        overrideVoiceName ?? prefsRef.current.voiceByLang[track.lang];
      const resolvedVoice = pickPreferredVoice(
        voicesRef.current,
        track.lang,
        chosenVoiceName,
      );

      const utterance = new SpeechSynthesisUtterance(chunk.text);
      utterance.lang =
        resolvedVoice?.lang ||
        (track.lang === 'ar'
          ? 'ar-DZ'
          : track.lang === 'fr'
            ? 'fr-FR'
            : 'en-US');
      if (resolvedVoice) {
        utterance.voice = resolvedVoice;
      }
      utterance.rate = overrideRate ?? prefsRef.current.rate;
      utterance.pitch = 1;

      utterance.onend = () => {
        if (playbackTokenRef.current !== token) return;
        const nextIdx = safeIndex + 1;
        if (nextIdx < chunksRef.current.length) {
          speakFromIndex(nextIdx);
        } else {
          setStatus('ended');
          setCurrentIndex(0);
          currentIndexRef.current = 0;
        }
      };

      utterance.onerror = (event) => {
        if (playbackTokenRef.current !== token) return;
        if (event.error === 'canceled' || event.error === 'interrupted') {
          return;
        }
        setError(
          'تعذر تشغيل الصوت المحلي على هذا الجهاز — تأكد من توفر حزمة صوت للمتصفح.',
        );
        setStatus('paused');
      };

      try {
        s.speak(utterance);
      } catch {
        if (playbackTokenRef.current === token) {
          setError('تعذر بدء القراءة الصوتية المحلية في هذا المتصفح.');
          setStatus('idle');
        }
      }
    },
    [],
  );

  const playArticle = React.useCallback(
    (track: ArticleAudioTrack) => {
      const currentTrack = activeTrackRef.current;
      // Toggle play/pause when clicking the button of the already-loaded article
      if (
        currentTrack &&
        currentTrack.id === track.id &&
        chunksRef.current.length > 0
      ) {
        if (statusRef.current === 'playing') {
          cancelPlayback();
          setStatus('paused');
          return;
        }
        const restartIndex =
          statusRef.current === 'ended' ? 0 : currentIndexRef.current;
        speakFromIndex(restartIndex);
        return;
      }

      const nextChunks = splitArticleIntoSpeechChunks(track.markdown, 220);
      if (nextChunks.length === 0) {
        setError('لا يوجد نص قابل للقراءة الصوتية في هذا المقال.');
        return;
      }

      const lang = detectSpeechLanguage(track.markdown);
      const nextTrack = { ...track, lang };
      activeTrackRef.current = nextTrack;
      chunksRef.current = nextChunks;
      currentIndexRef.current = 0;

      setActiveTrack(nextTrack);
      setChunks(nextChunks);
      setCurrentIndex(0);
      setError(null);

      speakFromIndex(0);
    },
    [cancelPlayback, speakFromIndex],
  );

  const togglePlayPause = React.useCallback(() => {
    if (!activeTrackRef.current || chunksRef.current.length === 0) return;
    if (statusRef.current === 'playing') {
      cancelPlayback();
      setStatus('paused');
    } else {
      const startIndex =
        statusRef.current === 'ended' ? 0 : currentIndexRef.current;
      speakFromIndex(startIndex);
    }
  }, [cancelPlayback, speakFromIndex]);

  const stop = React.useCallback(() => {
    cancelPlayback();
    setStatus('idle');
    setCurrentIndex(0);
    currentIndexRef.current = 0;
  }, [cancelPlayback]);

  const close = React.useCallback(() => {
    cancelPlayback();
    activeTrackRef.current = null;
    chunksRef.current = [];
    currentIndexRef.current = 0;
    setActiveTrack(null);
    setChunks([]);
    setCurrentIndex(0);
    setStatus('idle');
    setError(null);
  }, [cancelPlayback]);

  const jumpToChunk = React.useCallback(
    (index: number) => {
      const list = chunksRef.current;
      if (list.length === 0) return;
      const safeIndex = Math.max(0, Math.min(index, list.length - 1));
      if (statusRef.current === 'playing') {
        speakFromIndex(safeIndex);
      } else {
        currentIndexRef.current = safeIndex;
        setCurrentIndex(safeIndex);
        if (statusRef.current === 'ended') {
          setStatus('paused');
        }
      }
    },
    [speakFromIndex],
  );

  const prevChunk = React.useCallback(() => {
    jumpToChunk(currentIndexRef.current - 1);
  }, [jumpToChunk]);

  const nextChunk = React.useCallback(() => {
    jumpToChunk(currentIndexRef.current + 1);
  }, [jumpToChunk]);

  const setRate = React.useCallback(
    (nextRate: number) => {
      const nextPrefs: AudioPrefs = {
        ...prefsRef.current,
        rate: nextRate,
      };
      prefsRef.current = nextPrefs;
      setPrefs(nextPrefs);
      saveAudioPrefs(nextPrefs);

      if (statusRef.current === 'playing') {
        speakFromIndex(currentIndexRef.current, nextRate);
      }
    },
    [speakFromIndex],
  );

  const cycleRate = React.useCallback(() => {
    const idx = SPEECH_RATE_OPTIONS.indexOf(
      prefsRef.current.rate as (typeof SPEECH_RATE_OPTIONS)[number],
    );
    const nextRate =
      SPEECH_RATE_OPTIONS[(idx + 1) % SPEECH_RATE_OPTIONS.length] ??
      DEFAULT_SPEECH_RATE;
    setRate(nextRate);
  }, [setRate]);

  const setSelectedVoiceName = React.useCallback(
    (name: string) => {
      const track = activeTrackRef.current;
      if (!track) return;
      const nextPrefs: AudioPrefs = {
        ...prefsRef.current,
        voiceByLang: {
          ...prefsRef.current.voiceByLang,
          [track.lang]: name || undefined,
        },
      };
      prefsRef.current = nextPrefs;
      setPrefs(nextPrefs);
      saveAudioPrefs(nextPrefs);

      if (statusRef.current === 'playing') {
        speakFromIndex(currentIndexRef.current, undefined, name || undefined);
      }
    },
    [speakFromIndex],
  );

  const resolvedLang: SpeechLang = activeTrack?.lang ?? 'ar';
  const preferredVoice = React.useMemo(
    () =>
      pickPreferredVoice(
        voices,
        resolvedLang,
        prefs.voiceByLang[resolvedLang],
      ),
    [prefs.voiceByLang, resolvedLang, voices],
  );
  const hasMatchingVoice = Boolean(preferredVoice);

  const totalChars = React.useMemo(
    () => chunks.reduce((sum, c) => sum + c.text.length, 0),
    [chunks],
  );
  const remainingChars = React.useMemo(
    () =>
      chunks
        .slice(currentIndex)
        .reduce((sum, c) => sum + c.text.length, 0),
    [chunks, currentIndex],
  );

  return {
    isSupported,
    activeTrack,
    chunks,
    currentIndex,
    status,
    rate: prefs.rate,
    voices,
    selectedVoiceName: preferredVoice?.name ?? '',
    hasMatchingVoice,
    totalChars,
    remainingChars,
    error,
    playArticle,
    togglePlayPause,
    stop,
    close,
    jumpToChunk,
    prevChunk,
    nextChunk,
    cycleRate,
    setRate,
    setSelectedVoiceName,
  };
}
