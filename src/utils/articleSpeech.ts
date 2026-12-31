export interface SpeechChunk {
  index: number;
  text: string;
  paragraphIndex: number;
  kind: 'heading' | 'body';
}

export interface SpeechVoiceLike {
  name: string;
  lang: string;
  localService?: boolean;
  default?: boolean;
}

export type SpeechLang = 'ar' | 'fr' | 'en';

export const SPEECH_RATE_OPTIONS = [0.75, 1, 1.25, 1.5, 1.75, 2] as const;

export const DEFAULT_SPEECH_RATE = 1;

export const BUILTIN_AR_VOICE_ID = '__post_builtin_ar__';
export const BUILTIN_TTS_MAX_CHARS = 180;
export const LOCAL_TTS_MAX_CHARS = 220;

export function isBuiltInVoiceId(name?: string | null): boolean {
  return name === BUILTIN_AR_VOICE_ID;
}

export function getSpeechChunkMaxChars(lang: SpeechLang): number {
  return lang === 'ar' ? BUILTIN_TTS_MAX_CHARS : LOCAL_TTS_MAX_CHARS;
}

const ARABIC_CHAR_RE = /[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF]/g;
const LATIN_CHAR_RE = /[A-Za-zÀ-ÖØ-öø-ÿ]/g;
const FRENCH_ACCENT_RE = /[àâäçéèêëîïôöùûüÿœæ]/gi;
const FRENCH_STOPWORDS_RE =
  /\b(le|la|les|des|une|dans|pour|avec|sur|par|est|sont|mais|plus|qui|que|nous|vous|cette|aux)\b/gi;

/**
 * Cleans Markdown formatting, URLs, HTML, citations, and tables into natural
 * plain text suitable for local browser text-to-speech synthesis.
 */
export function stripMarkdownForSpeech(markdown: string): string {
  if (!markdown) return '';
  return markdown
    .replace(/\r\n/g, '\n')
    // Remove fenced code blocks
    .replace(/```[\s\S]*?```/g, ' ')
    // Remove HTML comments and tags
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<[^>]+>/g, ' ')
    // Remove markdown images completely
    .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
    // Replace markdown links [label](url) with label
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    // Remove bare URLs
    .replace(/https?:\/\/\S+/gi, ' ')
    // Remove numeric/ref inline citations like [1], [1,2], [ref]
    .replace(/\[\s*(?:\d+(?:\s*[,،-]\s*\d+)*|ref[^\]]*|source[^\]]*)\s*\]/gi, '')
    // Remove table alignment separator lines
    .replace(/^\s*\|?(?:\s*:?-+:?\s*\|)+\s*:?-+:?\s*\|?\s*$/gm, '')
    // Convert table pipes into natural short pauses
    .replace(/\|/g, ' ، ')
    // Remove horizontal rules
    .replace(/^\s*(?:[-*_]\s*){3,}$/gm, '\n')
    // Remove heading, blockquote, and list markers
    .replace(/^\s*#{1,6}\s+/gm, '')
    .replace(/^\s*>+\s?/gm, '')
    .replace(/^\s*(?:[-*+•]|\d+[.)])\s+/gm, '')
    // Strip emphasis, strikethrough, and inline code markers
    .replace(/`([^`]*)`/g, '$1')
    .replace(/(\*\*|__|\*|_|~~)/g, '')
    // Normalize repeated punctuation & whitespace
    .replace(/[ \t]+/g, ' ')
    .replace(/\s*([،؛,:!?؟.])\s*/g, '$1 ')
    .replace(/(?: ، ){2,}/g, ' ، ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function splitLongSegment(text: string, maxChars: number): string[] {
  const trimmed = text.trim();
  if (!trimmed) return [];
  if (trimmed.length <= maxChars) return [trimmed];

  // First try splitting on sentence-ending punctuation
  const sentenceParts =
    trimmed.match(/[^.!?؟\n]+(?:[.!?؟]+|$)/g)?.map((s) => s.trim()).filter(Boolean) ??
    [trimmed];

  const merged: string[] = [];
  let buffer = '';

  const pushSubChunks = (part: string) => {
    // Further split long single sentences on Arabic/Latin clause punctuation
    const clauses =
      part.match(/[^،؛,;:\n]+(?:[،؛,;:]+|$)/g)?.map((c) => c.trim()).filter(Boolean) ??
      [part];

    for (const clause of clauses) {
      if (clause.length <= maxChars) {
        if (!buffer) {
          buffer = clause;
        } else if (`${buffer} ${clause}`.length <= maxChars) {
          buffer = `${buffer} ${clause}`;
        } else {
          merged.push(buffer);
          buffer = clause;
        }
        continue;
      }

      if (buffer) {
        merged.push(buffer);
        buffer = '';
      }

      // Final fallback: split by words
      const words = clause.split(/\s+/);
      let wordBuf = '';
      for (const word of words) {
        if (!wordBuf) {
          wordBuf = word;
        } else if (`${wordBuf} ${word}`.length <= maxChars) {
          wordBuf = `${wordBuf} ${word}`;
        } else {
          merged.push(wordBuf);
          wordBuf = word;
        }
      }
      if (wordBuf) {
        merged.push(wordBuf);
      }
    }
  };

  for (const part of sentenceParts) {
    if (part.length <= maxChars) {
      if (!buffer) {
        buffer = part;
      } else if (`${buffer} ${part}`.length <= maxChars) {
        buffer = `${buffer} ${part}`;
      } else {
        merged.push(buffer);
        buffer = part;
      }
    } else {
      if (buffer) {
        merged.push(buffer);
        buffer = '';
      }
      pushSubChunks(part);
    }
  }

  if (buffer) {
    merged.push(buffer);
  }

  return merged;
}

/**
 * Splits a Markdown article into sequential, Chromium-safe speech chunks
 * (under `maxChars`) while preserving headings and paragraph boundaries.
 */
export function splitArticleIntoSpeechChunks(
  markdown: string,
  maxChars = 220,
): SpeechChunk[] {
  if (!markdown || !markdown.trim()) return [];

  const blocks = markdown
    .replace(/\r\n/g, '\n')
    .replace(/```[\s\S]*?```/g, '')
    .split(/\n{2,}/)
    .map((b) => b.trim())
    .filter(Boolean);

  const chunks: SpeechChunk[] = [];
  let paragraphIndex = 0;

  for (const block of blocks) {
    const lines = block.split('\n');
    let bodyLines: string[] = [];

    const flushBody = () => {
      if (bodyLines.length === 0) return;
      const cleaned = stripMarkdownForSpeech(bodyLines.join('\n'));
      bodyLines = [];
      if (!cleaned) return;
      const parts = splitLongSegment(cleaned, maxChars);
      for (const part of parts) {
        chunks.push({
          index: chunks.length,
          text: part,
          paragraphIndex,
          kind: 'body',
        });
      }
      paragraphIndex += 1;
    };

    for (const rawLine of lines) {
      const line = rawLine.trim();
      if (!line) continue;
      if (/^#{1,6}\s+/.test(line)) {
        flushBody();
        const headingText = stripMarkdownForSpeech(line);
        if (headingText) {
          for (const part of splitLongSegment(headingText, maxChars)) {
            chunks.push({
              index: chunks.length,
              text: part,
              paragraphIndex,
              kind: 'heading',
            });
          }
          paragraphIndex += 1;
        }
      } else {
        bodyLines.push(rawLine);
      }
    }

    flushBody();
  }

  return chunks;
}

/**
 * Detects dominant language ('ar' | 'fr' | 'en') from plain or markdown text.
 */
export function detectSpeechLanguage(text: string): SpeechLang {
  if (!text) return 'ar';
  const arMatches = text.match(ARABIC_CHAR_RE)?.length ?? 0;
  const latinMatches = text.match(LATIN_CHAR_RE)?.length ?? 0;

  if (arMatches >= latinMatches * 0.35 && arMatches > 0) {
    return 'ar';
  }
  const frAccents = text.match(FRENCH_ACCENT_RE)?.length ?? 0;
  const frStops = text.match(FRENCH_STOPWORDS_RE)?.length ?? 0;
  if (frAccents >= 2 || frStops >= 3) {
    return 'fr';
  }
  return latinMatches > 0 ? 'en' : 'ar';
}

function scoreVoice(voice: SpeechVoiceLike, targetLang: SpeechLang): number {
  const lang = (voice.lang || '').toLowerCase();
  const name = (voice.name || '').toLowerCase();

  let score = 0;
  if (lang.startsWith(`${targetLang}-`) || lang === targetLang) {
    score += 1000;
  } else {
    return -1;
  }

  // Prefer Algerian/Maghreb or broadly crisp standard voices for Arabic
  if (targetLang === 'ar') {
    if (lang === 'ar-dz') score += 80;
    else if (lang === 'ar-sa') score += 70;
    else if (lang === 'ar-eg') score += 60;
    else if (lang === 'ar-xa' || lang === 'ar') score += 50;
  } else if (targetLang === 'fr') {
    if (lang === 'fr-fr') score += 70;
  } else if (targetLang === 'en') {
    if (lang === 'en-gb') score += 60;
    else if (lang === 'en-us') score += 55;
  }

  // Prefer local/device voices (no network dependency)
  if (voice.localService) score += 200;

  // Prefer natural/neural/clear system voices
  if (/natural|neural|online.*natural|majed|maged|tarik|laila|salma|hamed|amira/.test(name)) {
    score += 90;
  } else if (/google|microsoft|apple|samantha|thomas|amelie/.test(name)) {
    score += 40;
  }

  if (voice.default) score += 25;
  return score;
}

/**
 * Selects the best matching voice for the detected article language.
 * Respects an explicit user choice if that voice is present in the browser.
 */
export function pickPreferredVoice<T extends SpeechVoiceLike>(
  voices: T[],
  targetLang: SpeechLang,
  preferredVoiceName?: string,
): T | null {
  if (!voices || voices.length === 0) return null;

  if (preferredVoiceName) {
    const manual = voices.find((v) => v.name === preferredVoiceName);
    if (manual) {
      const manualLang = (manual.lang || '').toLowerCase();
      if (manualLang.startsWith(targetLang)) {
        return manual;
      }
    }
  }

  let best: T | null = null;
  let bestScore = -1;
  for (const voice of voices) {
    const s = scoreVoice(voice, targetLang);
    if (s > bestScore) {
      bestScore = s;
      best = voice;
    }
  }
  return best;
}

/**
 * Determines whether playback should use the built-in Arabic audio engine
 * (e.g. Windows WebView2 machines with only French/English SAPI5 voices).
 */
export function shouldUseBuiltInTts(
  targetLang: SpeechLang,
  voices: SpeechVoiceLike[],
  preferredVoiceName?: string,
): boolean {
  if (targetLang !== 'ar') return false;
  if (isBuiltInVoiceId(preferredVoiceName)) return true;

  // If the user explicitly selected an installed Arabic voice, honor it.
  if (preferredVoiceName) {
    const manualArabic = voices.find(
      (v) =>
        v.name === preferredVoiceName &&
        (v.lang || '').toLowerCase().startsWith('ar'),
    );
    if (manualArabic) return false;
  }

  // Otherwise automatically use built-in Arabic whenever no local Arabic voice exists.
  const hasArabicVoice = voices.some((v) =>
    (v.lang || '').toLowerCase().startsWith('ar'),
  );
  return !hasArabicVoice;
}

/**
 * Resolves the active `<select>` value for the audio player voice dropdown.
 */
export function resolveEffectiveVoiceValue<T extends SpeechVoiceLike>(
  voices: T[],
  targetLang: SpeechLang,
  preferredVoiceName?: string,
): string {
  if (shouldUseBuiltInTts(targetLang, voices, preferredVoiceName)) {
    return BUILTIN_AR_VOICE_ID;
  }
  return pickPreferredVoice(voices, targetLang, preferredVoiceName)?.name ?? '';
}

/**
 * Returns browser voices matching target language first, sorted by quality score.
 */
export function sortVoicesForLanguage<T extends SpeechVoiceLike>(
  voices: T[],
  targetLang: SpeechLang,
): { matching: T[]; others: T[] } {
  const matching: T[] = [];
  const others: T[] = [];
  for (const voice of voices) {
    const lang = (voice.lang || '').toLowerCase();
    if (lang.startsWith(targetLang)) {
      matching.push(voice);
    } else {
      others.push(voice);
    }
  }
  matching.sort((a, b) => scoreVoice(b, targetLang) - scoreVoice(a, targetLang));
  others.sort((a, b) => a.lang.localeCompare(b.lang) || a.name.localeCompare(b.name));
  return { matching, others };
}

/**
 * Estimates reading time in MM:SS based on character count and playback speed.
 */
export function formatSpeechDuration(totalChars: number, rate = 1): string {
  const safeRate = Math.max(0.5, Math.min(3, rate || 1));
  const charsPerSecond = 13.5 * safeRate;
  const seconds = Math.max(0, Math.round(totalChars / charsPerSecond));
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}
