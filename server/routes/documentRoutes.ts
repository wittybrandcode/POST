import express from 'express';
import type { Express, NextFunction, Request, Response } from 'express';
import {
  extractTextFromUploadedDocument,
  MAX_UPLOAD_BYTES,
} from '../documentExtractor.ts';
import { decodeUploadFilename } from '../requestValidation.ts';
import { verifyAccessKeyIfConfigured } from '../security.ts';
import type { RateLimiter } from '../security.ts';

export function registerDocumentRoutes(
  app: Express,
  uploadRateLimiter: RateLimiter,
): void {
  app.post(
    '/api/editorial/extract-document',
    verifyAccessKeyIfConfigured,
    uploadRateLimiter.middleware,
    express.raw({
      type: [
        'application/octet-stream',
        'application/pdf',
        'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        'text/*',
        'application/json',
      ],
      limit: MAX_UPLOAD_BYTES,
    }),
    async (req: Request, res: Response) => {
      try {
        const buffer = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0);
        const filename = decodeUploadFilename(req.header('x-file-name'));
        const mimeType = req.header('x-file-mime') ?? '';
        const document = await extractTextFromUploadedDocument({
          buffer,
          filename,
          mimeType,
        });
        res.json({ document });
      } catch (err) {
        const message =
          err instanceof Error && err.message === 'DOCUMENT_EXTRACT_TIMEOUT'
            ? 'استغرق استخراج النص من الملف وقتاً أطول من المسموح.'
            : err instanceof Error && err.message
              ? err.message
              : 'تعذر قراءة الملف المرفق.';
        res.status(400).json({ error: message });
      }
    },
  );

  app.use((err: unknown, req: Request, res: Response, next: NextFunction) => {
    if (
      typeof err === 'object' &&
      err !== null &&
      'type' in err &&
      (err as { type?: string }).type === 'entity.too.large' &&
      req.path === '/api/editorial/extract-document'
    ) {
      res
        .status(413)
        .json({ error: 'حجم الملف يتجاوز الحد المسموح (6 ميجابايت).' });
      return;
    }
    next(err);
  });
}
