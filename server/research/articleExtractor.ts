/**
 * Lightweight, zero-dependency Readability-style main-article extractor.
 * Prioritizes <article> / <main> containers and paragraph density while
 * stripping navigation, ads, cookie banners, scripts, and boilerplate.
 */
function decodeEntities(raw: string): string {
  return raw
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&nbsp;/g, ' ')
    .replace(/&#(\d+);/g, (_m, dec) => {
      const n = Number.parseInt(dec, 10);
      return Number.isFinite(n) ? String.fromCodePoint(n) : '';
    });
}

function stripTagsToText(html: string): string {
  return decodeEntities(
    html
      .replace(/<\/(p|h[1-6]|li|blockquote|div|section|article|br)>/gi, '\n')
      .replace(/<[^>]+>/g, ' '),
  )
    .replace(/[ \t\r]+/g, ' ')
    .replace(/\n\s*\n+/g, '\n')
    .trim();
}

function removeNoiseBlocks(html: string): string {
  return html
    .replace(
      /<(script|style|noscript|svg|iframe|form|nav|header|footer|aside|button|select|menu)[^>]*>[\s\S]*?<\/\1>/gi,
      ' ',
    )
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(
      /<div[^>]*(?:cookie|consent|subscribe|newsletter|promo|sidebar|advert|social-share|related-posts)[^>]*>[\s\S]*?<\/div>/gi,
      ' ',
    );
}

function extractParagraphsScore(blockHtml: string): {
  text: string;
  score: number;
} {
  const paragraphs = Array.from(blockHtml.matchAll(/<p[^>]*>([\s\S]*?)<\/p>/gi))
    .map((m) => stripTagsToText(m[1]))
    .filter((p) => p.length >= 40);

  if (paragraphs.length === 0) {
    const plain = stripTagsToText(blockHtml);
    return { text: plain, score: Math.min(plain.length * 0.25, 250) };
  }

  const joined = paragraphs.join('\n');
  const punctuationBonus = (joined.match(/[.,،؛:!؟]/g) ?? []).length * 4;
  return {
    text: joined,
    score: joined.length + paragraphs.length * 35 + punctuationBonus,
  };
}

export interface ExtractedArticleBody {
  title: string;
  text: string;
  wordCount: number;
  usedStructuredContainer: boolean;
}

export function extractMainArticleText(
  html: string,
  maxChars = 4000,
): ExtractedArticleBody {
  const titleMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] ?? '';
  const title = stripTagsToText(titleMatch).slice(0, 220);

  const cleaned = removeNoiseBlocks(html);
  const articleBlocks = Array.from(
    cleaned.matchAll(/<(article|main)[^>]*>([\s\S]*?)<\/\1>/gi),
  ).map((m) => m[2]);

  let bestText = '';
  let bestScore = 0;
  let usedStructuredContainer = false;

  for (const block of articleBlocks) {
    const scored = extractParagraphsScore(block);
    if (scored.score > bestScore) {
      bestScore = scored.score;
      bestText = scored.text;
      usedStructuredContainer = true;
    }
  }

  if (!bestText || bestText.length < 120) {
    const fallback = extractParagraphsScore(cleaned);
    if (fallback.text.length > bestText.length) {
      bestText = fallback.text;
      usedStructuredContainer = false;
    }
  }

  const trimmed = bestText.slice(0, Math.max(200, maxChars)).trim();
  const wordCount = trimmed ? trimmed.split(/\s+/).length : 0;

  return {
    title,
    text: trimmed,
    wordCount,
    usedStructuredContainer,
  };
}
