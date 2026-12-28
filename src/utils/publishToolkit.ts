import { parseMarkdownToBlocks, type InlineNode } from './markdownParser';
import { partitionMarkdownAuditLines } from './editorialRules';
import { markdownToSearchablePlainText } from './search';

export interface AlternativeHeadline {
  styleLabel?: string;
  text: string;
}

export interface PublishPackageData {
  headline: string | null;
  wordCount: number;
  readTimeMinutes: number;
  alternativeHeadlines: AlternativeHeadline[];
  seoTitle?: string;
  metaDescription?: string;
  socialPost?: string;
  tags: string[];
  hasPackageBlock: boolean;
}

export interface SplitPublishResult {
  articleMarkdown: string;
  publishPackage: PublishPackageData;
}

const PUBLISH_SECTION_HEADING_RE =
  /^\s*(?:#{1,4}\s*)?(?:\*\*)?حزمة\s+النشر\s+الجاهزة(?:\*\*)?\s*$/u;

const PACKAGE_FIELD_RE =
  /^\s*(?:[-*+]\s*)?\*\*([^*:]+?)\s*:?\*\*\s*:?\s*(.*)$/u;

export function countEditorialWords(markdown: string): number {
  const plain = markdownToSearchablePlainText(markdown);
  if (!plain) return 0;
  return plain
    .split(/\s+/)
    .filter((token) => /[\p{L}\p{N}]/u.test(token)).length;
}

export function extractPrimaryHeadline(markdown: string): string | null {
  const lines = markdown.replace(/\r\n/g, '\n').split('\n');
  for (const line of lines) {
    const match = line.match(/^#\s+(.+)$/);
    if (match) {
      return match[1].trim();
    }
  }
  return null;
}

function parseHeadlineItem(rawLine: string): AlternativeHeadline | null {
  const stripped = rawLine
    .replace(/^\s*(?:[-*+]|\d+[.)])\s*/, '')
    .replace(/^[*_`"«»]+|[*_`"«»]+$/g, '')
    .trim();
  if (!stripped || stripped.length < 6) return null;

  const styleMatch = stripped.match(/^\[([^\]]+)\]\s*(.+)$/);
  if (styleMatch) {
    return {
      styleLabel: styleMatch[1].trim(),
      text: styleMatch[2].replace(/^["«]|["»]$/g, '').trim(),
    };
  }
  return { text: stripped };
}

function parsePublishSection(sectionLines: string[]): Omit<
  PublishPackageData,
  'headline' | 'wordCount' | 'readTimeMinutes' | 'hasPackageBlock'
> {
  const alternativeHeadlines: AlternativeHeadline[] = [];
  let seoTitle: string | undefined;
  let metaDescription: string | undefined;
  let socialPost: string | undefined;
  const tagsSet = new Set<string>();

  type SectionField = 'none' | 'headlines' | 'seo' | 'meta' | 'social' | 'tags';
  let currentField: SectionField = 'none';

  const extractTags = (raw: string) => {
    const hashMatches = raw.match(/#[\p{L}\p{N}_-]+/gu);
    if (hashMatches && hashMatches.length > 0) {
      for (const tag of hashMatches) tagsSet.add(tag);
      return;
    }
    const parts = raw
      .split(/[،,|]+/)
      .map((p) => p.trim().replace(/^#/, ''))
      .filter((p) => p.length > 1);
    for (const part of parts) {
      tagsSet.add(`#${part.replace(/\s+/g, '_')}`);
    }
  };

  for (const rawLine of sectionLines) {
    const trimmed = rawLine.trim();
    if (!trimmed || /^(?:-{3,}|\*{3,})$/.test(trimmed)) continue;

    const fieldMatch = rawLine.match(PACKAGE_FIELD_RE);
    if (fieldMatch) {
      const label = fieldMatch[1].trim();
      const rest = fieldMatch[2].trim();

      if (/عناوين\s*بديل|بدائل\s*العنوان/u.test(label)) {
        currentField = 'headlines';
        if (rest) {
          const parsed = parseHeadlineItem(rest);
          if (parsed) alternativeHeadlines.push(parsed);
        }
        continue;
      }
      if (/عنوان\s*SEO|SEO/iu.test(label)) {
        currentField = 'seo';
        if (rest) seoTitle = rest.replace(/^["«]|["»]$/g, '').trim();
        continue;
      }
      if (/وصف\s*الميتا|Meta|الملخص\s*الترويجي/iu.test(label)) {
        currentField = 'meta';
        if (rest) metaDescription = rest.replace(/^["«]|["»]$/g, '').trim();
        continue;
      }
      if (/منشور\s*ترويجي|ترويج|سوشيال|مشاركة/u.test(label)) {
        currentField = 'social';
        if (rest) socialPost = rest;
        continue;
      }
      if (/الوسوم|وسوم|Tags/iu.test(label)) {
        currentField = 'tags';
        if (rest) extractTags(rest);
        continue;
      }
    }

    if (currentField === 'headlines') {
      const parsed = parseHeadlineItem(trimmed);
      if (parsed) alternativeHeadlines.push(parsed);
    } else if (currentField === 'seo' && !seoTitle) {
      seoTitle = trimmed.replace(/^["«]|["»]$/g, '').trim();
    } else if (currentField === 'meta') {
      metaDescription = metaDescription
        ? `${metaDescription} ${trimmed}`
        : trimmed;
    } else if (currentField === 'social') {
      socialPost = socialPost ? `${socialPost}\n${trimmed}` : trimmed;
    } else if (currentField === 'tags') {
      extractTags(trimmed);
    }
  }

  return {
    alternativeHeadlines,
    seoTitle,
    metaDescription,
    socialPost,
    tags: Array.from(tagsSet),
  };
}

export function splitArticleAndPublishPackage(
  markdown: string,
): SplitPublishResult {
  const lines = markdown.replace(/\r\n/g, '\n').split('\n');
  const headingIdx = lines.findIndex((line) =>
    PUBLISH_SECTION_HEADING_RE.test(line),
  );

  if (headingIdx === -1) {
    const articleMarkdown = markdown.trim();
    const wordCount = countEditorialWords(articleMarkdown);
    return {
      articleMarkdown,
      publishPackage: {
        headline: extractPrimaryHeadline(articleMarkdown),
        wordCount,
        readTimeMinutes: Math.max(1, Math.round(wordCount / 180)),
        alternativeHeadlines: [],
        tags: [],
        hasPackageBlock: false,
      },
    };
  }

  let bodyEndIdx = headingIdx;
  while (bodyEndIdx > 0 && !lines[bodyEndIdx - 1].trim()) {
    bodyEndIdx -= 1;
  }
  if (
    bodyEndIdx > 0 &&
    /^(?:-{3,}|\*{3,}|_{3,})$/.test(lines[bodyEndIdx - 1].trim())
  ) {
    bodyEndIdx -= 1;
  }

  const articleMarkdown = lines.slice(0, bodyEndIdx).join('\n').trim();
  const packageSectionLines = lines.slice(headingIdx + 1);
  const parsedSection = parsePublishSection(packageSectionLines);
  const wordCount = countEditorialWords(articleMarkdown);

  return {
    articleMarkdown,
    publishPackage: {
      headline: extractPrimaryHeadline(articleMarkdown),
      wordCount,
      readTimeMinutes: Math.max(1, Math.round(wordCount / 180)),
      ...parsedSection,
      hasPackageBlock: true,
    },
  };
}

export function replaceArticleHeadline(
  markdown: string,
  newHeadline: string,
): string {
  const cleanHeadline = newHeadline.replace(/^#+\s*/, '').trim();
  if (!cleanHeadline) return markdown;

  const { lines, zones } = partitionMarkdownAuditLines(markdown);
  let foundH1 = false;
  const updated = lines.map((line, idx) => {
    if (
      !foundH1 &&
      zones[idx] === 'article' &&
      /^#\s+.+$/.test(line.trim())
    ) {
      foundH1 = true;
      return `# ${cleanHeadline}`;
    }
    return line;
  });

  if (foundH1) {
    return updated.join('\n');
  }

  const firstArticleIdx = zones.findIndex((z) => z === 'article');
  if (firstArticleIdx > 0) {
    const before = lines.slice(0, firstArticleIdx);
    const after = lines.slice(firstArticleIdx);
    return [...before, `# ${cleanHeadline}`, '', ...after].join('\n');
  }

  return `# ${cleanHeadline}\n\n${markdown.trim()}`;
}

export function rebuildArticleWithPublishPackage(
  articleMarkdown: string,
  editedPackage: Pick<
    PublishPackageData,
    'alternativeHeadlines' | 'seoTitle' | 'metaDescription' | 'socialPost' | 'tags'
  >,
): string {
  const cleanBody = articleMarkdown.trim();
  const hasPackageFields =
    editedPackage.alternativeHeadlines.length > 0 ||
    Boolean(editedPackage.seoTitle?.trim()) ||
    Boolean(editedPackage.metaDescription?.trim()) ||
    Boolean(editedPackage.socialPost?.trim()) ||
    editedPackage.tags.length > 0;

  if (!hasPackageFields) {
    return cleanBody;
  }

  const packageLines: string[] = ['', '---', '', '## حزمة النشر الجاهزة'];
  if (editedPackage.alternativeHeadlines.length > 0) {
    packageLines.push('- **عناوين بديلة مقترحة:**');
    editedPackage.alternativeHeadlines.forEach((item, idx) => {
      const stylePrefix = item.styleLabel ? `[${item.styleLabel}] ` : '';
      packageLines.push(`  ${idx + 1}. ${stylePrefix}${item.text}`);
    });
  }
  if (editedPackage.seoTitle?.trim()) {
    packageLines.push(`- **عنوان SEO:** ${editedPackage.seoTitle.trim()}`);
  }
  if (editedPackage.metaDescription?.trim()) {
    packageLines.push(
      `- **وصف الميتا:** ${editedPackage.metaDescription.trim()}`,
    );
  }
  if (editedPackage.socialPost?.trim()) {
    packageLines.push(
      `- **منشور ترويجي:** ${editedPackage.socialPost.trim().replace(/\n+/g, ' ')}`,
    );
  }
  if (editedPackage.tags.length > 0) {
    packageLines.push(`- **الوسوم:** ${editedPackage.tags.join(' ')}`);
  }

  return `${cleanBody}\n${packageLines.join('\n')}`;
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function inlineNodesToHtml(nodes: InlineNode[]): string {
  return nodes
    .map((node) => {
      switch (node.type) {
        case 'text':
          return escapeHtml(node.text);
        case 'bold':
          return `<strong>${inlineNodesToHtml(node.children)}</strong>`;
        case 'italic':
          return `<em>${inlineNodesToHtml(node.children)}</em>`;
        case 'code':
          return `<code>${escapeHtml(node.text)}</code>`;
        case 'link':
          if (node.href.startsWith('editorial-doc://')) {
            return escapeHtml(node.text);
          }
          return `<a href="${escapeHtml(node.href)}">${escapeHtml(node.text)}</a>`;
        default:
          return '';
      }
    })
    .join('');
}

export function markdownToPublishHtml(markdown: string): string {
  const { articleMarkdown } = splitArticleAndPublishPackage(markdown);
  const blocks = parseMarkdownToBlocks(articleMarkdown);

  const htmlParts = blocks.map((block) => {
    switch (block.type) {
      case 'heading': {
        const tag = `h${block.level}`;
        return `<${tag}>${inlineNodesToHtml(block.children)}</${tag}>`;
      }
      case 'paragraph':
        return `<p>${inlineNodesToHtml(block.children)}</p>`;
      case 'blockquote':
        return `<blockquote>${block.children
          .map((line) => `<p>${inlineNodesToHtml(line)}</p>`)
          .join('')}</blockquote>`;
      case 'ul':
        return `<ul>${block.items
          .map((item) => `<li>${inlineNodesToHtml(item)}</li>`)
          .join('')}</ul>`;
      case 'ol':
        return `<ol start="${block.start}">${block.items
          .map((item) => `<li>${inlineNodesToHtml(item)}</li>`)
          .join('')}</ol>`;
      case 'image': {
        const cap = block.caption || block.alt;
        return `<figure><img src="${escapeHtml(block.src)}" alt="${escapeHtml(block.alt || cap)}" />${cap ? `<figcaption>${escapeHtml(cap)}</figcaption>` : ''}</figure>`;
      }
      case 'table': {
        const thead = `<thead><tr>${block.headers
          .map((h) => `<th>${inlineNodesToHtml(h)}</th>`)
          .join('')}</tr></thead>`;
        const tbody = `<tbody>${block.rows
          .map(
            (row) =>
              `<tr>${row.map((c) => `<td>${inlineNodesToHtml(c)}</td>`).join('')}</tr>`,
          )
          .join('')}</tbody>`;
        return `<table>${thead}${tbody}</table>`;
      }
      case 'code':
        return `<pre><code>${escapeHtml(block.code)}</code></pre>`;
      case 'hr':
        return '<hr />';
      default:
        return '';
    }
  });

  return `<article dir="rtl">${htmlParts.filter(Boolean).join('\n')}</article>`;
}

export function extractFirstImageFromMarkdown(
  markdown: string,
): { alt: string; url: string } | null {
  const match = markdown.match(/!\[([^\]]*)\]\((https:\/\/[^)\s]+)\)/i);
  if (!match) return null;
  return {
    alt: match[1]?.trim() || 'صورة تحريرية',
    url: match[2].trim(),
  };
}

export function buildNewsArticleJsonLd(
  articleMarkdown: string,
  publishPackage: PublishPackageData,
  publishedDate = new Date().toISOString().slice(0, 10),
): string {
  const firstImg = extractFirstImageFromMarkdown(articleMarkdown);
  const headline =
    publishPackage.seoTitle ||
    publishPackage.headline ||
    'مقال تحليلي — POST';
  const payload: Record<string, unknown> = {
    '@context': 'https://schema.org',
    '@type': 'NewsArticle',
    inLanguage: 'ar',
    headline,
    description: publishPackage.metaDescription || '',
    datePublished: publishedDate,
    dateModified: publishedDate,
    wordCount: publishPackage.wordCount,
    publisher: {
      '@type': 'Organization',
      name: 'POST',
    },
  };
  if (firstImg) {
    payload.image = [firstImg.url];
  }
  if (publishPackage.tags.length > 0) {
    payload.keywords = publishPackage.tags
      .map((t) => t.replace(/^#/, ''))
      .join(', ');
  }
  return JSON.stringify(payload, null, 2);
}

export function markdownToStandaloneHtmlPage(
  markdown: string,
  publishPackage: PublishPackageData,
): string {
  const articleHtml = markdownToPublishHtml(markdown);
  const title = escapeHtml(
    publishPackage.seoTitle || publishPackage.headline || 'مادة تحريرية — POST',
  );
  const description = escapeHtml(publishPackage.metaDescription || '');
  return [
    '<!doctype html>',
    '<html lang="ar" dir="rtl">',
    '<head>',
    '  <meta charset="UTF-8" />',
    '  <meta name="viewport" content="width=device-width, initial-scale=1.0" />',
    `  <title>${title}</title>`,
    ...(description ? [`  <meta name="description" content="${description}" />`] : []),
    '  <style>',
    '    body { font-family: system-ui, -apple-system, "Cairo", sans-serif; background: #faf9f7; color: #111; margin: 0; padding: 32px 16px; line-height: 1.85; }',
    '    article { max-width: 740px; margin: 0 auto; background: #fff; padding: 36px 40px; border: 1px solid #dcd8cf; }',
    '    h1 { font-size: 1.9rem; line-height: 1.35; margin-top: 0; border-bottom: 2px solid #c0392b; padding-bottom: 12px; }',
    '    h2 { font-size: 1.3rem; margin-top: 2rem; color: #111; }',
    '    blockquote { margin: 1.5rem 0; padding: 12px 18px; border-right: 3px solid #c0392b; background: #f9f8f6; font-weight: 600; }',
    '    figure { margin: 1.5rem 0; }',
    '    img { max-width: 100%; height: auto; display: block; }',
    '    figcaption { font-size: 0.85rem; color: #57534e; margin-top: 6px; }',
    '    table { width: 100%; border-collapse: collapse; margin: 1.5rem 0; font-size: 0.92rem; }',
    '    th, td { border: 1px solid #d4d0c8; padding: 8px 10px; text-align: right; }',
    '    th { background: #f2efea; }',
    '  </style>',
    '</head>',
    '<body>',
    `  ${articleHtml}`,
    '</body>',
    '</html>',
  ].join('\n');
}
