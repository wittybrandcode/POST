import { parseMarkdownToBlocks, type InlineNode } from '../markdownParser';
import { splitArticleAndPublishPackage } from '../publishToolkit';
import type { WordExportMetadata } from './constants';

export function inlineNodesToPlainText(nodes: InlineNode[]): string {
  return nodes
    .map((node) => {
      switch (node.type) {
        case 'text':
        case 'code':
          return node.text;
        case 'bold':
        case 'italic':
          return inlineNodesToPlainText(node.children);
        case 'link':
          return node.text;
        default:
          return '';
      }
    })
    .join('');
}

export function buildWordPlainText(
  markdown: string,
  meta?: WordExportMetadata,
): string {
  const { articleMarkdown, publishPackage } =
    splitArticleAndPublishPackage(markdown);
  const blocks = parseMarkdownToBlocks(articleMarkdown);
  const lines: string[] = [];

  for (const block of blocks) {
    switch (block.type) {
      case 'heading':
        lines.push(inlineNodesToPlainText(block.children));
        lines.push('');
        break;
      case 'paragraph':
        lines.push(inlineNodesToPlainText(block.children));
        lines.push('');
        break;
      case 'blockquote':
        for (const qLine of block.children) {
          lines.push(`«${inlineNodesToPlainText(qLine)}»`);
        }
        lines.push('');
        break;
      case 'ul':
        for (const item of block.items) {
          lines.push(`• ${inlineNodesToPlainText(item)}`);
        }
        lines.push('');
        break;
      case 'ol':
        block.items.forEach((item, idx) => {
          lines.push(`${block.start + idx}. ${inlineNodesToPlainText(item)}`);
        });
        lines.push('');
        break;
      case 'table':
        lines.push(
          block.headers.map((h) => inlineNodesToPlainText(h)).join(' | '),
        );
        for (const row of block.rows) {
          lines.push(row.map((c) => inlineNodesToPlainText(c)).join(' | '));
        }
        lines.push('');
        break;
      case 'code':
        lines.push(block.code);
        lines.push('');
        break;
      case 'image':
        if (block.caption || block.alt) {
          lines.push(`[صورة: ${block.caption || block.alt}]`);
          lines.push('');
        }
        break;
      case 'hr':
        lines.push('---');
        lines.push('');
        break;
    }
  }

  if (
    meta?.includePublishPackage !== false &&
    publishPackage.hasPackageBlock &&
    (publishPackage.seoTitle ||
      publishPackage.metaDescription ||
      publishPackage.alternativeHeadlines.length > 0)
  ) {
    lines.push('— حزمة النشر الجاهزة —');
    if (publishPackage.seoTitle) {
      lines.push(`عنوان SEO: ${publishPackage.seoTitle}`);
    }
    if (publishPackage.metaDescription) {
      lines.push(`وصف الميتا: ${publishPackage.metaDescription}`);
    }
    if (publishPackage.alternativeHeadlines.length > 0) {
      publishPackage.alternativeHeadlines.forEach((alt, idx) => {
        lines.push(
          `${idx + 1}. ${alt.styleLabel ? `[${alt.styleLabel}] ` : ''}${alt.text}`,
        );
      });
    }
  }

  return lines.join('\n').replace(/\n{3,}/g, '\n\n').trim();
}
