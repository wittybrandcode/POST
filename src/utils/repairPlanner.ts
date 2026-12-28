import type {
  EditorialMode,
  EditorialRuleFile,
  PartialRewriteAction,
} from '../types/editorial';
import {
  findSegmentContainingMatch,
  type EditableArticleSegment,
} from './partialEdit';
import {
  autoFixGuardrailBreaches,
  runDeterministicPolicyGuardrails,
  type AdvisoryAuditFinding,
  type DeterministicGuardFinding,
  type GuardrailAuditResult,
} from './policyGuardrails';
import { splitArticleAndPublishPackage } from './publishToolkit';

export type BatchRepairScope = 'all' | 'guardrails_only' | 'advisories_only';

export interface SegmentRepairTask {
  id: string;
  segment: EditableArticleSegment;
  paragraphNumber: number;
  action: PartialRewriteAction;
  guidanceContext: string;
  refs: string[];
  sourceType: 'guardrail' | 'advisory' | 'mixed';
  summaryLabel: string;
}

export interface RepairBatchPlan {
  scope: BatchRepairScope;
  deterministicSwapsCount: number;
  afterDeterministicMarkdown: string;
  segmentTasks: SegmentRepairTask[];
  guardrailTasksCount: number;
  advisoryTasksCount: number;
  totalActionsCount: number;
}

export function buildFindingGuidanceText(
  finding: DeterministicGuardFinding,
): string {
  const parts = [`[${finding.ref}] ${finding.message}`];
  if (finding.replacement) {
    parts.push(`المطلوب: ${finding.replacement}`);
  }
  return parts.join(' | ');
}

export function buildAdvisoryGuidanceText(adv: AdvisoryAuditFinding): string {
  const parts = [
    `[${adv.ref} · ${adv.domain}] المصطلح: «${adv.matchedText}»`,
    `التوجيه: ${adv.guidance}`,
  ];
  if (adv.exception) {
    parts.push(`الاستثناء: ${adv.exception}`);
  }
  return parts.join(' | ');
}

export function pickDefaultActionForFinding(
  finding: DeterministicGuardFinding,
): PartialRewriteAction {
  if (finding.id === 'FRESH-001' || finding.id === 'LEX-003') {
    return 'apply_guidance';
  }
  if (finding.id.startsWith('LEX-')) {
    return 'diplomatic';
  }
  return 'apply_guidance';
}

export function buildRepairBatchPlan(
  displayedMarkdown: string,
  options: {
    mode?: EditorialMode;
    isCleanView?: boolean;
    rules?: EditorialRuleFile[];
    scope?: BatchRepairScope;
    existingAudit?: GuardrailAuditResult;
  } = {},
): RepairBatchPlan {
  const scope: BatchRepairScope = options.scope ?? 'all';
  const includeGuardrails = scope !== 'advisories_only';
  const includeAdvisories = scope !== 'guardrails_only';

  let workingText = displayedMarkdown;
  let deterministicSwapsCount = 0;

  if (includeGuardrails) {
    const auto = autoFixGuardrailBreaches(displayedMarkdown, options.rules);
    workingText = auto.fixedMarkdown;
    deterministicSwapsCount = auto.replacementsApplied;
  }

  const auditAfterAuto =
    deterministicSwapsCount > 0 || !options.existingAudit
      ? runDeterministicPolicyGuardrails(workingText, {
          mode: options.mode,
          isCleanView: options.isCleanView,
          rules: options.rules,
        })
      : options.existingAudit;

  const { articleMarkdown } = splitArticleAndPublishPackage(workingText);

  type Bucket = {
    segment: EditableArticleSegment;
    directives: string[];
    refs: Set<string>;
    hasGuardrail: boolean;
    hasAdvisory: boolean;
    needsDeepenNumbers: boolean;
    needsDiplomatic: boolean;
  };

  const buckets = new Map<string, Bucket>();

  const getOrCreateBucket = (seg: EditableArticleSegment): Bucket => {
    const key = `${seg.start}:${seg.end}`;
    let existing = buckets.get(key);
    if (!existing) {
      existing = {
        segment: seg,
        directives: [],
        refs: new Set<string>(),
        hasGuardrail: false,
        hasAdvisory: false,
        needsDeepenNumbers: false,
        needsDiplomatic: false,
      };
      buckets.set(key, existing);
    }
    return existing;
  };

  let guardrailTasksCount = 0;
  let advisoryTasksCount = 0;

  if (includeGuardrails) {
    for (const finding of auditAfterAuto.findings) {
      if (!finding.matchedText) continue;
      const seg = findSegmentContainingMatch(articleMarkdown, finding.matchedText);
      if (!seg) continue;
      const bucket = getOrCreateBucket(seg);
      bucket.directives.push(buildFindingGuidanceText(finding));
      bucket.refs.add(finding.ref);
      bucket.hasGuardrail = true;
      if (finding.id === 'FRESH-001' || finding.id === 'LEX-003') {
        bucket.needsDeepenNumbers = true;
      }
      if (finding.id.startsWith('LEX-')) {
        bucket.needsDiplomatic = true;
      }
      guardrailTasksCount += 1;
    }
  }

  if (includeAdvisories) {
    for (const adv of auditAfterAuto.advisoryFindings ?? []) {
      const seg = findSegmentContainingMatch(articleMarkdown, adv.matchedText);
      if (!seg) continue;
      const bucket = getOrCreateBucket(seg);
      bucket.directives.push(buildAdvisoryGuidanceText(adv));
      bucket.refs.add(adv.ref);
      bucket.hasAdvisory = true;
      advisoryTasksCount += 1;
    }
  }

  // Sort bottom-to-top (highest start offset first) so sequential replacements never shift earlier offsets
  const orderedBuckets = Array.from(buckets.values()).sort(
    (a, b) => b.segment.start - a.segment.start,
  );

  // Also assign readable paragraph index (top-to-bottom 1-based among distinct blocks)
  const topToBottomKeys = Array.from(buckets.values())
    .sort((a, b) => a.segment.start - b.segment.start)
    .map((b) => `${b.segment.start}:${b.segment.end}`);

  const segmentTasks: SegmentRepairTask[] = orderedBuckets.map((bucket) => {
    const key = `${bucket.segment.start}:${bucket.segment.end}`;
    const paragraphNumber = topToBottomKeys.indexOf(key) + 1;
    const refs = Array.from(bucket.refs);
    const sourceType: SegmentRepairTask['sourceType'] =
      bucket.hasGuardrail && bucket.hasAdvisory
        ? 'mixed'
        : bucket.hasGuardrail
          ? 'guardrail'
          : 'advisory';

    const uniqueDirectives = Array.from(new Set(bucket.directives));
    const guidanceContext = uniqueDirectives.join('\n- ');
    const action: PartialRewriteAction = 'apply_guidance';

    return {
      id: `repair-${bucket.segment.start}-${bucket.segment.end}`,
      segment: bucket.segment,
      paragraphNumber,
      action,
      guidanceContext:
        uniqueDirectives.length > 1
          ? `عالج كل الملاحظات التالية في هذه الفقرة دفعة واحدة مع الإبقاء على أي أرقام موثقة:\n- ${guidanceContext}`
          : guidanceContext,
      refs,
      sourceType,
      summaryLabel: refs.join(' + '),
    };
  });

  return {
    scope,
    deterministicSwapsCount,
    afterDeterministicMarkdown: workingText,
    segmentTasks,
    guardrailTasksCount,
    advisoryTasksCount,
    totalActionsCount: deterministicSwapsCount + guardrailTasksCount + advisoryTasksCount,
  };
}
