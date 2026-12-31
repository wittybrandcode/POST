import React from 'react';
import { resolveApiUrl } from '../../utils/apiBase';
import {
  BUILTIN_AR_VOICE_ID,
  DEFAULT_SPEECH_RATE,
  SPEECH_RATE_OPTIONS,
  detectSpeechLanguage,
  getSpeechChunkMaxChars,
  pickPreferredVoice,
  resolveEffectiveVoiceValue,
  shouldUseBuiltInTts,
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

function canUseHtmlAudio(): boolean {
  return typeof window !== 'undefined' && typeof Audio !== 'undefined';
}

export function useArticleSpeech(): ArticleSpeechController {
  const synth = getSpeechSynthesisSafe();
  const isSupported = synth !== null || canUseHtmlAudio();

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
  const [isLoadingChunk, setIsLoadingChunk] = React.useState(false);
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

  const audioRef = React.useRef<HTMLAudioElement | null>(null);
  const pausedAudioIndexRef = React.useRef<number | null>(null);
  const audioAbortRef = React.useRef<AbortController | null>(null);
  const audioCacheRef = React.useRef<Map<string, string>>(new Map());
  const cacheGenerationRef = React.useRef(0);
  const prefetchingKeysRef = React.useRef<Set<string>>(new Set());

  chunksRef.current = chunks;
  activeTrackRef.current = activeTrack;
  currentIndexRef.current = currentIndex;
  statusRef.current = status;
  prefsRef.current = prefs;
  voicesRef.current = voices;

  const revokeAudioCache = React.useCallback(() => {
    cacheGenerationRef.current += 1;
    prefetchingKeysRef.current.clear();
    if (typeof URL !== 'undefined' && typeof URL.revokeObjectURL === 'function') {
      for (const blobUrl of audioCacheRef.current.values()) {
        try {
          URL.revokeObjectURL(blobUrl);
        } catch {
          // Ignore revoke failures
        }
      }
    }
    audioCacheRef.current.clear();
  }, []);

  const stopAudioElement = React.useCallback((clearPaused = true) => {
    if (audioAbortRef.current) {
      audioAbortRef.current.abort();
      audioAbortRef.current = null;
    }
    if (audioRef.current) {
      const el = audioRef.current;
      el.onended = null;
      el.onerror = null;
      try {
        el.pause();
      } catch {
        // Ignore pause errors
      }
      if (clearPaused) {
        audioRef.current = null;
        pausedAudioIndexRef.current = null;
      }
    } else if (clearPaused) {
      pausedAudioIndexRef.current = null;
    }
    setIsLoadingChunk(false);
  }, []);

  const cancelPlayback = React.useCallback(
    (preservePausedAudio = false) => {
      playbackTokenRef.current += 1;
      if (preservePausedAudio && audioRef.current) {
        if (audioAbortRef.current) {
          audioAbortRef.current.abort();
          audioAbortRef.current = null;
        }
        try {
          audioRef.current.pause();
        } catch {
          // Ignore
        }
        pausedAudioIndexRef.current = currentIndexRef.current;
        setIsLoadingChunk(false);
      } else {
        stopAudioElement(true);
      }
      try {
        getSpeechSynthesisSafe()?.cancel();
      } catch {
        // Ignore cancel errors
      }
    },
    [stopAudioElement],
  );

  // Load local/system voices (handles async voiceschanged in Chromium/WebView2)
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

  // Cancel any active speech and release blob URLs when unmounting
  React.useEffect(() => {
    return () => {
      playbackTokenRef.current += 1;
      stopAudioElement(true);
      revokeAudioCache();
      try {
        getSpeechSynthesisSafe()?.cancel();
      } catch {
        // Ignore cleanup errors
      }
    };
  }, [revokeAudioCache, stopAudioElement]);

  const fetchBuiltInAudioUrl = React.useCallback(
    async (
      text: string,
      lang: SpeechLang,
      signal?: AbortSignal,
    ): Promise<string> => {
      const key = `${lang}:${text}`;
      const cached = audioCacheRef.current.get(key);
      if (cached) return cached;

      const generation = cacheGenerationRef.current;
      const response = await fetch(resolveApiUrl('/api/editorial/tts'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text, lang }),
        signal,
      });

      if (!response.ok) {
        throw new Error(`TTS HTTP ${response.status}`);
      }

      const blob = await response.blob();
      if (blob.size < 128) {
        throw new Error('TTS returned empty audio');
      }

      const blobUrl = URL.createObjectURL(blob);
      if (cacheGenerationRef.current !== generation) {
        URL.revokeObjectURL(blobUrl);
        throw new DOMException('Stale TTS cache entry', 'AbortError');
      }

      audioCacheRef.current.set(key, blobUrl);
      return blobUrl;
    },
    [],
  );

  const prefetchBuiltInChunk = React.useCallback(
    (index: number, lang: SpeechLang) => {
      const chunk = chunksRef.current[index];
      if (!chunk || !canUseHtmlAudio()) return;
      const key = `${lang}:${chunk.text}`;
      if (audioCacheRef.current.has(key) || prefetchingKeysRef.current.has(key)) {
        return;
      }
      prefetchingKeysRef.current.add(key);
      void fetchBuiltInAudioUrl(chunk.text, lang)
        .catch(() => {
          // Silent prefetch failure; real playback will handle/report errors.
        })
        .finally(() => {
          prefetchingKeysRef.current.delete(key);
        });
    },
    [fetchBuiltInAudioUrl],
  );

  const speakFromIndex = React.useCallback(
    (index: number, overrideRate?: number, overrideVoiceName?: string) => {
      const list = chunksRef.current;
      const track = activeTrackRef.current;

      if (!track || list.length === 0) {
        setStatus('idle');
        return;
      }

      const safeIndex = Math.max(0, Math.min(index, list.length - 1));
      const chunk = list[safeIndex];
      if (!chunk) return;

      const chosenVoiceName =
        overrideVoiceName ?? prefsRef.current.voiceByLang[track.lang];
      const useBuiltIn = shouldUseBuiltInTts(
        track.lang,
        voicesRef.current,
        chosenVoiceName,
      );
      const effectiveRate = overrideRate ?? prefsRef.current.rate;

      // Resume paused built-in audio at exact timestamp when unchanged
      if (
        useBuiltIn &&
        overrideVoiceName === undefined &&
        audioRef.current &&
        pausedAudioIndexRef.current === safeIndex
      ) {
        playbackTokenRef.current += 1;
        const token = playbackTokenRef.current;
        const resumeEl = audioRef.current;
        resumeEl.playbackRate = effectiveRate;
        setError(null);
        setStatus('playing');
        pausedAudioIndexRef.current = null;
        resumeEl.play().catch(() => {
          if (playbackTokenRef.current !== token) return;
          stopAudioElement(true);
          setStatus('paused');
        });
        return;
      }

      playbackTokenRef.current += 1;
      const token = playbackTokenRef.current;
      stopAudioElement(true);
      try {
        getSpeechSynthesisSafe()?.cancel();
      } catch {
        // Ignore
      }

      currentIndexRef.current = safeIndex;
      setCurrentIndex(safeIndex);
      setError(null);
      setStatus('playing');

      if (useBuiltIn) {
        if (!canUseHtmlAudio()) {
          setError('تشغيل الصوت العربي المدمج غير مدعوم في هذه البيئة.');
          setStatus('idle');
          return;
        }

        const key = `${track.lang}:${chunk.text}`;
        const hasCached = audioCacheRef.current.has(key);
        if (!hasCached) {
          setIsLoadingChunk(true);
        }

        const controller = new AbortController();
        audioAbortRef.current = controller;

        void fetchBuiltInAudioUrl(chunk.text, track.lang, controller.signal)
          .then((blobUrl) => {
            if (playbackTokenRef.current !== token) return;
            setIsLoadingChunk(false);

            const audio = new Audio(blobUrl);
            audio.playbackRate = effectiveRate;
            audioRef.current = audio;
            pausedAudioIndexRef.current = null;

            audio.onended = () => {
              if (playbackTokenRef.current !== token) return;
              audioRef.current = null;
              pausedAudioIndexRef.current = null;
              const nextIdx = safeIndex + 1;
              if (nextIdx < chunksRef.current.length) {
                speakFromIndex(nextIdx);
              } else {
                setStatus('ended');
                setCurrentIndex(0);
                currentIndexRef.current = 0;
              }
            };

            audio.onerror = () => {
              if (playbackTokenRef.current !== token) return;
              stopAudioElement(true);
              setError('تعذر تشغيل المقطع الصوتي العربي في هذا المشغّل.');
              setStatus('paused');
            };

            // Warm the next sentence silently while current sentence plays
            if (safeIndex + 1 < chunksRef.current.length) {
              prefetchBuiltInChunk(safeIndex + 1, track.lang);
            }

            return audio.play();
          })
          .catch((err) => {
            if (playbackTokenRef.current !== token) return;
            if (err instanceof DOMException && err.name === 'AbortError') return;
            setIsLoadingChunk(false);
            setError(
              'تعذر تشغيل الصوت العربي المدمج حالياً. تأكد من الاتصال بالإنترنت، أو ثبّت حزمة الصوت العربية من إعدادات Windows ← الوقت واللغة ← الكلام.',
            );
            setStatus('paused');
          });
        return;
      }

      const s = getSpeechSynthesisSafe();
      if (!s) {
        setError('القراءة الصوتية المحلية غير مدعومة في هذا المتصفح.');
        setStatus('idle');
        return;
      }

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
      utterance.rate = effectiveRate;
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
    [fetchBuiltInAudioUrl, prefetchBuiltInChunk, stopAudioElement],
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
          cancelPlayback(true);
          setStatus('paused');
          return;
        }
        const restartIndex =
          statusRef.current === 'ended' ? 0 : currentIndexRef.current;
        speakFromIndex(restartIndex);
        return;
      }

      const lang = detectSpeechLanguage(track.markdown);
      const nextChunks = splitArticleIntoSpeechChunks(
        track.markdown,
        getSpeechChunkMaxChars(lang),
      );
      if (nextChunks.length === 0) {
        setError('لا يوجد نص قابل للقراءة الصوتية في هذا المقال.');
        return;
      }

      revokeAudioCache();
      stopAudioElement(true);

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
    [cancelPlayback, revokeAudioCache, speakFromIndex, stopAudioElement],
  );

  const togglePlayPause = React.useCallback(() => {
    if (!activeTrackRef.current || chunksRef.current.length === 0) return;
    if (statusRef.current === 'playing') {
      cancelPlayback(true);
      setStatus('paused');
    } else {
      const startIndex =
        statusRef.current === 'ended' ? 0 : currentIndexRef.current;
      speakFromIndex(startIndex);
    }
  }, [cancelPlayback, speakFromIndex]);

  const stop = React.useCallback(() => {
    cancelPlayback(false);
    setStatus('idle');
    setCurrentIndex(0);
    currentIndexRef.current = 0;
  }, [cancelPlayback]);

  const close = React.useCallback(() => {
    cancelPlayback(false);
    revokeAudioCache();
    activeTrackRef.current = null;
    chunksRef.current = [];
    currentIndexRef.current = 0;
    setActiveTrack(null);
    setChunks([]);
    setCurrentIndex(0);
    setStatus('idle');
    setError(null);
  }, [cancelPlayback, revokeAudioCache]);

  const jumpToChunk = React.useCallback(
    (index: number) => {
      const list = chunksRef.current;
      if (list.length === 0) return;
      const safeIndex = Math.max(0, Math.min(index, list.length - 1));
      stopAudioElement(true);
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
    [speakFromIndex, stopAudioElement],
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

      if (audioRef.current) {
        audioRef.current.playbackRate = nextRate;
        return;
      }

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
      const nextVoice = name || (track.lang === 'ar' ? BUILTIN_AR_VOICE_ID : undefined);
      const nextPrefs: AudioPrefs = {
        ...prefsRef.current,
        voiceByLang: {
          ...prefsRef.current.voiceByLang,
          [track.lang]: nextVoice,
        },
      };
      prefsRef.current = nextPrefs;
      setPrefs(nextPrefs);
      saveAudioPrefs(nextPrefs);

      if (statusRef.current === 'playing') {
        speakFromIndex(currentIndexRef.current, undefined, nextVoice);
      } else {
        stopAudioElement(true);
      }
    },
    [speakFromIndex, stopAudioElement],
  );

  const resolvedLang: SpeechLang = activeTrack?.lang ?? 'ar';
  const isUsingBuiltInArabic = React.useMemo(
    () =>
      shouldUseBuiltInTts(
        resolvedLang,
        voices,
        prefs.voiceByLang[resolvedLang],
      ),
    [prefs.voiceByLang, resolvedLang, voices],
  );
  const preferredVoice = React.useMemo(
    () =>
      pickPreferredVoice(
        voices,
        resolvedLang,
        prefs.voiceByLang[resolvedLang],
      ),
    [prefs.voiceByLang, resolvedLang, voices],
  );
  const selectedVoiceName = React.useMemo(
    () =>
      resolveEffectiveVoiceValue(
        voices,
        resolvedLang,
        prefs.voiceByLang[resolvedLang],
      ),
    [prefs.voiceByLang, resolvedLang, voices],
  );
  const hasMatchingVoice = isUsingBuiltInArabic || Boolean(preferredVoice);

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
    selectedVoiceName,
    hasMatchingVoice,
    isUsingBuiltInArabic,
    isLoadingChunk,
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
