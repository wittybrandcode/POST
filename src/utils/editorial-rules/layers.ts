import type {
  EditorialMode,
  EditorialRuleFile,
  GovernanceLayerId,
} from "../../types/editorial";

export const LAYER_METADATA: Record<
  GovernanceLayerId,
  { label: string; priority: number }
> = {
  '05_legal': { label: '05 · الطبقة القانونية والسيادية', priority: 1 },
  '02_editorial': { label: '02 · الطبقة التحريرية المركزية', priority: 2 },
  '03_operational': { label: '03 · الطبقة التشغيلية والصلاحيات', priority: 3 },
  '01_strategic': { label: '01 · الطبقة الاستراتيجية والجمهور', priority: 4 },
  '00_governance': { label: '00 · الفهرس الحاكم وحل التعارض', priority: 5 },
  '07_brand': { label: '07 · الهوية البصرية والتوكنز', priority: 6 },
  '04_visual': { label: '04 · طبقة الإنتاج البصري', priority: 7 },
  '06_analytical': { label: '06 · طبقة القياس والثقة', priority: 8 },
  custom: { label: 'ملفات مضافة يدوياً', priority: 0 },
};

export function classifyGovernanceLayer(relativePath: string): {
  layerId: GovernanceLayerId;
  layerLabel: string;
  priority: number;
} {
  const normalized = relativePath.replace(/\\/g, '/');
  let layerId: GovernanceLayerId = 'custom';
  if (normalized.startsWith('05_')) layerId = '05_legal';
  else if (normalized.startsWith('02_')) layerId = '02_editorial';
  else if (normalized.startsWith('03_')) layerId = '03_operational';
  else if (normalized.startsWith('01_')) layerId = '01_strategic';
  else if (normalized.startsWith('00_')) layerId = '00_governance';
  else if (normalized.startsWith('07_')) layerId = '07_brand';
  else if (normalized.startsWith('04_')) layerId = '04_visual';
  else if (normalized.startsWith('06_')) layerId = '06_analytical';

  const meta = LAYER_METADATA[layerId];
  return { layerId, layerLabel: meta.label, priority: meta.priority };
}

export function compareEditorialRules(
  a: Pick<EditorialRuleFile, 'priority' | 'relativePath'>,
  b: Pick<EditorialRuleFile, 'priority' | 'relativePath'>,
): number {
  if (a.priority !== b.priority) return a.priority - b.priority;
  return a.relativePath.localeCompare(b.relativePath, undefined, {
    numeric: true,
    sensitivity: 'base',
  });
}

const CORE_DOC_CODES = new Set([
  '00',
  '1.2',
  '2.0',
  '2.1',
  '2.2',
  '2.3',
  '2.4',
  '2.5',
  '2.19',
  '5.1',
  '5.2',
]);

const MODE_SPECIFIC_DOC_CODES: Record<EditorialMode, Set<string> | null> = {
  auto: null, // include full enabled governance set
  article: new Set(['1.1', '2.6', '2.7', '2.8', '2.9', '2.10', '2.12', '2.14', '3.3', '5.4', '5.5']),
  daily_briefing: new Set(['2.6', '2.10', '2.21']),
  quick_post: new Set(['2.6', '2.10']),
  crisis_response: new Set(['2.11', '3.5', '3.6', '5.3', '5.4', '5.5']),
  explainer: new Set(['1.1', '2.6', '2.10', '2.21', '5.6']),
  data_investigation: new Set(['1.1', '2.6', '2.7', '2.8', '2.9', '2.10', '2.12', '2.21', '5.5']),
  foresight: new Set(['1.1', '2.6', '2.7', '2.17', '3.3', '3.4']),
  strategic_inference: new Set(['1.1', '2.6', '2.7', '2.8', '2.9', '2.11', '2.13', '3.3']),
  grey_zone: new Set(['1.1', '2.6', '2.7', '2.8', '2.9', '2.15', '3.3', '5.5']),
  comparative_brief: new Set(['1.1', '2.6', '2.9', '2.10', '2.21']),
  debunk: new Set(['1.1', '2.6', '2.7', '2.8', '2.9', '2.10', '2.12', '2.16', '3.3', '4.5', '5.5']),
  qa_audit: new Set(['1.1', '2.6', '2.7', '2.8', '2.9', '2.10', '2.12', '2.13', '2.15', '2.21', '3.4', '3.6', '4.5', '5.3', '5.4', '5.5']),
  document_digest: new Set(['2.6', '2.9', '2.10', '2.21', '5.5', '5.6']),
  editorial_opinion: new Set(['1.1', '2.6', '2.10', '2.12', '2.21', '5.5', '5.6']),
  speech_analysis: new Set(['1.1', '2.6', '2.9', '2.10', '2.12', '2.21', '5.6']),
  timeline: new Set(['2.6', '2.9', '2.10', '2.21']),
  profile: new Set(['2.6', '2.9', '2.10', '2.21', '5.5', '5.6']),
  interview: new Set(['1.1', '2.6', '2.7', '2.8', '2.9', '2.10', '2.18', '7.2', '5.5']),
  social_thread: new Set(['2.6', '2.10', '2.21']),
  podcast_script: new Set(['1.1', '2.6', '2.10', '2.18', '2.21', '7.2']),
  short_video: new Set(['2.6', '2.10', '4.5', '7.2']),
  infographic: new Set(['2.6', '2.10', '4.1', '4.4', '4.5', '7.1', '7.2']),
  executive_memo: new Set(['2.6', '2.10', '2.21']),
  service_accountability: new Set(['1.1', '2.6', '2.9', '2.10', '2.20', '2.21', '5.5', '5.6']),
};

export function getModeSpecificDocCodes(mode: EditorialMode): Set<string> | null {
  return MODE_SPECIFIC_DOC_CODES[mode];
}

export function extractDocCode(rule: Pick<EditorialRuleFile, 'filename'>): string | null {
  if (rule.filename === '2.3A_Sovereign_Lexicon_Guardrails.json') {
    return '2.3';
  }
  const m = rule.filename.match(/^(00|\d+\.\d+)(?:_|-|$)/);
  return m ? m[1] : null;
}

export function selectContextRelevantRules(
  rules: EditorialRuleFile[],
  mode: EditorialMode,
): EditorialRuleFile[] {
  const enabled = rules.filter((r) => r.enabled && r.content.trim().length > 0);
  const modeCodes = MODE_SPECIFIC_DOC_CODES[mode];
  if (!modeCodes) {
    return [...enabled].sort(compareEditorialRules);
  }

  return enabled
    .filter((rule) => {
      // Always include custom rules and layer 00 governance (Master Index, Conflict Matrix, AI Policy Pack)
      if (!rule.isDefault || rule.priority === 0 || rule.layerId === '00_governance') {
        return true;
      }
      const code = extractDocCode(rule);
      if (!code) return false;
      return CORE_DOC_CODES.has(code) || modeCodes.has(code);
    })
    .sort(compareEditorialRules);
}

