import type {
  ArticleOutputFormat,
  EditorialAngle,
  EditorialMode,
  EditorialRuleFile,
} from "../../types/editorial";
import { LAYER_METADATA } from "./layers";
import {
  ALL_EDITORIAL_ANGLES,
  ALL_EDITORIAL_MODES,
  coerceAngleForMode,
  getEditorialModeOption,
  sanitizeCustomAngle,
} from "./modes";

export function extractMarkdownTitle(content: string, fallbackFilename: string): string {
  if (fallbackFilename.toLowerCase().endsWith('.json') || content.trim().startsWith('{')) {
    try {
      const parsed = JSON.parse(content) as { meta?: { title?: unknown } };
      if (typeof parsed?.meta?.title === 'string' && parsed.meta.title.trim()) {
        return parsed.meta.title.trim();
      }
    } catch {
      // Fallback to heading/filename extraction
    }
  }

  const lines = content.split(/\r?\n/);
  const headings: string[] = [];
  for (const rawLine of lines) {
    const trimmed = rawLine.trim();
    const match = trimmed.match(/^#{1,3}\s+(.+)$/);
    if (match && match[1]) {
      const text = match[1].trim();
      headings.push(text);
      if (headings.length === 1 && /^(?:POST|الخط التحريري(?:\s+بتوجه الدولة الجزائرية)?)$/i.test(text)) {
        continue;
      }
      return text;
    }
  }
  if (headings.length > 0) {
    return headings[0];
  }
  return fallbackFilename.replace(/\.(md|markdown|txt|json)$/i, '') || 'وثيقة تحريرية';
}

function compactMarkdownLines(raw: string): string {
  return raw
    .replace(/<!--[\s\S]*?-->/g, '')
    .split(/\r?\n/)
    .map((line) => {
      const trimmed = line.trim();
      if (/^\|[\s:|-]+\|$/.test(trimmed)) {
        return trimmed.replace(/:\-+/g, '-').replace(/\-+:/g, '-').replace(/\s+/g, '');
      }
      return line.trimEnd();
    })
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function splitMarkdownSections(content: string): Array<{ heading: string; level: number; body: string }> {
  const lines = content.split(/\r?\n/);
  const sections: Array<{ heading: string; level: number; body: string }> = [];
  let current: { heading: string; level: number; lines: string[] } | null = null;

  for (const line of lines) {
    const match = line.trim().match(/^(#{1,3})\s+(.+)$/);
    if (match) {
      if (current) {
        sections.push({
          heading: current.heading,
          level: current.level,
          body: current.lines.join('\n').trim(),
        });
      }
      current = { heading: match[2].trim(), level: match[1].length, lines: [line] };
    } else if (current) {
      current.lines.push(line);
    } else if (line.trim()) {
      current = { heading: '', level: 0, lines: [line] };
    }
  }
  if (current) {
    sections.push({
      heading: current.heading,
      level: current.level,
      body: current.lines.join('\n').trim(),
    });
  }
  return sections;
}

const TEMPLATE_24_SECTIONS_BY_MODE: Record<EditorialMode, number[] | null> = {
  auto: [1, 2, 3, 4, 5, 10, 11],
  article: [2],
  daily_briefing: [16],
  quick_post: [4],
  crisis_response: [6, 9, 12],
  explainer: [13],
  data_investigation: [17],
  foresight: [11],
  strategic_inference: [8, 9],
  grey_zone: [2, 7],
  comparative_brief: [25],
  debunk: [5],
  qa_audit: [7, 9],
  document_digest: [14],
  editorial_opinion: [20],
  speech_analysis: [21],
  timeline: [18, 8],
  profile: [19],
  interview: [10],
  social_thread: [15],
  podcast_script: [22],
  short_video: [1],
  infographic: [3],
  executive_memo: [23],
  service_accountability: [24],
};

export function distillRuleForAI(
  rule: Pick<EditorialRuleFile, 'filename' | 'content'>,
): string {
  const trimmed = rule.content.trim();
  if (!trimmed) return '';

  if (rule.filename.toLowerCase().endsWith('.json') || trimmed.startsWith('{')) {
    try {
      const parsed = JSON.parse(trimmed) as Record<string, unknown>;
      if (
        rule.filename === '2.3A_Sovereign_Lexicon_Guardrails.json' &&
        parsed.meta &&
        typeof parsed.meta === 'object'
      ) {
        const metaCopy = { ...(parsed.meta as Record<string, unknown>) };
        delete metaCopy.how_to_edit_ar;
        delete metaCopy.parent_docs;
        return JSON.stringify({ ...parsed, meta: metaCopy });
      }
      return JSON.stringify(parsed);
    } catch {
      return trimmed;
    }
  }

  let working = trimmed.replace(/<!--[\s\S]*?-->/g, '');
  if (rule.filename.startsWith('00_Governance_Master_Index')) {
    const appendixIdx = working.indexOf('## 7. ملحق مزامنة الإصدارات');
    if (appendixIdx !== -1) {
      working = working.slice(0, appendixIdx);
    }
  }

  const lines = working.split(/\r?\n/);
  const kept: string[] = [];
  let skipLevel = 0;

  const isMasterIndex = rule.filename.startsWith('00_Governance_Master_Index');
  const humanOnlyHeadingRe =
    /^#{2,3}\s+(?:المراجع المتقاطعة|(?:\d+\.\s*)?(?:لقطة مزامنة الإصدارات|إجراء إلزامي عند عدم التوافق|المخطط القياسي المقروء آلياً|التعهد الوظيفي|سجل التغييرات|سجل المراجعة|بطاقة الوثيقة|التوقيعات?|اعتماد الوثيقة|الخلاصة لمسؤول الإنتاج الفني|بوابة الامتثال البصري قبل النشر))(?:\s|\(|$)/i;
  const masterIndexSkipRe =
    /^##\s+(?:2\.\s*سجل الوثائق المعتمدة|3\.\s*سياسة الإصدار والتحديث|4\.\s*دورة المراجعة الشهرية|6\.\s*سجل آخر تحديث حوكمي|7\.\s*ملحق مزامنة الإصدارات)/i;

  for (const rawLine of lines) {
    const line = rawLine.trim();
    const headingMatch = line.match(/^(#{1,3})\s+/);

    if (skipLevel > 0) {
      if (headingMatch && headingMatch[1].length <= skipLevel) {
        skipLevel = 0;
      } else {
        continue;
      }
    }

    if (
      headingMatch &&
      (humanOnlyHeadingRe.test(line) || (isMasterIndex && masterIndexSkipRe.test(line)))
    ) {
      skipLevel = headingMatch[1].length;
      continue;
    }

    if (
      /^#\s+(?:POST|الخط التحريري(?:\s+بتوجه الدولة الجزائرية)?)\s*$/i.test(line) ||
      /^\*\*(?:الإصدار|التصنيف|تاريخ التحديث|تاريخ آخر مراجعة|دورية المراجعة|المالك|الغرض|المرجع):\*\*/.test(
        line,
      ) ||
      /^---+$/.test(line)
    ) {
      continue;
    }

    kept.push(rawLine.trimEnd());
  }

  return compactMarkdownLines(kept.join('\n'));
}

/**
 * Mode-aware section-level distillation: strips unrelated templates and annexes
 * so the LLM receives sharp, task-specific rules instead of full manuals.
 */
export function distillRuleForMode(
  rule: Pick<EditorialRuleFile, 'filename' | 'content'>,
  mode: EditorialMode,
): string {
  const base = distillRuleForAI(rule);
  if (!base) return '';

  // 2.4 Editorial Templates: inject only the template(s) matching the active mode
  if (rule.filename.startsWith('2.4_')) {
    const allowedNums = TEMPLATE_24_SECTIONS_BY_MODE[mode];
    if (allowedNums && allowedNums.length > 0) {
      const allowedSet = new Set(allowedNums);
      const sections = splitMarkdownSections(base);
      const picked = sections.filter((s) => {
        if (s.level === 2 && /مكتبة القوالب/i.test(s.heading)) return true;
        const numMatch = s.heading.match(/^(\d+)\./);
        return Boolean(numMatch && allowedSet.has(Number(numMatch[1])));
      });
      if (picked.length > 0) {
        return picked.map((s) => s.body).join('\n\n').trim();
      }
    }
  }

  // 2.3 Style Guide: skip Shorts section for non-video modes, skip duplicated 7. trilingual summary, skip 4-format example outside auto
  if (rule.filename.startsWith('2.3_Style_Guide')) {
    const sections = splitMarkdownSections(base);
    const picked = sections.filter((s) => {
      if (s.level === 2 && /^5\.\s*قواعد خاصة/.test(s.heading)) {
        return mode === 'short_video' || mode === 'auto';
      }
      if (s.level === 2 && /^7\.\s*مصفوفة التكافؤ/.test(s.heading)) {
        return false; // Already routed dynamically via buildDynamicLexiconShard
      }
      if (s.level === 3 && /مثال تطبيقي موحّد/.test(s.heading)) {
        return mode === 'auto';
      }
      return true;
    });
    if (picked.length > 0) {
      return picked.map((s) => s.body).join('\n\n').trim();
    }
  }

  // 7.2 Visual Deliverables Templates: keep only relevant sub-blocks for short_video vs infographic
  if (rule.filename.startsWith('7.2_')) {
    const sections = splitMarkdownSections(base);
    const picked = sections.filter((s) => {
      if (mode === 'short_video') {
        if (s.level === 3 && /^[بجهـ]\./.test(s.heading)) return false;
        if (s.level === 2 && /^3\./.test(s.heading)) return false;
      } else if (mode === 'infographic') {
        if (s.level === 3 && /^[أبدهـ]\./.test(s.heading)) return false;
        if (s.level === 2 && /^4\./.test(s.heading)) return false;
      }
      return true;
    });
    if (picked.length > 0) {
      return picked.map((s) => s.body).join('\n\n').trim();
    }
  }

  // 5.2 Source Fact-Checking: trim heavy long annexes in fast/drafting modes (retained in full inside qa_audit & debunk)
  if (
    rule.filename.startsWith('5.2_') &&
    (mode === 'quick_post' || mode === 'short_video' || mode === 'infographic' || mode === 'article')
  ) {
    const sections = splitMarkdownSections(base);
    const picked = sections.filter((s) => {
      if (s.level === 2 && /^[457]\./.test(s.heading)) return false;
      if (s.level === 3 && /بوابة التحقق السريع/.test(s.heading)) return false;
      return true;
    });
    if (picked.length > 0) {
      return picked.map((s) => s.body).join('\n\n').trim();
    }
  }

  return base;
}

export function normalizeMarkdownFilename(name: string): string {
  const cleaned = name
    .trim()
    .replace(/[\\/:*?"<>|]+/g, '-')
    .replace(/\s+/g, '-');
  if (!cleaned) {
    return 'editorial-rule.md';
  }
  if (/\.(md|markdown|txt|json)$/i.test(cleaned)) {
    return cleaned;
  }
  return `${cleaned}.md`;
}

export function validateRuleFileInput(
  filename: string,
  content: string,
): { valid: boolean; error?: string } {
  if (!filename.trim()) {
    return { valid: false, error: 'يرجى إدخال اسم الملف.' };
  }
  if (!content.trim()) {
    return { valid: false, error: 'محتوى ملف القواعد لا يمكن أن يكون فارغاً.' };
  }
  return { valid: true };
}

export function normalizeEditorialSelection(
  rawMode: unknown,
  rawArticleFormat?: unknown,
  rawAngle?: unknown,
  rawCustomAngle?: unknown,
): {
  mode: EditorialMode;
  articleFormat: ArticleOutputFormat;
  angle: EditorialAngle;
  customAngle: string;
} {
  let articleFormat: ArticleOutputFormat =
    rawArticleFormat === 'clean' ? 'clean' : 'audited';
  const cleanedCustomAngle = sanitizeCustomAngle(rawCustomAngle);

  if (rawMode === 'article_clean') {
    if (rawArticleFormat !== 'audited') {
      articleFormat = 'clean';
    }
    const coercedAngle = coerceAngleForMode('article', rawAngle);
    return {
      mode: 'article',
      articleFormat,
      angle: coercedAngle,
      customAngle: coercedAngle === 'custom' ? cleanedCustomAngle : '',
    };
  }

  if (rawMode === 'article_audit') {
    if (rawArticleFormat !== 'clean') {
      articleFormat = 'audited';
    }
    const coercedAngle = coerceAngleForMode('article', rawAngle);
    return {
      mode: 'article',
      articleFormat,
      angle: coercedAngle,
      customAngle: coercedAngle === 'custom' ? cleanedCustomAngle : '',
    };
  }

  if (rawMode === 'red_team') {
    const coercedAngle = coerceAngleForMode(
      'qa_audit',
      rawAngle && rawAngle !== 'auto' ? rawAngle : 'red_team_only',
    );
    return {
      mode: 'qa_audit',
      articleFormat,
      angle: coercedAngle,
      customAngle: coercedAngle === 'custom' ? cleanedCustomAngle : '',
    };
  }

  if (
    typeof rawMode === 'string' &&
    ALL_EDITORIAL_MODES.includes(rawMode as EditorialMode)
  ) {
    const mode = rawMode as EditorialMode;
    const coercedAngle = coerceAngleForMode(mode, rawAngle);
    return {
      mode,
      articleFormat,
      angle: coercedAngle,
      customAngle: coercedAngle === 'custom' ? cleanedCustomAngle : '',
    };
  }

  const coercedAngle = coerceAngleForMode('auto', rawAngle);
  return {
    mode: 'auto',
    articleFormat,
    angle: coercedAngle,
    customAngle: coercedAngle === 'custom' ? cleanedCustomAngle : '',
  };
}

export function getModeLabelAr(mode: EditorialMode | string): string {
  switch (mode) {
    case 'article':
    case 'article_clean':
    case 'article_audit':
      return 'مقال تحليلي معمق';
    case 'debunk':
      return 'تفكيك دعاية وسرديات';
    case 'short_video':
      return 'سكريبت فيديو قصير';
    case 'infographic':
      return 'كاروسيل وخرائط';
    case 'quick_post':
      return 'بوست تحليلي سريع';
    case 'interview':
      return 'مقابلة استقصائية';
    case 'foresight':
      return 'استشراف ومصفوفة القرار';
    case 'strategic_inference':
      return 'استنتاج عند الصمت الرسمي';
    case 'grey_zone':
      return 'تفكيك منطقة رمادية';
    case 'red_team':
    case 'qa_audit':
      return 'فحص الجودة والتدقيق';
    case 'crisis_response':
      return 'إدارة أزمة / تصحيح';
    case 'daily_briefing':
      return 'الموجز الصباحي';
    case 'explainer':
      return 'مادة شارحة مبسّطة';
    case 'data_investigation':
      return 'تحقيق البيانات';
    case 'comparative_brief':
      return 'مراجعة مقارنة';
    case 'document_digest':
      return 'قراءة في وثيقة أو قانون';
    case 'editorial_opinion':
      return 'الافتتاحية / مقال الموقف';
    case 'speech_analysis':
      return 'تحليل خطاب رسمي';
    case 'timeline':
      return 'الخط الزمني الموثّق';
    case 'profile':
      return 'بروفايل شخصية أو مؤسسة';
    case 'social_thread':
      return 'خيط منشورات X / LinkedIn';
    case 'podcast_script':
      return 'وثائقي صوتي / بودكاست';
    case 'executive_memo':
      return 'ملخص تنفيذي';
    case 'service_accountability':
      return 'مساءلة الخدمة العامة';
    case 'auto':
    default:
      return 'تلقائي';
  }
}

export function getArticleFormatLabelAr(format: ArticleOutputFormat): string {
  return format === 'clean' ? 'جاهز للنشر (صافي)' : 'مفصّل بتدقيق الوثائق';
}

export function getAngleLabelAr(
  angle: EditorialAngle,
  customAngle?: string,
): string {
  switch (angle) {
    case 'geo':
      return 'جغرافيا الحدث';
    case 'timing':
      return 'تفكيك التوقيت';
    case 'money':
      return 'صراع المصالح والأرقام';
    case 'discourse':
      return 'تفكيك الخطاب';
    case 'ripple':
      return 'أثر الفراشة';
    case 'citizen_impact':
      return 'أثر المواطن والخدمة العامة';
    case 'legal_mechanism':
      return 'الأثر القانوني والتنظيمي';
    case 'baseline_data':
      return 'القراءة الرقمية وسنة الأساس';
    case 'regional_benchmark':
      return 'المقارنة الإقليمية والدولية';
    case 'steelman_counter':
      return 'فحص الحجة المقابلة';
    case 'doc_changes':
      return 'ما تغيّر عملياً؟';
    case 'doc_obligations':
      return 'الالتزامات والاستثناءات';
    case 'doc_gaps':
      return 'الثغرات والنصوص التطبيقية';
    case 'speech_unsaid':
      return 'المسكوت عنه وما أُغفل';
    case 'speech_commitments':
      return 'الالتزامات مقابل الشعارات';
    case 'speech_audiences':
      return 'الرسائل للداخل والخارج';
    case 'timeline_turning_points':
      return 'نقاط الانعطاف والتحول';
    case 'timeline_causality':
      return 'التزامن مقابل السببية';
    case 'profile_track_record':
      return 'السجل والمؤشرات الموثّقة';
    case 'profile_network':
      return 'الدور المؤسسي وشبكة التأثير';
    case 'profile_context':
      return 'السياق والرد الرسمي';
    case 'service_bottleneck':
      return 'تشخيص الاختناق والتعثر';
    case 'service_response_gap':
      return 'الرد الرسمي ومهلة التسليم';
    case 'service_solution':
      return 'خارطة الحل والإصلاح العملي';
    case 'gz_opportunity':
      return 'الفرصة البديلة';
    case 'gz_economic':
      return 'التحليل الاقتصادي البحت';
    case 'gz_geographic':
      return 'الحتمية الجغرافية';
    case 'debunk_fallacies':
      return 'كشف المغالطات المنطقية';
    case 'debunk_timing':
      return 'تفكيك التوقيت والمستفيد';
    case 'debunk_numbers':
      return 'الدحض بالأرقام والمصادر';
    case 'red_team_only':
      return 'الفحص المضاد فقط';
    case 'gate0_only':
      return 'الامتثال السيادي فقط';
    case 'crisis_digital':
      return 'هجوم رقمي وتعليقات';
    case 'crisis_correction':
      return 'تصحيح أو سحب محتوى';
    case 'custom': {
      const cleaned = sanitizeCustomAngle(customAngle);
      return cleaned ? cleaned : 'زاوية مخصصة';
    }
    case 'auto':
    default:
      return 'زاوية تلقائية';
  }
}

export function resolveEditorialDocFromCitation(
  citation: string,
  rules: EditorialRuleFile[],
): EditorialRuleFile | null {
  const cleaned = citation
    .replace(/^editorial-doc:\/\//i, '')
    .trim()
    .replace(/^\/+/, '');
  if (!cleaned) return null;

  const lower = cleaned.toLowerCase();

  const exact = rules.find(
    (r) =>
      r.relativePath.toLowerCase() === lower ||
      r.filename.toLowerCase() === lower,
  );
  if (exact) return exact;

  if (/^gate[-_\s]?0$/i.test(lower)) {
    return (
      rules.find((r) => r.filename.toLowerCase().startsWith('5.1_')) ?? null
    );
  }
  if (/^5w\+3$/i.test(lower)) {
    return (
      rules.find((r) => r.filename.toLowerCase().startsWith('2.0_')) ?? null
    );
  }
  if (/^evidence[\s_-]?trace$/i.test(lower)) {
    return (
      rules.find((r) => r.filename.toLowerCase().startsWith('2.9_')) ?? null
    );
  }

  if (/^2\.3a$/i.test(lower)) {
    return (
      rules.find((r) => r.filename.toLowerCase().startsWith('2.3a_')) ?? null
    );
  }

  const codeMatch = lower.match(/^(\d+(?:\.\d+[a-z]?))/i);
  if (codeMatch) {
    const code = codeMatch[1];
    const normalizedCode = code === '0.0' ? '00' : code;
    const byCode = rules.find((r) => {
      const base = r.filename.toLowerCase();
      return (
        base.startsWith(`${normalizedCode}_`) ||
        base.startsWith(`${normalizedCode}-`) ||
        base === normalizedCode
      );
    });
    if (byCode) return byCode;

    if (/^0?[0-7]$/.test(code)) {
      const layerPrefix = code.padStart(2, '0');
      const byLayer = rules.find((r) =>
        r.relativePath.toLowerCase().startsWith(`${layerPrefix}_`),
      );
      if (byLayer) return byLayer;
    }
  }

  return (
    rules.find(
      (r) =>
        r.relativePath.toLowerCase().includes(lower) ||
        r.filename.toLowerCase().includes(lower) ||
        r.title.toLowerCase().includes(lower),
    ) ?? null
  );
}

