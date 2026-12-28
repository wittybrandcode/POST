export type InlineNode =
  | { type: 'text'; text: string }
  | { type: 'bold'; children: InlineNode[] }
  | { type: 'italic'; children: InlineNode[] }
  | { type: 'code'; text: string }
  | { type: 'link'; text: string; href: string };

export type MarkdownBlock =
  | { type: 'heading'; level: 1 | 2 | 3 | 4; children: InlineNode[] }
  | { type: 'paragraph'; children: InlineNode[] }
  | { type: 'image'; alt: string; src: string; caption?: string }
  | { type: 'ul'; items: InlineNode[][] }
  | { type: 'ol'; start: number; items: InlineNode[][] }
  | { type: 'table'; headers: InlineNode[][]; rows: InlineNode[][][] }
  | { type: 'blockquote'; children: InlineNode[][] }
  | { type: 'code'; language: string; code: string }
  | { type: 'hr' };

export function sanitizeHref(raw: string): string | null {
  const trimmed = raw.trim();
  if (/^https?:\/\//i.test(trimmed)) {
    return trimmed;
  }
  if (/^editorial-doc:\/\/[a-zA-Z0-9_./-]+$/i.test(trimmed)) {
    return trimmed;
  }
  return null;
}

export function sanitizeImageSrc(raw: string): string | null {
  const trimmed = raw.trim();
  if (/^https?:\/\//i.test(trimmed)) {
    return trimmed;
  }
  return null;
}

const IMAGE_LINE_REGEX = /^!\[([^\]]*)\]\((\S+)\)\s*$/;
const TABLE_SEPARATOR_REGEX = /^\|?(?:\s*:?-{2,}:?\s*\|)+\s*:?-{2,}:?\s*\|?$/;

function isTableRowLine(trimmed: string): boolean {
  return trimmed.startsWith('|') && trimmed.slice(1).includes('|');
}

function splitTableCells(trimmed: string): string[] {
  const withoutOuter = trimmed.replace(/^\|/, '').replace(/\|$/, '');
  return withoutOuter.split('|').map((cell) => cell.trim());
}

export function parseInlineMarkdown(text: string): InlineNode[] {
  const nodes: InlineNode[] = [];
  let remaining = text;

  const tokenRegex =
    /(`[^`]+`|\*\*[^*]+\*\*|__[^_]+__|\*[^*]+\*|_[^_]+_|\[[^\]]+\]\([^\s()]+(?:\([^\s()]*\)[^\s()]*)*\))/;

  while (remaining.length > 0) {
    const match = remaining.match(tokenRegex);
    if (!match || match.index === undefined) {
      nodes.push({ type: 'text', text: remaining });
      break;
    }

    if (match.index > 0) {
      nodes.push({ type: 'text', text: remaining.slice(0, match.index) });
    }

    const token = match[0];
    if (token.startsWith('`') && token.endsWith('`')) {
      const codeInner = token.slice(1, -1).trim();
      const backtickLinkMatch = codeInner.match(/^\[([^\]]+)\]\((.+)\)$/);
      if (backtickLinkMatch) {
        const safeHref = sanitizeHref(backtickLinkMatch[2]);
        if (safeHref && safeHref.startsWith('editorial-doc://')) {
          nodes.push({
            type: 'link',
            text: backtickLinkMatch[1],
            href: safeHref,
          });
          remaining = remaining.slice(match.index + token.length);
          continue;
        }
      }
      nodes.push({ type: 'code', text: token.slice(1, -1) });
    } else if (
      (token.startsWith('**') && token.endsWith('**')) ||
      (token.startsWith('__') && token.endsWith('__'))
    ) {
      nodes.push({
        type: 'bold',
        children: parseInlineMarkdown(token.slice(2, -2)),
      });
    } else if (
      (token.startsWith('*') && token.endsWith('*')) ||
      (token.startsWith('_') && token.endsWith('_'))
    ) {
      nodes.push({
        type: 'italic',
        children: parseInlineMarkdown(token.slice(1, -1)),
      });
    } else if (token.startsWith('[')) {
      const linkMatch = token.match(/^\[([^\]]+)\]\((.+)\)$/);
      if (linkMatch) {
        const safeHref = sanitizeHref(linkMatch[2]);
        if (safeHref) {
          nodes.push({ type: 'link', text: linkMatch[1], href: safeHref });
        } else {
          nodes.push({ type: 'text', text: linkMatch[1] });
        }
      } else {
        nodes.push({ type: 'text', text: token });
      }
    }

    remaining = remaining.slice(match.index + token.length);
  }

  return nodes;
}

export interface MarkdownBlockWithSpan {
  block: MarkdownBlock;
  start: number;
  end: number;
  raw: string;
}

export function parseMarkdownBlocksWithSpans(
  markdown: string,
): MarkdownBlockWithSpan[] {
  const normalized = markdown.replace(/\r\n/g, '\n');
  const lines = normalized.split('\n');
  const lineStarts: number[] = [];
  let offset = 0;
  for (const line of lines) {
    lineStarts.push(offset);
    offset += line.length + 1;
  }

  const results: MarkdownBlockWithSpan[] = [];
  const pushBlock = (
    block: MarkdownBlock,
    startLine: number,
    endLineExclusive: number,
  ) => {
    const start = lineStarts[startLine] ?? 0;
    const end =
      endLineExclusive < lines.length
        ? Math.max(start, (lineStarts[endLineExclusive] ?? normalized.length) - 1)
        : normalized.length;
    results.push({
      block,
      start,
      end,
      raw: normalized.slice(start, end),
    });
  };

  let i = 0;

  while (i < lines.length) {
    const line = lines[i];
    const trimmed = line.trim();

    if (!trimmed) {
      i += 1;
      continue;
    }

    const startLine = i;

    // Fenced code block
    if (trimmed.startsWith('```')) {
      const language = trimmed.slice(3).trim();
      const codeLines: string[] = [];
      i += 1;
      while (i < lines.length && !lines[i].trim().startsWith('```')) {
        codeLines.push(lines[i]);
        i += 1;
      }
      if (i < lines.length) {
        i += 1;
      }
      pushBlock({ type: 'code', language, code: codeLines.join('\n') }, startLine, i);
      continue;
    }

    // Standalone image block with optional italic caption on next line
    const imageMatch = trimmed.match(IMAGE_LINE_REGEX);
    if (imageMatch) {
      const safeSrc = sanitizeImageSrc(imageMatch[2]);
      i += 1;
      let caption: string | undefined;
      if (i < lines.length) {
        const nextTrimmed = lines[i].trim();
        const capMatch = nextTrimmed.match(/^\*([^*]+)\*$|^_([^_]+)_$/);
        if (capMatch) {
          caption = (capMatch[1] ?? capMatch[2] ?? '').trim();
          i += 1;
        }
      }
      if (safeSrc) {
        pushBlock(
          {
            type: 'image',
            alt: imageMatch[1].trim(),
            src: safeSrc,
            caption,
          },
          startLine,
          i,
        );
      }
      continue;
    }

    // Horizontal rule
    if (/^(-{3,}|\*{3,}|_{3,})$/.test(trimmed)) {
      i += 1;
      pushBlock({ type: 'hr' }, startLine, i);
      continue;
    }

    // Markdown table
    if (
      i + 1 < lines.length &&
      isTableRowLine(trimmed) &&
      TABLE_SEPARATOR_REGEX.test(lines[i + 1].trim())
    ) {
      const headers = splitTableCells(trimmed).map((cell) =>
        parseInlineMarkdown(cell),
      );
      i += 2;
      const rows: InlineNode[][][] = [];
      while (i < lines.length && isTableRowLine(lines[i].trim())) {
        rows.push(
          splitTableCells(lines[i].trim()).map((cell) =>
            parseInlineMarkdown(cell),
          ),
        );
        i += 1;
      }
      pushBlock({ type: 'table', headers, rows }, startLine, i);
      continue;
    }

    // Heading
    const headingMatch = trimmed.match(/^(#{1,4})\s+(.+)$/);
    if (headingMatch) {
      const level = headingMatch[1].length as 1 | 2 | 3 | 4;
      i += 1;
      pushBlock(
        {
          type: 'heading',
          level,
          children: parseInlineMarkdown(headingMatch[2].trim()),
        },
        startLine,
        i,
      );
      continue;
    }

    // Blockquote
    if (trimmed.startsWith('>')) {
      const quoteLines: InlineNode[][] = [];
      while (i < lines.length && lines[i].trim().startsWith('>')) {
        const content = lines[i].trim().replace(/^>\s?/, '');
        if (content) {
          quoteLines.push(parseInlineMarkdown(content));
        }
        i += 1;
      }
      if (quoteLines.length > 0) {
        pushBlock({ type: 'blockquote', children: quoteLines }, startLine, i);
      }
      continue;
    }

    // Unordered list
    if (/^[-*+]\s+/.test(trimmed)) {
      const items: InlineNode[][] = [];
      while (i < lines.length && /^[-*+]\s+/.test(lines[i].trim())) {
        items.push(parseInlineMarkdown(lines[i].trim().replace(/^[-*+]\s+/, '')));
        i += 1;
      }
      pushBlock({ type: 'ul', items }, startLine, i);
      continue;
    }

    // Ordered list
    const olStartMatch = trimmed.match(/^(\d+)[.)]\s+/);
    if (olStartMatch) {
      const start = Math.max(1, Number.parseInt(olStartMatch[1], 10) || 1);
      const items: InlineNode[][] = [];
      while (i < lines.length && /^\d+[.)]\s+/.test(lines[i].trim())) {
        items.push(parseInlineMarkdown(lines[i].trim().replace(/^\d+[.)]\s+/, '')));
        i += 1;
      }
      pushBlock({ type: 'ol', start, items }, startLine, i);
      continue;
    }

    // Paragraph (collect contiguous non-block lines)
    const paraLines: string[] = [];
    while (i < lines.length) {
      const current = lines[i].trim();
      if (
        !current ||
        current.startsWith('```') ||
        IMAGE_LINE_REGEX.test(current) ||
        /^(-{3,}|\*{3,}|_{3,})$/.test(current) ||
        (i + 1 < lines.length &&
          isTableRowLine(current) &&
          TABLE_SEPARATOR_REGEX.test(lines[i + 1].trim())) ||
        /^(#{1,4})\s+/.test(current) ||
        current.startsWith('>') ||
        /^[-*+]\s+/.test(current) ||
        /^\d+[.)]\s+/.test(current)
      ) {
        break;
      }
      paraLines.push(current);
      i += 1;
    }
    if (paraLines.length > 0) {
      pushBlock(
        {
          type: 'paragraph',
          children: parseInlineMarkdown(paraLines.join(' ')),
        },
        startLine,
        i,
      );
    }
  }

  return results;
}

export function parseMarkdownToBlocks(markdown: string): MarkdownBlock[] {
  return parseMarkdownBlocksWithSpans(markdown).map((item) => item.block);
}
