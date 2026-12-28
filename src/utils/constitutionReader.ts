import type { EditorialRuleFile, GovernanceLayerId } from '../types/editorial';
import {
  extractDocCode,
  resolveEditorialDocFromCitation,
} from './editorialRules';
import {
  type InlineNode,
  parseMarkdownBlocksWithSpans,
} from './markdownParser';
import {
  findHighlightRanges,
  normalizeArabicWithMap,
  normalizeSearchQuery,
} from './search';

export interface ReaderTocItem {
  id: string;
  level: 2 | 3;
  text: string;
}

export interface ReaderSearchHit {
  rule: EditorialRuleFile;
  cleanTitle: string;
  docCode: string | null;
  matchCount: number;
  snippet: {
    before: string;
    match: string;
    after: string;
  } | null;
}

export interface ReaderDocMeta {
  version: string | null;
  lastReviewed: string | null;
  purpose: string | null;
  readingMinutes: number;
}

export interface ReaderLayerGroup {
  id: GovernanceLayerId;
  label: string;
  description: string;
  docs: EditorialRuleFile[];
}

export type ReaderFontSize = 'sm' | 'md' | 'lg';

const LAYER_DESCRIPTIONS: Record<GovernanceLayerId, string> = {
  '00_governance': 'الميثاق المرجعي الأعلى، أولويات الحسم، وحزمة السياسات المهيكلة.',
  '01_strategic': 'هوية المنصة الاستراتيجية وخصائص الجمهور المستهدف.',
  '02_editorial': 'الأسلوب اللغوي، القوالب، المعجم السيادي، وبروتوكولات التحليل والرأي.',
  '03_operational': 'ضوابط التنفيذ، إدارة الأزمات، الصلاحيات، وحوكمة الاستخدام.',
  '04_visual': 'معايير الهوية البصرية، الإخراج، والتحقق من الوسائط المركّبة.',
  '05_legal': 'الخطوط الحمراء، التحقق، التصحيح، التشهير، والمرجعيات التشريعية.',
  '06_analytical': 'مؤشرات الأداء والثقة والجودة التحريرية.',
  '07_brand': 'ملفات الهوية والعلامة البصرية ومصفوفة الألوان والخطوط.',
  custom: 'قواعد إضافية أُضيفت محلياً داخل غرفة التحرير.',
};

const LAYER_ORDER: GovernanceLayerId[] = [
  '00_governance',
  '01_strategic',
  '02_editorial',
  '05_legal',
  '03_operational',
  '04_visual',
  '06_analytical',
  '07_brand',
  'custom',
];

const READER_FONT_STORAGE_KEY = 'post_constitution_reader_font_v1';

export function loadReaderFontSize(): ReaderFontSize {
  try {
    const raw = window.localStorage.getItem(READER_FONT_STORAGE_KEY);
    if (raw === 'sm' || raw === 'md' || raw === 'lg') return raw;
  } catch {
    // ignore storage errors
  }
  return 'md';
}

export function saveReaderFontSize(size: ReaderFontSize): void {
  try {
    window.localStorage.setItem(READER_FONT_STORAGE_KEY, size);
  } catch {
    // ignore storage errors
  }
}

export function flattenInlineText(nodes: InlineNode[]): string {
  return nodes
    .map((node) => {
      if (node.type === 'text' || node.type === 'code') return node.text;
      if (node.type === 'link') return node.text;
      return flattenInlineText(node.children);
    })
    .join('');
}

export function slugifyHeading(text: string, index: number): string {
  const cleaned = text
    .trim()
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s-]/gu, '')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 48);
  return cleaned ? `sec-${index}-${cleaned}` : `sec-${index}`;
}

export function getCleanReaderTitle(rule: Pick<EditorialRuleFile, 'title' | 'filename'>): string {
  let title = rule.title
    .replace(/^الخط التحريري بتوجه الدولة الجزائرية\s*[-—:]\s*/i, '')
    .replace(/^وثيقة\s*:\s*/i, '')
    .trim();

  // Drop trailing duplicate parenthetical English filename noise only if long
  if (title.length > 52) {
    title = title.replace(/\s*\([A-Za-z0-9\s,&/+-]{12,}\)\s*$/, '').trim();
  }

  return title || rule.filename;
}

export function getReaderDocCode(rule: Pick<EditorialRuleFile, 'filename'>): string | null {
  const lower = rule.filename.toLowerCase();
  if (lower === '2.3a_sovereign_lexicon_guardrails.json') return '2.3A';
  if (lower === '00_ai_policy_pack.json') return '00-P';
  if (lower === '00_conflict_resolution_matrix.md') return '00-C';
  if (lower === '00_governance_master_index.md') return '00';
  return extractDocCode(rule);
}

function stripMarkdownInlineFormatting(text: string): string {
  return text
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/`([^`]*)`/g, '$1')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/\*([^*]+)\*/g, '$1')
    .replace(/\s+/g, ' ')
    .trim();
}

function normalizeTitleCompare(text: string): string {
  return stripMarkdownInlineFormatting(text)
    .replace(/\([^)]*[A-Za-z][^)]*\)/g, '')
    .replace(/[\s—–:\-.,،/]+/g, ' ')
    .trim()
    .toLowerCase();
}

export function isLeadingDuplicateTitle(
  headingText: string,
  cleanTitle: string,
): boolean {
  const normHeading = normalizeTitleCompare(headingText);
  const normTitle = normalizeTitleCompare(cleanTitle);
  if (!normHeading || !normTitle) return false;
  return (
    normHeading === normTitle ||
    normHeading.startsWith(normTitle) ||
    normTitle.startsWith(normHeading)
  );
}

export function isDocMetadataParagraph(plainText: string): boolean {
  const cleaned = stripMarkdownInlineFormatting(plainText);
  if (!cleaned) return false;
  const metaLabels = [
    'الإصدار:',
    'تاريخ آخر مراجعة:',
    'دورية المراجعة:',
    'التصنيف:',
    'الغرض:',
    'المالك:',
  ];
  const hitCount = metaLabels.filter((label) => cleaned.includes(label)).length;
  return hitCount >= 2;
}

export function extractMarkdownToc(
  markdown: string,
  cleanTitle?: string,
): ReaderTocItem[] {
  const blocks = parseMarkdownBlocksWithSpans(markdown);
  const toc: ReaderTocItem[] = [];
  blocks.forEach(({ block }, idx) => {
    if (block.type === 'heading' && (block.level === 2 || block.level === 3)) {
      const text = flattenInlineText(block.children).trim();
      if (!text) return;
      if (
        block.level === 2 &&
        idx <= 2 &&
        cleanTitle &&
        isLeadingDuplicateTitle(text, cleanTitle)
      ) {
        return;
      }
      toc.push({
        id: slugifyHeading(text, idx),
        level: block.level,
        text,
      });
    }
  });
  return toc;
}

export function extractRuleMetadata(rule: EditorialRuleFile): ReaderDocMeta {
  const isJson = rule.filename.toLowerCase().endsWith('.json');
  const cleanTitle = getCleanReaderTitle(rule);
  if (isJson) {
    try {
      const parsed = JSON.parse(rule.content) as {
        meta?: { version?: string; last_reviewed?: string; title?: string; description?: string };
        version?: string;
        last_reviewed?: string;
        title?: string;
        description?: string;
      };
      const version = parsed.meta?.version ?? parsed.version ?? null;
      const lastReviewed =
        parsed.meta?.last_reviewed ?? parsed.last_reviewed ?? null;
      const rawPurpose =
        parsed.meta?.description ??
        parsed.description ??
        parsed.meta?.title ??
        parsed.title ??
        null;
      const cleanedPurpose = rawPurpose
        ? stripMarkdownInlineFormatting(String(rawPurpose))
        : null;
      const purpose =
        cleanedPurpose && !isLeadingDuplicateTitle(cleanedPurpose, cleanTitle)
          ? cleanedPurpose
          : null;
      const approxMinutes = Math.max(
        2,
        Math.min(20, Math.round(rule.content.length / 6500)),
      );
      return {
        version: version ? String(version) : null,
        lastReviewed: lastReviewed ? String(lastReviewed) : null,
        purpose,
        readingMinutes: approxMinutes,
      };
    } catch {
      return {
        version: null,
        lastReviewed: null,
        purpose: null,
        readingMinutes: 1,
      };
    }
  }

  const head = rule.content.slice(0, 1400);
  const versionMatch = head.match(/\*\*الإصدار:\*\*\s*([^\n*]+)/);
  const reviewedMatch = head.match(/\*\*تاريخ آخر مراجعة:\*\*\s*([0-9]{4}-[0-9]{2}-[0-9]{2})/);
  const purposeMatch = head.match(/\*\*الغرض:\*\*\s*([^\n]+)/);
  const words = rule.content
    .replace(/[#|`>*_-]+/g, ' ')
    .split(/\s+/)
    .filter(Boolean).length;

  return {
    version: versionMatch ? stripMarkdownInlineFormatting(versionMatch[1]) : null,
    lastReviewed: reviewedMatch ? reviewedMatch[1].trim() : null,
    purpose: purposeMatch ? stripMarkdownInlineFormatting(purposeMatch[1]) : null,
    readingMinutes: Math.max(1, Math.round(words / 180)),
  };
}

export function groupRulesByLayer(rules: EditorialRuleFile[]): ReaderLayerGroup[] {
  const map = new Map<GovernanceLayerId, { label: string; docs: EditorialRuleFile[] }>();

  for (const rule of rules) {
    const existing = map.get(rule.layerId);
    if (existing) {
      existing.docs.push(rule);
    } else {
      map.set(rule.layerId, {
        label: rule.layerLabel,
        docs: [rule],
      });
    }
  }

  const groups: ReaderLayerGroup[] = [];
  for (const id of LAYER_ORDER) {
    const bucket = map.get(id);
    if (!bucket || bucket.docs.length === 0) continue;
    groups.push({
      id,
      label: bucket.label,
      description: LAYER_DESCRIPTIONS[id] ?? '',
      docs: [...bucket.docs].sort((a, b) =>
        a.filename.localeCompare(b.filename, 'en', { numeric: true }),
      ),
    });
  }
  return groups;
}

export function getFlatOrderedReaderDocs(rules: EditorialRuleFile[]): EditorialRuleFile[] {
  return groupRulesByLayer(rules).flatMap((g) => g.docs);
}

export function getPreviousAndNextRules(
  orderedDocs: EditorialRuleFile[],
  activeRuleId: string | null,
): { prev: EditorialRuleFile | null; next: EditorialRuleFile | null } {
  if (!activeRuleId) return { prev: null, next: orderedDocs[0] ?? null };
  const idx = orderedDocs.findIndex((r) => r.id === activeRuleId);
  if (idx === -1) return { prev: null, next: null };
  return {
    prev: idx > 0 ? orderedDocs[idx - 1] : null,
    next: idx < orderedDocs.length - 1 ? orderedDocs[idx + 1] : null,
  };
}

export function extractRelatedRules(
  rule: EditorialRuleFile,
  allRules: EditorialRuleFile[],
  maxItems = 6,
): EditorialRuleFile[] {
  const refs = new Set<string>();
  const refPatterns = [
    /editorial-doc:\/\/([A-Za-z0-9_./-]+)/g,
    /`(?:[0-7]{2}_[A-Za-z_]+\/)?([0-7]\.\d{1,2}A?_[A-Za-z0-9_.-]+\.(?:md|json))`/g,
    /`(00_[A-Za-z0-9_.-]+\.(?:md|json))`/g,
  ];
  for (const re of refPatterns) {
    for (const m of rule.content.matchAll(re)) {
      if (m[1]) refs.add(m[1]);
    }
  }

  const found: EditorialRuleFile[] = [];
  const seenIds = new Set<string>([rule.id]);

  for (const ref of refs) {
    const resolved = resolveEditorialDocFromCitation(`editorial-doc://${ref}`, allRules);
    if (resolved && !seenIds.has(resolved.id)) {
      seenIds.add(resolved.id);
      found.push(resolved);
      if (found.length >= maxItems) break;
    }
  }

  return found;
}

function buildSearchablePlainText(rule: EditorialRuleFile): string {
  if (!rule.filename.toLowerCase().endsWith('.json')) {
    return rule.content
      .replace(/```[\s\S]*?```/g, ' ')
      .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
      .replace(/[#>*`|]+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }

  try {
    const parsed = JSON.parse(rule.content) as unknown;
    const chunks: string[] = [];
    const walk = (val: unknown) => {
      if (typeof val === 'string') {
        if (val.length > 1) chunks.push(val);
      } else if (Array.isArray(val)) {
        for (const item of val) walk(item);
      } else if (val && typeof val === 'object') {
        for (const v of Object.values(val as Record<string, unknown>)) walk(v);
      }
    };
    walk(parsed);
    return chunks.join(' · ');
  } catch {
    return rule.content.slice(0, 4000);
  }
}

export function searchConstitutionDocs(
  rules: EditorialRuleFile[],
  rawQuery: string,
  maxResults = 24,
): ReaderSearchHit[] {
  const normQuery = normalizeSearchQuery(rawQuery);
  if (!normQuery) return [];

  const hits: ReaderSearchHit[] = [];

  for (const rule of rules) {
    const cleanTitle = getCleanReaderTitle(rule);
    const docCode = getReaderDocCode(rule);
    const titleMatchCount = findHighlightRanges(
      `${docCode ?? ''} ${cleanTitle} ${rule.title}`,
      rawQuery,
      20,
    ).length;

    const plain = buildSearchablePlainText(rule);
    const { normalized, origIndices } = normalizeArabicWithMap(plain);
    const firstIdx = normalized.indexOf(normQuery);

    let bodyCount = 0;
    let snippet: ReaderSearchHit['snippet'] = null;

    if (firstIdx !== -1) {
      let cursor = firstIdx;
      while (cursor !== -1 && bodyCount < 50) {
        bodyCount += 1;
        cursor = normalized.indexOf(normQuery, cursor + normQuery.length);
      }

      const origStart = origIndices[firstIdx] ?? 0;
      const origEndIdx = Math.min(
        origIndices.length - 1,
        firstIdx + normQuery.length - 1,
      );
      const origEnd = (origIndices[origEndIdx] ?? origStart) + 1;
      const ctxStart = Math.max(0, origStart - 56);
      const ctxEnd = Math.min(plain.length, origEnd + 92);

      snippet = {
        before: `${ctxStart > 0 ? '…' : ''}${plain.slice(ctxStart, origStart)}`,
        match: plain.slice(origStart, origEnd),
        after: `${plain.slice(origEnd, ctxEnd)}${ctxEnd < plain.length ? '…' : ''}`,
      };
    }

    const score = titleMatchCount * 10 + bodyCount;
    if (score > 0) {
      hits.push({
        rule,
        cleanTitle,
        docCode,
        matchCount: titleMatchCount + bodyCount,
        snippet,
      });
    }
  }

  return hits
    .sort((a, b) => b.matchCount - a.matchCount)
    .slice(0, maxResults);
}

export interface ReaderLexiconEntry {
  concept: string;
  approved_term: string;
  avoid_terms: string[];
  context_rule: string;
  exception_rule: string;
}

export interface ReaderLexiconDomain {
  domain_id: string;
  title: string;
  dossier: string;
  ref: string;
  entries: ReaderLexiconEntry[];
}

export interface ReaderTrilingualItem {
  id: string;
  domain: string;
  ar: string;
  fr: string;
  en: string;
  forbidden_fr_en?: string;
}

export interface ReaderGuardItem {
  id: string;
  ref: string;
  severity: string;
  pattern: string;
  safe_swap?: string;
  replacement?: string;
  reason?: string;
}

export interface ReaderContrastPair {
  mode: string;
  topic: string;
  rejected_pattern: string;
  approved_pattern: string;
  why?: string;
}

export interface ReaderLexiconData {
  version: string;
  domains: ReaderLexiconDomain[];
  trilingual: ReaderTrilingualItem[];
  guards: ReaderGuardItem[];
  contrastPairs: ReaderContrastPair[];
}

export function parseLexiconForReader(content: string): ReaderLexiconData | null {
  try {
    const raw = JSON.parse(content) as Record<string, unknown>;
    if (!Array.isArray(raw.domain_glossaries)) return null;
    const meta = (raw.meta as Record<string, unknown> | undefined) ?? {};
    return {
      version: String(meta.version ?? raw.version ?? ''),
      domains: (raw.domain_glossaries as ReaderLexiconDomain[]) ?? [],
      trilingual: (raw.trilingual_equivalence_matrix as ReaderTrilingualItem[]) ?? [],
      guards: (raw.deterministic_guards as ReaderGuardItem[]) ?? [],
      contrastPairs: (raw.few_shot_contrast_pairs as ReaderContrastPair[]) ?? [],
    };
  } catch {
    return null;
  }
}

export interface ReaderColorSwatch {
  token: string;
  value: string;
  usage: string;
}

export interface ReaderTokenRow {
  category: string;
  token: string;
  value: string;
  usage: string;
}

export function parseDesignTokensForReader(content: string): {
  swatches: ReaderColorSwatch[];
  rows: ReaderTokenRow[];
} | null {
  try {
    const raw = JSON.parse(content) as { tokens?: Record<string, unknown> };
    if (!raw.tokens || typeof raw.tokens !== 'object') return null;
    const swatches: ReaderColorSwatch[] = [];
    const rows: ReaderTokenRow[] = [];
    const walk = (obj: Record<string, unknown>, prefix: string[]) => {
      for (const [k, v] of Object.entries(obj)) {
        if (v && typeof v === 'object' && 'value' in (v as Record<string, unknown>)) {
          const entry = v as { value: unknown; usage?: unknown };
          const token = [...prefix, k].join('.');
          const value = String(entry.value ?? '');
          const usage = String(entry.usage ?? '');
          if (/^#[0-9a-fA-F]{3,8}$/.test(value)) {
            swatches.push({ token, value, usage });
          } else {
            rows.push({ category: prefix[0] ?? 'عام', token, value, usage });
          }
        } else if (v && typeof v === 'object' && !Array.isArray(v)) {
          walk(v as Record<string, unknown>, [...prefix, k]);
        }
      }
    };
    walk(raw.tokens, []);
    return { swatches, rows };
  } catch {
    return null;
  }
}

export function countConstitutionSummary(rules: EditorialRuleFile[]): {
  totalDocs: number;
  domainCount: number;
  trilingualCount: number;
  guardCount: number;
  contrastCount: number;
} {
  const lexiconRule = rules.find(
    (r) => r.filename === '2.3A_Sovereign_Lexicon_Guardrails.json',
  );
  const parsed = lexiconRule ? parseLexiconForReader(lexiconRule.content) : null;
  return {
    totalDocs: rules.length,
    domainCount: parsed?.domains.length ?? 0,
    trilingualCount: parsed?.trilingual.length ?? 0,
    guardCount: parsed?.guards.length ?? 0,
    contrastCount: parsed?.contrastPairs.length ?? 0,
  };
}
