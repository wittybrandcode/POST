import type { EditorialRuleFile } from '../types/editorial';
import { evaluateRuleReviewStatus } from './policyGuardrails';

export interface RuleVersionEntry {
  id: string;
  content: string;
  createdAt: number;
  note: string;
}

export type RuleVersionsMap = Record<string, RuleVersionEntry[]>;

export const MAX_RULE_VERSIONS = 12;

export type RuleQuickFilter =
  | 'all'
  | 'overdue'
  | 'due_soon'
  | 'edited'
  | 'disabled'
  | 'custom';

export interface RuleQuickFilterCounts {
  all: number;
  overdue: number;
  due_soon: number;
  edited: number;
  disabled: number;
  custom: number;
}

export type ConstitutionIssueKind =
  | 'json_syntax'
  | 'invalid_regex'
  | 'duplicate_id'
  | 'duplicate_pattern'
  | 'safe_swap_conflict'
  | 'approved_term_conflict'
  | 'duplicate_filename'
  | 'legal_disabled'
  | 'legal_edited'
  | 'review_overdue';

export interface ConstitutionIssue {
  id: string;
  kind: ConstitutionIssueKind;
  severity: 'error' | 'warn';
  ruleId: string;
  rulePath: string;
  ruleTitle: string;
  message: string;
}

export interface ConstitutionConflictReport {
  issues: ConstitutionIssue[];
  errorCount: number;
  warningCount: number;
  scannedCount: number;
}

interface RawLexiconGuard {
  id?: unknown;
  pattern?: unknown;
  safe_swap?: unknown;
  replacement?: unknown;
}

interface RawDomainEntry {
  concept?: unknown;
  approved_term?: unknown;
}

interface RawDomainGlossary {
  id?: unknown;
  domain_id?: unknown;
  entries?: unknown;
  terms?: unknown;
}

interface RawLexiconDoc {
  deterministic_guards?: unknown;
  advisory_checks?: unknown;
  domain_glossaries?: unknown;
}

export function appendRuleVersionSnapshot(
  map: RuleVersionsMap,
  ruleId: string,
  content: string,
  note: string,
  now: number = Date.now(),
  idFactory: () => string = () =>
    `ver-${now}-${Math.random().toString(36).slice(2, 7)}`,
): RuleVersionsMap {
  const existing = map[ruleId] ?? [];
  const trimmedNote = note.trim() || 'نسخة محفوظة يدوياً';
  const entry: RuleVersionEntry = {
    id: idFactory(),
    content,
    createdAt: now,
    note: trimmedNote,
  };
  const nextList = [entry, ...existing].slice(0, MAX_RULE_VERSIONS);
  return { ...map, [ruleId]: nextList };
}

export function deleteRuleVersionSnapshot(
  map: RuleVersionsMap,
  ruleId: string,
  versionId: string,
): RuleVersionsMap {
  const existing = map[ruleId];
  if (!existing) return map;
  const filtered = existing.filter((item) => item.id !== versionId);
  if (filtered.length === existing.length) return map;
  const next: RuleVersionsMap = { ...map };
  if (filtered.length === 0) {
    delete next[ruleId];
  } else {
    next[ruleId] = filtered;
  }
  return next;
}

export function matchesRuleQuickFilter(
  rule: EditorialRuleFile,
  filter: RuleQuickFilter,
  editedRules: Record<string, string>,
): boolean {
  if (filter === 'all') return true;
  if (filter === 'edited') {
    return rule.isDefault && editedRules[rule.id] !== undefined;
  }
  if (filter === 'disabled') {
    return !rule.enabled;
  }
  if (filter === 'custom') {
    return !rule.isDefault;
  }
  const status = evaluateRuleReviewStatus(rule).status;
  return status === filter;
}

export function computeRuleQuickFilterCounts(
  rules: EditorialRuleFile[],
  editedRules: Record<string, string>,
): RuleQuickFilterCounts {
  const counts: RuleQuickFilterCounts = {
    all: rules.length,
    overdue: 0,
    due_soon: 0,
    edited: 0,
    disabled: 0,
    custom: 0,
  };
  for (const rule of rules) {
    if (rule.isDefault && editedRules[rule.id] !== undefined) {
      counts.edited += 1;
    }
    if (!rule.enabled) counts.disabled += 1;
    if (!rule.isDefault) counts.custom += 1;
    const status = evaluateRuleReviewStatus(rule).status;
    if (status === 'overdue') counts.overdue += 1;
    else if (status === 'due_soon') counts.due_soon += 1;
  }
  return counts;
}

function compileSafeRegex(pattern: string): { regex: RegExp | null; error: string | null } {
  try {
    return { regex: new RegExp(pattern, 'u'), error: null };
  } catch (err) {
    return {
      regex: null,
      error: err instanceof Error ? err.message : String(err),
    };
  }
}

function auditLexiconDocument(
  rule: EditorialRuleFile,
  parsed: RawLexiconDoc,
  issues: ConstitutionIssue[],
): void {
  const guardsRaw = Array.isArray(parsed.deterministic_guards)
    ? (parsed.deterministic_guards as RawLexiconGuard[])
    : [];
  const advisoriesRaw = Array.isArray(parsed.advisory_checks)
    ? (parsed.advisory_checks as RawLexiconGuard[])
    : [];

  const seenIds = new Map<string, string>();
  const seenPatterns = new Map<string, string>();
  const compiledGuards: Array<{ id: string; regex: RegExp; safeSwap: string }> = [];

  const inspectList = (items: RawLexiconGuard[], listLabel: string, isDeterministic: boolean) => {
    for (const item of items) {
      const id = typeof item?.id === 'string' ? item.id.trim() : '';
      const pattern = typeof item?.pattern === 'string' ? item.pattern.trim() : '';
      const safeSwap = typeof item?.safe_swap === 'string' ? item.safe_swap.trim() : '';

      if (id) {
        if (seenIds.has(id)) {
          issues.push({
            id: `dup-id-${rule.id}-${id}-${issues.length}`,
            kind: 'duplicate_id',
            severity: 'error',
            ruleId: rule.id,
            rulePath: rule.relativePath,
            ruleTitle: rule.title,
            message: `معرّف مكرّر «${id}» داخل ${listLabel} (تعارض مع ${seenIds.get(id)}).`,
          });
        } else {
          seenIds.set(id, listLabel);
        }
      }

      if (!pattern) continue;

      const normalizedPattern = pattern.replace(/\s+/g, ' ');
      if (isDeterministic) {
        if (seenPatterns.has(normalizedPattern)) {
          issues.push({
            id: `dup-pat-${rule.id}-${id || issues.length}`,
            kind: 'duplicate_pattern',
            severity: 'warn',
            ruleId: rule.id,
            rulePath: rule.relativePath,
            ruleTitle: rule.title,
            message: `النمط في «${id || listLabel}» مطابق تماماً لنمط القاعدة «${seenPatterns.get(normalizedPattern)}».`,
          });
        } else {
          seenPatterns.set(normalizedPattern, id || listLabel);
        }
      }

      const { regex, error } = compileSafeRegex(pattern);
      if (error || !regex) {
        issues.push({
          id: `bad-rx-${rule.id}-${id || issues.length}`,
          kind: 'invalid_regex',
          severity: 'error',
          ruleId: rule.id,
          rulePath: rule.relativePath,
          ruleTitle: rule.title,
          message: `تعبير نمطي (RegExp) غير صالح في «${id || listLabel}»: ${error ?? 'خطأ صياغة'}.`,
        });
        continue;
      }

      if (isDeterministic) {
        compiledGuards.push({ id: id || listLabel, regex, safeSwap });
      }
    }
  };

  inspectList(guardsRaw, 'deterministic_guards', true);
  inspectList(advisoriesRaw, 'advisory_checks', false);

  // Check if any guard's safe_swap triggers a deterministic forbidden pattern
  for (const guard of compiledGuards) {
    if (!guard.safeSwap) continue;
    for (const target of compiledGuards) {
      if (target.regex.test(guard.safeSwap)) {
        issues.push({
          id: `swap-conflict-${rule.id}-${guard.id}-${target.id}`,
          kind: 'safe_swap_conflict',
          severity: 'error',
          ruleId: rule.id,
          rulePath: rule.relativePath,
          ruleTitle: rule.title,
          message: `البديل الآمن في «${guard.id}» («${guard.safeSwap}») يُفعّل نمط الحظر في «${target.id}».`,
        });
        break;
      }
    }
  }

  // Check if any glossary approved_term triggers a deterministic forbidden pattern
  const glossaries = Array.isArray(parsed.domain_glossaries)
    ? (parsed.domain_glossaries as RawDomainGlossary[])
    : [];
  for (const glossary of glossaries) {
    const domainId =
      typeof glossary?.id === 'string'
        ? glossary.id
        : typeof glossary?.domain_id === 'string'
          ? glossary.domain_id
          : 'domain';
    const entries = Array.isArray(glossary?.entries)
      ? (glossary.entries as RawDomainEntry[])
      : Array.isArray(glossary?.terms)
        ? (glossary.terms as RawDomainEntry[])
        : [];
    for (const entry of entries) {
      const approved =
        typeof entry?.approved_term === 'string' ? entry.approved_term.trim() : '';
      if (!approved) continue;
      for (const guard of compiledGuards) {
        if (guard.regex.test(approved)) {
          issues.push({
            id: `term-conflict-${rule.id}-${domainId}-${guard.id}-${issues.length}`,
            kind: 'approved_term_conflict',
            severity: 'warn',
            ruleId: rule.id,
            rulePath: rule.relativePath,
            ruleTitle: rule.title,
            message: `المصطلح المعتمد «${approved}» (${domainId}) يتقاطع مع نمط الحظر «${guard.id}».`,
          });
          break;
        }
      }
    }
  }
}

export function auditConstitutionConflicts(
  rules: EditorialRuleFile[],
  editedRules: Record<string, string> = {},
): ConstitutionConflictReport {
  const issues: ConstitutionIssue[] = [];
  const filenames = new Map<string, EditorialRuleFile>();

  for (const rule of rules) {
    const lowerName = rule.filename.trim().toLowerCase();
    const prev = filenames.get(lowerName);
    if (prev && prev.id !== rule.id) {
      issues.push({
        id: `dup-file-${rule.id}`,
        kind: 'duplicate_filename',
        severity: 'warn',
        ruleId: rule.id,
        rulePath: rule.relativePath,
        ruleTitle: rule.title,
        message: `اسم الملف «${rule.filename}» مكرّر مع الوثيقة «${prev.relativePath}».`,
      });
    } else {
      filenames.set(lowerName, rule);
    }

    if (rule.layerId === '05_legal' && !rule.enabled) {
      issues.push({
        id: `legal-off-${rule.id}`,
        kind: 'legal_disabled',
        severity: 'warn',
        ruleId: rule.id,
        rulePath: rule.relativePath,
        ruleTitle: rule.title,
        message: 'وثيقة سيادية/قانونية (Gate-0) معطّلة حالياً؛ يُوصى بإعادة تفعيلها.',
      });
    }

    if (
      rule.layerId === '05_legal' &&
      rule.isDefault &&
      editedRules[rule.id] !== undefined
    ) {
      issues.push({
        id: `legal-edit-${rule.id}`,
        kind: 'legal_edited',
        severity: 'warn',
        ruleId: rule.id,
        rulePath: rule.relativePath,
        ruleTitle: rule.title,
        message: 'تم تعديل وثيقة قانونية (05_legal) محلياً؛ راجع الفروقات قبل الاعتماد.',
      });
    }

    const review = evaluateRuleReviewStatus(rule);
    if (review.status === 'overdue') {
      issues.push({
        id: `overdue-${rule.id}`,
        kind: 'review_overdue',
        severity: 'warn',
        ruleId: rule.id,
        rulePath: rule.relativePath,
        ruleTitle: rule.title,
        message: `تجاوزت موعد المراجعة الدورية (${review.labelAr}).`,
      });
    }

    if (rule.enabled && rule.filename.toLowerCase().endsWith('.json')) {
      try {
        const parsed = JSON.parse(rule.content) as unknown;
        if (
          parsed &&
          typeof parsed === 'object' &&
          rule.filename === '2.3A_Sovereign_Lexicon_Guardrails.json'
        ) {
          auditLexiconDocument(rule, parsed as RawLexiconDoc, issues);
        }
      } catch (err) {
        issues.push({
          id: `json-err-${rule.id}`,
          kind: 'json_syntax',
          severity: 'error',
          ruleId: rule.id,
          rulePath: rule.relativePath,
          ruleTitle: rule.title,
          message: `خطأ في صياغة JSON داخل الوثيقة: ${err instanceof Error ? err.message : 'صياغة غير صالحة'}.`,
        });
      }
    }
  }

  let errorCount = 0;
  let warningCount = 0;
  for (const issue of issues) {
    if (issue.severity === 'error') errorCount += 1;
    else warningCount += 1;
  }

  return {
    issues,
    errorCount,
    warningCount,
    scannedCount: rules.length,
  };
}
