import type { EditorialMode, EditorialRuleFile } from "../../types/editorial";
import { distillRuleForAI, distillRuleForMode } from "./documents";
import { compareEditorialRules, extractDocCode, getModeSpecificDocCodes } from "./layers";

interface CachedDistillEntry {
  signature: string;
  value: string;
}

const MAX_CACHE_ENTRIES = 256;
const distillCache = new Map<string, CachedDistillEntry>();
const packSyncCache = new Map<string, boolean>();
const parsedPackCache = new Map<string, { signature: string; parsed: PolicyPackShape | null }>();

interface PolicyPackGuard {
  id?: string;
  severity?: string;
  dossier?: string;
  pattern?: string;
  safe_swap?: string;
  replacement?: string;
}

interface PolicyPackDomainEntry {
  concept?: string;
  approved_term?: string;
  avoid_terms?: string[];
}

interface PolicyPackDomain {
  domain_id?: string;
  title?: string;
  dossier?: string;
  entries?: PolicyPackDomainEntry[];
}

interface PolicyPackTrilingual {
  id?: string;
  domain?: string;
  ar?: string;
  fr?: string;
  en?: string;
  forbidden_fr_en?: string;
}

interface PolicyPackContrastPair {
  mode?: string;
  topic?: string;
  rejected_pattern?: string;
  approved_pattern?: string;
  why?: string;
}

interface PolicyPackDossier {
  code?: string;
  name?: string;
  invariant?: string;
  tier_a_sources?: string[];
  preferred_angles?: string[];
  prohibited_traps?: string[];
}

interface PolicyPackShape {
  meta?: Record<string, unknown>;
  governance_priority?: unknown;
  gate0_red_lines?: unknown;
  data_freshness_rule?: unknown;
  qa_gate?: unknown;
  live_grounding_protocol?: unknown;
  tier_a_sectoral_sources?: unknown;
  strategic_dossiers?: PolicyPackDossier[];
  meta_fallback_protocol?: Array<{ axis?: string; rule?: string }>;
  constructive_accountability_rules?: Array<{ pillar?: string; requirement?: string }>;
  tone_registers?: Array<{ register?: string; domains?: string; avoid?: string }>;
  legislative_anchors?: Array<{ topic?: string; editorial_rule?: string }>;
  lexicon?: {
    diplomatic?: unknown;
    style_vocabulary?: unknown;
    domain_glossaries?: PolicyPackDomain[];
    trilingual_matrix?: PolicyPackTrilingual[];
    deterministic_guards?: PolicyPackGuard[];
    advisory_checks_count?: number;
  };
  few_shot_contrast_pairs?: PolicyPackContrastPair[];
}

function computeSignature(rule: Pick<EditorialRuleFile, 'content' | 'updatedAt'>): string {
  const len = rule.content.length;
  const head = rule.content.slice(0, 64);
  const tail = len > 64 ? rule.content.slice(-64) : '';
  return `${rule.updatedAt ?? 0}:${len}:${head}:${tail}`;
}

export function clearPromptOptimizerCache(): void {
  distillCache.clear();
  packSyncCache.clear();
  parsedPackCache.clear();
}

export function getCachedDistilledRule(rule: EditorialRuleFile): string {
  const sig = computeSignature(rule);
  const existing = distillCache.get(rule.id);
  if (existing && existing.signature === sig) {
    return existing.value;
  }

  const distilled = distillRuleForAI(rule) || rule.content.trim();
  if (distillCache.size >= MAX_CACHE_ENTRIES) {
    const oldestKey = distillCache.keys().next().value;
    if (oldestKey !== undefined) distillCache.delete(oldestKey);
  }
  distillCache.set(rule.id, { signature: sig, value: distilled });
  return distilled;
}

export function getCachedDistilledRuleForMode(
  rule: EditorialRuleFile,
  mode: EditorialMode,
): string {
  const cacheKey = `${rule.id}::${mode}`;
  const sig = computeSignature(rule);
  const existing = distillCache.get(cacheKey);
  if (existing && existing.signature === sig) {
    return existing.value;
  }

  const distilled = distillRuleForMode(rule, mode) || distillRuleForAI(rule) || rule.content.trim();
  if (distillCache.size >= MAX_CACHE_ENTRIES) {
    const oldestKey = distillCache.keys().next().value;
    if (oldestKey !== undefined) distillCache.delete(oldestKey);
  }
  distillCache.set(cacheKey, { signature: sig, value: distilled });
  return distilled;
}

/**
 * Human-only newsroom administration SOPs & scorecards that add thousands of tokens
 * without improving draft writing quality. Retained in full inside `qa_audit` and UI.
 */
const ADMIN_ONLY_DOCS_FOR_LLM = new Set([
  '3.1_Production_Workflow.md',
  '3.6_Roles_Permissions_RACI.md',
  '3.7_Editorial_Sandbox_SOP.md',
  '6.1_KPIs_Metrics.md',
  '6.2_Performance_Report_Template.md',
  '6.3_Trust_Quality_Scorecard.md',
]);

/**
 * Ultra-lean writing whitelist for fast draft modes (`quick_post`, `short_video`).
 * Core sovereign & style rules already live in `00_AI_Policy_Pack.json`; only
 * format-defining docs are appended. Custom editor overrides always bypass this filter.
 */
const FAST_MODE_INCLUDED_CODES: Partial<Record<EditorialMode, Set<string>>> = {
  quick_post: new Set(['2.3', '2.4']),
  short_video: new Set(['2.4', '4.5', '7.2']),
  daily_briefing: new Set(['2.3', '2.4', '2.21']),
  social_thread: new Set(['2.3', '2.4', '2.21']),
  executive_memo: new Set(['2.3', '2.4', '2.21']),
};

/**
 * Docs already enforced by `00_AI_Policy_Pack.json`, dynamic angle directives, or
 * post-generation code checks (`policyGuardrails.ts`). Retained in full inside `qa_audit`.
 */
const DEDUPED_IN_DRAFTING_MODES = new Set([
  '00_Governance_Master_Index.md',
  '1.1_Strategy_Document.md',
  '1.2_Audience_Definition.md',
  '2.1_Editorial_Angles.md',
  '2.2_Headline_System.md',
  '2.5_Content_Review_Constitution.md',
  '2.6_AI_Production_Constitution.md',
  '2.7_AI_Human_Collaboration_Protocol.md',
  '2.8_Real_Event_Intake_SOP.md',
  '2.9_Evidence_Pack_Template.md',
  '2.10_Article_QA_Scorecard.md',
  '2.12_Red_Teaming_Protocol.md',
  '3.3_Decision_Playbook.md',
  '5.4_Editorial_Firewall_Sponsorship_Policy.md',
]);

const DRAFTING_MODES_WITH_DEDUP = new Set<EditorialMode>([
  'article',
  'debunk',
  'grey_zone',
  'foresight',
  'strategic_inference',
  'interview',
  'infographic',
  'explainer',
  'data_investigation',
  'comparative_brief',
  'document_digest',
  'editorial_opinion',
  'speech_analysis',
  'timeline',
  'profile',
  'podcast_script',
  'service_accountability',
]);

const LEGAL_TRIGGER_RE =
  /(قانون|قضاء|قضائي|محكمة|محاكمة|دعوى|تحقيق|اعتقال|توقيف|قذف|تشهير|قرينة البراءة|خصوصية|قاصر|معطيات شخصية|ملكية فكرية|حق الرد|تصحيح|سحب|محضر قضائي|خطاب الكراهية|السمعي البصري|المحكمة الدستورية|المجلس الدستوري|التقسيم الإقليمي|الولايات المستحدثة|(?:48|58|69)\s*ولاية|18-07|25-11|23-14|23-19|23-20|24-06|20-05|09-04|26-06|26-206|joradp|defamation|privacy|copyright|ip|onda|inapi|anirav|anpdp)/i;

const FALLBACK_OR_LOCAL_CRISIS_RE =
  /(كارثة|حريق|فيضان|زلزال|حادث|ضحايا|حصيلة|إضراب|أجور|تقاعد|سكن|قدرة شرائية|تأخر مشروع|إخفاق|خدمة عمومية|مدرسة|جامعة|بكالوريا|تراث|رياضة|مباراة|تحكيم|بطارية|علمي|تقني|ناشئ|لغة الخشب|بروتوكول|دستور|الأمازيغية|الذاكرة الوطنية|بيان رسمي)/i;

/**
 * Determines whether a governance doc should be skipped from the STATIC prompt prefix
 * (either because it's human-only admin, duplicated by 00_AI_Policy_Pack.json, or
 * conditionally routed into the dynamic suffix when actually relevant).
 */
export function shouldSkipDocInPrompt(
  rule: EditorialRuleFile,
  mode: EditorialMode,
): boolean {
  if (!rule.isDefault || rule.priority === 0) return false;
  if (rule.filename === '00_AI_Policy_Pack.json') return true;
  if (rule.filename === '00_Conflict_Resolution_Matrix.md' && mode !== 'qa_audit' && mode !== 'crisis_response') {
    return true;
  }
  if (mode !== 'qa_audit' && ADMIN_ONLY_DOCS_FOR_LLM.has(rule.filename)) {
    return true;
  }
  // 2.20 and 5.6 compact rules are already in 00_AI_Policy_Pack.json; full prose is routed dynamically only when triggered
  if (
    mode !== 'qa_audit' &&
    mode !== 'crisis_response' &&
    (rule.filename === '2.20_Universal_Topic_And_Register_Protocol.md' ||
      rule.filename === '5.6_Legislative_Reference_Matrix.md')
  ) {
    return true;
  }
  // Ultra-lean whitelist for fast writing modes
  const fastCodes = FAST_MODE_INCLUDED_CODES[mode];
  if (fastCodes) {
    const code = extractDocCode(rule);
    if (!code || !fastCodes.has(code)) {
      return true;
    }
  }
  // Skip duplicated review/admin/index docs in standard drafting modes (kept inside qa_audit & code checks)
  if (DRAFTING_MODES_WITH_DEDUP.has(mode) && DEDUPED_IN_DRAFTING_MODES.has(rule.filename)) {
    return true;
  }
  return false;
}

/**
 * Injects compact excerpts of 2.20 (META-FALLBACK / accountability / tone) or
 * 5.6 (Legislative Reference Matrix) strictly into the dynamic suffix ONLY when
 * the request is an unknown topic, local crisis, or legal-sensitive subject.
 */
export function buildConditionalDynamicRuleAddendum(
  rules: EditorialRuleFile[],
  mode: EditorialMode,
  detectedDossiersCount: number,
  userPromptText?: string,
): string {
  if (mode === 'qa_audit' || mode === 'crisis_response' || mode === 'quick_post') {
    return '';
  }
  const text = (userPromptText ?? '').trim();
  if (!text) return '';

  const chunks: string[] = [];

  if (detectedDossiersCount === 0 || FALLBACK_OR_LOCAL_CRISIS_RE.test(text)) {
    const doc220 = rules.find(
      (r) => r.enabled && r.filename === '2.20_Universal_Topic_And_Register_Protocol.md',
    );
    if (doc220) {
      const distilled = getCachedDistilledRule(doc220);
      if (distilled) {
        chunks.push(
          `### تفعيل البروتوكول الجامع للموضوع المستجد/اليومي (2.20)\n${distilled.slice(0, 7200)}`,
        );
      }
    }
  }

  if (LEGAL_TRIGGER_RE.test(text)) {
    const doc56 = rules.find(
      (r) => r.enabled && r.filename === '5.6_Legislative_Reference_Matrix.md',
    );
    if (doc56) {
      const distilled = getCachedDistilledRule(doc56);
      if (distilled) {
        chunks.push(
          `### المرجعيات التشريعية المفعّلة للطلب (5.6)\n${distilled.slice(0, 4800)}`,
        );
      }
    }
  }

  return chunks.join('\n\n');
}

function getParsedPack(rule: EditorialRuleFile): PolicyPackShape | null {
  const sig = computeSignature(rule);
  const cached = parsedPackCache.get(rule.id);
  if (cached && cached.signature === sig) {
    return cached.parsed;
  }
  let parsed: PolicyPackShape | null = null;
  try {
    parsed = JSON.parse(rule.content) as PolicyPackShape;
  } catch {
    parsed = null;
  }
  if (parsedPackCache.size >= 16) {
    const oldestKey = parsedPackCache.keys().next().value;
    if (oldestKey !== undefined) parsedPackCache.delete(oldestKey);
  }
  parsedPackCache.set(rule.id, { signature: sig, parsed });
  return parsed;
}

export function arePackAnd23ASynced(
  aiPolicyPack: EditorialRuleFile,
  standaloneLexicon: EditorialRuleFile,
): boolean {
  const key = `${aiPolicyPack.id}:${computeSignature(aiPolicyPack)}|${standaloneLexicon.id}:${computeSignature(standaloneLexicon)}`;
  const cached = packSyncCache.get(key);
  if (cached !== undefined) {
    return cached;
  }

  let synced = false;
  try {
    const packParsed = getParsedPack(aiPolicyPack);
    const extParsed = JSON.parse(standaloneLexicon.content) as {
      deterministic_guards?: unknown;
      domain_glossaries?: unknown;
    };
    synced =
      JSON.stringify(packParsed?.lexicon?.deterministic_guards ?? []) ===
        JSON.stringify(extParsed?.deterministic_guards ?? []) &&
      JSON.stringify(packParsed?.lexicon?.domain_glossaries ?? []) ===
        JSON.stringify(extParsed?.domain_glossaries ?? []);
  } catch {
    synced = false;
  }

  if (packSyncCache.size >= 16) {
    const oldestKey = packSyncCache.keys().next().value;
    if (oldestKey !== undefined) packSyncCache.delete(oldestKey);
  }
  packSyncCache.set(key, synced);
  return synced;
}

/**
 * Prioritizes mode-specific governance docs (e.g., 2.16/4.5 in debunk, 2.14 in article)
 * ahead of general reference docs so critical instructions are never truncated.
 */
export function orderRulesByPriorityForMode(
  rules: EditorialRuleFile[],
  mode: EditorialMode,
): EditorialRuleFile[] {
  const modeCodes = getModeSpecificDocCodes(mode);
  if (!modeCodes) {
    return [...rules].sort(compareEditorialRules);
  }

  const scoreRule = (r: EditorialRuleFile): number => {
    if (!r.isDefault || r.priority === 0) return 0; // Custom editor overrides first
    const code = extractDocCode(r);
    if (!code) return 4;
    if (modeCodes.has(code)) {
      // Put primary mode SOPs/prompts first within the mode tier
      if (['2.14', '2.15', '2.16', '2.17', '2.18', '2.20', '2.21', '4.5', '7.2', '3.5', '5.3', '5.6'].includes(code)) {
        return 1;
      }
      return 2;
    }
    if (code === '5.1' || code === '5.2' || code === '2.19') return 1.5;
    if (code === '00') return 3.5;
    return 3;
  };

  return [...rules].sort((a, b) => {
    const sa = scoreRule(a);
    const sb = scoreRule(b);
    if (sa !== sb) return sa - sb;
    return compareEditorialRules(a, b);
  });
}

export function hasForeignLanguageIntent(text?: string): boolean {
  if (!text) return false;
  const trimmed = text.trim();
  if (!trimmed) return false;
  if (/(ترجم|بالفرنسية|بالإنجليزية|بالانجليزية|فرنسي|إنجليزي|انجليزي|ثنائي اللغة|ثلاثي اللغة|translate|translation|français|francais|english|bilingual|trilingual)/i.test(trimmed)) {
    return true;
  }
  // Detect substantial Latin words (excluding short acronyms like AI/SEO/POST/TSGP/ONS)
  const latinWords = trimmed.match(/\b[a-zA-Zéèêëàâîïôùûüç]{5,}\b/g);
  return Boolean(latinWords && latinWords.length >= 2);
}

function tokenizeArabicAndLatin(text?: string): string[] {
  if (!text) return [];
  return text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s-]/gu, ' ')
    .split(/\s+/)
    .map((w) => w.replace(/^(ال|وال|بال|لل|فال|كال)/, '').trim())
    .filter((w) => w.length >= 3);
}

function countTokenOverlap(sourceText: string, tokens: string[]): number {
  if (!tokens.length || !sourceText) return 0;
  const lower = sourceText.toLowerCase();
  let score = 0;
  for (const tok of tokens) {
    if (lower.includes(tok)) score += 1;
  }
  return score;
}

/**
 * Purely static, mode-independent compact policy pack prefix for maximum LLM Prefix Caching.
 * Bulk regex patterns (72 LEX + 45 ADV) are intentionally omitted here because the
 * deterministic code engine enforces them post-generation at 0 tokens; only the highest-impact
 * core error rules stay in the static summary, while topic-matched guards are routed dynamically.
 */
export function buildStaticPolicyPackSummary(packRule: EditorialRuleFile): string {
  const parsed = getParsedPack(packRule);
  if (!parsed) {
    return getCachedDistilledRule(packRule);
  }

  const coreErrorGuards = (parsed.lexicon?.deterministic_guards ?? [])
    .filter((g) => g.severity === 'error' && g.pattern && (g.safe_swap || g.replacement))
    .slice(0, 10)
    .map((g) => `${g.id}: تجنب «${g.pattern}» ← «${g.safe_swap || g.replacement}»`);

  const compactDossiers = (parsed.strategic_dossiers ?? []).map((d) => ({
    c: d.code,
    n: d.name,
    inv: d.invariant,
    src: d.tier_a_sources,
  }));

  const meta = parsed.meta ?? {};
  const compactMeta = {
    v: meta.version,
    title: meta.title,
  };

  return JSON.stringify({
    meta: compactMeta,
    governance_priority: parsed.governance_priority,
    gate0_red_lines: parsed.gate0_red_lines,
    data_freshness_rule: parsed.data_freshness_rule,
    qa_gate: parsed.qa_gate,
    live_grounding_protocol: parsed.live_grounding_protocol,
    tier_a_sectoral_sources: parsed.tier_a_sectoral_sources,
    strategic_dossiers: compactDossiers,
    meta_fallback_protocol: (parsed.meta_fallback_protocol ?? []).map(
      (m) => `${m.axis ?? ''}: ${m.rule ?? ''}`,
    ),
    constructive_accountability_rules: (
      parsed.constructive_accountability_rules ?? []
    ).map((c) => `${c.pillar ?? ''}: ${c.requirement ?? ''}`),
    tone_registers: (parsed.tone_registers ?? []).map(
      (r) => `${r.register ?? ''} (${r.domains ?? ''}) — تجنب: ${r.avoid ?? ''}`,
    ),
    legislative_anchors: (parsed.legislative_anchors ?? []).map(
      (l) => `${l.topic ?? ''}: ${l.editorial_rule ?? ''}`,
    ),
    lexicon: {
      diplomatic: parsed.lexicon?.diplomatic,
      style_vocabulary: parsed.lexicon?.style_vocabulary,
      total_guards: parsed.lexicon?.deterministic_guards?.length ?? 0,
      advisory_checks_count: parsed.lexicon?.advisory_checks_count ?? 0,
      core_red_lines: coreErrorGuards,
    },
  });
}

/**
 * Builds the dynamic, topic-routed lexicon shard placed at the END of systemInstruction
 * so it never invalidates the static prefix cache.
 */
export function buildDynamicLexiconShard(
  packRule: EditorialRuleFile,
  options: {
    mode: EditorialMode;
    userPromptText?: string;
    detectedDossierCodes?: string[];
  },
): string {
  const parsed = getParsedPack(packRule);
  if (!parsed) return '';

  const isFastMode = options.mode === 'quick_post';
  const promptTokens = tokenizeArabicAndLatin(options.userPromptText);
  const dossierSet = new Set(options.detectedDossierCodes ?? []);

  // 1. Domain glossaries: pick top 2 highest-relevance domains
  const domains = parsed.lexicon?.domain_glossaries ?? [];
  const maxDomains = 2;
  const scoredDomains = domains
    .map((dom, idx) => {
      const hay = [
        dom.title ?? '',
        dom.dossier ?? '',
        ...(dom.entries ?? []).map((e) => `${e.concept ?? ''} ${e.approved_term ?? ''} ${(e.avoid_terms ?? []).join(' ')}`),
      ].join(' ');
      let score = countTokenOverlap(hay, promptTokens);
      if (dom.dossier && dossierSet.has(dom.dossier)) score += 6;
      return { dom, score, idx };
    })
    .sort((a, b) => (b.score !== a.score ? b.score - a.score : a.idx - b.idx));

  const selectedDomains = scoredDomains.slice(0, maxDomains).map(({ dom }) => ({
    domain: dom.title,
    dossier: dom.dossier,
    terms: (dom.entries ?? []).map((e) => ({
      c: e.concept,
      ok: e.approved_term,
      no: (e.avoid_terms ?? []).slice(0, 4),
    })),
  }));

  // 2. Contrast pairs: always included (key preserved), filtered by mode + dossier + topic overlap
  const allPairs = parsed.few_shot_contrast_pairs ?? [];
  const maxPairs = isFastMode ? 3 : 4;
  const scoredPairs = allPairs
    .map((pair, idx) => {
      const hay = `${pair.topic ?? ''} ${pair.mode ?? ''} ${pair.rejected_pattern ?? ''} ${pair.approved_pattern ?? ''}`;
      let score = countTokenOverlap(hay, promptTokens);
      if (pair.mode === options.mode) score += 5;
      for (const code of dossierSet) {
        if ((pair.topic ?? '').includes(code)) score += 6;
      }
      return { pair, score, idx };
    })
    .sort((a, b) => (b.score !== a.score ? b.score - a.score : a.idx - b.idx));

  const selectedPairs = scoredPairs.slice(0, maxPairs).map(({ pair }) => ({
    mode: pair.mode,
    topic: pair.topic,
    rejected: pair.rejected_pattern,
    approved: pair.approved_pattern,
  }));

  // 3. Trilingual matrix: included ONLY when foreign-language intent is detected
  const includeTrilingual = hasForeignLanguageIntent(options.userPromptText);
  let trilingualRows: Array<{ ar: string; fr: string; en: string; no: string }> | undefined;
  if (includeTrilingual) {
    const matrix = parsed.lexicon?.trilingual_matrix ?? [];
    const scoredTri = matrix
      .map((item, idx) => {
        const hay = `${item.domain ?? ''} ${item.ar ?? ''} ${item.fr ?? ''} ${item.en ?? ''}`;
        const score =
          countTokenOverlap(hay, promptTokens) +
          (item.domain === 'مؤسسات رسمية' || item.domain === 'المؤسسات الدستورية والضبط والتقسيم الإقليمي'
            ? 1
            : 0);
        return { item, score, idx };
      })
      .sort((a, b) => (b.score !== a.score ? b.score - a.score : a.idx - b.idx));
    trilingualRows = scoredTri.slice(0, isFastMode ? 12 : 24).map(({ item }) => ({
      ar: item.ar ?? '',
      fr: item.fr ?? '',
      en: item.en ?? '',
      no: item.forbidden_fr_en ?? '',
    }));
  }

  // 4. Topic-matched deterministic guards (top 5 relevant instead of dumping all 72 globally)
  const allGuards = parsed.lexicon?.deterministic_guards ?? [];
  const maxGuards = isFastMode ? 3 : 5;
  const matchedGuards = allGuards
    .filter((g) => g.pattern && (g.safe_swap || g.replacement))
    .map((g, idx) => {
      const hay = `${g.dossier ?? ''} ${g.pattern ?? ''} ${g.safe_swap ?? g.replacement ?? ''}`;
      let score = countTokenOverlap(hay, promptTokens);
      if (g.dossier && dossierSet.has(g.dossier)) score += 5;
      if (g.severity === 'error') score += 1;
      return { g, score, idx };
    })
    .filter(({ score }) => score >= 2)
    .sort((a, b) => (b.score !== a.score ? b.score - a.score : a.idx - b.idx))
    .slice(0, maxGuards)
    .map(({ g }) => `${g.id}: تجنب «${g.pattern}» ← «${g.safe_swap || g.replacement}»`);

  const shardPayload: Record<string, unknown> = {
    routed_domain_glossaries: selectedDomains,
    few_shot_contrast_pairs: selectedPairs,
  };
  if (matchedGuards.length > 0) {
    shardPayload.relevant_guards = matchedGuards;
  }
  if (trilingualRows && trilingualRows.length > 0) {
    shardPayload.trilingual_matrix = trilingualRows;
  }

  return JSON.stringify(shardPayload);
}
