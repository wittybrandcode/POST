import type { Express, Request, Response } from 'express';
import type {
  EditorialImageCandidate,
  EditorialRuleFile,
  PartialRewriteAction,
  WebGroundingSource,
} from '../../src/types/editorial.ts';
import {
  buildEditorialSystemInstructionParts,
  buildSegmentRuleDirectives,
  getEditorialModeOption,
} from '../../src/utils/editorialRules.ts';
import { normalizeRewrittenSegment } from '../../src/utils/partialEdit.ts';
import {
  formatProviderErrorMessage,
  generateWithConfiguredProvider,
  getPublicProvidersInfo,
} from '../aiProvider.ts';
import { inspectByokHeaders } from '../byok.ts';
import { sanitizeIncomingAttachments } from '../documentExtractor.ts';
import { searchInternetEditorialImages } from '../imageSearch.ts';
import {
  parseEditorialSelection,
  parseMessages,
  parseRewriteRequestBody,
  resolveEffectiveRules,
} from '../requestValidation.ts';
import type {
  ChatRequestBody,
  RewriteRequestBody,
} from '../requestValidation.ts';
import {
  sanitizeTextForLog,
  verifyAccessKeyIfConfigured,
} from '../security.ts';
import type { RateLimiter } from '../security.ts';
import { researchWebForPrompt } from '../webResearch.ts';

export interface EditorialRoutesDeps {
  editorialRules: EditorialRuleFile[];
  chatRateLimiter: RateLimiter;
  /** Optional overrides used for deterministic integration testing. */
  getProvidersInfoFn?: typeof getPublicProvidersInfo;
  generateFn?: typeof generateWithConfiguredProvider;
  researchWebFn?: typeof researchWebForPrompt;
  searchImagesFn?: typeof searchInternetEditorialImages;
  researchTimeoutMs?: number;
}

const ACTION_DIRECTIVE_MAP: Record<PartialRewriteAction, string> = {
  deepen_numbers:
    'عمّق هذه الفقرة وحدها بإضافة أرقام وتواريخ ومؤشرات وجهات رسمية موثقة (Tier-A عند توفرها) دون تطويل مخل ودون تكرار العناوين.',
  simplify:
    'بسّط وكثّف صياغة هذه الفقرة وحدها لتصبح أوضح وأكثر سلاسة ومباشرة للقارئ، مع الحفاظ الكامل على الوقائع والأرقام الدقيقة.',
  diplomatic:
    'أعد صياغة هذه الفقرة وحدها وفق المعجم الدبلوماسي الرصين (2.3 و2.3A) وبأسلوب تحليلي متوازن يزيل أي عبارات انفعالية أو مطلقة أو غير منسوبة.',
  apply_guidance:
    'أعد صياغة هذه الفقرة وحدها لتطبيق جميع التوجيهات التحريرية والسياقية المرفقة بدقة تامة؛ فإذا تضمنت التوجيهات مطلباً بتوثيق الأرقام وتأريخها (5.2) أضف سنة ومرجعية مصدرية موثقة (Tier-A عند توفرها) دون اختراع أرقام، وإذا تضمنت بديلاً دبلوماسياً أو تمييزاً مصطلحياً التزم به، مع الحفاظ على التماسك السردي وبقية الأرقام الصحيحة.',
  humanize_newsroom:
    'نفّذ تلميعاً صحفياً بشرياً رفيعاً لهذا النص وحده بأسلوب غرفة أخبار محترفة: احذف الكليشيهات الآلية والتمهيدات الفارغة (مثل: يُعدّ، في ظل، مما لا شك فيه، تجدر الإشارة، تُشكّل خطوة هامة، بشكل كبير)، نوّع إيقاع الجمل بين القصيرة الحادة والتحليلية، حوّل المبني للمجهول إلى فاعل صريح حيثما أمكن، واقفل جميع الأرقام والتواريخ والأسماء الموثّقة وشارات المصادر حرفياً دون أي تغيير أو إضافة رقم من عندك.',
  silent_chief_editor:
    'أنت رئيس تحرير تدقيق صامت: أعد صياغة هذه الفقرة المعلّمة وحدها لإزالة أي مبالغة إنشائية أو ادعاء غير مسنود أو مخالفة دستورية واردة في التوجيهات المرفقة، مع تثبيت جميع الأرقام المؤكدة المذكورة حرفياً كما هي وبنبرة صحفية هادئة وموضوعية دون المساس بالحقائق الصحيحة.',
};

function appendAttachmentsToLatestUserMessage(
  messages: Array<{ role: 'user' | 'model'; text: string }>,
  attachments: ReturnType<typeof sanitizeIncomingAttachments>,
): Array<{ role: 'user' | 'model'; text: string }> {
  if (attachments.length === 0) return messages;
  const copy = messages.map((m) => ({ ...m }));
  for (let idx = copy.length - 1; idx >= 0; idx -= 1) {
    if (copy[idx].role === 'user') {
      const docsSection = attachments
        .map((doc, docIdx) => {
          const metaParts = [
            doc.kind.toUpperCase(),
            ...(doc.pageCount ? [`${doc.pageCount} صفحات`] : []),
            `${doc.charCount} حرف`,
            ...(doc.truncated ? ['مقتطع للحد الأقصى'] : []),
          ];
          return `#### وثيقة مرفقة ${docIdx + 1}: ${doc.name} (${metaParts.join(' · ')})\n"""\n${doc.text}\n"""`;
        })
        .join('\n\n');
      copy[idx] = {
        ...copy[idx],
        text: `${copy[idx].text}\n\n---\n### [الوثائق والمستندات المرفقة لهذا الطلب]\n${docsSection}`,
      };
      break;
    }
  }
  return copy;
}

export function registerEditorialRoutes(
  app: Express,
  deps: EditorialRoutesDeps,
): void {
  app.post(
    '/api/editorial/chat',
    verifyAccessKeyIfConfigured,
    deps.chatRateLimiter.middleware,
    async (req: Request, res: Response) => {
      const requestStartedAt = Date.now();
      const body = (req.body ?? {}) as ChatRequestBody;
      const messages = parseMessages(body.messages);

      if (!messages) {
        res.status(400).json({ error: 'بيانات المحادثة غير صالحة أو فارغة.' });
        return;
      }

      const byokCheck = inspectByokHeaders(req.headers);
      if (byokCheck.error) {
        res.status(byokCheck.error.status).json({
          errorCode: byokCheck.error.code,
          error: byokCheck.error.message,
        });
        return;
      }

      const providerInfo = (deps.getProvidersInfoFn ?? getPublicProvidersInfo)();
      if (!byokCheck.byok && !providerInfo.providers.some((p) => p.configured)) {
        const formatted = formatProviderErrorMessage(
          new Error('NO_PROVIDER_CONFIGURED'),
        );
        res.status(formatted.status).json({ error: formatted.message });
        return;
      }

      const selection = parseEditorialSelection(body, 'auto');
      const shouldFetchImages =
        body.includeImages === true ||
        (body.includeImages !== false &&
          getEditorialModeOption(selection.mode).autoFetchImages);
      const shouldSearchWeb = body.enableWebSearch !== false;
      const hasUrlsInMessages = messages.some((m) =>
        /https?:\/\/[^\s]+/i.test(m.text),
      );
      const currentDate = new Date().toISOString().slice(0, 10);

      const abortController = new AbortController();
      const requestTimeout = setTimeout(() => {
        if (!abortController.signal.aborted) {
          abortController.abort();
        }
      }, 150_000);

      res.on('close', () => {
        if (!res.writableFinished) {
          abortController.abort();
        }
      });

      res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
      res.setHeader('Cache-Control', 'no-cache, no-transform');
      res.setHeader('Connection', 'keep-alive');
      res.flushHeaders?.();

      const keepalive = setInterval(() => {
        if (!res.writableEnded) {
          res.write(': keepalive\n\n');
        }
      }, 4000);

      const sendEvent = (payload: Record<string, unknown>) => {
        if (!res.writableEnded) {
          res.write(`data: ${JSON.stringify(payload)}\n\n`);
        }
      };

      try {
        const lastUserMsg = [...messages].reverse().find((m) => m.role === 'user');
        const collectedSources = new Map<string, WebGroundingSource>();

        const researchFn = deps.researchWebFn ?? researchWebForPrompt;
        const searchImagesFn = deps.searchImagesFn ?? searchInternetEditorialImages;
        const researchTimeoutMs = deps.researchTimeoutMs ?? 6500;
        let researchTimer: ReturnType<typeof setTimeout> | null = null;
        let imageTimer: ReturnType<typeof setTimeout> | null = null;
        let researchTimedOut = false;

        const [imagesRes, researchRes] = await Promise.all([
          shouldFetchImages && lastUserMsg
            ? Promise.race([
                searchImagesFn(lastUserMsg.text, 4).finally(() => {
                  if (imageTimer) clearTimeout(imageTimer);
                }),
                new Promise<EditorialImageCandidate[]>((resolve) => {
                  imageTimer = setTimeout(() => resolve([]), 2600);
                }),
              ]).catch(() => [] as EditorialImageCandidate[])
            : Promise.resolve([] as EditorialImageCandidate[]),
          shouldSearchWeb && lastUserMsg
            ? Promise.race([
                researchFn(
                  lastUserMsg.text,
                  selection.angle,
                  currentDate,
                  selection.customAngle,
                ).finally(() => {
                  if (researchTimer) clearTimeout(researchTimer);
                }),
                new Promise<{
                  dossierMarkdown: string;
                  sources: WebGroundingSource[];
                  itemsCount: number;
                  cacheHit?: boolean;
                  corroborated?: Array<{
                    token: string;
                    domainCount: number;
                    domains: string[];
                  }>;
                  contradictions?: Array<Record<string, unknown>>;
                  activeEngines?: string[];
                  researchDurationMs?: number;
                  retractedCount?: number;
                  secondHopTriggered?: boolean;
                  languagesUsed?: Array<'ar' | 'fr' | 'en'>;
                }>((resolve) => {
                  researchTimer = setTimeout(() => {
                    researchTimedOut = true;
                    resolve({
                      dossierMarkdown: '',
                      sources: [],
                      itemsCount: 0,
                      researchDurationMs: researchTimeoutMs,
                    });
                  }, researchTimeoutMs);
                }),
              ]).catch(() => ({
                dossierMarkdown: '',
                sources: [] as WebGroundingSource[],
                itemsCount: 0,
              }))
            : Promise.resolve({
                dossierMarkdown: '',
                sources: [] as WebGroundingSource[],
                itemsCount: 0,
              }),
        ]);

        const researchFull = researchRes as {
          dossierMarkdown: string;
          sources: WebGroundingSource[];
          itemsCount: number;
          cacheHit?: boolean;
          corroborated?: Array<{ token: string; domainCount: number; domains: string[] }>;
          contradictions?: Array<Record<string, unknown>>;
          activeEngines?: string[];
          researchDurationMs?: number;
          retractedCount?: number;
          secondHopTriggered?: boolean;
          languagesUsed?: Array<'ar' | 'fr' | 'en'>;
        };

        const webCacheHit = Boolean(researchFull.cacheHit);
        for (const src of researchFull.sources) {
          if (!collectedSources.has(src.url) && collectedSources.size < 12) {
            collectedSources.set(src.url, src);
          }
        }

        // Stream full evidence packet immediately — including explicit timeout flag when research exceeded budget
        if (shouldSearchWeb && (collectedSources.size > 0 || researchTimedOut)) {
          sendEvent({
            type: 'evidence',
            sources: Array.from(collectedSources.values()),
            corroborated: researchFull.corroborated ?? [],
            contradictions: researchFull.contradictions ?? [],
            activeEngines: researchFull.activeEngines ?? [],
            durationMs:
              researchFull.researchDurationMs ?? Date.now() - requestStartedAt,
            cacheHit: webCacheHit,
            retractedCount: researchFull.retractedCount ?? 0,
            secondHopTriggered: Boolean(researchFull.secondHopTriggered),
            languagesUsed: researchFull.languagesUsed ?? [],
            ...(researchTimedOut ? { researchTimedOut: true } : {}),
          });
        }

        const attachments = sanitizeIncomingAttachments(body.attachments);
        const promptAndAttachmentSeed = [
          lastUserMsg?.text ?? '',
          ...attachments.map((d) => d.text.slice(0, 1200)),
        ]
          .filter(Boolean)
          .join('\n');

        // Security boundary: ALWAYS build systemInstruction authoritatively on server
        const promptParts = buildEditorialSystemInstructionParts(
          resolveEffectiveRules(deps.editorialRules, body),
          selection.mode,
          selection.angle,
          160_000,
          imagesRes,
          selection.articleFormat,
          {
            enableWebSearch: shouldSearchWeb,
            currentDate,
            webResearchDossier: researchRes.dossierMarkdown,
            customAngle: selection.customAngle,
            attachmentsCount: attachments.length,
            userPromptText: promptAndAttachmentSeed,
          },
        );

        const providerMessages = appendAttachmentsToLatestUserMessage(
          messages,
          attachments,
        );

        const generationResult = await (
          deps.generateFn ?? generateWithConfiguredProvider
        )({
          requestedProvider: selection.requestedProvider,
          requestedModel: selection.requestedModel,
          compatiblePreset: selection.compatiblePreset,
          byok: byokCheck.byok,
          messages: providerMessages,
          systemInstruction: promptParts.combined,
          staticSystemInstruction: promptParts.staticPrefix,
          dynamicSystemInstruction: promptParts.dynamicSuffix,
          mode: selection.mode,
          allowUrlContextTool: hasUrlsInMessages,
          abortSignal: abortController.signal,
          onChunk: (text) => {
            sendEvent({ type: 'chunk', text });
          },
          onReset: () => {
            sendEvent({ type: 'reset' });
          },
          onSource: (source) => {
            if (!collectedSources.has(source.url) && collectedSources.size < 12) {
              collectedSources.set(source.url, source);
            }
          },
        });

        if (!abortController.signal.aborted) {
          if (generationResult.emittedChars === 0) {
            sendEvent({
              type: 'error',
              message: 'لم يصل رد نصي من النموذج. يرجى إعادة المحاولة.',
            });
          } else {
            if (collectedSources.size > 0) {
              sendEvent({
                type: 'sources',
                sources: Array.from(collectedSources.values()),
              });
            }
            sendEvent({
              type: 'meta',
              provider: generationResult.provider,
              model: generationResult.model,
              durationMs: Date.now() - requestStartedAt,
              webCacheHit,
              ...(typeof generationResult.cachedTokens === 'number' &&
              generationResult.cachedTokens > 0
                ? { cachedTokens: generationResult.cachedTokens }
                : {}),
            });
            sendEvent({ type: 'done' });
          }
        }
      } catch (err) {
        if (!abortController.signal.aborted) {
          const safeErr = sanitizeTextForLog(
            err instanceof Error ? err.message : String(err),
          );
          console.error('POST editorial chat error:', safeErr);
          const formatted = formatProviderErrorMessage(err);
          sendEvent({ type: 'error', message: formatted.message });
        }
      } finally {
        clearTimeout(requestTimeout);
        clearInterval(keepalive);
        if (!res.writableEnded) {
          res.end();
        }
      }
    },
  );

  app.post(
    '/api/editorial/rewrite-segment',
    verifyAccessKeyIfConfigured,
    deps.chatRateLimiter.middleware,
    async (req: Request, res: Response) => {
      const body = (req.body ?? {}) as RewriteRequestBody;
      const parsed = parseRewriteRequestBody(body);

      if (!parsed) {
        res.status(400).json({ error: 'الفقرة المستهدفة قصيرة جداً أو غير صالحة.' });
        return;
      }

      const byokCheck = inspectByokHeaders(req.headers);
      if (byokCheck.error) {
        res.status(byokCheck.error.status).json({
          errorCode: byokCheck.error.code,
          error: byokCheck.error.message,
        });
        return;
      }

      const providerInfo = (deps.getProvidersInfoFn ?? getPublicProvidersInfo)();
      if (!byokCheck.byok && !providerInfo.providers.some((p) => p.configured)) {
        const formatted = formatProviderErrorMessage(
          new Error('NO_PROVIDER_CONFIGURED'),
        );
        res.status(formatted.status).json({ error: formatted.message });
        return;
      }

      const currentDate = new Date().toISOString().slice(0, 10);
      let webResearchDossier = '';
      const collectedSources: WebGroundingSource[] = [];

      const shouldResearchSegment =
        parsed.enableWebSearch &&
        (parsed.action === 'deepen_numbers' ||
          (parsed.action === 'apply_guidance' &&
            /5\.2|Tier-A|سنة|مرجعية مصدرية|تأريخ|مصدر رسمي/i.test(
              parsed.guidanceContext,
            )));

      if (shouldResearchSegment) {
        try {
          const researchRes = await Promise.race([
            researchWebForPrompt(
              parsed.targetSegment,
              parsed.selection.angle,
              currentDate,
              parsed.selection.customAngle,
            ),
            new Promise<{ dossierMarkdown: string; sources: WebGroundingSource[] }>(
              (resolve) =>
                setTimeout(
                  () => resolve({ dossierMarkdown: '', sources: [] }),
                  2400,
                ),
            ),
          ]);
          webResearchDossier = researchRes.dossierMarkdown;
          for (const src of researchRes.sources.slice(0, 6)) {
            collectedSources.push(src);
          }
        } catch {
          // Continue cleanly without blocking partial rewrite
        }
      }

      const editedRuleIds =
        body.editedRules && typeof body.editedRules === 'object'
          ? Object.keys(body.editedRules as Record<string, unknown>)
          : [];
      const effectiveRulesForSegment = resolveEffectiveRules(deps.editorialRules, {
        disabledRuleIds: body.disabledRuleIds,
        editedRules: body.editedRules,
        customRules: body.customRules,
      });
      const disabledSet = new Set(
        Array.isArray(body.disabledRuleIds)
          ? body.disabledRuleIds.filter((id): id is string => typeof id === 'string')
          : [],
      );
      const active23Rule = effectiveRulesForSegment.find((r) =>
        /^2\.3a?_/i.test(r.filename),
      );
      const isLexiconDisabled =
        Boolean(active23Rule && !active23Rule.enabled) ||
        effectiveRulesForSegment.some(
          (r) => /^2\.3a?_/i.test(r.filename) && disabledSet.has(r.id),
        );
      const segmentRuleDirectives = buildSegmentRuleDirectives(
        effectiveRulesForSegment,
        editedRuleIds,
      );

      const systemInstruction = [
        'أنت محرر تدقيق لغوي واستراتيجي في غرفة أخبار POST.',
        'مهمتك حصرية ومحددة: إعادة كتابة **الفقرة المستهدفة فقط** دون إضافة عناوين أو مقدمات أو شروح أو حزمة نشر.',
        `تاريخ اليوم المرجعي: ${currentDate}.`,
        isLexiconDisabled
          ? 'الالتزام الصارم بضوابط 5.1 (Gate-0) و5.2 (عدم اختراع أرقام أو مصادر مجهولة).'
          : 'الالتزام الصارم بضوابط 5.1 (Gate-0) و5.2 (عدم اختراع أرقام أو مصادر مجهولة) والمعجم الدبلوماسي 2.3 و2.3A.',
        `المطلوب تحديداً: ${ACTION_DIRECTIVE_MAP[parsed.action]}`,
        ...(segmentRuleDirectives ? [segmentRuleDirectives] : []),
        ...(parsed.guidanceContext
          ? [`التوجيه السياقي الخاص بهذه الفقرة: ${parsed.guidanceContext}`]
          : []),
        ...(parsed.customInstruction
          ? [`ملاحظة المحرر الإضافية: ${parsed.customInstruction}`]
          : []),
        ...(webResearchDossier ? ['', webResearchDossier] : []),
        'أخرج نص الفقرة البديلة فقط بصيغة Markdown مطابقة لبنية الفقرة (فقرة عادية أو قائمة نقطية إذا كانت الأصلية قائمة)، دون علامات تنصيص أو أطر كود.',
      ].join('\n');

      const userPrompt = [
        ...(parsed.surroundingBefore
          ? [`[السياق السابق مباشرة:]\n${parsed.surroundingBefore}`]
          : []),
        `[الفقرة المستهدفة لإعادة الصياغة فقط:]\n${parsed.targetSegment}`,
        ...(parsed.surroundingAfter
          ? [`[السياق اللاحق مباشرة:]\n${parsed.surroundingAfter}`]
          : []),
      ].join('\n\n');

      const abortController = new AbortController();
      const timer = setTimeout(() => abortController.abort(), 45_000);

      try {
        let output = '';
        const gen = await (deps.generateFn ?? generateWithConfiguredProvider)({
          requestedProvider: parsed.selection.requestedProvider,
          requestedModel: parsed.selection.requestedModel,
          compatiblePreset: parsed.selection.compatiblePreset,
          byok: byokCheck.byok,
          messages: [{ role: 'user', text: userPrompt }],
          systemInstruction,
          mode: parsed.selection.mode,
          allowUrlContextTool: false,
          abortSignal: abortController.signal,
          onChunk: (chunk) => {
            output += chunk;
          },
          onReset: () => {
            output = '';
          },
          onSource: (source) => {
            if (collectedSources.length < 6) {
              collectedSources.push(source);
            }
          },
        });

        const rewrittenText = normalizeRewrittenSegment(output);
        if (!rewrittenText) {
          res.status(502).json({ error: 'لم يعد المحرر بديلاً نصياً صالحاً للفقرة.' });
          return;
        }

        res.json({
          rewrittenText,
          provider: gen.provider,
          model: gen.model,
          sources: collectedSources,
        });
      } catch (err) {
        const formatted = formatProviderErrorMessage(err);
        res.status(formatted.status).json({ error: formatted.message });
      } finally {
        clearTimeout(timer);
      }
    },
  );
}
