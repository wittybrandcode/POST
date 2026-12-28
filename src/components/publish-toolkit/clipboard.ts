import { markdownToPublishHtml } from '../../utils/publishToolkit';

export async function copyRichArticleToClipboard(
  articleMarkdown: string,
): Promise<boolean> {
  const html = markdownToPublishHtml(articleMarkdown);
  try {
    if (
      typeof ClipboardItem !== 'undefined' &&
      navigator.clipboard &&
      typeof navigator.clipboard.write === 'function'
    ) {
      const item = new ClipboardItem({
        'text/html': new Blob([html], { type: 'text/html' }),
        'text/plain': new Blob([articleMarkdown], { type: 'text/plain' }),
      });
      await navigator.clipboard.write([item]);
      return true;
    }
    await navigator.clipboard.writeText(articleMarkdown);
    return true;
  } catch {
    try {
      await navigator.clipboard.writeText(articleMarkdown);
      return true;
    } catch {
      return false;
    }
  }
}

export function downloadTextBlob(filename: string, content: string, mime: string) {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
