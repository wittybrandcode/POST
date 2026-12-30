import { GoogleGenAI, ThinkingLevel } from '@google/genai';
import { sanitizeTextForLog } from '../security.ts';
import {
  DEEP_THINKING_MODES,
  type ProviderRuntimeConfig,
  type StreamGenerationParams,
  type StreamGenerationResult,
} from './types.ts';
import {
  canContinueFallbackChain,
  getFailoverBackoffMs,
  sharedGeminiCooldowns,
  shouldRetrySameModelWithoutTools,
  sleepWithAbort,
} from './failover.ts';

export function supportsGeminiThinkingLevel(model: string): boolean {
  return /^gemini-[3-9]/i.test(model.trim());
}

export function resolveGeminiThinkingLevel(
  model: string,
  mode: StreamGenerationParams['mode'],
): ThinkingLevel {
  if (/flash-lite/i.test(model)) {
    return ThinkingLevel.MINIMAL;
  }
  return DEEP_THINKING_MODES.has(mode)
    ? ThinkingLevel.HIGH
    : ThinkingLevel.MEDIUM;
}

export async function streamWithGemini(
  cfg: ProviderRuntimeConfig,
  params: StreamGenerationParams,
): Promise<StreamGenerationResult> {
  const ai = new GoogleGenAI({
    apiKey: cfg.apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });

  const contents = params.messages.map((m) => ({
    role: m.role,
    parts: [{ text: m.text }],
  }));

  const tools: Array<{ urlContext?: Record<string, never> }> = [];
  if (params.allowUrlContextTool) {
    tools.push({ urlContext: {} });
  }

  const FIRST_TOKEN_TIMEOUT_PRIMARY_MS = 22_000;
  const FIRST_TOKEN_TIMEOUT_FALLBACK_MS = 18_000;
  let emittedAcrossAllAttempts = 0;

  const runModel = async (
    targetModel: string,
    useTools: boolean,
    firstTokenTimeoutMs: number,
    useThinkingConfig = supportsGeminiThinkingLevel(targetModel),
  ): Promise<{ emittedChars: number; cachedTokens: number }> => {
    const thinkingLevel = resolveGeminiThinkingLevel(targetModel, params.mode);
    const attemptController = new AbortController();
    const onParentAbort = () => attemptController.abort(params.abortSignal.reason);
    if (params.abortSignal.aborted) {
      attemptController.abort(params.abortSignal.reason);
    } else {
      params.abortSignal.addEventListener('abort', onParentAbort, { once: true });
    }

    let firstTokenTimedOut = false;
    let firstTokenTimer: ReturnType<typeof setTimeout> | null = setTimeout(() => {
      firstTokenTimedOut = true;
      attemptController.abort(new Error('FIRST_TOKEN_TIMEOUT'));
    }, firstTokenTimeoutMs);

    const clearFirstTokenTimer = () => {
      if (firstTokenTimer) {
        clearTimeout(firstTokenTimer);
        firstTokenTimer = null;
      }
    };

    try {
      const stream = await ai.models.generateContentStream({
        model: targetModel,
        contents,
        config: {
          systemInstruction: params.systemInstruction || undefined,
          ...(useThinkingConfig ? { thinkingConfig: { thinkingLevel } } : {}),
          ...(useTools && tools.length > 0 ? { tools } : {}),
          abortSignal: attemptController.signal,
        },
      });

      let emittedChars = 0;
      let cachedTokens = 0;
      for await (const chunk of stream) {
        if (params.abortSignal.aborted) break;

        const meta = (
          chunk as {
            usageMetadata?: { cachedContentTokenCount?: number };
            candidates?: Array<{
              groundingMetadata?: {
                groundingChunks?: Array<{
                  web?: { uri?: string; title?: string };
                }>;
              };
            }>;
          }
        );
        if (meta.usageMetadata?.cachedContentTokenCount) {
          cachedTokens = Math.max(cachedTokens, meta.usageMetadata.cachedContentTokenCount);
        }

        const groundingChunks = meta.candidates?.[0]?.groundingMetadata?.groundingChunks;

        if (Array.isArray(groundingChunks)) {
          for (const gc of groundingChunks) {
            const uri = gc?.web?.uri?.trim();
            if (uri && /^https?:\/\//i.test(uri)) {
              params.onSource({
                title: gc.web?.title?.trim() || uri,
                url: uri,
              });
            }
          }
        }

        const text = chunk.text;
        if (text) {
          clearFirstTokenTimer();
          emittedChars += text.length;
          emittedAcrossAllAttempts += text.length;
          params.onChunk(text);
        }
      }
      clearFirstTokenTimer();
      if (cachedTokens > 0) {
        console.info(
          JSON.stringify({
            event: 'gemini_prefix_cache_hit',
            model: targetModel,
            mode: params.mode,
            cachedTokens,
          }),
        );
      }
      return { emittedChars, cachedTokens };
    } catch (err) {
      clearFirstTokenTimer();
      if (firstTokenTimedOut && !params.abortSignal.aborted) {
        throw new Error(`FIRST_TOKEN_TIMEOUT: ${targetModel} exceeded ${firstTokenTimeoutMs}ms`);
      }
      throw err;
    } finally {
      clearFirstTokenTimer();
      params.abortSignal.removeEventListener('abort', onParentAbort);
    }
  };

  const logFallback = (
    fromModel: string,
    targetModel: string,
    err: unknown,
    reasonKind: string,
    cooldownMs: number,
  ) => {
    const safeReason = sanitizeTextForLog(
      err instanceof Error ? err.message : String(err),
    ).slice(0, 220);
    console.warn(
      JSON.stringify({
        event: 'gemini_fallback_activated',
        fromModel,
        toModel: targetModel,
        mode: params.mode,
        reasonKind,
        cooldownMs,
        reason: safeReason,
      }),
    );
  };

  const isLegacyGeminiModel = /^gemini-(?:1|2)\./i.test(cfg.model);
  const rawChain = (
    isLegacyGeminiModel
      ? [
          cfg.model,
          'gemini-3-flash-preview',
          'gemini-3.1-flash-lite-preview',
          'gemini-3.5-flash-lite',
          'gemini-2.5-flash',
        ]
      : [
          cfg.model,
          cfg.fallbackModel,
          'gemini-3-flash-preview',
          'gemini-3.1-flash-lite-preview',
          'gemini-3.5-flash-lite',
          'gemini-3.6-flash',
          'gemini-3.5-flash',
        ]
  ).filter((m): m is string => Boolean(m));

  const orderedChain = sharedGeminiCooldowns.orderModelsByHealth(rawChain);
  if (orderedChain[0] !== cfg.model) {
    console.info(
      JSON.stringify({
        event: 'gemini_cooldown_skip_primary',
        skippedModel: cfg.model,
        startingModel: orderedChain[0],
        remainingCooldownMs: sharedGeminiCooldowns.getCooldownRemainingMs(cfg.model),
        mode: params.mode,
      }),
    );
  }

  let activeModel = orderedChain[0];
  let result: { emittedChars: number; cachedTokens: number } | null = null;
  let lastError: unknown = null;
  let midStreamResetsUsed = 0;

  for (let i = 0; i < orderedChain.length; i += 1) {
    const candidate = orderedChain[i];
    const isFirst = i === 0;
    const allowToolsOnCandidate = isFirst && tools.length > 0 && candidate === cfg.model;
    const timeoutMs = isFirst
      ? FIRST_TOKEN_TIMEOUT_PRIMARY_MS
      : FIRST_TOKEN_TIMEOUT_FALLBACK_MS;
    activeModel = candidate;
    const emittedBeforeAttempt = emittedAcrossAllAttempts;

    try {
      result = await runModel(candidate, allowToolsOnCandidate, timeoutMs);
      sharedGeminiCooldowns.recordSuccess(candidate);
      break;
    } catch (err) {
      lastError = err;
      const emittedDuringThisAttempt = emittedAcrossAllAttempts - emittedBeforeAttempt;
      const canMidStreamReset =
        emittedDuringThisAttempt > 0 &&
        midStreamResetsUsed < 1 &&
        typeof params.onReset === 'function' &&
        !params.abortSignal.aborted &&
        i < orderedChain.length - 1 &&
        canContinueFallbackChain(err);

      if (canMidStreamReset) {
        midStreamResetsUsed += 1;
        emittedAcrossAllAttempts = 0;
        const { kind, cooldownMs } = sharedGeminiCooldowns.recordFailure(candidate, err);
        logFallback(candidate, orderedChain[i + 1], err, `mid_stream_${kind}`, cooldownMs);
        params.onReset?.();
        continue;
      }

      // Never retry/fallback once chunks were already streamed without an explicit reset handler.
      if (emittedDuringThisAttempt > 0 || emittedAcrossAllAttempts > 0 || params.abortSignal.aborted) {
        throw err;
      }

      const errMsg = err instanceof Error ? err.message : String(err);
      if (
        supportsGeminiThinkingLevel(candidate) &&
        /INVALID_ARGUMENT|\b400\b/i.test(errMsg) &&
        /thinking/i.test(errMsg)
      ) {
        try {
          result = await runModel(candidate, allowToolsOnCandidate, timeoutMs, false);
          sharedGeminiCooldowns.recordSuccess(candidate);
          break;
        } catch (retryErr) {
          lastError = retryErr;
        }
      }

      if (shouldRetrySameModelWithoutTools(lastError, allowToolsOnCandidate)) {
        try {
          result = await runModel(candidate, false, timeoutMs);
          sharedGeminiCooldowns.recordSuccess(candidate);
          break;
        } catch (retryErr) {
          lastError = retryErr;
        }
      }

      const { kind, cooldownMs } = sharedGeminiCooldowns.recordFailure(candidate, lastError);
      const nextCandidate = orderedChain[i + 1];
      if (!nextCandidate || !canContinueFallbackChain(lastError)) {
        throw lastError;
      }

      logFallback(candidate, nextCandidate, lastError, kind, cooldownMs);
      const backoffMs = getFailoverBackoffMs(i, lastError);
      if (backoffMs > 0) {
        await sleepWithAbort(backoffMs, params.abortSignal);
        if (params.abortSignal.aborted) {
          throw lastError;
        }
      }
    }
  }

  if (!result) {
    throw lastError ?? new Error('UNAVAILABLE: All Gemini fallback models failed');
  }

  return {
    provider: cfg.id,
    model: activeModel,
    emittedChars: result.emittedChars,
    ...(result.cachedTokens > 0 ? { cachedTokens: result.cachedTokens } : {}),
  };
}

export async function testGeminiProvider(
  apiKey: string,
  model: string,
  abortSignal: AbortSignal,
): Promise<void> {
  const ai = new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'POST-Newsroom/1.0' } },
  });
  const callOnce = (useMinimalThinking: boolean) =>
    ai.models.generateContent({
      model,
      contents: [{ role: 'user', parts: [{ text: 'Reply with OK' }] }],
      config: {
        maxOutputTokens: 16,
        ...(useMinimalThinking
          ? { thinkingConfig: { thinkingLevel: ThinkingLevel.MINIMAL } }
          : {}),
        abortSignal,
      },
    });

  if (supportsGeminiThinkingLevel(model)) {
    try {
      await callOnce(true);
      return;
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (!/thinking|INVALID_ARGUMENT|\b400\b/i.test(msg)) {
        throw err;
      }
    }
  }
  await callOnce(false);
}
