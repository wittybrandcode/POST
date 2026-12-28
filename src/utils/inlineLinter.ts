import {
  analyzeBlockQuantitativeAttribution,
  type AdvisoryAuditFinding,
  type DeterministicGuardFinding,
} from './policyGuardrails';

export interface InlineLintSpan {
  start: number;
  end: number;
  id: string;
  ref: string;
  severity: 'error' | 'warn' | 'advisory';
  matchedText: string;
  message: string;
  replacement?: string;
  guidance?: string;
}

export interface BlockConstitutionLintResult {
  spans: InlineLintSpan[];
  blockBadges: Array<{
    id: string;
    ref: string;
    severity: 'error' | 'warn' | 'advisory';
    label: string;
    message: string;
    replacement?: string;
  }>;
  hasError: boolean;
  hasWarn: boolean;
}

function escapeRegExp(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function analyzeBlockConstitutionLint(params: {
  blockText: string;
  blockType: string;
  findings: DeterministicGuardFinding[];
  advisories: AdvisoryAuditFinding[];
  checkQuantitative?: boolean;
}): BlockConstitutionLintResult {
  const { blockText, blockType, findings, advisories, checkQuantitative = true } = params;
  const isProseBlock =
    blockType === 'paragraph' ||
    blockType === 'blockquote' ||
    blockType === 'ul' ||
    blockType === 'ol';

  if (!isProseBlock || !blockText.trim()) {
    return { spans: [], blockBadges: [], hasError: false, hasWarn: false };
  }

  const candidateSpans: InlineLintSpan[] = [];
  const blockBadges: BlockConstitutionLintResult['blockBadges'] = [];

  for (const f of findings) {
    if (f.id === 'FRESH-001' || f.id === 'CLEAN-001' || !f.matchedText) {
      continue;
    }
    const needle = f.matchedText.trim();
    if (!needle) continue;
    const regex = new RegExp(escapeRegExp(needle), 'gi');
    let match: RegExpExecArray | null;
    while ((match = regex.exec(blockText)) !== null) {
      candidateSpans.push({
        start: match.index,
        end: match.index + match[0].length,
        id: f.id,
        ref: f.ref,
        severity: f.severity,
        matchedText: match[0],
        message: f.message,
        replacement: f.replacement,
      });
    }
  }

  for (const adv of advisories) {
    const needle = adv.matchedText.trim();
    if (!needle) continue;
    const regex = new RegExp(escapeRegExp(needle), 'gi');
    let match: RegExpExecArray | null;
    while ((match = regex.exec(blockText)) !== null) {
      candidateSpans.push({
        start: match.index,
        end: match.index + match[0].length,
        id: adv.id,
        ref: adv.ref,
        severity: 'advisory',
        matchedText: match[0],
        message: adv.guidance,
        guidance: adv.exception ? `الاستثناء: ${adv.exception}` : undefined,
      });
    }
  }

  // Sort by severity priority (error > warn > advisory), then start index, then longer match
  const priorityWeight: Record<InlineLintSpan['severity'], number> = {
    error: 3,
    warn: 2,
    advisory: 1,
  };
  candidateSpans.sort((a, b) => {
    if (a.start !== b.start) return a.start - b.start;
    if (priorityWeight[a.severity] !== priorityWeight[b.severity]) {
      return priorityWeight[b.severity] - priorityWeight[a.severity];
    }
    return b.end - b.start - (a.end - a.start);
  });

  // Deduplicate overlapping spans cleanly
  const spans: InlineLintSpan[] = [];
  for (const cand of candidateSpans) {
    const overlaps = spans.some(
      (existing) => cand.start < existing.end && cand.end > existing.start,
    );
    if (!overlaps) {
      spans.push(cand);
      if (
        !blockBadges.some(
          (b) => b.id === cand.id && b.label === cand.matchedText,
        )
      ) {
        blockBadges.push({
          id: cand.id,
          ref: cand.ref,
          severity: cand.severity,
          label: cand.matchedText,
          message: cand.message,
          replacement: cand.replacement,
        });
      }
    }
  }

  // Sentence-scoped quantitative freshness check directly on this block (5.2 §6)
  if (checkQuantitative && blockText.length >= 25) {
    const quantCheck = analyzeBlockQuantitativeAttribution(blockText);
    if (quantCheck.hasQuantitativeClaim && !quantCheck.anchored) {
      blockBadges.push({
        id: 'FRESH-001',
        ref: '5.2 §6',
        severity: 'warn',
        label: 'رقم بلا تاريخ/مصدر مباشر',
        message: quantCheck.unanchoredExcerpt
          ? `تتضمن الجملة («${quantCheck.unanchoredExcerpt}») مؤشراً رقمياً دون سنة/فصل أو جهة رسمية في الجملة نفسها أو المجاورة لها (5.2 §6).`
          : 'تحتوي هذه الفقرة على مؤشر رقمي دون سنة/فصل أو جهة رسمية في الجملة نفسها أو المجاورة لها (5.2 §6).',
        replacement:
          'أضف سنة/فصل النشرية والجهة الرسمية المرجعية (ONS / بنك الجزائر / وزارة القطاع).',
      });
    }
  }

  const hasError =
    spans.some((s) => s.severity === 'error') ||
    blockBadges.some((b) => b.severity === 'error');
  const hasWarn =
    spans.some((s) => s.severity === 'warn') ||
    blockBadges.some((b) => b.severity === 'warn');

  return { spans, blockBadges, hasError, hasWarn };
}
