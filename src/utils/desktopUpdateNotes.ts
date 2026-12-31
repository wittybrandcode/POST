/**
 * Pure parser and formatter for human-readable, high-signal release notes
 * inside the POST desktop update dialog.
 */

export type ReleaseNotesLocale = 'ar' | 'en';

export interface ParsedReleaseNotes {
  items: string[];
  usedFallback: boolean;
}

const MAX_HIGHLIGHT_ITEMS = 5;
const MAX_LINE_LEN = 180;

const ARABIC_CHAR_RE = /[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF]/;
const LATIN_CHAR_RE = /[A-Za-z]/;

const BOILERPLATE_PATTERNS: RegExp[] = [
  /windows\s+installer/i,
  /\bnsis\b/i,
  /x64-setup\.exe/i,
  /\*_x64-setup\.exe/i,
  /\.exe\b/i,
  /direct\s+self-?update/i,
  /latest\.json/i,
  /تثبيت\s+مباشر\s+عبر\s+ملف/i,
  /عند\s+تفعيل\s+التحديث\s+الآلي/,
  /التوقيع\s+الرقمي\s+عبر/,
  /^#*\s*post\s+v?\d+\.\d+\.\d+/i,
  /^#*\s*release\s+v?\d+\.\d+\.\d+/i,
  /^إصدار\s+سطح\s+المكتب\s+الرسمي/i,
  /^آخر\s+تعديل:/i,
  /^الإصدار:\s*`?v?\d+\.\d+\.\d+/i,
  /^رقم\s+البناء:/i,
  /^what'?s\s+new$/i,
  /^ما\s+الجديد$/i,
  /^highlights$/i,
  /^changelog$/i,
  /^changes$/i,
  /^official\s+release\b/i,
];

function stripMarkdownSyntax(line: string): string {
  return line
    .replace(/<[^>]*>/g, '')
    // Convert markdown links [label](url) -> label
    .replace(/\[([^\]]+)\]\(([^)]+)\)/g, '$1')
    // Remove bold/italic/code markers
    .replace(/(\*\*|__|~~|`)/g, '')
    // Strip leading heading hashes, blockquotes, or bullet markers
    .replace(/^\s*(?:#{1,6}\s+|>\s*|[-*•+]\s+|\d+[.)]\s+)/, '')
    // Normalize spaces
    .replace(/\s+/g, ' ')
    .trim();
}

function isBoilerplateLine(line: string): boolean {
  if (!line || line.length < 3) return true;
  if (/^[-_=*]{3,}$/.test(line)) return true;
  if (/^https?:\/\/\S+$/i.test(line)) return true;
  return BOILERPLATE_PATTERNS.some((re) => re.test(line));
}

function matchesLocale(line: string, locale: ReleaseNotesLocale): boolean {
  const hasArabic = ARABIC_CHAR_RE.test(line);
  const hasLatin = LATIN_CHAR_RE.test(line);
  if (locale === 'ar') {
    return hasArabic;
  }
  return hasLatin && !hasArabic;
}

export function getDefaultReleaseFallback(locale: ReleaseNotesLocale = 'ar'): string[] {
  if (locale === 'en') {
    return ['Performance, reliability, and security improvements for POST desktop.'];
  }
  return ['تحسينات عامة في الأداء والاستقرار والأمان لنسخة سطح المكتب من POST.'];
}

/**
 * Extracts up to 5 scannable, boilerplate-free bullet highlights matching the
 * user's active locale (`ar` or `en`), falling back gracefully when empty.
 */
export function parseDesktopUpdateNotes(
  rawNotes: string | null | undefined,
  locale: ReleaseNotesLocale = 'ar',
  fallbackItems?: string[],
): ParsedReleaseNotes {
  const curatedFallback =
    fallbackItems && fallbackItems.length > 0
      ? fallbackItems.slice(0, MAX_HIGHLIGHT_ITEMS)
      : getDefaultReleaseFallback(locale);

  if (!rawNotes || typeof rawNotes !== 'string') {
    return { items: curatedFallback, usedFallback: true };
  }

  const cleanedLines: string[] = [];
  const seen = new Set<string>();

  for (const rawLine of rawNotes.replace(/\r\n/g, '\n').split('\n')) {
    const clean = stripMarkdownSyntax(rawLine);
    if (isBoilerplateLine(clean)) continue;
    const truncated =
      clean.length > MAX_LINE_LEN
        ? `${clean.slice(0, MAX_LINE_LEN).trimEnd()}…`
        : clean;
    const dedupeKey = truncated.toLowerCase();
    if (seen.has(dedupeKey)) continue;
    seen.add(dedupeKey);
    cleanedLines.push(truncated);
  }

  if (cleanedLines.length === 0) {
    return { items: curatedFallback, usedFallback: true };
  }

  const hasArabicAny = cleanedLines.some((line) => ARABIC_CHAR_RE.test(line));
  const hasEnglishOnlyAny = cleanedLines.some(
    (line) => LATIN_CHAR_RE.test(line) && !ARABIC_CHAR_RE.test(line),
  );

  // For bilingual release notes, show only lines matching the active locale
  const selected =
    hasArabicAny && hasEnglishOnlyAny
      ? cleanedLines.filter((line) => matchesLocale(line, locale))
      : cleanedLines;

  const finalItems = (selected.length > 0 ? selected : cleanedLines).slice(
    0,
    MAX_HIGHLIGHT_ITEMS,
  );

  return {
    items: finalItems.length > 0 ? finalItems : curatedFallback,
    usedFallback: finalItems.length === 0,
  };
}

/**
 * Formats an ISO release date string into a short localized label (`Dec 31, 2026` / `31 ديسمبر 2026`).
 */
export function formatReleaseDate(
  rawDate: string | null | undefined,
  locale: ReleaseNotesLocale = 'ar',
): string | null {
  if (!rawDate || typeof rawDate !== 'string') return null;
  const parsed = new Date(rawDate);
  if (Number.isNaN(parsed.getTime())) return null;
  try {
    return parsed.toLocaleDateString(locale === 'ar' ? 'ar' : 'en-US', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
    });
  } catch {
    return null;
  }
}

/**
 * Formats installer size succinctly (`9.0 MB`, `850 KB`).
 */
export function formatReleaseSize(bytes: number | null | undefined): string | null {
  if (typeof bytes !== 'number' || !Number.isFinite(bytes) || bytes <= 0) {
    return null;
  }
  if (bytes < 1024 * 1024) {
    return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  }
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}
