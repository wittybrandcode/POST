export interface ModelPricingPerMillion {
  inputUsd: number;
  outputUsd: number;
}

export interface TokenUsageEntry {
  timestamp: number;
  model: string;
  inputTokens: number;
  outputTokens: number;
  cachedTokens?: number;
  estimatedCostUsd: number;
}

export interface TokenUsageSummary {
  totalRequests: number;
  totalInputTokens: number;
  totalOutputTokens: number;
  totalCachedTokens: number;
  totalCostUsd: number;
  lastUpdated: number | null;
}

export const TOKEN_USAGE_STORAGE_KEY = 'post_token_usage_v1';

const DEFAULT_PRICING: ModelPricingPerMillion = { inputUsd: 0.5, outputUsd: 1.5 };

const PRICING_TABLE: Array<[string, ModelPricingPerMillion]> = [
  ['gemini-2.5-flash', { inputUsd: 0.15, outputUsd: 0.6 }],
  ['gemini-2.5-pro', { inputUsd: 1.25, outputUsd: 10 }],
  ['gpt-4o-mini', { inputUsd: 0.15, outputUsd: 0.6 }],
  ['gpt-4o', { inputUsd: 2.5, outputUsd: 10 }],
  ['claude-sonnet-4', { inputUsd: 3, outputUsd: 15 }],
  ['claude-3-5-haiku', { inputUsd: 0.8, outputUsd: 4 }],
  ['deepseek-chat', { inputUsd: 0.27, outputUsd: 1.1 }],
  ['grok-3-mini', { inputUsd: 0.3, outputUsd: 0.5 }],
  ['llama-3.3-70b', { inputUsd: 0.59, outputUsd: 0.79 }],
  ['qwen', { inputUsd: 0, outputUsd: 0 }],
];

/** Estimates token count conservatively for mixed Arabic and Latin editorial text. */
export function estimateTokens(text: string): number {
  const trimmed = text.trim();
  if (!trimmed) return 0;
  let arabicChars = 0;
  let otherChars = 0;
  for (let i = 0; i < trimmed.length; i += 1) {
    const code = trimmed.charCodeAt(i);
    if (code >= 0x0600 && code <= 0x06ff) {
      arabicChars += 1;
    } else {
      otherChars += 1;
    }
  }
  // Arabic script tokenizes slightly denser (~2.6 chars/token) than Latin (~4 chars/token)
  return Math.max(1, Math.ceil(arabicChars / 2.6 + otherChars / 4));
}

export function lookupModelPricing(model: string): ModelPricingPerMillion {
  const lower = model.trim().toLowerCase();
  if (!lower) return DEFAULT_PRICING;
  if (
    lower.includes('ollama') ||
    lower.includes('local-model') ||
    lower.includes(':free') ||
    lower.includes(':')
  ) {
    return { inputUsd: 0, outputUsd: 0 };
  }
  for (const [needle, pricing] of PRICING_TABLE) {
    if (lower.includes(needle)) return pricing;
  }
  return DEFAULT_PRICING;
}

export function estimateCostUsd(
  model: string,
  inputTokens: number,
  outputTokens: number,
): number {
  const pricing = lookupModelPricing(model);
  const raw =
    (Math.max(0, inputTokens) / 1_000_000) * pricing.inputUsd +
    (Math.max(0, outputTokens) / 1_000_000) * pricing.outputUsd;
  return Number(raw.toFixed(6));
}

export function summarizeTokenUsage(entries: TokenUsageEntry[]): TokenUsageSummary {
  let totalInputTokens = 0;
  let totalOutputTokens = 0;
  let totalCachedTokens = 0;
  let totalCostUsd = 0;
  let lastUpdated: number | null = null;

  for (const entry of entries) {
    totalInputTokens += Math.max(0, entry.inputTokens);
    totalOutputTokens += Math.max(0, entry.outputTokens);
    if (typeof entry.cachedTokens === 'number' && entry.cachedTokens > 0) {
      totalCachedTokens += entry.cachedTokens;
    }
    totalCostUsd += Math.max(0, entry.estimatedCostUsd);
    if (lastUpdated === null || entry.timestamp > lastUpdated) {
      lastUpdated = entry.timestamp;
    }
  }

  return {
    totalRequests: entries.length,
    totalInputTokens,
    totalOutputTokens,
    totalCachedTokens,
    totalCostUsd: Number(totalCostUsd.toFixed(6)),
    lastUpdated,
  };
}

export function loadTokenUsageEntries(): TokenUsageEntry[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(TOKEN_USAGE_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (item): item is TokenUsageEntry =>
          Boolean(item) &&
          typeof item.timestamp === 'number' &&
          typeof item.model === 'string' &&
          typeof item.inputTokens === 'number' &&
          typeof item.outputTokens === 'number' &&
          typeof item.estimatedCostUsd === 'number',
      )
      .slice(0, 200);
  } catch {
    return [];
  }
}

export function recordTokenUsage(
  model: string,
  inputTokens: number,
  outputTokens: number,
  cachedTokens = 0,
): TokenUsageEntry | null {
  if (typeof window === 'undefined') return null;
  const safeCached = Math.max(0, Math.round(cachedTokens));
  const entry: TokenUsageEntry = {
    timestamp: Date.now(),
    model: model.trim() || 'default',
    inputTokens: Math.max(0, Math.round(inputTokens)),
    outputTokens: Math.max(0, Math.round(outputTokens)),
    ...(safeCached > 0 ? { cachedTokens: safeCached } : {}),
    estimatedCostUsd: estimateCostUsd(model, inputTokens, outputTokens),
  };
  try {
    const next = [entry, ...loadTokenUsageEntries()].slice(0, 200);
    window.localStorage.setItem(TOKEN_USAGE_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage quota errors
  }
  return entry;
}

export function clearTokenUsage(): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(TOKEN_USAGE_STORAGE_KEY);
  } catch {
    // Ignore storage errors
  }
}
