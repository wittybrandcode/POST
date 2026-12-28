import crypto from 'node:crypto';
import mammoth from 'mammoth';
import { extractText as extractPdfText } from 'unpdf';
import type {
  AttachedDocumentKind,
  AttachedEditorialDocument,
} from '../src/types/editorial.ts';
import { sanitizeDocumentWithSourceShield } from '../src/utils/sourceShield.ts';

export const MAX_UPLOAD_BYTES = 6 * 1024 * 1024;
export const MAX_EXTRACTED_CHARS = 30_000;
export const MAX_ATTACHMENTS_PER_MESSAGE = 4;
export const MAX_TOTAL_ATTACHMENT_CHARS = 55_000;

const TEXT_EXTENSIONS = new Set(['.txt', '.md', '.markdown', '.csv', '.json']);
const EXTRACT_TIMEOUT_MS = 8_000;

export function sanitizeDocumentFilename(rawName: unknown): string {
  if (typeof rawName !== 'string') return 'document.txt';
  const base = rawName
    .split(/[\\/]+/)
    .pop()
    ?.replace(/[\x00-\x1f\x7f<>:"|?*]+/g, '_')
    .trim();
  if (!base || base === '.' || base === '..') {
    return 'document.txt';
  }
  return base.slice(0, 120);
}

function getLowerExtension(filename: string): string {
  const dot = filename.lastIndexOf('.');
  return dot >= 0 ? filename.slice(dot).toLowerCase() : '';
}

function hasPdfMagicHeader(buf: Buffer): boolean {
  const head = buf.subarray(0, Math.min(buf.length, 32)).toString('latin1');
  return head.includes('%PDF-');
}

function hasZipMagicHeader(buf: Buffer): boolean {
  return (
    buf.length >= 4 &&
    buf[0] === 0x50 &&
    buf[1] === 0x4b &&
    (buf[2] === 0x03 || buf[2] === 0x05 || buf[2] === 0x07)
  );
}

function hasLegacyOleMagicHeader(buf: Buffer): boolean {
  return (
    buf.length >= 8 &&
    buf[0] === 0xd0 &&
    buf[1] === 0xcf &&
    buf[2] === 0x11 &&
    buf[3] === 0xe0
  );
}

function looksBinaryBuffer(buf: Buffer): boolean {
  const sample = buf.subarray(0, Math.min(buf.length, 4096));
  for (let i = 0; i < sample.length; i += 1) {
    if (sample[i] === 0x00) return true;
  }
  return false;
}

export function detectDocumentKind(
  filename: string,
  mimeType: string,
  buffer: Buffer,
): AttachedDocumentKind | 'legacy_doc' | null {
  const ext = getLowerExtension(filename);
  const mime = mimeType.toLowerCase();

  if (ext === '.doc' || mime === 'application/msword' || hasLegacyOleMagicHeader(buffer)) {
    return 'legacy_doc';
  }

  if (ext === '.pdf' || mime === 'application/pdf') {
    return hasPdfMagicHeader(buffer) ? 'pdf' : null;
  }

  if (
    ext === '.docx' ||
    mime === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
  ) {
    return hasZipMagicHeader(buffer) ? 'docx' : null;
  }

  if (
    TEXT_EXTENSIONS.has(ext) ||
    mime.startsWith('text/') ||
    mime === 'application/json'
  ) {
    return looksBinaryBuffer(buffer) ? null : 'text';
  }

  if (hasPdfMagicHeader(buffer)) {
    return 'pdf';
  }

  return null;
}

function normalizeExtractedText(raw: string): {
  text: string;
  truncated: boolean;
} {
  const normalized = raw
    .replace(/\u0000/g, '')
    .replace(/\r\n/g, '\n')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

  if (normalized.length <= MAX_EXTRACTED_CHARS) {
    return { text: normalized, truncated: false };
  }

  return {
    text: normalized.slice(0, MAX_EXTRACTED_CHARS).trimEnd(),
    truncated: true,
  };
}

async function withTimeout<T>(promise: Promise<T>, timeoutMs: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | null = null;
  try {
    return await Promise.race([
      promise,
      new Promise<T>((_resolve, reject) => {
        timer = setTimeout(() => {
          reject(new Error('DOCUMENT_EXTRACT_TIMEOUT'));
        }, timeoutMs);
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

export async function extractTextFromUploadedDocument(params: {
  buffer: Buffer;
  filename: string;
  mimeType?: string;
}): Promise<AttachedEditorialDocument> {
  const cleanName = sanitizeDocumentFilename(params.filename);
  const buffer = params.buffer;

  if (!Buffer.isBuffer(buffer) || buffer.length === 0) {
    throw new Error('الملف المرفق فارغ.');
  }
  if (buffer.length > MAX_UPLOAD_BYTES) {
    throw new Error('حجم الملف يتجاوز الحد المسموح (6 ميجابايت).');
  }

  const kind = detectDocumentKind(cleanName, params.mimeType ?? '', buffer);
  if (kind === 'legacy_doc') {
    throw new Error(
      'ملفات Word القديمة (.doc) غير مدعومة مباشرة؛ يرجى حفظ الملف بصيغة .docx أو .pdf وإعادة رفعه.',
    );
  }
  if (!kind) {
    throw new Error(
      'صيغة الملف غير مدعومة أو تالفة. الصيغ المدعومة: PDF و Word (.docx) و TXT / MD / CSV / JSON.',
    );
  }

  let rawText = '';
  let pageCount: number | undefined;

  if (kind === 'text') {
    rawText = buffer.toString('utf8');
  } else if (kind === 'docx') {
    const result = await withTimeout(
      mammoth.extractRawText({ buffer }),
      EXTRACT_TIMEOUT_MS,
    );
    rawText = result.value ?? '';
  } else if (kind === 'pdf') {
    const result = await withTimeout(
      extractPdfText(new Uint8Array(buffer), { mergePages: true }),
      EXTRACT_TIMEOUT_MS,
    );
    rawText = typeof result.text === 'string' ? result.text : '';
    pageCount =
      typeof result.totalPages === 'number' && result.totalPages > 0
        ? result.totalPages
        : undefined;
  }

  const { text: rawNormalized, truncated } = normalizeExtractedText(rawText);
  if (!rawNormalized) {
    throw new Error(
      kind === 'pdf'
        ? 'تعذر استخراج نص قابل للقراءة من ملف PDF (قد يكون ممسوحاً ضوئياً كصور فقط).'
        : 'لم يُعثر على نص مقروء داخل الوثيقة المرفقة.',
    );
  }

  const { sanitizedText, summary } = sanitizeDocumentWithSourceShield(rawNormalized, {
    redactSensitiveIds: false,
  });

  return {
    id: `doc-${crypto.randomUUID().slice(0, 12)}`,
    name: cleanName,
    kind,
    text: sanitizedText,
    charCount: sanitizedText.length,
    pageCount,
    truncated,
    shieldSummary: summary,
  };
}

const VALID_KINDS = new Set<AttachedDocumentKind>(['pdf', 'docx', 'text']);

export function sanitizeIncomingAttachments(
  raw: unknown,
): AttachedEditorialDocument[] {
  if (!Array.isArray(raw) || raw.length === 0) return [];

  const result: AttachedEditorialDocument[] = [];
  let remainingBudget = MAX_TOTAL_ATTACHMENT_CHARS;

  for (const item of raw.slice(0, MAX_ATTACHMENTS_PER_MESSAGE)) {
    if (typeof item !== 'object' || item === null) continue;
    const obj = item as Partial<AttachedEditorialDocument>;
    if (typeof obj.text !== 'string' || !obj.text.trim()) continue;
    if (remainingBudget <= 0) break;

    const kind: AttachedDocumentKind =
      obj.kind && VALID_KINDS.has(obj.kind) ? obj.kind : 'text';
    const name = sanitizeDocumentFilename(obj.name);
    const cleanedText = obj.text
      .replace(/\u0000/g, '')
      .replace(/\r\n/g, '\n')
      .trim()
      .slice(0, Math.min(MAX_EXTRACTED_CHARS, remainingBudget));

    const { sanitizedText } = sanitizeDocumentWithSourceShield(cleanedText, {
      redactSensitiveIds: Boolean(obj.shieldSummary?.redacted),
    });
    if (!sanitizedText) continue;
    remainingBudget -= sanitizedText.length;

    result.push({
      id:
        typeof obj.id === 'string' && obj.id.trim()
          ? obj.id.trim().slice(0, 48)
          : `doc-${result.length + 1}`,
      name,
      kind,
      text: sanitizedText,
      charCount: sanitizedText.length,
      pageCount:
        typeof obj.pageCount === 'number' && obj.pageCount > 0
          ? Math.min(2000, Math.floor(obj.pageCount))
          : undefined,
      truncated: Boolean(obj.truncated) || cleanedText.length < obj.text.trim().length,
      shieldSummary: obj.shieldSummary,
    });
  }

  return result;
}
