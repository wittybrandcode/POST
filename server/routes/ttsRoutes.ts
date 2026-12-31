import type { Express, Request, Response } from 'express';
import { verifyAccessKeyIfConfigured } from '../security.ts';
import type { RateLimiter } from '../security.ts';
import { BoundedTtlCache } from '../ttlCache.ts';

export type SupportedTtsLang = 'ar' | 'fr' | 'en';

export const MAX_TTS_TEXT_LENGTH = 220;
export const MAX_TTS_AUDIO_BYTES = 1_048_576; // 1 MB per single sentence chunk
const TTS_CACHE_MAX_ENTRIES = 250;
const TTS_CACHE_TTL_MS = 30 * 60 * 1000;
const TTS_UPSTREAM_TIMEOUT_MS = 8_000;

const VALID_TTS_LANGS = new Set<SupportedTtsLang>(['ar', 'fr', 'en']);

export interface ParsedTtsRequest {
  text: string;
  lang: SupportedTtsLang;
}

export function sanitizeTtsText(raw: string): string {
  return raw
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function parseTtsRequestBody(
  body: unknown,
): { ok: true; value: ParsedTtsRequest } | { ok: false; error: string } {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return { ok: false, error: 'بيانات طلب الصوت غير صالحة.' };
  }

  const record = body as Record<string, unknown>;
  if (typeof record.text !== 'string') {
    return { ok: false, error: 'النص المطلوب قراءته مفقود أو غير صالح.' };
  }

  const cleanedText = sanitizeTtsText(record.text);
  if (!cleanedText) {
    return { ok: false, error: 'لا يوجد نص قابل للتحويل إلى صوت.' };
  }
  if (cleanedText.length > MAX_TTS_TEXT_LENGTH) {
    return {
      ok: false,
      error: `يتجاوز المقطع الصوتي الحد الأقصى المسموح (${MAX_TTS_TEXT_LENGTH} حرفاً).`,
    };
  }

  const rawLang =
    typeof record.lang === 'string' ? record.lang.trim().toLowerCase() : 'ar';
  const lang = VALID_TTS_LANGS.has(rawLang as SupportedTtsLang)
    ? (rawLang as SupportedTtsLang)
    : null;

  if (!lang) {
    return { ok: false, error: 'لغة القراءة الصوتية غير مدعومة.' };
  }

  return { ok: true, value: { text: cleanedText, lang } };
}

/**
 * Builds the fixed allowlisted HTTPS TTS endpoint URL with no user-controlled host/path.
 */
export function buildTranslateTtsUrl(
  text: string,
  lang: SupportedTtsLang,
): string {
  const params = new URLSearchParams({
    ie: 'UTF-8',
    tl: lang,
    client: 'tw-ob',
    q: text,
  });
  return `https://translate.google.com/translate_tts?${params.toString()}`;
}

export function isValidMpegAudioBuffer(
  contentType: string | null,
  buffer: Uint8Array,
): boolean {
  if (buffer.byteLength < 128 || buffer.byteLength > MAX_TTS_AUDIO_BYTES) {
    return false;
  }
  const normalizedType = (contentType ?? '').toLowerCase();
  if (normalizedType.includes('audio/')) {
    return true;
  }
  // Check MP3 frame sync (0xFF 0xE0..0xFF) or ID3 tag header
  if (buffer[0] === 0x49 && buffer[1] === 0x44 && buffer[2] === 0x33) {
    return true;
  }
  return buffer[0] === 0xff && (buffer[1] & 0xe0) === 0xe0;
}

const ttsAudioCache = new BoundedTtlCache<Buffer>(
  TTS_CACHE_MAX_ENTRIES,
  TTS_CACHE_TTL_MS,
);

export function getTtsCacheSize(): number {
  return ttsAudioCache.size();
}

export interface RegisterTtsRoutesDeps {
  rateLimiter: RateLimiter;
  fetchImpl?: typeof fetch;
}

export function registerTtsRoutes(
  app: Express,
  deps: RegisterTtsRoutesDeps,
): void {
  const fetchFn = deps.fetchImpl ?? fetch;

  app.post(
    '/api/editorial/tts',
    verifyAccessKeyIfConfigured,
    deps.rateLimiter.middleware,
    async (req: Request, res: Response) => {
      const parsed = parseTtsRequestBody(req.body);
      if (!parsed.ok) {
        res.status(400).json({ error: parsed.error, code: 'TTS_INVALID_INPUT' });
        return;
      }

      const { text, lang } = parsed.value;
      const cacheKey = `${lang}:${text}`;
      const cached = ttsAudioCache.get(cacheKey);
      if (cached) {
        res.setHeader('Content-Type', 'audio/mpeg');
        res.setHeader('Cache-Control', 'private, max-age=1800');
        res.setHeader('X-TTS-Cache', 'HIT');
        res.status(200).send(cached);
        return;
      }

      const upstreamUrl = buildTranslateTtsUrl(text, lang);
      try {
        const upstream = await fetchFn(upstreamUrl, {
          method: 'GET',
          headers: {
            'User-Agent': 'Mozilla/5.0',
            Accept: 'audio/mpeg,audio/*;q=0.9,*/*;q=0.1',
          },
          redirect: 'manual',
          signal: AbortSignal.timeout(TTS_UPSTREAM_TIMEOUT_MS),
        });

        if (!upstream.ok) {
          res.status(502).json({
            error: 'تعذر جلب الصوت المدمج من الخدمة الخارجية حالياً.',
            code: 'TTS_UPSTREAM_ERROR',
          });
          return;
        }

        const contentLengthHeader = upstream.headers.get('content-length');
        if (contentLengthHeader) {
          const declaredLen = Number.parseInt(contentLengthHeader, 10);
          if (Number.isFinite(declaredLen) && declaredLen > MAX_TTS_AUDIO_BYTES) {
            res.status(502).json({
              error: 'حجم المقطع الصوتي يتجاوز الحد المسموح.',
              code: 'TTS_UPSTREAM_TOO_LARGE',
            });
            return;
          }
        }

        const rawBuffer = Buffer.from(await upstream.arrayBuffer());
        if (!isValidMpegAudioBuffer(upstream.headers.get('content-type'), rawBuffer)) {
          res.status(502).json({
            error: 'الاستجابة المستلمة ليست ملفاً صوتياً صالحاً.',
            code: 'TTS_INVALID_AUDIO',
          });
          return;
        }

        ttsAudioCache.set(cacheKey, rawBuffer);
        res.setHeader('Content-Type', 'audio/mpeg');
        res.setHeader('Cache-Control', 'private, max-age=1800');
        res.setHeader('X-TTS-Cache', 'MISS');
        res.status(200).send(rawBuffer);
      } catch {
        res.status(502).json({
          error: 'تعذر الاتصال بخدمة الصوت العربي المدمج حالياً.',
          code: 'TTS_UNAVAILABLE',
        });
      }
    },
  );
}
