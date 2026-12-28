import type { EditorialRuleFile } from "../../../types/editorial";
import { partitionMarkdownAuditLines } from "../../editorial-rules/auditPartition";
import { escapeRegExpSafe, splitForbiddenFrEnPhrases } from "../checks";
import { extractCompiledLexiconGuards, extractTrilingualMatrix } from "../lexicon";

const DETERMINISTIC_SAFE_SWAPS: Record<string, string> = {
  'LEX-001': 'مراجعة حسابات المصالح',
  'LEX-002': 'إعادة تموضع استراتيجي',
  'LEX-003': 'وفق المعطيات الرسمية المعلنة',
  'LEX-004': 'محوري',
  'LEX-005': 'إقليم خاضع لتصفية الاستعمار وفق قرارات الأمم المتحدة',
};

const PLACEHOLDER_OR_INSTRUCTION_RE =
  /\((?:اسم|الجهة|القيمة|التاريخ|المصدر|المكان|النسبة|الفترة)[^)]*\)|^(?:ابدأ|احذف|أضف|تحقق|انسب|حدد|فصل)\s+/u;

export function autoFixGuardrailBreaches(
  markdown: string,
  rules?: EditorialRuleFile[],
): { fixedMarkdown: string; replacementsApplied: number } {
  const guards = extractCompiledLexiconGuards(rules);
  const trilingualTerms = extractTrilingualMatrix(rules);
  const { lines, zones } = partitionMarkdownAuditLines(markdown);
  let replacementsApplied = 0;

  const applyToLine = (line: string): string => {
    let working = line;
    for (const guard of guards) {
      try {
        const regex = new RegExp(guard.pattern, 'gi');
        const preferred =
          guard.safe_swap?.trim() ||
          DETERMINISTIC_SAFE_SWAPS[guard.id] ||
          guard.replacement.split(/\s*\/\s*/)[0]?.trim() ||
          '';
        if (!preferred || PLACEHOLDER_OR_INSTRUCTION_RE.test(preferred)) continue;

        working = working.replace(regex, () => {
          replacementsApplied += 1;
          return preferred;
        });
      } catch {
        // Skip malformed custom patterns cleanly
      }
    }

    if (/[A-Za-z]{4,}/.test(working)) {
      for (const term of trilingualTerms) {
        if (!term.forbidden_fr_en) continue;
        const phrases = splitForbiddenFrEnPhrases(term.forbidden_fr_en);
        for (const phrase of phrases) {
          try {
            const rx = new RegExp(
              `(^|[^A-Za-zÀ-ÿ0-9])(${escapeRegExpSafe(phrase)})(?=$|[^A-Za-zÀ-ÿ0-9])`,
              'gi',
            );
            const swapTarget = term.en;
            working = working.replace(rx, (full, prefix: string) => {
              if (/https?:|editorial-doc:/i.test(full)) return full;
              replacementsApplied += 1;
              return `${prefix}${swapTarget}`;
            });
          } catch {
            // Ignore malformed phrase
          }
        }
      }
    }

    return working.replace(/[ \t]{2,}/g, ' ');
  };

  const nextLines = lines.map((line, idx) =>
    zones[idx] === 'article' ? applyToLine(line) : line,
  );

  return {
    fixedMarkdown: nextLines.join('\n'),
    replacementsApplied,
  };
}
