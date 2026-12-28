import type {
  CalibrationEvent,
  CalibrationEventType,
  ChatSession,
  EditorialRuleFile,
} from '../types/editorial';
import {
  computeArticleQaScore,
  evaluateRuleReviewStatus,
  extractCompiledLexiconGuards,
} from './policyGuardrails';

export interface CalibrationReport62 {
  schema: 'editorial-calibration-report/6.2';
  generatedAt: string;
  totalSessions: number;
  evaluatedArticles: number;
  averageQaScore: number;
  gate0PassRatePercent: number;
  totalCalibrationEvents: number;
  eventCounts: Record<CalibrationEventType, number>;
  topRecurringRules: Array<{ ruleRef: string; count: number }>;
  overdueRulesCount: number;
  recommendationsAr: string[];
  recentOverrides: CalibrationEvent[];
}

export interface CalibrationRuleSuggestion {
  id: string;
  signature: string;
  count: number;
  ruleRef: string;
  phrase?: string;
  title: string;
  rationaleAr: string;
  ruleDraft: EditorialRuleFile;
}

const MAX_CALIBRATION_EVENTS = 300;

export function appendCalibrationEvent(
  events: CalibrationEvent[],
  event: Omit<CalibrationEvent, 'id' | 'createdAt'> & { createdAt?: number },
): CalibrationEvent[] {
  const entry: CalibrationEvent = {
    id: `cal-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    type: event.type,
    ruleRef: event.ruleRef,
    detail: event.detail.slice(0, 260),
    mode: event.mode,
    createdAt: event.createdAt ?? Date.now(),
  };
  return [entry, ...events].slice(0, MAX_CALIBRATION_EVENTS);
}

export function buildCalibrationReport62(params: {
  events: CalibrationEvent[];
  sessions: ChatSession[];
  rules: EditorialRuleFile[];
  nowIso?: string;
}): CalibrationReport62 {
  const { events, sessions, rules } = params;

  const eventCounts: Record<CalibrationEventType, number> = {
    guardrail_autofix: 0,
    partial_rewrite: 0,
    inline_lint_fix: 0,
    gate0_override: 0,
    source_shield_redact: 0,
    correction_53_generated: 0,
  };

  const refFreq = new Map<string, number>();
  for (const ev of events) {
    eventCounts[ev.type] = (eventCounts[ev.type] ?? 0) + 1;
    if (ev.ruleRef) {
      refFreq.set(ev.ruleRef, (refFreq.get(ev.ruleRef) ?? 0) + 1);
    }
  }

  let evaluatedArticles = 0;
  let scoreSum = 0;
  let gate0PassedCount = 0;

  for (const session of sessions) {
    for (const msg of session.messages) {
      if (msg.role === 'model' && !msg.error && msg.text.trim().length > 120) {
        const qa = computeArticleQaScore(msg.text, {
          mode: msg.mode ?? session.mode,
          rules,
          webSourcesCount: msg.sources?.length ?? 0,
        });
        evaluatedArticles += 1;
        scoreSum += qa.totalScore;
        if (qa.gate0Passed && !qa.qa004Capped) {
          gate0PassedCount += 1;
        }
        for (const f of qa.guardrailAudit.findings) {
          refFreq.set(f.id, (refFreq.get(f.id) ?? 0) + 1);
        }
      }
    }
  }

  const topRecurringRules = Array.from(refFreq.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 6)
    .map(([ruleRef, count]) => ({ ruleRef, count }));

  const overdueRulesCount = rules.filter(
    (r) => evaluateRuleReviewStatus(r).status === 'overdue',
  ).length;

  const averageQaScore =
    evaluatedArticles > 0 ? Math.round(scoreSum / evaluatedArticles) : 0;
  const gate0PassRatePercent =
    evaluatedArticles > 0
      ? Math.round((gate0PassedCount / evaluatedArticles) * 100)
      : 100;

  const recommendationsAr: string[] = [];
  if (topRecurringRules.some((r) => r.ruleRef === 'FRESH-001')) {
    recommendationsAr.push(
      'تكررت ملاحظة الأرقام غير المؤرخة (FRESH-001) — يُوصى بتعزيز أمثلة الإسناد داخل الفقرة في 2.3A.',
    );
  }
  if (eventCounts.gate0_override > 0) {
    recommendationsAr.push(
      `تم تسجيل ${eventCounts.gate0_override} حالة تجاوز لـ Gate-0 بتوقيع رئيس التحرير؛ راجع مسوّغاتها في لجنة المعايرة الشهرية (6.3).`,
    );
  }
  if (overdueRulesCount > 0) {
    recommendationsAr.push(
      `توجد ${overdueRulesCount} وثيقة دستورية متأخرة عن المراجعة الدورية وتحتاج تحديث تاريخ آخر مراجعة.`,
    );
  }
  if (recommendationsAr.length === 0) {
    recommendationsAr.push(
      'معدل الامتثال الدستوري مستقر ولا توجد فجوات حرجة متكررة في الجلسات المسجلة.',
    );
  }

  return {
    schema: 'editorial-calibration-report/6.2',
    generatedAt: params.nowIso ?? new Date().toISOString(),
    totalSessions: sessions.length,
    evaluatedArticles,
    averageQaScore,
    gate0PassRatePercent,
    totalCalibrationEvents: events.length,
    eventCounts,
    topRecurringRules,
    overdueRulesCount,
    recommendationsAr,
    recentOverrides: events
      .filter((e) => e.type === 'gate0_override')
      .slice(0, 10),
  };
}

export function formatCalibrationReportMarkdown(
  report: CalibrationReport62,
): string {
  const lines = [
    '# تقرير المعايرة والأداء الدستوري الدوري (6.2 / 6.3)',
    '',
    `- **تاريخ التصدير:** ${report.generatedAt}`,
    `- **إجمالي الجلسات:** ${report.totalSessions} · **المواد المقيّمة:** ${report.evaluatedArticles}`,
    `- **متوسط درجة الجودة (2.10):** ${report.averageQaScore}/100`,
    `- **نسبة اجتياز Gate-0 الفوري:** ${report.gate0PassRatePercent}%`,
    `- **وثائق متأخرة عن المراجعة:** ${report.overdueRulesCount}`,
    '',
    '## مؤشرات التدخل التحريري المغلق',
    `- الإصلاح الآلي للمعجم (Auto-Fix): ${report.eventCounts.guardrail_autofix}`,
    `- التعديل الجزئي للفقرات: ${report.eventCounts.partial_rewrite}`,
    `- معالجة التنبيهات داخل المتن (Inline Lint): ${report.eventCounts.inline_lint_fix}`,
    `- تجاوزات Gate-0 الموقّعة: ${report.eventCounts.gate0_override}`,
    `- حجب المعرفات عبر درع المصادر (5.5): ${report.eventCounts.source_shield_redact}`,
    `- بيانات التصحيح المصدرة (5.3): ${report.eventCounts.correction_53_generated}`,
    '',
    '## القواعد الأكثر تكراراً',
    ...(report.topRecurringRules.length > 0
      ? report.topRecurringRules.map((r) => `- **${r.ruleRef}**: ${r.count} مرة`)
      : ['- لا توجد مخالفات متكررة مسجلة بعد.']),
    '',
    '## توصيات المراجعة الدورية للجنة الدستور (6.3)',
    ...report.recommendationsAr.map((rec) => `- ${rec}`),
  ];
  return lines.join('\n');
}

function escapeRegexLiteral(input: string): string {
  return input.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function extractQuotedPhrase(detail: string): string | null {
  const match = detail.match(/«([^»]{2,80})»/);
  return match ? match[1].replace(/\s+/g, ' ').trim() : null;
}

function extractArrowReplacement(detail: string): string | null {
  const match = detail.match(/(?:إلى|->|←|بالبديل:?)\s*«([^»]{2,80})»/);
  return match ? match[1].replace(/\s+/g, ' ').trim() : null;
}

function slugifySuggestionSignature(sig: string): string {
  let hash = 0;
  for (let i = 0; i < sig.length; i += 1) {
    hash = (hash * 31 + sig.charCodeAt(i)) >>> 0;
  }
  return hash.toString(36);
}

function isPatternAlreadyCovered(
  phraseOrKey: string,
  existingRules: EditorialRuleFile[],
): boolean {
  const needle = phraseOrKey.trim().toLowerCase();
  if (!needle) return true;

  const guards = extractCompiledLexiconGuards(existingRules);
  for (const guard of guards) {
    try {
      const re = new RegExp(guard.pattern, 'i');
      if (re.test(phraseOrKey)) return true;
    } catch {
      if (guard.pattern.toLowerCase().includes(needle)) return true;
    }
  }

  for (const rule of existingRules) {
    if (
      rule.title.toLowerCase().includes(needle) ||
      rule.content.toLowerCase().includes(needle)
    ) {
      return true;
    }
  }
  return false;
}

export function suggestRulesFromCalibrationLog(params: {
  events: CalibrationEvent[];
  existingRules: EditorialRuleFile[];
  minOccurrences?: number;
  now?: number;
}): CalibrationRuleSuggestion[] {
  const { events, existingRules, minOccurrences = 3 } = params;
  const now = params.now ?? Date.now();
  if (!events || events.length < minOccurrences) return [];

  interface EventCluster {
    signature: string;
    count: number;
    phrase?: string;
    replacementHint?: string;
    ruleRef: string;
    sampleType: CalibrationEventType;
    sampleDetail: string;
  }

  const clusters = new Map<string, EventCluster>();

  for (const ev of events) {
    if (
      ev.type !== 'inline_lint_fix' &&
      ev.type !== 'partial_rewrite' &&
      ev.type !== 'guardrail_autofix'
    ) {
      continue;
    }

    const phrase = extractQuotedPhrase(ev.detail);
    const replacementHint = extractArrowReplacement(ev.detail);
    const normalizedRuleRef = (ev.ruleRef || ev.type).trim();

    const signature = phrase
      ? `phrase::${phrase.toLowerCase()}`
      : `action::${ev.type}::${normalizedRuleRef.toLowerCase()}`;

    const existing = clusters.get(signature);
    if (existing) {
      existing.count += 1;
      if (!existing.replacementHint && replacementHint) {
        existing.replacementHint = replacementHint;
      }
    } else {
      clusters.set(signature, {
        signature,
        count: 1,
        phrase: phrase ?? undefined,
        replacementHint: replacementHint ?? undefined,
        ruleRef: normalizedRuleRef,
        sampleType: ev.type,
        sampleDetail: ev.detail,
      });
    }
  }

  const suggestions: CalibrationRuleSuggestion[] = [];
  const sortedClusters = Array.from(clusters.values()).sort(
    (a, b) => b.count - a.count,
  );

  for (const cluster of sortedClusters) {
    if (cluster.count < minOccurrences) continue;

    const hashSlug = slugifySuggestionSignature(cluster.signature);
    const ruleId = `custom-cal-${hashSlug}`;

    // Skip if already approved in customRules or disabled/present
    if (existingRules.some((r) => r.id === ruleId)) {
      continue;
    }

    if (cluster.phrase) {
      if (isPatternAlreadyCovered(cluster.phrase, existingRules)) {
        continue;
      }
      const safeSwap = cluster.replacementHint || 'صياغة تحريرية موثقة ومحايدة';
      const title = `حظر/تصويب عبارة: «${cluster.phrase}»`;
      const filename = `2.3A_Cal_${hashSlug}.json`;
      const jsonContent = JSON.stringify(
        {
          schema: 'editorial-custom-calibration-rule/2.3A',
          sourceRuleRef: cluster.ruleRef,
          deterministic_guards: [
            {
              id: `CAL-${hashSlug.toUpperCase().slice(0, 6)}`,
              ref: '2.3A / 6.3',
              severity: 'warn',
              pattern: escapeRegexLiteral(cluster.phrase),
              safe_swap: safeSwap,
              replacement: safeSwap,
              reason: `قاعدة معتمدة من سجل المعايرة (${cluster.count} تعديلات متكررة)`,
            },
          ],
        },
        null,
        2,
      );

      suggestions.push({
        id: ruleId,
        signature: cluster.signature,
        count: cluster.count,
        ruleRef: cluster.ruleRef,
        phrase: cluster.phrase,
        title,
        rationaleAr: `تكرر تعديل عبارة «${cluster.phrase}» ${cluster.count} مرات في سجل المعايرة وغير مغطاة كقاعدة مخصصة بعد.`,
        ruleDraft: {
          id: ruleId,
          filename,
          relativePath: `custom/${filename}`,
          layerId: 'custom',
          layerLabel: 'قواعد مخصصة (معايرة 2.3A)',
          priority: 15,
          title,
          content: jsonContent,
          enabled: true,
          isDefault: false,
          updatedAt: now,
        },
      });
    } else {
      const directiveKey = `CALIBRATION-PATTERN:${cluster.ruleRef}`;
      if (isPatternAlreadyCovered(directiveKey, existingRules)) {
        continue;
      }
      const filename = `2.3A_Cal_Directive_${hashSlug}.md`;
      const title = `توجيه معايرة متكرر (${cluster.ruleRef})`;
      const mdContent = [
        `# ${title}`,
        `<!-- ${directiveKey} -->`,
        '',
        `- **المرجع المتكرر في سجل المعايرة:** ${cluster.ruleRef} (${cluster.count} مرات)`,
        `- **التفصيل المتكرر:** ${cluster.sampleDetail}`,
        '- **الإلزام التحريري:** طبّق هذا التوجيه تلقائياً منذ المسودة الأولى لتقليل التعديلات المتكررة بعد التوليد.',
      ].join('\n');

      suggestions.push({
        id: ruleId,
        signature: cluster.signature,
        count: cluster.count,
        ruleRef: cluster.ruleRef,
        title,
        rationaleAr: `تكرر إجراء «${cluster.ruleRef}» ${cluster.count} مرات؛ يُنصح بتثبيته كقاعدة دائمة في التوليد.`,
        ruleDraft: {
          id: ruleId,
          filename,
          relativePath: `custom/${filename}`,
          layerId: 'custom',
          layerLabel: 'قواعد مخصصة (معايرة 2.3A)',
          priority: 15,
          title,
          content: mdContent,
          enabled: true,
          isDefault: false,
          updatedAt: now,
        },
      });
    }
  }

  return suggestions.slice(0, 6);
}

