export type ModelGroupKey = 'recommended' | 'free' | 'fast' | 'other';

export interface CuratedModelInfo {
  id: string;
  displayName: string;
  group: ModelGroupKey;
  isFree: boolean;
  isFast: boolean;
  isRecommended: boolean;
  isEditorialUsable: boolean;
  badgeAr?: string;
}

export interface GroupedModelsResult {
  editorialModels: CuratedModelInfo[];
  allModels: CuratedModelInfo[];
  groups: {
    recommended: CuratedModelInfo[];
    free: CuratedModelInfo[];
    fast: CuratedModelInfo[];
    other: CuratedModelInfo[];
  };
  hiddenNonTextCount: number;
}

const NON_TEXT_MODEL_PATTERNS = [
  /(?:^|[-_/:])tts(?:$|[-_/:])/i,
  /(?:^|[-_/:])whisper(?:$|[-_/:])/i,
  /(?:^|[-_/:])embed(?:ding|der)?s?(?:$|[-_/:])/i,
  /(?:^|[-_/:])imagen(?:$|[-_/:])/i,
  /(?:^|[-_/:])veo(?:$|[-_/:])/i,
  /(?:^|[-_/:])dall-?e(?:$|[-_/:])/i,
  /(?:^|[-_/:])audio(?:$|[-_/:])/i,
  /(?:^|[-_/:])transcribe(?:$|[-_/:])/i,
  /(?:^|[-_/:])realtime(?:$|[-_/:])/i,
  /(?:^|[-_/:])moderation(?:$|[-_/:])/i,
  /(?:^|[-_/:])rerank(?:$|[-_/:])/i,
  /(?:^|[-_/:])aqa(?:$|[-_/:])/i,
  /(?:^|[-_/:])bge-/i,
  /(?:^|[-_/:])robotics(?:$|[-_/:])/i,
  /(?:^|[-_/:])computer-use(?:$|[-_/:])/i,
  /(?:^|[-_/:])native-audio(?:$|[-_/:])/i,
  /(?:^|[-_/:])image-generation(?:$|[-_/:])/i,
  /(?:^|[-_/:])speech(?:$|[-_/:])/i,
  /(?:^|[-_/:])voice(?:$|[-_/:])/i,
  /(?:^|[-_/:])sora(?:$|[-_/:])/i,
  /(?:^|[-_/:])lyria(?:$|[-_/:])/i,
  /(?:^|[-_/:])guard(?:rail)?s?(?:$|[-_/:])/i,
  /(?:^|[-_/:])flux(?:$|[-_/:])/i,
  /(?:^|[-_/:])sdxl(?:$|[-_/:])/i,
  /nano-banana/i,
  /customtools/i,
];

const RECOMMENDED_PRIORITY_PATTERNS: Array<{ re: RegExp; score: number }> = [
  { re: /^gemini-3-flash-preview$/i, score: 124 },
  { re: /^gemini-3\.1-flash-lite-preview$/i, score: 121 },
  { re: /^gemini-3\.5-flash-lite$/i, score: 118 },
  { re: /^gemini-3\.[56]-flash$/i, score: 116 },
  { re: /^gemini-2\.5-flash$/i, score: 112 },
  { re: /^gemini-2\.5-pro$/i, score: 110 },
  { re: /^gemini-3\.[0-9]+-pro/i, score: 108 },
  { re: /^gemini-flash-latest$/i, score: 104 },
  { re: /^gemini-pro-latest$/i, score: 102 },
  { re: /^(?:anthropic\/)?claude-(?:sonnet-4|3[-.]7-sonnet|3[-.]5-sonnet)/i, score: 115 },
  { re: /^(?:openai\/)?gpt-4\.1(?:$|[-_])/i, score: 111 },
  { re: /^(?:openai\/)?gpt-4o(?:$|[-_])/i, score: 109 },
  { re: /^(?:openai\/)?gpt-4o-mini/i, score: 106 },
  { re: /llama-3\.3-70b.*:free$/i, score: 105 },
  { re: /deepseek-r1.*:free$/i, score: 100 },
  { re: /qwen3.*:free$/i, score: 99 },
  { re: /llama-3\.3-70b/i, score: 96 },
  { re: /^deepseek-chat$/i, score: 95 },
  { re: /^deepseek-reasoner$/i, score: 92 },
  { re: /^command-a/i, score: 94 },
  { re: /^mistral-large/i, score: 91 },
  { re: /^mistral-small/i, score: 88 },
  { re: /^grok-3/i, score: 90 },
  { re: /^qwen2\.5(?:-|:)72b/i, score: 89 },
  { re: /^gemini-2\.0-flash$/i, score: 85 },
];

export function isUsableEditorialModel(modelId: string): boolean {
  const id = modelId.trim();
  if (!id) return false;
  return !NON_TEXT_MODEL_PATTERNS.some((re) => re.test(id));
}

export function isFreeModelId(modelId: string): boolean {
  return /:free$/i.test(modelId.trim()) || modelId.toLowerCase().includes(':free');
}

export function isFastModelId(modelId: string): boolean {
  return /(?:flash-lite|flash|mini|haiku|instant|turbo|8b|9b|small)/i.test(modelId);
}

export function getModelPriorityScore(modelId: string): number {
  const trimmed = modelId.trim();
  if (!isUsableEditorialModel(trimmed)) return -100;
  let score = 0;
  for (const rule of RECOMMENDED_PRIORITY_PATTERNS) {
    if (rule.re.test(trimmed)) {
      score = Math.max(score, rule.score);
    }
  }
  if (isFreeModelId(trimmed)) score += 12;
  if (/preview|exp|experimental/i.test(trimmed) && score < 100) score -= 10;
  if (/-\d{4}-\d{2}-\d{2}$/.test(trimmed) && score < 95) score -= 4;
  return score;
}

export function formatModelDisplayName(modelId: string): string {
  const withoutFree = modelId.trim().replace(/:free$/i, '');
  const parts = withoutFree.split('/');
  const core = parts[parts.length - 1] ?? withoutFree;
  const spaced = core
    .replace(/[-_]+/g, ' ')
    .replace(/\b(gpt|llm|api|r1|v3|v2|it|ai)\b/gi, (m) => m.toUpperCase())
    .replace(/\b(\d+b)\b/gi, (m) => m.toUpperCase())
    .replace(/\b[a-z]/g, (ch) => ch.toUpperCase());
  const vendorPrefix = parts.length > 1 ? parts[0] : '';
  return vendorPrefix && !spaced.toLowerCase().startsWith(vendorPrefix.toLowerCase())
    ? `${spaced} (${vendorPrefix})`
    : spaced;
}

export function classifyModel(modelId: string): CuratedModelInfo {
  const id = modelId.trim();
  const isEditorialUsable = isUsableEditorialModel(id);
  const isFree = isFreeModelId(id);
  const isFast = isFastModelId(id);
  const score = getModelPriorityScore(id);
  const isRecommended = isEditorialUsable && score >= 85;

  let group: ModelGroupKey = 'other';
  let badgeAr: string | undefined;
  if (isRecommended) {
    group = 'recommended';
    badgeAr = isFree ? 'مجاني · موصى به' : 'موصى به';
  } else if (isFree) {
    group = 'free';
    badgeAr = 'مجاني';
  } else if (isFast && isEditorialUsable) {
    group = 'fast';
    badgeAr = 'سريع';
  }

  return {
    id,
    displayName: formatModelDisplayName(id),
    group,
    isFree,
    isFast,
    isRecommended,
    isEditorialUsable,
    ...(badgeAr ? { badgeAr } : {}),
  };
}

export function filterAndGroupModels(
  models: string[],
  searchQuery = '',
): GroupedModelsResult {
  const unique = Array.from(new Set(models.map((m) => m.trim()).filter(Boolean)));
  const q = searchQuery.trim().toLowerCase();

  const classifiedAll = unique
    .map(classifyModel)
    .sort((a, b) => {
      const scoreDiff = getModelPriorityScore(b.id) - getModelPriorityScore(a.id);
      if (scoreDiff !== 0) return scoreDiff;
      return a.id.localeCompare(b.id);
    });

  const matching = q
    ? classifiedAll.filter(
        (item) =>
          item.id.toLowerCase().includes(q) ||
          item.displayName.toLowerCase().includes(q) ||
          (item.badgeAr ?? '').includes(q),
      )
    : classifiedAll;

  const editorialModels = matching.filter((item) => item.isEditorialUsable);
  const hiddenNonTextCount = classifiedAll.filter((item) => !item.isEditorialUsable).length;

  return {
    editorialModels,
    allModels: matching,
    groups: {
      recommended: editorialModels.filter((m) => m.group === 'recommended'),
      free: editorialModels.filter((m) => m.group === 'free'),
      fast: editorialModels.filter((m) => m.group === 'fast'),
      other: editorialModels.filter((m) => m.group === 'other'),
    },
    hiddenNonTextCount,
  };
}

/**
 * Picks the strongest usable text/editorial model from an account's model list.
 * Honors `preferred` only when it is usable and present (or when catalog is empty).
 */
export function pickBestDefaultModel(
  models: string[],
  preferred?: string,
): string | undefined {
  const cleanPreferred = preferred?.trim();
  const usable = Array.from(new Set(models.map((m) => m.trim()).filter(Boolean))).filter(
    isUsableEditorialModel,
  );
  if (usable.length === 0) {
    return cleanPreferred || models[0]?.trim() || undefined;
  }
  if (cleanPreferred && usable.includes(cleanPreferred)) {
    return cleanPreferred;
  }
  usable.sort((a, b) => getModelPriorityScore(b) - getModelPriorityScore(a));
  return usable[0];
}
