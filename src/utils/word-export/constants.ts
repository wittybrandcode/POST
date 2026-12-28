import { extractPrimaryHeadline } from '../publishToolkit';

export interface WordExportMetadata {
  sessionTitle?: string;
  modeLabel?: string;
  angleLabel?: string;
  viewLabel?: string;
  exportedAt?: Date;
  includePublishPackage?: boolean;
}

export const FONT_FAMILY_AR = 'Cairo';
export const FONT_FAMILY_LATIN = 'Segoe UI';
export const FONT_FAMILY_MONO = 'Consolas';
export const COLOR_INK = '18181B';
export const COLOR_INK_SECONDARY = '3F3F46';
export const COLOR_MUTED = '52525B';
export const COLOR_ACCENT = 'F40009';
export const COLOR_BORDER = 'D4D4D8';
export const COLOR_SHADE_LIGHT = 'F6F6F5';
export const COLOR_SHADE_HEADER = 'EBEBEA';

export function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function isArabicText(text: string): boolean {
  return /[\u0600-\u06FF]/u.test(text);
}

export function formatArabicDate(date: Date): string {
  try {
    return new Intl.DateTimeFormat('ar-EG', {
      year: 'numeric',
      month: 'long',
      day: 'numeric',
    }).format(date);
  } catch {
    return date.toISOString().slice(0, 10);
  }
}

export function buildWordFileName(
  markdown: string,
  fallbackPrefix = 'post-article',
): string {
  const headline = extractPrimaryHeadline(markdown);
  if (headline) {
    const cleaned = headline
      .replace(/[^\p{L}\p{N}\s-]+/gu, ' ')
      .trim()
      .replace(/\s+/g, '-')
      .slice(0, 60)
      .replace(/^-+|-+$/g, '');
    if (cleaned.length >= 3) {
      return `post-article-${cleaned}.docx`;
    }
  }
  return `${fallbackPrefix}-${Date.now()}.docx`;
}
