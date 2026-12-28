import type {
  AttachedEditorialDocument,
  EditorialAngle,
  EditorialMode,
  EditorialRuleFile,
  WebGroundingSource,
} from '../types/editorial';
import {
  extractVerifiableArticleClaims,
  verifyArticleClaimsAgainstSources,
  type FactClaimVerification,
} from './factVerifier';
import type { GuardrailAuditResult } from './policyGuardrails';
import type { LivingFactEntry } from './livingFactLedger';

export interface BlueprintFactItem {
  id: string;
  statement: string;
  sourceLabel: string;
  sourceUrl?: string;
  tier: 'A' | 'B' | 'BG' | 'ledger' | 'attachment';
  pubDate?: string;
}

export interface BlueprintGapItem {
  id: string;
  descriptionAr: string;
}

export interface BlueprintConstraintItem {
  id: string;
  code: string;
  labelAr: string;
}

export interface EvidenceBlueprint {
  verifiedFacts: BlueprintFactItem[];
  knownGaps: BlueprintGapItem[];
  activeConstraints: BlueprintConstraintItem[];
  tierACount: number;
  hasSufficientGround: boolean;
}

export interface SilentCritiqueTarget {
  id: string;
  paragraphIndex: number;
  paragraphText: string;
  startOffset: number;
  endOffset: number;
  reasonAr: string;
  severity: 'unverified_claim' | 'advisory' | 'breach';
  lockedTokens: string[];
  guidanceDirective: string;
}

const ANGLE_CONSTRAINTS_MAP: Record<string, BlueprintConstraintItem[]> = {
  geo: [
    { id: 'c-geo-1', code: '2.1/GEO', labelAr: 'الربط بالتموقع الجيوسياسي والمصالح السيادية دون تهويل' },
    { id: 'c-geo-2', code: '5.2', labelAr: 'تأريخ كل معاهدة أو مبادرة إقليمية بمرجع رسمي' },
  ],
  gz_geographic: [
    { id: 'c-gzg-1', code: '2.15', labelAr: 'الالتزام الصارم بالزاوية الجغرافية المعتمدة للمناطق الرمادية' },
    { id: 'c-gzg-2', code: '5.1', labelAr: 'بوابة Gate-0 قبل أي إشارة لملفات حدودية أو حساسة' },
  ],
  money: [
    { id: 'c-mon-1', code: '2.1/FIN', labelAr: 'تحديد العملة والفترة الزمنية والجهة المُصدِرة لكل رقم' },
    { id: 'c-mon-2', code: '5.2', labelAr: 'منع المقارنات المقطوعة دون سنة أساس موحدة' },
  ],
  gz_economic: [
    { id: 'c-gze-1', code: '2.15/ECO', labelAr: 'قراءة الفرص والتوازنات الاقتصادية بالمعطيات الرسمية أولاً' },
    { id: 'c-gze-2', code: '5.2', labelAr: 'فصل المؤشر الوطني عن تقديرات المؤسسات الدولية' },
  ],
  timing: [
    { id: 'c-tim-1', code: '2.1/TIM', labelAr: 'بناء التسلسل الزمني بدقة اليوم/الشهر/السنة' },
    { id: 'c-tim-2', code: '5.2', labelAr: 'عدم افتراض علاقة سببية لمجرد تزامن حدثين' },
  ],
  debunk_timing: [
    { id: 'c-dbt-1', code: '2.16', labelAr: 'كشف اجتزاء السياق الزمني مقارنةً بالتاريخ الفعلي للمادة' },
    { id: 'c-dbt-2', code: '5.3', labelAr: 'إبراز مصدر التصحيح أو التحقق الموثق' },
  ],
  debunk_numbers: [
    { id: 'c-dbn-1', code: '2.16', labelAr: 'تفكيك الرقم المتداول ومقابلته بالرقم الرسمي الصريح' },
    { id: 'c-dbn-2', code: '5.2', labelAr: 'توثيق وحدة القياس والمدى الزمني للمؤشر' },
  ],
};

function tierRank(tier: BlueprintFactItem['tier']): number {
  switch (tier) {
    case 'A':
      return 0;
    case 'ledger':
      return 1;
    case 'attachment':
      return 2;
    case 'B':
      return 3;
    case 'BG':
    default:
      return 4;
  }
}

/**
 * Extracts a concise pre-writing Evidence Blueprint strictly from local evidence
 * (sources, attachments, matching Living Fact Ledger entries, and active rules).
 */
export function buildEvidenceBlueprint(params: {
  prompt: string;
  angle: EditorialAngle;
  mode: EditorialMode;
  sources?: WebGroundingSource[];
  attachments?: AttachedEditorialDocument[];
  ledgerMatches?: LivingFactEntry[];
  rules?: EditorialRuleFile[];
  now?: number;
}): EvidenceBlueprint {
  const {
    prompt,
    angle,
    mode,
    sources = [],
    attachments = [],
    ledgerMatches = [],
    rules = [],
    now = Date.now(),
  } = params;

  const facts: BlueprintFactItem[] = [];
  const seenStatements = new Set<string>();

  const pushFact = (item: BlueprintFactItem) => {
    const key = item.statement
      .replace(/[.,،:;!?«»"'()[\]]+/g, '')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 42);
    if (!key) return;
    for (const existing of seenStatements) {
      if (existing === key || existing.startsWith(key.slice(0, 32)) || key.startsWith(existing.slice(0, 32))) {
        return;
      }
    }
    seenStatements.add(key);
    facts.push(item);
  };

  // 1) Tier-A / live web sources
  for (let i = 0; i < sources.length; i += 1) {
    const src = sources[i];
    if (src.retractedOrCorrected) continue;
    const text = (src.snippet || src.title || '').trim();
    if (!text) continue;
    pushFact({
      id: `bp-src-${i}`,
      statement: text.length > 150 ? `${text.slice(0, 147)}…` : text,
      sourceLabel: src.sourceLabel || src.title || src.url,
      sourceUrl: src.url,
      tier: src.tier ?? 'BG',
      pubDate: src.pubDate,
    });
  }

  // 2) Active (non-expired) Living Fact Ledger matches
  for (const entry of ledgerMatches) {
    const isExpired = entry.expiresAt !== null && entry.expiresAt < now;
    if (isExpired) continue;
    pushFact({
      id: `bp-ldg-${entry.id}`,
      statement: entry.claimText.length > 150 ? `${entry.claimText.slice(0, 147)}…` : entry.claimText,
      sourceLabel: `${entry.sourceTitle} (سجل الحقائق)`,
      sourceUrl: entry.sourceUrl,
      tier: 'ledger',
      pubDate: new Date(entry.verifiedAt).toISOString().slice(0, 10),
    });
  }

  // 3) Verifiable numeric facts inside user attachments
  for (const doc of attachments) {
    const claims = extractVerifiableArticleClaims(doc.text.slice(0, 3500));
    for (const c of claims.slice(0, 2)) {
      pushFact({
        id: `bp-att-${doc.id}-${c.id}`,
        statement: c.contextSentence.slice(0, 150),
        sourceLabel: `${doc.name} (مرفق)`,
        tier: 'attachment',
      });
    }
  }

  // Prioritize Tier-A first, cap to 5 facts per plan spec
  facts.sort((a, b) => tierRank(a.tier) - tierRank(b.tier));
  const verifiedFacts = facts.slice(0, 5);
  const tierACount = verifiedFacts.filter(
    (f) => f.tier === 'A' || f.tier === 'ledger',
  ).length;

  // 4) Identify explicit evidence gaps (so writer avoids filling them with guesses)
  const knownGaps: BlueprintGapItem[] = [];
  if (verifiedFacts.length === 0) {
    knownGaps.push({
      id: 'gap-no-facts',
      descriptionAr:
        'لا توجد حقائق موثّقة محلياً بعد — فعّل البحث الحي أو أرفق وثيقة رسمية قبل الاعتماد على أرقام.',
    });
  } else if (tierACount === 0) {
    knownGaps.push({
      id: 'gap-no-tier-a',
      descriptionAr:
        'غياب مصدر أولي من الفئة A أو حقيقة معتمدة في السجل؛ تجنّب الجزم بأرقام غير رسمية.',
    });
  }

  const retractedCount = sources.filter((s) => s.retractedOrCorrected).length;
  if (retractedCount > 0) {
    knownGaps.push({
      id: 'gap-retraction',
      descriptionAr: `وُجدت ${retractedCount} إشارة تصحيح أو سحب لاحق بين المصادر — يجب التحقق قبل الاقتباس.`,
    });
  }

  const expiredLedger = ledgerMatches.filter(
    (e) => e.expiresAt !== null && e.expiresAt < now,
  );
  if (expiredLedger.length > 0) {
    knownGaps.push({
      id: 'gap-expired-ledger',
      descriptionAr: `لديك ${expiredLedger.length} حقيقة منتهية الصلاحية في السجل تتطلب تحديثاً رقمياً قبل النشر.`,
    });
  }

  const promptMentionsQuant =
    /%|٪|مليار|مليون|تضخم|نمو|ميزانية|صادرات|أسعار|سنة\s*\d{4}|\d{4}/.test(prompt);
  if (promptMentionsQuant && verifiedFacts.length < 2) {
    knownGaps.push({
      id: 'gap-quant',
      descriptionAr:
        'الطلب يتضمن مؤشرات كمية أو زمنية؛ يُستحسن إسناد كل رقم لسنة أساس وجهة إصدار.',
    });
  }

  // 5) Active constitutional constraints for this angle & mode
  const activeConstraints: BlueprintConstraintItem[] = [
    { id: 'c-base-51', code: '5.1', labelAr: 'فحص Gate-0 والموضوعية السيادية' },
    { id: 'c-base-52', code: '5.2', labelAr: 'حظر اختراع أرقام أو نسبتها لمصادر مجهولة' },
  ];

  const isLexiconActive =
    rules.length === 0 ||
    rules.some((r) => /^2\.3a?_/i.test(r.filename) && r.enabled);
  if (isLexiconActive) {
    activeConstraints.push({
      id: 'c-base-23',
      code: '2.3A',
      labelAr: 'تطبيق المعجم الدبلوماسي الرصين ومنع العبارات المطلقة',
    });
  }

  const angleItems = ANGLE_CONSTRAINTS_MAP[angle] ?? [];
  for (const item of angleItems) {
    if (!activeConstraints.some((c) => c.id === item.id)) {
      activeConstraints.push(item);
    }
  }

  if (mode === 'debunk') {
    activeConstraints.push({
      id: 'c-mode-debunk',
      code: '2.16',
      labelAr: 'فصل الادعاء عن الحقيقة الموثقة دون سخرية أو تجريح',
    });
  } else if (mode === 'crisis_response') {
    activeConstraints.push({
      id: 'c-mode-crisis',
      code: '3.5',
      labelAr: 'أولوية التوضيح الهادئ وسد فراغ المعلومة دون تبرير دفاعي',
    });
  }

  return {
    verifiedFacts,
    knownGaps: knownGaps.slice(0, 4),
    activeConstraints: activeConstraints.slice(0, 6),
    tierACount,
    hasSufficientGround: verifiedFacts.length >= 2 && tierACount >= 1,
  };
}

/**
 * Splits markdown article body into plain paragraphs with accurate character offsets
 * so the Silent Chief-Editor Pass can target specific flagged paragraphs only.
 */
function splitParagraphSpans(
  articleMarkdown: string,
): Array<{ text: string; start: number; end: number; index: number }> {
  const spans: Array<{ text: string; start: number; end: number; index: number }> = [];
  const regex = /[^\r\n]+(?:\r?\n(?!\s*\r?\n)[^\r\n]+)*/g;
  let match: RegExpExecArray | null;
  let index = 0;

  while ((match = regex.exec(articleMarkdown)) !== null) {
    const raw = match[0];
    const trimmed = raw.trim();
    // Skip headings, markdown separators, tables, and very short fragments
    if (
      trimmed.length < 40 ||
      /^#{1,6}\s/.test(trimmed) ||
      /^---+$/.test(trimmed) ||
      /^\|/.test(trimmed)
    ) {
      continue;
    }
    const leadingWs = raw.indexOf(trimmed);
    const start = match.index + Math.max(0, leadingWs);
    const end = start + trimmed.length;
    spans.push({ text: trimmed, start, end, index });
    index += 1;
  }

  return spans;
}

/**
 * Silent Chief-Editor Pass: flags only paragraphs that contain unverified numeric claims,
 * constitutional breaches, or editorial advisories, locking verified tokens verbatim.
 */
export function buildSilentCritiqueTargets(params: {
  articleMarkdown: string;
  guardrailAudit?: GuardrailAuditResult | null;
  sources?: WebGroundingSource[];
  attachments?: AttachedEditorialDocument[];
  maxTargets?: number;
}): SilentCritiqueTarget[] {
  const {
    articleMarkdown,
    guardrailAudit,
    sources = [],
    attachments = [],
    maxTargets = 5,
  } = params;

  const spans = splitParagraphSpans(articleMarkdown);
  if (spans.length === 0) return [];

  const claimReport =
    sources.length > 0 || attachments.length > 0
      ? verifyArticleClaimsAgainstSources({
          articleMarkdown,
          webSources: sources,
          attachments,
        })
      : null;

  const unverifiedItems: FactClaimVerification[] =
    claimReport?.items.filter((i) => i.status === 'unverified') ?? [];
  const matchedTokens =
    claimReport?.items
      .filter((i) => i.status === 'matched' || i.status === 'approximate')
      .map((i) => i.rawToken) ?? [];

  const targets: SilentCritiqueTarget[] = [];

  for (const span of spans) {
    if (targets.length >= maxTargets) break;

    const breaches = (guardrailAudit?.findings ?? []).filter(
      (f) => f.matchedText && span.text.includes(f.matchedText),
    );
    const advisories = (guardrailAudit?.advisoryFindings ?? []).filter(
      (a) => a.matchedText && span.text.includes(a.matchedText),
    );
    const unverifiedHere = unverifiedItems.filter((u) =>
      span.text.includes(u.rawToken),
    );

    if (breaches.length === 0 && advisories.length === 0 && unverifiedHere.length === 0) {
      continue;
    }

    const lockedTokens = Array.from(
      new Set(matchedTokens.filter((tok) => span.text.includes(tok))),
    );

    let severity: SilentCritiqueTarget['severity'] = 'advisory';
    const reasons: string[] = [];
    const directives: string[] = [];

    if (breaches.length > 0) {
      severity = 'breach';
      reasons.push(
        `مخالفة دستورية (${breaches.map((b) => `«${b.matchedText ?? b.ref}»`).join('، ')})`,
      );
      directives.push(
        `استبدل أو أزل العبارات المخالفة: ${breaches.map((b) => `${b.matchedText ?? b.ref}${b.replacement ? ` → ${b.replacement}` : ''}`).join('؛ ')}.`,
      );
    }

    if (unverifiedHere.length > 0) {
      if (severity !== 'breach') severity = 'unverified_claim';
      reasons.push(
        `أرقام غير مسنودة في المصادر (${unverifiedHere.map((u) => u.rawToken).slice(0, 3).join('، ')})`,
      );
      directives.push(
        `لا تخترع أرقاماً؛ صُغ الأرقام غير المسنودة بصيغة نسبية/محايدة أو احذف الجزم فيها ما لم تُثبّت بمصدر: ${unverifiedHere.map((u) => u.rawToken).slice(0, 4).join('، ')}.`,
      );
    }

    if (advisories.length > 0) {
      reasons.push(
        `ملاحظة تدقيق سياقي (${advisories.map((a) => a.ref || a.domain).slice(0, 2).join('، ')})`,
      );
      directives.push(
        ...advisories.slice(0, 2).map((a) => a.guidance || a.domain),
      );
    }

    if (lockedTokens.length > 0) {
      directives.push(
        `حافظ حرفياً على الأرقام المؤكدة التالية دون تغيير: ${lockedTokens.join('، ')}.`,
      );
    }

    targets.push({
      id: `sc-${span.index}-${span.start}`,
      paragraphIndex: span.index,
      paragraphText: span.text,
      startOffset: span.start,
      endOffset: span.end,
      reasonAr: reasons.join(' · '),
      severity,
      lockedTokens,
      guidanceDirective: directives.join(' '),
    });
  }

  return targets;
}
