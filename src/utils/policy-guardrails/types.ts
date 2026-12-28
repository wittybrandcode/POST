import type { EditorialMode } from "../../types/editorial";

export type GuardrailSeverity = 'error' | 'warn';

export interface DeterministicGuardFinding {
  id: string;
  ref: string;
  severity: GuardrailSeverity;
  matchedText?: string;
  replacement?: string;
  message: string;
}

export interface AdvisoryAuditFinding {
  id: string;
  domain: string;
  ref: string;
  matchedText: string;
  guidance: string;
  exception: string;
}

export interface GuardrailAuditResult {
  passed: boolean;
  errorCount: number;
  warningCount: number;
  findings: DeterministicGuardFinding[];
  advisoryFindings?: AdvisoryAuditFinding[];
}

export interface CompiledLexiconGuard {
  id: string;
  ref: string;
  severity: GuardrailSeverity;
  dossier?: string;
  pattern: string;
  safe_swap?: string;
  replacement: string;
  reason: string;
}

export interface CompiledAdvisoryCheck {
  id: string;
  domain: string;
  ref: string;
  pattern: string;
  guidance: string;
  exception: string;
}

export interface DomainGlossaryEntry {
  concept: string;
  approved_term: string;
  avoid_terms: string[];
  context_rule: string;
  exception_rule: string;
}

export interface DomainGlossary {
  domain_id: string;
  title: string;
  dossier: string;
  ref: string;
  entries: DomainGlossaryEntry[];
}

export interface TrilingualTermEntry {
  id: string;
  domain: string;
  ar: string;
  fr: string;
  en: string;
  forbidden_fr_en: string;
  ref: string;
}

export interface FewShotContrastPair {
  mode: string;
  topic: string;
  rejected_pattern: string;
  approved_pattern: string;
  why: string;
}

export interface RuleReviewStatus {
  status: 'fresh' | 'due_soon' | 'overdue' | 'untracked';
  lastReviewed: string | null;
  reviewCycle: string | null;
  ageDays: number | null;
  maxDays: number | null;
  labelAr: string;
}

export interface QaCriterionBreakdown {
  id: 'QA-001' | 'QA-002' | 'QA-003' | 'QA-004' | 'QA-005';
  label: string;
  weight: number;
  score: number;
  outOf10: number;
  note: string;
}

export type QaVerdictCode =
  | 'publish_ready'
  | 'quick_review'
  | 'rebuild'
  | 'blocked_gate0';

export interface QaAnalyticalMetrics {
  wordCount: number;
  anchoredFactCount: number;
  factDensityPer100Words: number;
  fiveWThreeSatisfied: number;
  fiveWThreeTotal: number;
  missingFiveWThree: string[];
  repeatedPhrases: string[];
  repetitionPenalty: number;
  conflictOfInterestCount: number;
}

export interface ArticleQaScorecard {
  totalScore: number;
  gate0Passed: boolean;
  qa004Capped: boolean;
  verdict: QaVerdictCode;
  verdictLabelAr: string;
  criteria: QaCriterionBreakdown[];
  topImprovements: string[];
  guardrailAudit: GuardrailAuditResult;
  metrics?: QaAnalyticalMetrics;
}

