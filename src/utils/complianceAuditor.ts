import type {
  AttachedEditorialDocument,
  DetectedDossierMatch,
  EditorialRuleFile,
} from '../types/editorial';
import { analyzeArabicNewsroomCraft } from './arabicCraftAnalyzer';
import { resolveEditorialDocFromCitation } from './editorialRules';
import {
  computeArticleQaScore,
  detectStrategicDossiers,
  extractCompiledLexiconGuards,
  runDeterministicPolicyGuardrails,
} from './policyGuardrails';
import { computeLineDiff, type TextDiffResult } from './textDiff';

export type ComplianceSeverity = 'error' | 'warn' | 'info';

export type ComplianceCategory =
  | 'redline'
  | 'lexicon'
  | 'accuracy'
  | 'independence'
  | 'craft';

export type ComplianceVerdict = 'aligned' | 'review' | 'non_compliant';

export type BuiltInComplianceProfileId =
  | 'broadcast_intl'
  | 'breaking_live'
  | 'official_agency'
  | 'morning_radio'
  | 'investigative_long'
  | 'diplomatic_geo'
  | 'economic_brief'
  | 'legislative_legal'
  | 'digital_social'
  | 'factcheck_debunk'
  | 'print_opinion'
  | 'sports_cultural'
  | 'judicial_crime'
  | 'health_science';

export type ComplianceProfileId = BuiltInComplianceProfileId | (string & {});

export type ComplianceProfileCategoryId =
  | 'custom'
  | 'news_broadcast'
  | 'analysis_investigation'
  | 'digital_specialized'
  | 'sensitive_desks';

export interface ComplianceProfileCategoryMeta {
  id: ComplianceProfileCategoryId;
  labelAr: string;
}

export const COMPLIANCE_PROFILE_CATEGORIES: readonly ComplianceProfileCategoryMeta[] = [
  { id: 'custom', labelAr: 'امتثالاتك المخصّصة' },
  { id: 'news_broadcast', labelAr: 'الأخبار والبث المباشر' },
  { id: 'analysis_investigation', labelAr: 'التحليل والاستقصاء والتشريع' },
  { id: 'digital_specialized', labelAr: 'المنصات والزوايا المتخصصة' },
  { id: 'sensitive_desks', labelAr: 'الملفات الحساسة والعلمية' },
];

export interface ComplianceProfileDefinition {
  id: ComplianceProfileId;
  labelAr: string;
  shortLabelAr: string;
  descriptionAr: string;
  categoryId: ComplianceProfileCategoryId;
  weights: Record<ComplianceCategory, number>;
  warnPenalty: number;
  errorPenalty: number;
  isCustom?: boolean;
  /** Optional user-defined phrases flagged whenever auditing under this profile. */
  forbiddenPhrases?: string[];
  /** Optional severity assigned to custom forbidden phrase hits. */
  customPhraseSeverity?: 'warn' | 'error';
  /** Optional guidance note shown next to custom hits. */
  guidanceNoteAr?: string;
}

export const DEFAULT_COMPLIANCE_PROFILE_ID: BuiltInComplianceProfileId = 'broadcast_intl';

export const COMPLIANCE_PROFILES: readonly ComplianceProfileDefinition[] = [
  // News & Broadcast
  {
    id: 'broadcast_intl',
    labelAr: 'قناة إخبارية دولية',
    shortLabelAr: 'قناة دولية',
    descriptionAr: 'توازن بين الخطوط الحمراء والرصانة التحليلية وسرعة الإيقاع التلفزيوني.',
    categoryId: 'news_broadcast',
    weights: {
      redline: 30,
      lexicon: 20,
      accuracy: 20,
      independence: 15,
      craft: 15,
    },
    warnPenalty: 4,
    errorPenalty: 15,
  },
  {
    id: 'breaking_live',
    labelAr: 'عاجل وبث مباشر (2.22)',
    shortLabelAr: 'عاجل مباشر',
    descriptionAr: 'تشديد على التحقق الأولي وضبط الحصيلة وتوقيت الخبر ومنع التهويل في الشريط العاجل.',
    categoryId: 'news_broadcast',
    weights: {
      redline: 30,
      lexicon: 15,
      accuracy: 35,
      independence: 10,
      craft: 10,
    },
    warnPenalty: 5,
    errorPenalty: 18,
  },
  {
    id: 'official_agency',
    labelAr: 'نشرة / وكالة رسمية',
    shortLabelAr: 'وكالة رسمية',
    descriptionAr: 'تشديد أعلى على المصطلح السيادي والمرجعية القانونية ودقة الإسناد الرسمي.',
    categoryId: 'news_broadcast',
    weights: {
      redline: 35,
      lexicon: 25,
      accuracy: 25,
      independence: 10,
      craft: 5,
    },
    warnPenalty: 6,
    errorPenalty: 18,
  },
  {
    id: 'morning_radio',
    labelAr: 'نشرة إذاعية / موجز صوتي',
    shortLabelAr: 'موجز إذاعي',
    descriptionAr: 'أولوية للإيجاز وسلاسة الإلقاء الصوتي مع الحفاظ على دقة المصطلح والأرقام الأساسية.',
    categoryId: 'news_broadcast',
    weights: {
      redline: 25,
      lexicon: 15,
      accuracy: 25,
      independence: 10,
      craft: 25,
    },
    warnPenalty: 4,
    errorPenalty: 15,
  },

  // Analysis & Investigation
  {
    id: 'investigative_long',
    labelAr: 'تحقيق استقصائي معمّق',
    shortLabelAr: 'استقصائي',
    descriptionAr: 'تركيز صارم على الإسناد الوثائقي وحق الرد وفصل الوقائع عن الفرضيات.',
    categoryId: 'analysis_investigation',
    weights: {
      redline: 25,
      lexicon: 15,
      accuracy: 35,
      independence: 15,
      craft: 10,
    },
    warnPenalty: 5,
    errorPenalty: 18,
  },
  {
    id: 'diplomatic_geo',
    labelAr: 'تحليل دبلوماسي وجيوسياسي',
    shortLabelAr: 'دبلوماسي',
    descriptionAr: 'أقصى تشديد على ثوابت السيادة والمادتين 31 و91 ودقة المصطلحات الدولية.',
    categoryId: 'analysis_investigation',
    weights: {
      redline: 35,
      lexicon: 25,
      accuracy: 20,
      independence: 15,
      craft: 5,
    },
    warnPenalty: 6,
    errorPenalty: 20,
  },
  {
    id: 'economic_brief',
    labelAr: 'تحليل اقتصادي ومالي',
    shortLabelAr: 'تحليل اقتصادي',
    descriptionAr: 'أولوية قصوى لتواريخ النشرات والأرقام وسنة الأساس وأسعار الصرف المرجعية.',
    categoryId: 'analysis_investigation',
    weights: {
      redline: 20,
      lexicon: 20,
      accuracy: 35,
      independence: 15,
      craft: 10,
    },
    warnPenalty: 5,
    errorPenalty: 14,
  },
  {
    id: 'legislative_legal',
    labelAr: 'قراءة قانونية وتشريعية (5.6)',
    shortLabelAr: 'قانوني وتشريعي',
    descriptionAr: 'فحص دقيق لأرقام القوانين والمراسيم والجريدة الرسمية والتمييز بين الناسخ والمنسوخ.',
    categoryId: 'analysis_investigation',
    weights: {
      redline: 30,
      lexicon: 25,
      accuracy: 35,
      independence: 5,
      craft: 5,
    },
    warnPenalty: 6,
    errorPenalty: 18,
  },

  // Digital & Specialized Desks
  {
    id: 'digital_social',
    labelAr: 'محتوى رقمي ومنصات',
    shortLabelAr: 'محتوى رقمي',
    descriptionAr: 'وزن أعلى للإيجاز وجودة الصياغة وحفظ القيود الاحترازية مع صون الخطوط الحمراء.',
    categoryId: 'digital_specialized',
    weights: {
      redline: 25,
      lexicon: 15,
      accuracy: 20,
      independence: 15,
      craft: 25,
    },
    warnPenalty: 4,
    errorPenalty: 15,
  },
  {
    id: 'factcheck_debunk',
    labelAr: 'تحقّق وتفكيك شائعات',
    shortLabelAr: 'تحقّق وتفكيك',
    descriptionAr: 'أعلى وزن للدقة والأدلة الموثقة وتاريخ النشر وكشف المصادر الملتبسة.',
    categoryId: 'digital_specialized',
    weights: {
      redline: 25,
      lexicon: 15,
      accuracy: 40,
      independence: 10,
      craft: 10,
    },
    warnPenalty: 5,
    errorPenalty: 18,
  },
  {
    id: 'print_opinion',
    labelAr: 'عمود ومقال رأي رصين',
    shortLabelAr: 'مقال رأي',
    descriptionAr: 'احترام حرية التحليل وجودة الأسلوب مع بقاء الخطوط الحمراء والتمييز بين الرأي والخبر.',
    categoryId: 'digital_specialized',
    weights: {
      redline: 30,
      lexicon: 20,
      accuracy: 15,
      independence: 15,
      craft: 20,
    },
    warnPenalty: 4,
    errorPenalty: 16,
  },
  {
    id: 'sports_cultural',
    labelAr: 'رياضة وثقافة ومجتمع',
    shortLabelAr: 'رياضة وثقافة',
    descriptionAr: 'الفصل بين التنافس الرياضي والسياسة، ورصانة اللغة، وتفادي الإثارة والكليشيهات.',
    categoryId: 'digital_specialized',
    weights: {
      redline: 25,
      lexicon: 20,
      accuracy: 20,
      independence: 10,
      craft: 25,
    },
    warnPenalty: 4,
    errorPenalty: 15,
  },

  // Sensitive Desks
  {
    id: 'judicial_crime',
    labelAr: 'عدالة وجريمة ووقائع أمنية',
    shortLabelAr: 'عدالة وأمن',
    descriptionAr: 'تشديد مطلق على قرينة البراءة وسرية التحقيق وعدم كشف هوية الضحايا أو القُصّر.',
    categoryId: 'sensitive_desks',
    weights: {
      redline: 35,
      lexicon: 15,
      accuracy: 35,
      independence: 10,
      craft: 5,
    },
    warnPenalty: 6,
    errorPenalty: 20,
  },
  {
    id: 'health_science',
    labelAr: 'صحة وعلوم ومناخ',
    shortLabelAr: 'صحة وعلوم',
    descriptionAr: 'التحقق من المراجع العلمية والأرقام والإحصاءات وتجنب الوعود الطبية أو التهويل.',
    categoryId: 'sensitive_desks',
    weights: {
      redline: 20,
      lexicon: 15,
      accuracy: 40,
      independence: 15,
      craft: 10,
    },
    warnPenalty: 5,
    errorPenalty: 16,
  },
];

export const COMPLIANCE_PROFILE_MAP: Record<string, ComplianceProfileDefinition> =
  Object.fromEntries(COMPLIANCE_PROFILES.map((p) => [p.id, p]));

export interface ComplianceViolationItem {
  id: string;
  severity: ComplianceSeverity;
  category: ComplianceCategory;
  ruleRef: string;
  resolvedDocId: string | null;
  resolvedDocTitle: string | null;
  matchedText?: string;
  reason: string;
  recommendation: string;
  /** Optional deterministic plain-text replacement safe for one-click auto-fix. */
  safeSwap?: string;
}

const DETERMINISTIC_SAFE_SWAPS: Record<string, string> = {
  'LEX-001': 'مراجعة حسابات المصالح',
  'LEX-002': 'إعادة تموضع استراتيجي',
  'LEX-003': 'وفق المعطيات الرسمية المعلنة',
  'LEX-004': 'محوري',
  'LEX-005': 'إقليم خاضع لتصفية الاستعمار وفق قرارات الأمم المتحدة',
};

const PLACEHOLDER_OR_INSTRUCTION_RE =
  /\((?:اسم|الجهة|القيمة|التاريخ|المصدر|المكان|النسبة|الفترة)[^)]*\)|^(?:ابدأ|احذف|أضف|تحقق|انسب|حدد|فصل)\s+/u;

function resolveGuardSafeSwap(
  guardId: string,
  guardSafeSwap?: string,
): string | undefined {
  const candidate =
    guardSafeSwap?.trim() || DETERMINISTIC_SAFE_SWAPS[guardId]?.trim() || '';
  if (!candidate || PLACEHOLDER_OR_INSTRUCTION_RE.test(candidate)) {
    return undefined;
  }
  return candidate;
}

export interface ComplianceCriterionItem {
  id: string;
  label: string;
  weight: number;
  score: number;
  outOf10: number;
  note: string;
}

export interface ComplianceAuditReport {
  alignmentScore: number;
  verdict: ComplianceVerdict;
  verdictLabelAr: string;
  profileId?: ComplianceProfileId;
  profileLabelAr?: string;
  wordCount: number;
  analyzedSourceLabel: string;
  errorCount: number;
  warningCount: number;
  infoCount: number;
  detectedDossiers: DetectedDossierMatch[];
  violations: ComplianceViolationItem[];
  criteria: ComplianceCriterionItem[];
  craftScore: number;
  craftNotes: string[];
  checkedGuardsCount: number;
  auditedAt: number;
}

interface DynamicFactEntry {
  id: string;
  subject_ar: string;
  canonical_statement_ar: string;
  forbidden_stale_patterns: string[];
  source_ref: string;
  status?: string;
}

const SEVERITY_ORDER: Record<ComplianceSeverity, number> = {
  error: 0,
  warn: 1,
  info: 2,
};

function classifyFindingCategory(
  id: string,
  severity: 'error' | 'warn',
): ComplianceCategory {
  if (id === 'COI-001') return 'independence';
  if (
    id === 'QUANT-001' ||
    id === 'FRESH-001' ||
    id === 'CLEAN-001' ||
    id.startsWith('FACT-') ||
    id === 'LEX-079' ||
    id === 'LEX-080'
  ) {
    return 'accuracy';
  }
  if (severity === 'error') return 'redline';
  return 'lexicon';
}

function resolveDocRefMeta(
  ref: string,
  rules?: EditorialRuleFile[],
): { docId: string | null; docTitle: string | null } {
  if (!rules || rules.length === 0) {
    return { docId: null, docTitle: null };
  }
  const codeMatch = ref.match(/\b([0-7]\.\d{1,2}A?|00(?:\.4)?)\b/);
  const candidate = codeMatch ? `editorial-doc://${codeMatch[1]}` : `editorial-doc://${ref}`;
  const doc = resolveEditorialDocFromCitation(candidate, rules);
  return {
    docId: doc?.id ?? null,
    docTitle: doc?.title ?? null,
  };
}

function extractDynamicFactsFromRules(rules: EditorialRuleFile[]): DynamicFactEntry[] {
  const dfRule = rules.find((r) => r.filename === '00_Dynamic_Facts.json');
  if (!dfRule?.content) return [];
  try {
    const parsed = JSON.parse(dfRule.content) as { facts?: unknown };
    if (!Array.isArray(parsed?.facts)) return [];
    return parsed.facts.filter((item): item is DynamicFactEntry => {
      if (!item || typeof item !== 'object') return false;
      const obj = item as Partial<DynamicFactEntry>;
      return (
        typeof obj.id === 'string' &&
        typeof obj.subject_ar === 'string' &&
        typeof obj.canonical_statement_ar === 'string' &&
        Array.isArray(obj.forbidden_stale_patterns)
      );
    });
  } catch {
    return [];
  }
}

export function buildExternalAuditSourceText(
  pastedText: string,
  attachments: AttachedEditorialDocument[] = [],
): { combinedText: string; sourceLabel: string } {
  const cleanPasted = pastedText.trim();
  const textAttachments = attachments.filter((doc) => doc.text.trim().length > 0);
  const parts: string[] = [];

  if (cleanPasted) {
    parts.push(cleanPasted);
  }
  for (const doc of textAttachments) {
    parts.push(doc.text.trim());
  }

  let sourceLabel = 'نص مُلصق';
  if (cleanPasted && textAttachments.length > 0) {
    sourceLabel = `نص مُلصق + ${textAttachments.length} مرفق`;
  } else if (!cleanPasted && textAttachments.length === 1) {
    sourceLabel = textAttachments[0].name;
  } else if (!cleanPasted && textAttachments.length > 1) {
    sourceLabel = `${textAttachments.length} وثائق مرفقة`;
  }

  return {
    combinedText: parts.join('\n\n'),
    sourceLabel,
  };
}

function buildProfileWeightedCriteria(
  profile: ComplianceProfileDefinition,
  qaCriteria: ComplianceCriterionItem[],
  violations: ComplianceViolationItem[],
  craftScore: number,
): { criteria: ComplianceCriterionItem[]; weightedScore: number } {
  const byCategory: Record<ComplianceCategory, { errors: number; warns: number; infos: number }> = {
    redline: { errors: 0, warns: 0, infos: 0 },
    lexicon: { errors: 0, warns: 0, infos: 0 },
    accuracy: { errors: 0, warns: 0, infos: 0 },
    independence: { errors: 0, warns: 0, infos: 0 },
    craft: { errors: 0, warns: 0, infos: 0 },
  };

  for (const v of violations) {
    if (v.severity === 'error') byCategory[v.category].errors += 1;
    else if (v.severity === 'warn') byCategory[v.category].warns += 1;
    else byCategory[v.category].infos += 1;
  }

  const qaBaseById = new Map(qaCriteria.map((c) => [c.id, c]));
  const rawScore = (cat: ComplianceCategory, fallbackOutOf10: number): number => {
    const counts = byCategory[cat];
    if (counts.errors === 0 && counts.warns === 0) {
      return Math.max(8, Math.min(10, fallbackOutOf10));
    }
    const penalty = counts.errors * 4 + counts.warns * 1.75;
    return Math.max(1, Math.min(10, Math.round((fallbackOutOf10 - penalty) * 10) / 10));
  };

  const mapOutOf10 = {
    redline: rawScore('redline', Math.max(qaBaseById.get('QA-001')?.outOf10 ?? 9, 9)),
    lexicon: rawScore('lexicon', Math.max(qaBaseById.get('QA-002')?.outOf10 ?? 9, 8.5)),
    accuracy: rawScore('accuracy', Math.max(qaBaseById.get('QA-004')?.outOf10 ?? 9, 8.5)),
    independence: rawScore('independence', Math.max(qaBaseById.get('QA-003')?.outOf10 ?? 9, 9)),
    craft: Math.max(
      1,
      Math.min(10, Math.round((craftScore / 10) * 10) / 10),
    ),
  };

  const labels: Record<ComplianceCategory, { id: string; label: string; note: string }> = {
    redline: {
      id: 'QA-001',
      label: 'الخطوط الحمراء والسيادة',
      note: byCategory.redline.errors > 0
        ? `رُصد ${byCategory.redline.errors} تجاوز إلزامي سيادي.`
        : 'خالٍ من التجاوزات السيادية الإلزامية.',
    },
    lexicon: {
      id: 'QA-002',
      label: 'المعجم السيادي والمصطلحات',
      note: byCategory.lexicon.warns > 0
        ? `رُصد ${byCategory.lexicon.warns} تنبيه مصطلحي.`
        : 'مصطلحات متوافقة مع المعجم المعتمد.',
    },
    accuracy: {
      id: 'QA-004',
      label: 'الدقة والأرقام والإسناد',
      note: byCategory.accuracy.warns > 0 || byCategory.accuracy.errors > 0
        ? `ملاحظات إسناد وتحديث زمني (${byCategory.accuracy.errors + byCategory.accuracy.warns}).`
        : 'إسناد كمي وزمني منضبط.',
    },
    independence: {
      id: 'QA-003',
      label: 'الاستقلالية والتوازن',
      note: byCategory.independence.warns > 0 || byCategory.independence.errors > 0
        ? 'يتطلب تدقيق تضارب المصالح والاستقلالية.'
        : 'متوازن وخالٍ من مؤشرات الترويج الملتبس.',
    },
    craft: {
      id: 'QA-005',
      label: 'الصنعة والنبرة والإيجاز',
      note: `جودة الإيقاع والصياغة العربية: ${craftScore}/100.`,
    },
  };

  const orderedCats: ComplianceCategory[] = [
    'redline',
    'lexicon',
    'accuracy',
    'independence',
    'craft',
  ];

  let totalWeight = 0;
  let totalPoints = 0;

  const criteria: ComplianceCriterionItem[] = orderedCats.map((cat) => {
    const weight = profile.weights[cat];
    const outOf10 = Math.round(mapOutOf10[cat]);
    const score = Math.round((mapOutOf10[cat] / 10) * weight * 10) / 10;
    totalWeight += weight;
    totalPoints += score;
    return {
      id: labels[cat].id,
      label: labels[cat].label,
      weight,
      score,
      outOf10,
      note: labels[cat].note,
    };
  });

  const weightedScore = totalWeight > 0 ? Math.round((totalPoints / totalWeight) * 100) : 0;
  return { criteria, weightedScore };
}

export function runExternalComplianceAudit(
  rawText: string,
  options: {
    rules?: EditorialRuleFile[];
    sourceLabel?: string;
    checkedGuardsCount?: number;
    profileId?: ComplianceProfileId;
    profile?: ComplianceProfileDefinition;
    customProfiles?: readonly ComplianceProfileDefinition[];
  } = {},
): ComplianceAuditReport {
  const text = rawText.trim();
  const rules = options.rules ?? [];
  const profileId = options.profile?.id ?? options.profileId ?? DEFAULT_COMPLIANCE_PROFILE_ID;
  const profile =
    options.profile ??
    options.customProfiles?.find((p) => p.id === profileId) ??
    COMPLIANCE_PROFILE_MAP[profileId] ??
    COMPLIANCE_PROFILE_MAP[DEFAULT_COMPLIANCE_PROFILE_ID];
  const resolvedGuardsCount =
    options.checkedGuardsCount ??
    (rules.length > 0 ? extractCompiledLexiconGuards(rules).length : 80);

  const words = text
    .replace(/[#>*`|]+/g, ' ')
    .split(/\s+/)
    .filter(Boolean).length;

  if (!text) {
    return {
      alignmentScore: 0,
      verdict: 'review',
      verdictLabelAr: 'لا يوجد نص كافٍ للتحليل',
      profileId: profile.id,
      profileLabelAr: profile.labelAr,
      wordCount: 0,
      analyzedSourceLabel: options.sourceLabel ?? 'نص مُلصق',
      errorCount: 0,
      warningCount: 0,
      infoCount: 0,
      detectedDossiers: [],
      violations: [],
      criteria: [],
      craftScore: 0,
      craftNotes: [],
      checkedGuardsCount: resolvedGuardsCount,
      auditedAt: Date.now(),
    };
  }

  const guardrails = runDeterministicPolicyGuardrails(text, {
    mode: 'article',
    isCleanView: false,
    rules,
  });
  const qa = computeArticleQaScore(text, {
    mode: 'article',
    isCleanView: false,
    rules,
  });
  const detectedDossiers = detectStrategicDossiers(text, rules, 3);
  const craft = analyzeArabicNewsroomCraft(text);

  const violations: ComplianceViolationItem[] = [];
  const matchedSnippetsLower = new Set<string>();

  const compiledGuards = extractCompiledLexiconGuards(rules);
  const safeSwapByGuardId = new Map<string, string>();
  for (const g of compiledGuards) {
    const resolved = resolveGuardSafeSwap(g.id, g.safe_swap);
    if (resolved) {
      safeSwapByGuardId.set(g.id, resolved);
    }
  }

  for (const finding of guardrails.findings) {
    const docMeta = resolveDocRefMeta(finding.ref, rules);
    if (finding.matchedText) {
      matchedSnippetsLower.add(finding.matchedText.trim().toLowerCase());
    }
    const safeSwap = resolveGuardSafeSwap(
      finding.id,
      safeSwapByGuardId.get(finding.id),
    );
    violations.push({
      id: finding.id,
      severity: finding.severity === 'error' ? 'error' : 'warn',
      category: classifyFindingCategory(finding.id, finding.severity),
      ruleRef: finding.ref,
      resolvedDocId: docMeta.docId,
      resolvedDocTitle: docMeta.docTitle,
      matchedText: finding.matchedText,
      reason: finding.matchedText
        ? finding.message.replace(/\s*\(العبارة المرصودة:\s*«[^»]*»\)\s*$/, '').trim()
        : finding.message,
      recommendation:
        finding.replacement ??
        'مراجعة الصياغة ومطابقتها مع المادة الدستورية المرجعية.',
      safeSwap,
    });
  }

  // Cross-check Dynamic Facts Registry (00_Dynamic_Facts.json) stale patterns without duplicating active LEX hits
  const dynamicFacts = extractDynamicFactsFromRules(rules);
  for (const fact of dynamicFacts) {
    for (const stale of fact.forbidden_stale_patterns) {
      const needle = stale.trim();
      if (needle.length < 8) continue;
      if (text.includes(needle)) {
        const lowerNeedle = needle.toLowerCase();
        const alreadyCovered = Array.from(matchedSnippetsLower).some(
          (existing) => existing.includes(lowerNeedle) || lowerNeedle.includes(existing),
        );
        if (alreadyCovered) continue;

        const docMeta = resolveDocRefMeta(fact.source_ref, rules);
        violations.push({
          id: fact.id,
          severity: 'warn',
          category: 'accuracy',
          ruleRef: `00.4 / ${fact.source_ref}`,
          resolvedDocId: docMeta.docId,
          resolvedDocTitle: docMeta.docTitle,
          matchedText: needle,
          reason: `صيغة متقادمة زمنياً تتعارض مع السجل المركزي (${fact.subject_ar}).`,
          recommendation: fact.canonical_statement_ar,
        });
        break;
      }
    }
  }

  // Check user-defined forbidden phrases attached to a custom compliance profile
  if (profile.forbiddenPhrases && profile.forbiddenPhrases.length > 0) {
    const textLower = text.toLowerCase();
    const sev = profile.customPhraseSeverity === 'error' ? 'error' : 'warn';
    let customIdx = 1;
    for (const phrase of profile.forbiddenPhrases) {
      const needle = phrase.trim();
      if (needle.length < 2) continue;
      if (textLower.includes(needle.toLowerCase())) {
        violations.push({
          id: `CUSTOM-${String(customIdx).padStart(3, '0')}`,
          severity: sev,
          category: sev === 'error' ? 'redline' : 'lexicon',
          ruleRef: `امتثال يدوي / ${profile.shortLabelAr}`,
          resolvedDocId: null,
          resolvedDocTitle: null,
          matchedText: needle,
          reason: `رُصدت عبارة محظورة ضمن ملف الامتثال اليدوي «${profile.labelAr}».`,
          recommendation:
            profile.guidanceNoteAr ||
            'استبدال العبارة بصياغة محايدة متوافقة مع سياسة الامتثال المخصّصة.',
        });
        customIdx += 1;
      }
    }
  }

  for (const adv of guardrails.advisoryFindings ?? []) {
    const docMeta = resolveDocRefMeta(adv.ref, rules);
    violations.push({
      id: adv.id,
      severity: 'info',
      category: 'craft',
      ruleRef: adv.ref,
      resolvedDocId: docMeta.docId,
      resolvedDocTitle: docMeta.docTitle,
      matchedText: adv.matchedText,
      reason: `تنبيه قطاعي (${adv.domain}): ${adv.guidance}`,
      recommendation: adv.exception
        ? `مراعاة الاستثناء المسموح: ${adv.exception}`
        : adv.guidance,
    });
  }

  // Sort deterministically: errors -> warnings -> advisories
  violations.sort((a, b) => SEVERITY_ORDER[a.severity] - SEVERITY_ORDER[b.severity]);

  const errorCount = violations.filter((v) => v.severity === 'error').length;
  const warningCount = violations.filter((v) => v.severity === 'warn').length;
  const infoCount = violations.filter((v) => v.severity === 'info').length;

  const { criteria: profileCriteria, weightedScore } = buildProfileWeightedCriteria(
    profile,
    qa.criteria,
    violations,
    craft.craftScore,
  );

  // Blend profile-weighted criteria score with QA & deterministic compliance caps
  let alignmentScore = Math.round(weightedScore * 0.65 + qa.totalScore * 0.35);
  if (errorCount === 0 && warningCount === 0) {
    alignmentScore = Math.max(
      alignmentScore,
      Math.min(97, 86 + Math.round((craft.craftScore / 100) * 10)),
    );
  } else if (errorCount > 0) {
    alignmentScore = Math.min(
      alignmentScore,
      Math.max(12, 58 - errorCount * profile.errorPenalty),
    );
  } else {
    alignmentScore = Math.max(
      35,
      Math.min(89, alignmentScore - Math.max(0, warningCount - 1) * profile.warnPenalty),
    );
  }
  alignmentScore = Math.max(0, Math.min(100, Math.round(alignmentScore)));

  let verdict: ComplianceVerdict;
  let verdictLabelAr: string;
  if (errorCount > 0 || alignmentScore < 62) {
    verdict = 'non_compliant';
    verdictLabelAr =
      errorCount > 0
        ? 'تجاوزات إلزامية تستوجب التصحيح'
        : 'يحتاج إعادة صياغة للانتماء للخط التحريري';
  } else if (warningCount > 0 || alignmentScore < 82) {
    verdict = 'review';
    verdictLabelAr = 'متماسك مبدئياً مع تنبيهات تحريرية';
  } else {
    verdict = 'aligned';
    verdictLabelAr = 'متوافق مع الخط التحريري';
  }

  const craftNotes: string[] = [];
  if (craft.cliches.length > 0) {
    craftNotes.push(
      `رُصدت كليشيهات أسلوبية مكررة: ${craft.cliches.slice(0, 3).map((c) => `«${c.phrase}»`).join('، ')}.`,
    );
  }
  for (const s of craft.topSuggestionsAr.slice(0, 2)) {
    if (!craftNotes.includes(s)) craftNotes.push(s);
  }

  return {
    alignmentScore,
    verdict,
    verdictLabelAr,
    profileId: profile.id,
    profileLabelAr: profile.labelAr,
    wordCount: words,
    analyzedSourceLabel: options.sourceLabel ?? 'نص مُلصق',
    errorCount,
    warningCount,
    infoCount,
    detectedDossiers,
    violations,
    criteria: profileCriteria,
    craftScore: craft.craftScore,
    craftNotes: craftNotes.slice(0, 3),
    checkedGuardsCount: resolvedGuardsCount,
    auditedAt: Date.now(),
  };
}

export function formatComplianceReportMarkdown(
  report: ComplianceAuditReport,
): string {
  const profilePart = report.profileLabelAr
    ? ` · **ملف الامتثال:** ${report.profileLabelAr}`
    : '';
  const lines: string[] = [
    `# تقرير التدقيق والامتثال للخط التحريري`,
    `- **نسبة التوافق:** ${report.alignmentScore}% (${report.verdictLabelAr})${profilePart}`,
    `- **عدد الكلمات:** ${report.wordCount} كلمة · **المصدر:** ${report.analyzedSourceLabel}`,
    `- **الملخص:** ${report.errorCount} تجاوز إلزامي · ${report.warningCount} تنبيه تحريري · ${report.infoCount} ملاحظة استشارية`,
  ];

  if (report.detectedDossiers.length > 0) {
    lines.push(
      `- **الملفات الاستراتيجية المرتبطة:** ${report.detectedDossiers.map((d) => d.name).join('، ')}`,
    );
  }

  lines.push('', '## الملاحظات والتجاوزات المرصودة');
  if (report.violations.length === 0) {
    lines.push('لم تُرصد أي مخالفات أو تجاوزات مصطلحية أو سيادية في النص المحلَّل.');
  } else {
    report.violations.forEach((v, idx) => {
      const sev =
        v.severity === 'error'
          ? 'تجاوز إلزامي'
          : v.severity === 'warn'
            ? 'تنبيه تحريري'
            : 'ملاحظة أسلوبية';
      lines.push(
        `${idx + 1}. **[${sev} — ${v.ruleRef}]** ${v.reason}${
          v.matchedText ? `\n   - النص المرصود: «${v.matchedText}»` : ''
        }\n   - التوصية المعتمدة: ${v.recommendation}`,
      );
    });
  }

  if (report.criteria.length > 0) {
    lines.push('', '## تقييم المعايير الخمسة (QA)');
    for (const c of report.criteria) {
      lines.push(`- **${c.label} (${c.weight}%):** ${c.outOf10}/10 — ${c.note}`);
    }
  }

  return lines.join('\n');
}

export interface ComplianceAutoFixResult {
  fixedText: string;
  appliedCount: number;
  diff: TextDiffResult;
}

/**
 * Applies deterministic `safeSwap` replacements from a compliance audit report
 * to the original text and returns the resulting inline line/word diff.
 */
export function applyComplianceFixes(
  sourceText: string,
  violations: readonly ComplianceViolationItem[],
  options: { onlyViolationIndex?: number } = {},
): ComplianceAutoFixResult {
  const candidates =
    typeof options.onlyViolationIndex === 'number'
      ? [violations[options.onlyViolationIndex]].filter(
          (v): v is ComplianceViolationItem =>
            Boolean(v?.matchedText?.trim() && v?.safeSwap?.trim()),
        )
      : violations.filter(
          (v): v is ComplianceViolationItem =>
            Boolean(v.matchedText?.trim() && v.safeSwap?.trim()),
        );

  // Deduplicate exact (matchedText -> safeSwap) pairs and apply longer matches first
  const seen = new Set<string>();
  const ordered = candidates
    .filter((v) => {
      const key = `${v.matchedText}::${v.safeSwap}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    })
    .sort((a, b) => (b.matchedText?.length ?? 0) - (a.matchedText?.length ?? 0));

  let fixedText = sourceText;
  let appliedCount = 0;

  for (const v of ordered) {
    const needle = v.matchedText!.trim();
    const swap = v.safeSwap!.trim();
    if (!needle || !swap || needle === swap) continue;
    if (!fixedText.includes(needle)) continue;

    if (typeof options.onlyViolationIndex === 'number') {
      fixedText = fixedText.replace(needle, () => swap);
      appliedCount += 1;
    } else {
      const parts = fixedText.split(needle);
      if (parts.length > 1) {
        appliedCount += parts.length - 1;
        fixedText = parts.join(swap);
      }
    }
  }

  fixedText = fixedText.replace(/[ \t]{2,}/g, ' ');
  return {
    fixedText,
    appliedCount,
    diff: computeLineDiff(sourceText, fixedText),
  };
}
