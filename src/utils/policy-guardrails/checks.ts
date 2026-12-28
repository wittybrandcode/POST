import type { EditorialMode, EditorialRuleFile } from "../../types/editorial";
import { partitionMarkdownAuditLines } from "../editorial-rules/auditPartition";
import type {
  AdvisoryAuditFinding,
  CompiledLexiconGuard,
  DeterministicGuardFinding,
  GuardrailAuditResult,
} from "./types";
import {
  extractCompiledAdvisoryChecks,
  extractCompiledLexiconGuards,
  extractTrilingualMatrix,
} from "./lexicon";
import {
  findUnanchoredQuantitativeParagraphs,
  isQuantitativeCheckEnabledForMode,
  normalizeArabicIndicDigits,
  OFFICIAL_OR_DATED_ANCHOR_RE,
  stripTailSectionsForFactCheck,
} from "./quantitative";

const SPONSORSHIP_CLAIM_RE =
  /(?:بدعم\s+(?:مالي\s+|استراتيجي\s+)?من\s+(?:شركة|مؤسسة|بنك|مجموعة)|برعاية\s+(?:حصرية\s+|مباشرة\s+)?من|بشراكة\s+إعلانية\s+مع|الراعي\s+(?:الحصري|الاستراتيجي|الرسمي)\s+(?:لـ|لهذا|لهذه)|مقال\s+ترويجي|مادة\s+إعلانية)/i;

const FIREWALL_DISCLOSURE_54_RE =
  /(?:استقلالية\s+التحرير|الاستقلالية\s+التحريرية\s+الكاملة|إفصاح\s+تحريري|مع\s+احتفاظ\s+هيئة\s+تحرير|دون\s+تدخل\s+الراعي)/i;

const PROMOTIONAL_PR_PHRASE_RE =
  /(?:الرائدة\s+(?:عالمياً|إقليمياً|بالمنطقة)|الشركة\s+(?:المثالية|الأفضل|المتفوقة)|تجربة\s+(?:فريدة|لا\s+مثيل\s+لها)|بفضل\s+(?:الرؤية\s+الفريدة|القيادة\s+الملهمة|الابتكار\s+المطلق)|تواصل\s+ريادتها\s+المطلقة|أفضل\s+(?:خدمة|عرض|منتج)\s+في\s+السوق|تستحق\s+الثقة\s+المطلقة|قفزة\s+تاريخية\s+مبهرة|حلول\s+ثورية\s+متكاملة|شريكنا\s+الاستراتيجي\s+الأول|عوائد\s+مضمونة\s+بلا\s+مخاطر|أرباحاً?\s+مضمونة\s+بلا\s+مخاطر|نجاح\s+باهر\s+لا\s+مثيل\s+له)/i;

const COMMERCIAL_ENTITY_MARKER_RE =
  /(?:شركة|مؤسسة|مجموعة|بنك|مصرف|منصة|منتج|علامة\s+تجارية|المستثمر|المموّل|المطوّر)/i;

const PROMOTIONAL_SUPERLATIVE_RE =
  /(?:ريادة\s+مطلقة|نمو\s+أسطوري|نجاح\s+باهر|تفوق\s+كاسح|لا\s+منافس\s+لها|جودة\s+لا\s+تضاهى|ثقة\s+مطلقة|مضمونة\s+بلا\s+مخاطر|الأفضل\s+على\s+الإطلاق|رؤية\s+فريدة)/gi;

const INDEPENDENT_BALANCE_SIGNAL_RE =
  /(?:ONS|APS|بنك الجزائر|الجمارك|وزارة|هيئة الرقابة|مجلس المنافسة|تدقيق مستقل|تقييم مستقل|مقارنةً?\s+بـ|في المقابل|بالمقابل|وفق التقرير المالي|نسبة المديونية|كلفة|تكلفة|عجز|خسائر|تحديات|مخاطر|تراجع|اختبار الجدوى|المنافسون|المنافسة)/i;

export function checkEditorialConflict54(markdown: string): DeterministicGuardFinding[] {
  const body = stripTailSectionsForFactCheck(markdown);
  if (!body) return [];

  const hasArticleDisclosure = FIREWALL_DISCLOSURE_54_RE.test(body);
  const blocks = body
    .split(/\n{2,}/)
    .map((b) => b.trim())
    .filter(Boolean);

  const findings: DeterministicGuardFinding[] = [];
  const seenMatches = new Set<string>();

  for (const block of blocks) {
    if (
      /^#{1,6}\s+/.test(block) ||
      /^(?:-{3,}|\*{3,}|_{3,})$/.test(block) ||
      /^!\[/.test(block)
    ) {
      continue;
    }

    const sponsorMatch = block.match(SPONSORSHIP_CLAIM_RE);
    if (sponsorMatch && sponsorMatch[0] && !hasArticleDisclosure) {
      const mText = sponsorMatch[0].trim();
      if (!seenMatches.has(mText)) {
        seenMatches.add(mText);
        findings.push({
          id: 'COI-001',
          ref: '5.4 §1.3 / §3',
          severity: 'warn',
          matchedText: mText,
          replacement:
            'أُنتجت هذه المادة مع التزام هيئة التحرير بالاستقلالية التحريرية الكاملة في المنهجية والاستنتاج (5.4).',
          message: `رُصدت إشارة رعاية أو تمويل («${mText}») دون وسم الإفصاح التحريري الملزم وفق ميثاق استقلالية التحرير (5.4 §3).`,
        });
      }
      continue;
    }

    const promoDirectMatch = block.match(PROMOTIONAL_PR_PHRASE_RE);
    const hasCommercialMarker = COMMERCIAL_ENTITY_MARKER_RE.test(block);
    const superlativeMatches = block.match(PROMOTIONAL_SUPERLATIVE_RE) ?? [];
    const hasPromotionalStack = hasCommercialMarker && superlativeMatches.length >= 2;

    if (promoDirectMatch?.[0] || hasPromotionalStack) {
      const hasBalanceAndAnchor =
        INDEPENDENT_BALANCE_SIGNAL_RE.test(block) &&
        OFFICIAL_OR_DATED_ANCHOR_RE.test(normalizeArabicIndicDigits(block));
      if (hasBalanceAndAnchor && hasArticleDisclosure) {
        continue;
      }
      if (hasBalanceAndAnchor && !promoDirectMatch?.[0]) {
        continue;
      }

      const mText = (promoDirectMatch?.[0] ?? superlativeMatches[0] ?? '').trim();
      if (mText && !seenMatches.has(mText)) {
        seenMatches.add(mText);
        findings.push({
          id: 'COI-001',
          ref: '5.4 §1.3 / §3',
          severity: 'warn',
          matchedText: mText,
          replacement:
            'استبدال عبارات الترويج والمبالغة التجارية بمؤشرات أداء مستقلة وتكلفة/مخاطر مقارنة مسندة زمنياً.',
          message: `صياغة دعائية ترويجية لكيان تجاري («${mText}») تفتقر لتوازن المخاطر والمؤشرات المستقلة أو الإفصاح التحريري (5.4).`,
        });
      }
    }
  }

  return findings.slice(0, 4);
}

export function runDeterministicPolicyGuardrails(
  text: string,
  options: {
    mode?: EditorialMode;
    isCleanView?: boolean;
    rules?: EditorialRuleFile[];
  } = {},
): GuardrailAuditResult {
  const trimmed = text.trim();
  if (!trimmed) {
    return {
      passed: true,
      errorCount: 0,
      warningCount: 0,
      findings: [],
      advisoryFindings: [],
    };
  }

  const findings: DeterministicGuardFinding[] = [];
  const advisoryFindings: AdvisoryAuditFinding[] = [];
  const guards = extractCompiledLexiconGuards(options.rules);
  const advisories = extractCompiledAdvisoryChecks(options.rules);

  // 1. Lexicon & Sovereign Terminology Checks (2.3 §6 / 2.3A / 2.15 / 5.1 / 5.2)
  for (const guard of guards) {
    try {
      const regex = new RegExp(guard.pattern, 'i');
      const match = trimmed.match(regex);
      if (match && match[0]) {
        findings.push({
          id: guard.id,
          ref: guard.ref,
          severity: guard.severity === 'error' ? 'error' : 'warn',
          matchedText: match[0],
          replacement: guard.replacement,
          message: `${guard.reason} (العبارة المرصودة: «${match[0]}»)`,
        });
      }
    } catch {
      // Ignore malformed custom regex
    }
  }

  // 2. Sentence-Scoped Quantitative Freshness & Tier-A Anchoring Check (5.2 §6 v2.5)
  const checkQuantitative = isQuantitativeCheckEnabledForMode(options.mode);
  if (checkQuantitative) {
    const { unanchoredDetails } = findUnanchoredQuantitativeParagraphs(trimmed);
    for (const detail of unanchoredDetails.slice(0, 6)) {
      findings.push({
        id: 'FRESH-001',
        ref: '5.2 §6',
        severity: 'warn',
        matchedText: detail.matchedText,
        replacement:
          'إضافة سنة/فصل النشرية الرسمية (مثلاً: الربع الأول 2026) واسم الجهة المصدرية المعتمدة (Tier-A) داخل الجملة نفسها أو المجاورة لها دون حذف الأرقام.',
        message: `تتضمن فقرة في المتن أرقاماً أو نسباً دون سنة/فصل النشرية الرسمية أو مرجعية مصدرية في الجملة نفسها أو المجاورة لها («${detail.snippet}${detail.snippet.length >= 90 ? '…' : ''}»).`,
      });
    }
  }

  // 3. Clean Publish View & Scaffolding Leak Guard
  if (options.isCleanView) {
    const docLinkMatch = trimmed.match(/\[[^\]]+\]\(editorial-doc:\/\/[^)]+\)|editorial-doc:\/\/[^\s)]+/i);
    const metaHeadingMatch = trimmed.match(
      /(?:^|\n)(#{1,4}\s*(?:بطاقة التوجيه التحريري|مصفوفة تتبع الأدلة|Evidence Trace|نقاط تحتاج تحققاً بشرياً)[^\n]*)/i,
    );
    const scaffoldTagMatch = trimmed.match(
      /\(\s*(?:5W\+3|5W|Lead|Context|Hidden\s+Layer|Projections?|Pre-bunking|Evidence\s+Trace)\s*\)/i,
    );
    const leakMatchedText =
      docLinkMatch?.[0] ?? metaHeadingMatch?.[1] ?? scaffoldTagMatch?.[0];
    if (leakMatchedText) {
      findings.push({
        id: 'CLEAN-001',
        ref: '2.4 / فصل الصافي',
        severity: 'warn',
        matchedText: leakMatchedText,
        replacement:
          'إزالة رمز التدقيق الداخلي أو الوسم المنهجي ودمج المعنى في صياغة صحفية صافية.',
        message:
          'رُصد أثر لرمز تدقيق داخلي أو وسم سقالة منهجية داخل النسخة الصافية — يُنصح بمراجعته أو إصلاحه قبل النشر.',
      });
    }
  }

  // 4. Editorial Firewall & Promotional Conflict-of-Interest Guard (5.4 §1.3 / §3)
  const conflictFindings = checkEditorialConflict54(trimmed);
  for (const cf of conflictFindings) {
    findings.push(cf);
  }

  // 5. Trilingual Equivalence FR/EN Guardrail Check (2.3A trilingual_equivalence_matrix)
  const trilingualFindings = checkTrilingualCompliance(trimmed, options.rules);
  for (const tf of trilingualFindings) {
    findings.push(tf);
  }

  // 5. Context-Sensitive Domain Advisory Checks (2.3A ADV-* — non-blocking, human review hints)
  for (const adv of advisories) {
    try {
      const regex = new RegExp(adv.pattern, 'i');
      const match = trimmed.match(regex);
      if (match && match[0]) {
        advisoryFindings.push({
          id: adv.id,
          domain: adv.domain || 'تدقيق السياق والمصطلح',
          ref: adv.ref || '2.3A',
          matchedText: match[0],
          guidance: adv.guidance,
          exception: adv.exception || '',
        });
      }
    } catch {
      // Ignore malformed custom regex
    }
  }

  const errorCount = findings.filter((f) => f.severity === 'error').length;
  const warningCount = findings.filter((f) => f.severity === 'warn').length;

  return {
    passed: errorCount === 0 && warningCount === 0,
    errorCount,
    warningCount,
    findings,
    advisoryFindings,
  };
}

export function escapeRegExpSafe(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function stripUrlsAndDocLinks(text: string): string {
  return text
    .replace(/https?:\/\/[^\s)]+/gi, ' ')
    .replace(/editorial-doc:\/\/[^\s)]+/gi, ' ');
}

export function splitForbiddenFrEnPhrases(raw: string): string[] {
  return raw
    .split(/\s*[/·,]\s*/)
    .map((p) => p.trim())
    .filter((p) => {
      const wordCount = p.split(/\s+/).filter(Boolean).length;
      return wordCount >= 2 && p.length >= 6;
    });
}

export function checkTrilingualCompliance(
  text: string,
  rules?: EditorialRuleFile[],
): DeterministicGuardFinding[] {
  // Fast exit if text has almost no Latin letters
  if (!/[A-Za-z]{4,}/.test(text)) {
    return [];
  }

  const cleanedText = stripUrlsAndDocLinks(text);
  const terms = extractTrilingualMatrix(rules);
  const findings: DeterministicGuardFinding[] = [];
  const seenIds = new Set<string>();

  for (const term of terms) {
    if (!term.forbidden_fr_en || seenIds.has(term.id)) continue;
    const phrases = splitForbiddenFrEnPhrases(term.forbidden_fr_en);
    for (const phrase of phrases) {
      try {
        const rx = new RegExp(
          `(^|[^A-Za-zÀ-ÿ0-9])(${escapeRegExpSafe(phrase)})(?=$|[^A-Za-zÀ-ÿ0-9])`,
          'i',
        );
        const m = cleanedText.match(rx);
        if (m && m[2]) {
          seenIds.add(term.id);
          findings.push({
            id: term.id,
            ref: `${term.ref} · تكافؤ ثلاثي`,
            severity: 'warn',
            matchedText: m[2],
            replacement: `AR: ${term.ar} | FR: ${term.fr} | EN: ${term.en}`,
            message: `مصطلح أجنبي غير منضبط في الصياغة ثلاثية اللغة («${m[2]}»)؛ استبدله بالمكافئ المعتمد (${term.domain}).`,
          });
          break;
        }
      } catch {
        // Ignore invalid phrase pattern
      }
    }
  }

  return findings;
}

