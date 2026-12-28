import type { WordExportMetadata } from './constants';

/**
 * Lazily loads the heavy `docx` generator only when the user exports a .docx file,
 * keeping it completely out of the initial application bundle.
 */
export async function downloadArticleAsDocx(
  markdown: string,
  meta?: WordExportMetadata,
): Promise<string> {
  const { downloadArticleAsDocx: runDownload } = await import('./docxBuilder');
  return runDownload(markdown, meta);
}
