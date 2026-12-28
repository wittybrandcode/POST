import { parseMarkdownToBlocks, type InlineNode } from '../markdownParser';
import { splitArticleAndPublishPackage } from '../publishToolkit';
import {
  escapeHtml,
  formatArabicDate,
  type WordExportMetadata,
} from './constants';
import { buildWordPlainText } from './plainText';

export function inlineNodesToWordHtml(nodes: InlineNode[]): string {
  return nodes
    .map((node) => {
      switch (node.type) {
        case 'text':
          return escapeHtml(node.text);
        case 'bold':
          return `<strong style="font-weight:700;color:#18181B;">${inlineNodesToWordHtml(node.children)}</strong>`;
        case 'italic':
          return `<em>${inlineNodesToWordHtml(node.children)}</em>`;
        case 'code':
          return `<code style="font-family:Consolas,monospace;background:#F6F6F5;padding:1px 4px;font-size:0.9em;">${escapeHtml(node.text)}</code>`;
        case 'link':
          if (node.href.startsWith('editorial-doc://')) {
            return escapeHtml(node.text);
          }
          return `<a href="${escapeHtml(node.href)}" style="color:#F40009;text-decoration:underline;">${escapeHtml(node.text)}</a>`;
        default:
          return '';
      }
    })
    .join('');
}

export function buildWordClipboardHtml(
  markdown: string,
  meta?: WordExportMetadata,
): string {
  const { articleMarkdown, publishPackage } =
    splitArticleAndPublishPackage(markdown);
  const blocks = parseMarkdownToBlocks(articleMarkdown);
  const metaChips = [
    'POST — غرفة التحرير',
    meta?.modeLabel,
    meta?.angleLabel,
    meta?.viewLabel,
    formatArabicDate(meta?.exportedAt ?? new Date()),
  ].filter(Boolean);

  const htmlBlocks: string[] = [
    `<p style="font-family:'Cairo','Segoe UI',Arial,sans-serif;font-size:9.5pt;color:#52525B;margin:0 0 10pt 0;padding-bottom:6pt;border-bottom:1px solid #D4D4D8;text-align:right;direction:rtl;">${escapeHtml(metaChips.join('  ·  '))}</p>`,
  ];

  for (const block of blocks) {
    switch (block.type) {
      case 'heading': {
        if (block.level === 1) {
          htmlBlocks.push(
            `<h1 style="font-family:'Cairo','Segoe UI',Arial,sans-serif;font-size:20pt;font-weight:800;line-height:1.35;color:#18181B;margin:4pt 0 12pt 0;padding-bottom:8pt;border-bottom:2pt solid #F40009;text-align:right;direction:rtl;">${inlineNodesToWordHtml(block.children)}</h1>`,
          );
        } else if (block.level === 2) {
          htmlBlocks.push(
            `<h2 style="font-family:'Cairo','Segoe UI',Arial,sans-serif;font-size:14.5pt;font-weight:700;line-height:1.4;color:#18181B;margin:16pt 0 6pt 0;text-align:right;direction:rtl;">${inlineNodesToWordHtml(block.children)}</h2>`,
          );
        } else {
          const tag = `h${block.level}`;
          htmlBlocks.push(
            `<${tag} style="font-family:'Cairo','Segoe UI',Arial,sans-serif;font-size:12.5pt;font-weight:700;line-height:1.4;color:#27272A;margin:12pt 0 4pt 0;text-align:right;direction:rtl;">${inlineNodesToWordHtml(block.children)}</${tag}>`,
          );
        }
        break;
      }
      case 'paragraph':
        htmlBlocks.push(
          `<p style="font-family:'Cairo','Segoe UI',Arial,sans-serif;font-size:11.5pt;line-height:1.75;color:#18181B;margin:0 0 9pt 0;text-align:right;direction:rtl;">${inlineNodesToWordHtml(block.children)}</p>`,
        );
        break;
      case 'blockquote':
        htmlBlocks.push(
          `<blockquote style="font-family:'Cairo','Segoe UI',Arial,sans-serif;font-size:11pt;line-height:1.7;color:#18181B;background:#F6F6F5;border-right:3pt solid #F40009;margin:10pt 0;padding:8pt 12pt;text-align:right;direction:rtl;">${block.children
            .map(
              (line) =>
                `<p style="margin:0 0 4pt 0;">${inlineNodesToWordHtml(line)}</p>`,
            )
            .join('')}</blockquote>`,
        );
        break;
      case 'ul':
        htmlBlocks.push(
          `<ul style="font-family:'Cairo','Segoe UI',Arial,sans-serif;font-size:11.5pt;line-height:1.7;color:#18181B;margin:4pt 0 10pt 0;padding-right:18pt;text-align:right;direction:rtl;">${block.items
            .map(
              (item) =>
                `<li style="margin:0 0 4pt 0;">${inlineNodesToWordHtml(item)}</li>`,
            )
            .join('')}</ul>`,
        );
        break;
      case 'ol':
        htmlBlocks.push(
          `<ol start="${block.start}" style="font-family:'Cairo','Segoe UI',Arial,sans-serif;font-size:11.5pt;line-height:1.7;color:#18181B;margin:4pt 0 10pt 0;padding-right:18pt;text-align:right;direction:rtl;">${block.items
            .map(
              (item) =>
                `<li style="margin:0 0 4pt 0;">${inlineNodesToWordHtml(item)}</li>`,
            )
            .join('')}</ol>`,
        );
        break;
      case 'table': {
        const thead = `<thead><tr>${block.headers
          .map(
            (h) =>
              `<th style="background:#EBEBEA;color:#18181B;font-weight:700;border:1px solid #D4D4D8;padding:6pt 8pt;text-align:right;">${inlineNodesToWordHtml(h)}</th>`,
          )
          .join('')}</tr></thead>`;
        const tbody = `<tbody>${block.rows
          .map(
            (row) =>
              `<tr>${row
                .map(
                  (c) =>
                    `<td style="border:1px solid #D4D4D8;padding:6pt 8pt;text-align:right;color:#18181B;">${inlineNodesToWordHtml(c)}</td>`,
                )
                .join('')}</tr>`,
          )
          .join('')}</tbody>`;
        htmlBlocks.push(
          `<table dir="rtl" style="width:100%;border-collapse:collapse;margin:10pt 0;font-family:'Cairo','Segoe UI',Arial,sans-serif;font-size:10.5pt;direction:rtl;">${thead}${tbody}</table>`,
        );
        break;
      }
      case 'code':
        htmlBlocks.push(
          `<pre dir="ltr" style="font-family:Consolas,monospace;font-size:9.5pt;background:#F6F6F5;border:1px solid #D4D4D8;padding:8pt;margin:8pt 0;white-space:pre-wrap;text-align:left;">${escapeHtml(block.code)}</pre>`,
        );
        break;
      case 'image':
        if (block.caption || block.alt) {
          htmlBlocks.push(
            `<p style="font-family:'Cairo','Segoe UI',Arial,sans-serif;font-size:9.5pt;color:#52525B;background:#F6F6F5;padding:6pt 10pt;margin:8pt 0;text-align:right;direction:rtl;">[صورة تحريرية: ${escapeHtml(block.caption || block.alt)}]</p>`,
          );
        }
        break;
      case 'hr':
        htmlBlocks.push(
          `<hr style="border:none;border-top:1px solid #D4D4D8;margin:12pt 0;" />`,
        );
        break;
    }
  }

  if (
    meta?.includePublishPackage !== false &&
    publishPackage.hasPackageBlock &&
    (publishPackage.seoTitle ||
      publishPackage.metaDescription ||
      publishPackage.alternativeHeadlines.length > 0 ||
      publishPackage.tags.length > 0)
  ) {
    const pkgRows: string[] = [];
    if (publishPackage.seoTitle) {
      pkgRows.push(
        `<tr><th style="background:#EBEBEA;border:1px solid #D4D4D8;padding:5pt 8pt;text-align:right;width:28%;">عنوان SEO</th><td style="border:1px solid #D4D4D8;padding:5pt 8pt;text-align:right;">${escapeHtml(publishPackage.seoTitle)}</td></tr>`,
      );
    }
    if (publishPackage.metaDescription) {
      pkgRows.push(
        `<tr><th style="background:#EBEBEA;border:1px solid #D4D4D8;padding:5pt 8pt;text-align:right;">وصف الميتا</th><td style="border:1px solid #D4D4D8;padding:5pt 8pt;text-align:right;">${escapeHtml(publishPackage.metaDescription)}</td></tr>`,
      );
    }
    if (publishPackage.alternativeHeadlines.length > 0) {
      pkgRows.push(
        `<tr><th style="background:#EBEBEA;border:1px solid #D4D4D8;padding:5pt 8pt;text-align:right;">عناوين بديلة</th><td style="border:1px solid #D4D4D8;padding:5pt 8pt;text-align:right;">${publishPackage.alternativeHeadlines
          .map(
            (h, i) =>
              `${i + 1}. ${h.styleLabel ? `[${escapeHtml(h.styleLabel)}] ` : ''}${escapeHtml(h.text)}`,
          )
          .join('<br/>')}</td></tr>`,
      );
    }
    if (publishPackage.tags.length > 0) {
      pkgRows.push(
        `<tr><th style="background:#EBEBEA;border:1px solid #D4D4D8;padding:5pt 8pt;text-align:right;">الوسوم</th><td style="border:1px solid #D4D4D8;padding:5pt 8pt;text-align:right;">${escapeHtml(publishPackage.tags.join(' '))}</td></tr>`,
      );
    }
    htmlBlocks.push(
      `<h3 style="font-family:'Cairo','Segoe UI',Arial,sans-serif;font-size:12pt;font-weight:700;color:#18181B;margin:16pt 0 6pt 0;padding-top:8pt;border-top:1px solid #D4D4D8;text-align:right;direction:rtl;">حزمة النشر الجاهزة</h3><table dir="rtl" style="width:100%;border-collapse:collapse;font-family:'Cairo','Segoe UI',Arial,sans-serif;font-size:10pt;direction:rtl;"><tbody>${pkgRows.join('')}</tbody></table>`,
    );
  }

  return `<!DOCTYPE html><html lang="ar" dir="rtl"><head><meta charset="utf-8" /></head><body dir="rtl" style="font-family:'Cairo','Segoe UI',Arial,sans-serif;color:#18181B;direction:rtl;text-align:right;">${htmlBlocks.join('\n')}</body></html>`;
}

export async function copyArticleAsWordRichFormat(
  markdown: string,
  meta?: WordExportMetadata,
): Promise<boolean> {
  const html = buildWordClipboardHtml(markdown, meta);
  const plain = buildWordPlainText(markdown, meta);
  try {
    if (
      typeof ClipboardItem !== 'undefined' &&
      navigator.clipboard &&
      typeof navigator.clipboard.write === 'function'
    ) {
      const item = new ClipboardItem({
        'text/html': new Blob([html], { type: 'text/html' }),
        'text/plain': new Blob([plain], { type: 'text/plain' }),
      });
      await navigator.clipboard.write([item]);
      return true;
    }
    await navigator.clipboard.writeText(plain);
    return true;
  } catch {
    try {
      await navigator.clipboard.writeText(plain);
      return true;
    } catch {
      return false;
    }
  }
}
