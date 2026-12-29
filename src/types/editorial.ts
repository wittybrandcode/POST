export type EditorialMode =
  | 'auto'
  | 'article'
  | 'daily_briefing'
  | 'quick_post'
  | 'crisis_response'
  | 'explainer'
  | 'data_investigation'
  | 'foresight'
  | 'strategic_inference'
  | 'grey_zone'
  | 'comparative_brief'
  | 'debunk'
  | 'qa_audit'
  | 'document_digest'
  | 'editorial_opinion'
  | 'speech_analysis'
  | 'timeline'
  | 'profile'
  | 'interview'
  | 'social_thread'
  | 'podcast_script'
  | 'short_video'
  | 'infographic'
  | 'executive_memo'
  | 'service_accountability';

export type ArticleOutputFormat = 'clean' | 'audited';

export type EditorialAngle =
  | 'auto'
  // مكتبة الزوايا التحريرية الكلاسيكية (2.1 V1.0)
  | 'geo'
  | 'timing'
  | 'money'
  | 'discourse'
  | 'ripple'
  // زوايا التعميق والخدمة العامة والمنهجية الجديدة (2.1 V1.0)
  | 'citizen_impact'
  | 'legal_mechanism'
  | 'baseline_data'
  | 'regional_benchmark'
  | 'steelman_counter'
  // زوايا قراءة الوثائق والمراسيم (document_digest / 2.21 + 5.6)
  | 'doc_changes'
  | 'doc_obligations'
  | 'doc_gaps'
  // زوايا تحليل الخطاب الرسمي (speech_analysis / 2.21)
  | 'speech_unsaid'
  | 'speech_commitments'
  | 'speech_audiences'
  // زوايا الخط الزمني الموثّق (timeline / 2.21)
  | 'timeline_turning_points'
  | 'timeline_causality'
  // زوايا البروفايل المتزن (profile / 2.21 + 5.5)
  | 'profile_track_record'
  | 'profile_network'
  | 'profile_context'
  // زوايا المساءلة البنّاءة للخدمة العامة (service_accountability / 2.20 + 2.21)
  | 'service_bottleneck'
  | 'service_response_gap'
  | 'service_solution'
  // زوايا المناطق الرمادية المعتمدة حصراً (2.15)
  | 'gz_opportunity'
  | 'gz_economic'
  | 'gz_geographic'
  // محاور تفكيك السرديات (2.16)
  | 'debunk_fallacies'
  | 'debunk_timing'
  | 'debunk_numbers'
  // نطاق الفحص والتدقيق (Gate-0 / 2.10 / 2.12)
  | 'red_team_only'
  | 'gate0_only'
  // مسارات إدارة الأزمات والتصحيح (3.5 / 5.3)
  | 'crisis_digital'
  | 'crisis_correction'
  // زاوية مخصصة يدوياً من المحرر
  | 'custom';

export type GovernanceLayerId =
  | '05_legal'
  | '02_editorial'
  | '03_operational'
  | '01_strategic'
  | '00_governance'
  | '07_brand'
  | '04_visual'
  | '06_analytical'
  | 'custom';

export interface EditorialRuleFile {
  id: string;
  filename: string;
  relativePath: string;
  layerId: GovernanceLayerId;
  layerLabel: string;
  priority: number;
  title: string;
  content: string;
  enabled: boolean;
  isDefault: boolean;
  updatedAt: number;
}

export interface EditorialImageCandidate {
  title: string;
  url: string;
  source: string;
  pageUrl?: string;
}

export type WebSourceTier = 'A' | 'B' | 'BG';

export type SourceFreshnessLevel =
  | 'breaking'
  | 'recent'
  | 'aging'
  | 'archive'
  | 'undated';

export type SourceLang = 'ar' | 'fr' | 'en';

export interface WebGroundingSource {
  title: string;
  url: string;
  tier?: WebSourceTier;
  snippet?: string;
  pubDate?: string;
  sourceLabel?: string;
  freshness?: SourceFreshnessLevel;
  retractedOrCorrected?: boolean;
  lang?: SourceLang;
}

export interface CorroboratedFigure {
  token: string;
  domainCount: number;
  domains: string[];
  numericValue?: number;
  unitKind?: 'percent' | 'currency_scale' | 'number';
}

export interface SourceContradiction {
  id: string;
  topicHint: string;
  unitKind: 'percent' | 'currency_scale';
  year?: string;
  claimA: {
    token: string;
    numericValue: number;
    domain: string;
    url: string;
    excerpt: string;
  };
  claimB: {
    token: string;
    numericValue: number;
    domain: string;
    url: string;
    excerpt: string;
  };
}

export interface EvidenceTelemetry {
  corroborated: CorroboratedFigure[];
  contradictions: SourceContradiction[];
  activeEngines: string[];
  durationMs: number;
  cacheHit?: boolean;
  retractedCount?: number;
  secondHopTriggered?: boolean;
  languagesUsed?: SourceLang[];
  researchTimedOut?: boolean;
}

export type EditorialSurgicalAction =
  | 'deepen_numbers'
  | 'five_headlines'
  | 'to_short_video'
  | 'to_carousel'
  | 'to_social_thread'
  | 'to_podcast_script'
  | 'to_executive_memo';

export type AiProviderSelection = 'auto' | 'gemini' | 'openai' | 'anthropic' | 'openrouter';
export type OpenAiCompatiblePreset =
  | 'openai'
  | 'deepseek'
  | 'groq'
  | 'xai'
  | 'cerebras'
  | 'sambanova'
  | 'huggingface'
  | 'github_models'
  | 'mistral'
  | 'nvidia'
  | 'cohere'
  | 'together'
  | 'fireworks'
  | 'siliconflow';

export interface CompatiblePresetOption {
  id: OpenAiCompatiblePreset;
  label: string;
  models: string[];
}

export interface PublicAiProviderOption {
  id: Exclude<AiProviderSelection, 'auto'>;
  label: string;
  model: string;
  suggestedModels?: string[];
  secretEnvName?: string;
  configured: boolean;
  isDefault: boolean;
}

export interface EnginePreferences {
  provider: AiProviderSelection;
  openaiPreset?: OpenAiCompatiblePreset;
  modelOverrides: Partial<Record<Exclude<AiProviderSelection, 'auto'>, string>>;
  defaultArticleFormat: ArticleOutputFormat;
  defaultWebSearch: boolean;
  defaultIncludeImages: boolean;
}

export type AttachedDocumentKind = 'pdf' | 'docx' | 'text';

export interface SourceShieldSummary {
  strippedMetadataCount: number;
  pathLeaksStripped: number;
  emailCount: number;
  phoneCount: number;
  idWarningCount: number;
  redacted: boolean;
  warnings: string[];
}

export interface AttachedEditorialDocument {
  id: string;
  name: string;
  kind: AttachedDocumentKind;
  text: string;
  charCount: number;
  pageCount?: number;
  truncated?: boolean;
  shieldSummary?: SourceShieldSummary;
}

export type PartialRewriteAction =
  | 'deepen_numbers'
  | 'simplify'
  | 'diplomatic'
  | 'apply_guidance'
  | 'humanize_newsroom'
  | 'silent_chief_editor';

export interface Gate0OverrideRecord {
  messageId: string;
  reason: string;
  approvedBy: string;
  approvedAt: number;
}

export interface DetectedDossierMatch {
  code: string;
  name: string;
  score: number;
  matchedKeywords: string[];
  tierASources: string;
  preferredAngles: string;
  prohibitedTraps: string;
  invariant: string;
}

export type CalibrationEventType =
  | 'guardrail_autofix'
  | 'partial_rewrite'
  | 'inline_lint_fix'
  | 'gate0_override'
  | 'source_shield_redact'
  | 'correction_53_generated';

export interface CalibrationEvent {
  id: string;
  type: CalibrationEventType;
  ruleRef?: string;
  detail: string;
  mode?: EditorialMode;
  createdAt: number;
}

export type RevisionSourceAction =
  | 'initial'
  | 'auto_fix'
  | 'inline_lint'
  | 'partial_rewrite'
  | 'batch_repair'
  | 'manual_edit'
  | 'headline_swap'
  | 'correction_53'
  | 'restore';

export interface MessageRevision {
  id: string;
  labelAr: string;
  text: string;
  createdAt: number;
  action: RevisionSourceAction;
}

export type ComposerIntent = 'write' | 'audit';

export interface ChatMessage {
  id: string;
  role: 'user' | 'model';
  text: string;
  intent?: ComposerIntent;
  mode?: EditorialMode;
  angle?: EditorialAngle;
  customAngle?: string;
  articleFormat?: ArticleOutputFormat;
  attachments?: AttachedEditorialDocument[];
  provider?: string;
  model?: string;
  sources?: WebGroundingSource[];
  evidenceTelemetry?: EvidenceTelemetry;
  webSearchEnabled?: boolean;
  revisions?: MessageRevision[];
  complianceReport?: import('../utils/complianceAuditor').ComplianceAuditReport;
  createdAt: number;
  error?: string;
}

export interface ChatSession {
  id: string;
  title: string;
  mode: EditorialMode;
  angle?: EditorialAngle;
  customAngle?: string;
  articleFormat?: ArticleOutputFormat;
  messages: ChatMessage[];
  createdAt: number;
  updatedAt: number;
}
