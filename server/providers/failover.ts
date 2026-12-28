export type FailoverErrorKind =
  | 'overload'
  | 'timeout'
  | 'network'
  | 'model_unavailable'
  | 'tool_error'
  | 'fatal';

export interface CooldownEntry {
  failCount: number;
  cooldownUntil: number;
  lastKind: FailoverErrorKind;
}

const DEFAULT_COOLDOWN_MS: Record<Exclude<FailoverErrorKind, 'fatal' | 'tool_error'>, number> = {
  overload: 60_000,
  timeout: 45_000,
  network: 30_000,
  model_unavailable: 600_000,
};

const MAX_COOLDOWN_MS = 300_000;

/**
 * Classifies a provider error so retry/fallback logic can switch models
 * immediately on overload instead of retrying the same congested model.
 */
export function classifyFailoverError(err: unknown): FailoverErrorKind {
  const raw = err instanceof Error ? err.message : String(err);

  if (
    /PERMISSION_DENIED|API_KEY_INVALID|invalid_api_key|unauthorized|\b401\b|\b403\b/i.test(
      raw,
    )
  ) {
    return 'fatal';
  }

  if (
    /FIRST_TOKEN_TIMEOUT|DEADLINE_EXCEEDED|ETIMEDOUT|\btimeout\b|timed out/i.test(
      raw,
    )
  ) {
    return 'timeout';
  }

  if (
    /UNAVAILABLE|OVERLOADED|high demand|try again later|RESOURCE_EXHAUSTED|rate.?limit|too many requests|\b429\b|\b503\b/i.test(
      raw,
    )
  ) {
    return 'overload';
  }

  if (
    /NOT_FOUND|\b404\b|not supported for generatecontent|deprecated model|unknown model/i.test(
      raw,
    )
  ) {
    return 'model_unavailable';
  }

  if (
    /url_?context|unsupported tool|tools.*not supported/i.test(raw) ||
    (/INVALID_ARGUMENT|\b400\b/i.test(raw) && /tool|url/i.test(raw))
  ) {
    return 'tool_error';
  }

  if (
    /\b500\b|\b502\b|\b504\b|\bINTERNAL\b|ECONNRESET|EAI_AGAIN|socket hang up|fetch failed/i.test(
      raw,
    )
  ) {
    return 'network';
  }

  return 'fatal';
}

export function shouldRetrySameModelWithoutTools(
  err: unknown,
  toolsWereEnabled: boolean,
): boolean {
  if (!toolsWereEnabled) return false;
  return classifyFailoverError(err) === 'tool_error';
}

export function canContinueFallbackChain(err: unknown): boolean {
  const kind = classifyFailoverError(err);
  return (
    kind === 'overload' ||
    kind === 'timeout' ||
    kind === 'network' ||
    kind === 'model_unavailable'
  );
}

export function getFailoverBackoffMs(
  attemptIndex: number,
  err: unknown,
  randomFn: () => number = Math.random,
): number {
  const kind = classifyFailoverError(err);
  // Switch off the very first overloaded/missing/timed-out model immediately.
  if (attemptIndex <= 0) return 0;
  if (kind === 'model_unavailable') return 0;
  const base = kind === 'overload' ? 350 : 200;
  const jitter = Math.floor(Math.max(0, Math.min(1, randomFn())) * 250);
  return Math.min(1000, base * attemptIndex + jitter);
}

export function sleepWithAbort(
  ms: number,
  abortSignal: AbortSignal,
): Promise<void> {
  if (ms <= 0 || abortSignal.aborted) {
    return Promise.resolve();
  }
  return new Promise((resolve) => {
    const timer = setTimeout(() => {
      abortSignal.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      abortSignal.removeEventListener('abort', onAbort);
      resolve();
    };
    abortSignal.addEventListener('abort', onAbort, { once: true });
  });
}

export class ModelCooldownTracker {
  private readonly entries = new Map<string, CooldownEntry>();

  recordFailure(
    model: string,
    err: unknown,
    now = Date.now(),
  ): { kind: FailoverErrorKind; cooldownMs: number } {
    const kind = classifyFailoverError(err);
    if (kind === 'fatal' || kind === 'tool_error') {
      return { kind, cooldownMs: 0 };
    }

    const prev = this.entries.get(model);
    const failCount = prev ? prev.failCount + 1 : 1;
    const base = DEFAULT_COOLDOWN_MS[kind];
    const multiplier = kind === 'model_unavailable' ? 1 : Math.min(4, 2 ** (failCount - 1));
    const cooldownMs =
      kind === 'model_unavailable'
        ? base
        : Math.min(MAX_COOLDOWN_MS, base * multiplier);

    this.entries.set(model, {
      failCount,
      cooldownUntil: now + cooldownMs,
      lastKind: kind,
    });
    return { kind, cooldownMs };
  }

  recordSuccess(model: string): void {
    this.entries.delete(model);
  }

  isCoolingDown(model: string, now = Date.now()): boolean {
    const entry = this.entries.get(model);
    if (!entry) return false;
    if (entry.cooldownUntil <= now) {
      return false;
    }
    return true;
  }

  getCooldownRemainingMs(model: string, now = Date.now()): number {
    const entry = this.entries.get(model);
    if (!entry) return 0;
    return Math.max(0, entry.cooldownUntil - now);
  }

  /**
   * Preserves preference order for healthy models, pushing cooling-down models
   * to the end ordered by soonest recovery so all-cooling cases still try.
   */
  orderModelsByHealth(models: string[], now = Date.now()): string[] {
    const unique = Array.from(new Set(models.filter(Boolean)));
    const healthy: string[] = [];
    const cooling: Array<{ model: string; until: number }> = [];

    for (const model of unique) {
      const entry = this.entries.get(model);
      if (entry && entry.cooldownUntil > now) {
        cooling.push({ model, until: entry.cooldownUntil });
      } else {
        healthy.push(model);
      }
    }

    cooling.sort((a, b) => a.until - b.until);
    return [...healthy, ...cooling.map((c) => c.model)];
  }

  clear(): void {
    this.entries.clear();
  }
}

export const sharedGeminiCooldowns = new ModelCooldownTracker();
