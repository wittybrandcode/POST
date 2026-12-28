import type { EditorialRuleFile } from "../../types/editorial";
import type {
  CompiledAdvisoryCheck,
  CompiledLexiconGuard,
  DomainGlossary,
  DomainGlossaryEntry,
  FewShotContrastPair,
  RuleReviewStatus,
  TrilingualTermEntry,
} from "./types";

const FALLBACK_LEXICON_GUARDS: CompiledLexiconGuard[] = [
  {
    id: 'LEX-001',
    ref: '2.3 §6',
    severity: 'error',
    pattern: 'انفراجة بعد ضغوط|تنازلات دبلوماسية|صلح سياسي|رضوخ جزائري',
    safe_swap: 'مراجعة حسابات المصالح',
    replacement: 'مراجعة حسابات المصالح والشراكة المتكافئة / تقارب تفرضه معطيات الطاقة والأمن',
    reason: 'مصطلح دعائي مرفوض في توصيف تفاعلات القوى الكبرى مع الجزائر',
  },
  {
    id: 'LEX-002',
    ref: '2.3 §6 / 2.15',
    severity: 'error',
    pattern: 'خيانة الحلفاء|غدر الحليف|ضربة موجهة للجزائر|طعنة في الظهر',
    safe_swap: 'إعادة تموضع استراتيجي',
    replacement: 'إعادة تموضع استراتيجي / تحول لوجستي يفرض بناء بدائل',
    reason: 'يخرق قاعدة المناطق الرمادية «هاجم الأثر ولا تهاجم المُصدِر»',
  },
  {
    id: 'LEX-003',
    ref: '5.2 §3',
    severity: 'error',
    pattern: 'أفادت مصادر مطلعة|كشفت جهات خفية|تقديرات غير رسمية|قالت مصادر مقربة',
    safe_swap: 'وفق المعطيات الرسمية المعلنة',
    replacement: 'وفق المعطيات الرسمية الصادرة عن (ONS / بنك الجزائر / الجمارك / APS)',
    reason: 'المصادر المجهولة محظورة في الشأن الداخلي وتُستبدل بفهرس Tier-A',
  },
  {
    id: 'LEX-004',
    ref: '2.3 §2.3 / 2.19',
    severity: 'warn',
    pattern: 'تاريخي ومفاجئ|مهم جداً|خطير جداً|كارثة غير مسبوقة|صفعة قاسية|سحق الخصم',
    safe_swap: 'محوري',
    replacement: 'أفعال حركة دقيقة وأرقام موثقة تشرح الأثر الميكانيكي دون تهويل',
    reason: 'تعبير إنشائي/انفعالي يضعف الرصانة التفسيرية أمام القارئ الخارجي المتشكك (2.12)',
  },
  {
    id: 'LEX-005',
    ref: '2.3 §6 / 5.1',
    severity: 'error',
    pattern: 'خلاف حدودي ثنائي|نزاع حدودي ثنائي|الصحراء المغربية',
    safe_swap: 'إقليم خاضع لتصفية الاستعمار وفق قرارات الأمم المتحدة',
    replacement: 'إقليم خاضع لتصفية الاستعمار وفق قرارات الأمم المتحدة / حق تقرير المصير',
    reason: 'توصيف مرفوض قانونياً لملف الصحراء الغربية في المعجم السيادي',
  },
];

function filterValidGuards(list: unknown): CompiledLexiconGuard[] {
  if (!Array.isArray(list)) return [];
  return list.filter(
    (g): g is CompiledLexiconGuard =>
      typeof g === 'object' &&
      g !== null &&
      typeof (g as CompiledLexiconGuard).id === 'string' &&
      typeof (g as CompiledLexiconGuard).pattern === 'string' &&
      (g as CompiledLexiconGuard).pattern.trim().length > 0,
  );
}

export function extractCompiledLexiconGuards(
  rules?: EditorialRuleFile[],
): CompiledLexiconGuard[] {
  if (!rules || rules.length === 0) {
    return FALLBACK_LEXICON_GUARDS;
  }

  let baseGuards: CompiledLexiconGuard[] | null = null;

  // Prefer live/local standalone 2.3A_Sovereign_Lexicon_Guardrails.json so local edits apply immediately
  const standaloneLexicon = rules.find(
    (r) => r.filename === '2.3A_Sovereign_Lexicon_Guardrails.json',
  );
  if (standaloneLexicon && standaloneLexicon.enabled) {
    try {
      const parsed = JSON.parse(standaloneLexicon.content) as {
        deterministic_guards?: unknown;
      };
      const valid = filterValidGuards(parsed?.deterministic_guards);
      if (valid.length > 0) {
        baseGuards = valid;
      }
    } catch {
      // Fallback to compiled AI policy pack if local JSON edit has syntax error
    }
  }

  if (!baseGuards) {
    const packRule = rules.find((r) => r.filename === '00_AI_Policy_Pack.json');
    if (packRule && packRule.enabled) {
      try {
        const parsed = JSON.parse(packRule.content) as {
          lexicon?: { deterministic_guards?: unknown };
        };
        const valid = filterValidGuards(parsed?.lexicon?.deterministic_guards);
        if (valid.length > 0) {
          baseGuards = valid;
        }
      } catch {
        // Fallback cleanly if custom JSON edit is temporarily invalid
      }
    }
  }

  const effectiveBase = baseGuards ?? FALLBACK_LEXICON_GUARDS;

  const customExtra: CompiledLexiconGuard[] = [];
  for (const rule of rules) {
    if (
      rule.layerId !== 'custom' ||
      !rule.enabled ||
      !/\.json$/i.test(rule.filename)
    ) {
      continue;
    }
    try {
      const parsed = JSON.parse(rule.content) as {
        deterministic_guards?: unknown;
      };
      customExtra.push(...filterValidGuards(parsed?.deterministic_guards));
    } catch {
      // Ignore malformed custom JSON rules
    }
  }

  if (customExtra.length === 0) {
    return effectiveBase;
  }

  const seenPatterns = new Set(effectiveBase.map((g) => g.pattern.trim()));
  const merged = [...effectiveBase];
  for (const extra of customExtra) {
    if (!seenPatterns.has(extra.pattern.trim())) {
      seenPatterns.add(extra.pattern.trim());
      merged.push(extra);
    }
  }
  return merged;
}

export function extractCompiledAdvisoryChecks(
  rules?: EditorialRuleFile[],
): CompiledAdvisoryCheck[] {
  if (!rules || rules.length === 0) return [];
  const standaloneLexicon = rules.find(
    (r) => r.filename === '2.3A_Sovereign_Lexicon_Guardrails.json',
  );
  if (!standaloneLexicon || !standaloneLexicon.enabled) return [];

  try {
    const parsed = JSON.parse(standaloneLexicon.content) as {
      advisory_checks?: unknown;
    };
    if (!Array.isArray(parsed?.advisory_checks)) return [];
    return parsed.advisory_checks.filter(
      (item): item is CompiledAdvisoryCheck =>
        typeof item === 'object' &&
        item !== null &&
        typeof (item as CompiledAdvisoryCheck).id === 'string' &&
        typeof (item as CompiledAdvisoryCheck).pattern === 'string' &&
        (item as CompiledAdvisoryCheck).pattern.trim().length > 0 &&
        typeof (item as CompiledAdvisoryCheck).guidance === 'string',
    );
  } catch {
    return [];
  }
}

export function extractDomainGlossaries(
  rules?: EditorialRuleFile[],
): DomainGlossary[] {
  if (!rules || rules.length === 0) return [];
  const standaloneLexicon = rules.find(
    (r) => r.filename === '2.3A_Sovereign_Lexicon_Guardrails.json',
  );
  const packRule = rules.find((r) => r.filename === '00_AI_Policy_Pack.json');

  const tryParseGlossaries = (rawList: unknown): DomainGlossary[] => {
    if (!Array.isArray(rawList)) return [];
    return rawList.filter(
      (g): g is DomainGlossary =>
        typeof g === 'object' &&
        g !== null &&
        typeof (g as DomainGlossary).domain_id === 'string' &&
        typeof (g as DomainGlossary).title === 'string' &&
        Array.isArray((g as DomainGlossary).entries),
    );
  };

  if (standaloneLexicon && standaloneLexicon.enabled) {
    try {
      const parsed = JSON.parse(standaloneLexicon.content) as {
        domain_glossaries?: unknown;
      };
      const valid = tryParseGlossaries(parsed?.domain_glossaries);
      if (valid.length > 0) return valid;
    } catch {
      // Fallback cleanly to compiled pack
    }
  }

  if (packRule && packRule.enabled) {
    try {
      const parsed = JSON.parse(packRule.content) as {
        lexicon?: { domain_glossaries?: unknown };
      };
      const valid = tryParseGlossaries(parsed?.lexicon?.domain_glossaries);
      if (valid.length > 0) return valid;
    } catch {
      // Fallback cleanly
    }
  }

  return [];
}

export function extractTrilingualMatrix(
  rules?: EditorialRuleFile[],
): TrilingualTermEntry[] {
  if (!rules || rules.length === 0) return [];
  const standaloneLexicon = rules.find(
    (r) => r.filename === '2.3A_Sovereign_Lexicon_Guardrails.json',
  );
  const packRule = rules.find((r) => r.filename === '00_AI_Policy_Pack.json');

  const filterValid = (rawList: unknown): TrilingualTermEntry[] => {
    if (!Array.isArray(rawList)) return [];
    return rawList.filter(
      (item): item is TrilingualTermEntry =>
        typeof item === 'object' &&
        item !== null &&
        typeof (item as TrilingualTermEntry).id === 'string' &&
        typeof (item as TrilingualTermEntry).ar === 'string' &&
        typeof (item as TrilingualTermEntry).fr === 'string' &&
        typeof (item as TrilingualTermEntry).en === 'string',
    );
  };

  if (standaloneLexicon && standaloneLexicon.enabled) {
    try {
      const parsed = JSON.parse(standaloneLexicon.content) as {
        trilingual_equivalence_matrix?: unknown;
      };
      const valid = filterValid(parsed?.trilingual_equivalence_matrix);
      if (valid.length > 0) return valid;
    } catch {
      // Fallback cleanly to compiled pack
    }
  }

  if (packRule && packRule.enabled) {
    try {
      const parsed = JSON.parse(packRule.content) as {
        lexicon?: { trilingual_matrix?: unknown };
      };
      const valid = filterValid(parsed?.lexicon?.trilingual_matrix);
      if (valid.length > 0) return valid;
    } catch {
      // Fallback cleanly
    }
  }

  return [];
}

export function extractFewShotContrastPairs(
  rules?: EditorialRuleFile[],
): FewShotContrastPair[] {
  if (!rules || rules.length === 0) return [];
  const standaloneLexicon = rules.find(
    (r) => r.filename === '2.3A_Sovereign_Lexicon_Guardrails.json',
  );
  const packRule = rules.find((r) => r.filename === '00_AI_Policy_Pack.json');

  const filterValid = (rawList: unknown): FewShotContrastPair[] => {
    if (!Array.isArray(rawList)) return [];
    return rawList.filter(
      (item): item is FewShotContrastPair =>
        typeof item === 'object' &&
        item !== null &&
        typeof (item as FewShotContrastPair).topic === 'string' &&
        typeof (item as FewShotContrastPair).rejected_pattern === 'string' &&
        typeof (item as FewShotContrastPair).approved_pattern === 'string',
    );
  };

  if (standaloneLexicon && standaloneLexicon.enabled) {
    try {
      const parsed = JSON.parse(standaloneLexicon.content) as {
        few_shot_contrast_pairs?: unknown;
      };
      const valid = filterValid(parsed?.few_shot_contrast_pairs);
      if (valid.length > 0) return valid;
    } catch {
      // Fallback cleanly to compiled pack
    }
  }

  if (packRule && packRule.enabled) {
    try {
      const parsed = JSON.parse(packRule.content) as {
        few_shot_contrast_pairs?: unknown;
      };
      const valid = filterValid(parsed?.few_shot_contrast_pairs);
      if (valid.length > 0) return valid;
    } catch {
      // Fallback cleanly
    }
  }

  return [];
}

export function evaluateRuleReviewStatus(
  rule: Pick<EditorialRuleFile, 'filename' | 'content'>,
  now: Date = new Date(),
): RuleReviewStatus {
  let lastReviewed: string | null = null;
  let reviewCycle: string | null = null;

  if (rule.filename.toLowerCase().endsWith('.json')) {
    try {
      const parsed = JSON.parse(rule.content) as {
        meta?: { last_reviewed?: unknown; review_cycle?: unknown };
      };
      if (typeof parsed?.meta?.last_reviewed === 'string') {
        lastReviewed = parsed.meta.last_reviewed.trim();
      }
      if (typeof parsed?.meta?.review_cycle === 'string') {
        reviewCycle = parsed.meta.review_cycle.trim();
      }
    } catch {
      // Ignore temporary invalid JSON
    }
  } else {
    const lrMatch = rule.content.match(
      /\*\*تاريخ آخر مراجعة:\*\*\s*([0-9]{4}-[0-9]{2}-[0-9]{2})/,
    );
    const rcMatch = rule.content.match(/\*\*دورية المراجعة:\*\*\s*([^\n*]+)/);
    lastReviewed = lrMatch ? lrMatch[1].trim() : null;
    reviewCycle = rcMatch ? rcMatch[1].trim() : null;
  }

  if (!lastReviewed) {
    return {
      status: 'untracked',
      lastReviewed: null,
      reviewCycle,
      ageDays: null,
      maxDays: null,
      labelAr: 'غير مؤرخة',
    };
  }

  const parsedDate = new Date(`${lastReviewed}T00:00:00Z`);
  if (Number.isNaN(parsedDate.getTime())) {
    return {
      status: 'untracked',
      lastReviewed,
      reviewCycle,
      ageDays: null,
      maxDays: null,
      labelAr: 'تاريخ غير صالح',
    };
  }

  let maxDays = 90;
  let dueSoonDays = 75;
  if (reviewCycle) {
    if (/شهري/.test(reviewCycle)) {
      maxDays = 45;
      dueSoonDays = 30;
    } else if (/ربع/.test(reviewCycle)) {
      maxDays = 105;
      dueSoonDays = 85;
    } else if (/6\s*أشهر|نصف\s*سنوي/.test(reviewCycle)) {
      maxDays = 200;
      dueSoonDays = 175;
    } else if (/مع كل تحديث/.test(reviewCycle)) {
      maxDays = 180;
      dueSoonDays = 150;
    }
  }

  const ageDays = Math.floor((now.getTime() - parsedDate.getTime()) / 86_400_000);
  if (ageDays > maxDays) {
    return {
      status: 'overdue',
      lastReviewed,
      reviewCycle,
      ageDays,
      maxDays,
      labelAr: `متأخرة عن المراجعة (${ageDays} ي)`,
    };
  }
  if (ageDays >= dueSoonDays) {
    return {
      status: 'due_soon',
      lastReviewed,
      reviewCycle,
      ageDays,
      maxDays,
      labelAr: `تستحق المراجعة قريباً (${lastReviewed})`,
    };
  }
  return {
    status: 'fresh',
    lastReviewed,
    reviewCycle,
    ageDays,
    maxDays,
    labelAr: reviewCycle ? `مراجعة: ${lastReviewed} (${reviewCycle})` : `مراجعة: ${lastReviewed}`,
  };
}

