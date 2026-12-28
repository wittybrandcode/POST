import type { ArticleOutputFormat } from "../../types/editorial";

export const TOP_AUDIT_CARD_HEADING_RE =
  /^(?:#{1,4}\s*)?(?:\*\*)?(?:بطاقة التوجيه التحريري)(?:\*\*)?/i;

export const APPENDIX_AUDIT_SECTION_RE =
  /^(?:#{1,4}\s*)?(?:\*\*)?(?:تصنيف المعرفة|المعروف\s*[\/|]\s*المجهول|Known\s*\/\s*Unknown|مصفوفة تتبع الأدلة|Evidence Trace|نقاط تحتاج تحققاً بشرياً|نقاط التحقق البشري|بطاقة فحص الجودة|روابط الاستدلال من الدستور التحريري|الوثائق المرجعية المستدل بها|مواضع التدقيق)(?:\*\*)?/i;

const PUBLISH_TAIL_BOUNDARY_RE =
  /^\s*(?:#{1,4}\s*)?(?:\*\*)?حزمة\s+النشر\s+الجاهزة(?:\*\*)?\s*$/u;

export type EditorialLineZone = 'top_card' | 'article' | 'appendix';

export function partitionMarkdownAuditLines(markdown: string): {
  lines: string[];
  zones: EditorialLineZone[];
} {
  const lines = markdown.replace(/\r\n/g, '\n').split('\n');
  const zones: EditorialLineZone[] = [];
  let skipMode: 'none' | 'top_card' | 'appendix' = 'none';
  let sawBlankInTopCard = false;

  for (let i = 0; i < lines.length; i += 1) {
    const raw = lines[i];
    const trimmed = raw.trim();

    if (TOP_AUDIT_CARD_HEADING_RE.test(trimmed)) {
      skipMode = 'top_card';
      sawBlankInTopCard = false;
      zones.push('top_card');
      continue;
    }

    if (APPENDIX_AUDIT_SECTION_RE.test(trimmed)) {
      skipMode = 'appendix';
      sawBlankInTopCard = false;
      zones.push('appendix');
      continue;
    }

    if (skipMode === 'top_card') {
      if (!trimmed) {
        sawBlankInTopCard = true;
        zones.push('top_card');
        continue;
      }
      if (/^(?:-{3,}|\*{3,}|_{3,})$/.test(trimmed)) {
        skipMode = 'none';
        sawBlankInTopCard = false;
        zones.push('top_card');
        continue;
      }
      if (/^#{1,3}\s+/.test(trimmed) || /^!\[/.test(trimmed)) {
        skipMode = 'none';
        sawBlankInTopCard = false;
      } else if (
        sawBlankInTopCard &&
        !/^[-*+]\s+/.test(trimmed) &&
        !/^\d+[.)]\s+/.test(trimmed) &&
        !/^\|/.test(trimmed)
      ) {
        skipMode = 'none';
        sawBlankInTopCard = false;
      } else {
        zones.push('top_card');
        continue;
      }
    }

    if (skipMode === 'appendix') {
      if (PUBLISH_TAIL_BOUNDARY_RE.test(trimmed) || /^#{1,2}\s+/.test(trimmed)) {
        skipMode = 'none';
      } else {
        zones.push('appendix');
        continue;
      }
    }

    zones.push('article');
  }

  return { lines, zones };
}

const EXTRINSIC_DOC_CODE_RE =
  /(?:^|[^\p{L}\p{N}_])(?:00|0\.0|[0-7]\.\d{1,2}|Gate-0|GOV-CORE-\d+|EVENT-\d+|§\s*\d+(?:\.\d+)?)(?:$|[^\p{L}\p{N}_])/iu;

const EXTRINSIC_DOC_NOUN_RE =
  /^(?:وثيقة|الوثيقة|دليل|الدليل|سياسة|السياسة|نظام|النظام|بروتوكول|البروتوكول|دستور|الدستور|قالب|القالب|قائمة|القائمة|مصفوفة|المصفوفة|فهرس|الفهرس|معجم|المعجم|مرجع|المرجع|موضع\s+تدقيق|مواضع\s+التدقيق|متطلبات)(?:$|\s|[^\p{L}\p{N}_])/u;

function isExtrinsicAuditLinkLabel(label: string): boolean {
  const trimmed = label.trim();
  if (!trimmed) return true;
  if (EXTRINSIC_DOC_CODE_RE.test(trimmed)) return true;
  if (/\.(?:md|json)(?:$|[^\p{L}\p{N}_])/iu.test(trimmed)) return true;
  if (/editorial-doc:\/\//i.test(trimmed)) return true;
  return EXTRINSIC_DOC_NOUN_RE.test(trimmed);
}

export function hasAuditAnnotations(text: string): boolean {
  return (
    text.includes('editorial-doc://') ||
    /`(?:00|0\.0|[0-7]\.\d{1,2}|Gate-0|GOV-CORE-\d+)`/i.test(text) ||
    /\[(?:موضع\s+تدقيق[^[\]]*|GOV-CORE-\d+|Gate-0|(?:W|BG|S|C|E|K|U|A|T|EVENT)-\d+(?:[-A-Z0-9]*)?)\]/i.test(
      text,
    ) ||
    /\(\s*(?:5W\+3|5W|Lead|Facts|Insight|Context|Hidden\s+Layer|Projections?|Pre-bunking|Follow\s+the\s+Money(?:\/Interests)?|Evidence\s+Trace|Quick\s+Insight|Tier-A|Gate-0)\s*\)/i.test(
      text,
    ) ||
    /(?:^|\n)#{1,4}\s*(?:بطاقة التوجيه التحريري|مصفوفة تتبع الأدلة|Evidence Trace|Known\s*\/\s*Unknown|نقاط تحتاج تحققاً بشرياً|روابط الاستدلال|مواضع التدقيق|(?:أولاً|ثانياً|ثالثاً|رابعاً|خامساً)\s*:)/i.test(
      text,
    )
  );
}

export function stripAuditScaffoldingToCleanArticle(markdown: string): string {
  const { lines, zones } = partitionMarkdownAuditLines(markdown);
  const kept: string[] = [];

  for (let i = 0; i < lines.length; i += 1) {
    if (zones[i] !== 'article') {
      continue;
    }
    const raw = lines[i];
    const trimmed = raw.trim();

    // Handle inline editorial-doc markdown links contextually:
    // - Extrinsic doc citations (e.g. "وفق [دليل الأسلوب (2.3)](editorial-doc://2.3)") -> remove completely.
    // - Integral article prose tagged as a link (e.g. "[إعادة تموضع استراتيجي](editorial-doc://2.15)") -> unwrap link, keep text!
    let cleaned = raw
      .replace(
        /(\s*(?:وفق|بحسب|استناداً إلى|طبقاً لـ|مرجع(?:\s+تدقيق)?:)?\s*)`\[([^\]]+)\]\(editorial-doc:\/\/[^)]+\)`/gi,
        (_full, prefix: string, label: string) =>
          isExtrinsicAuditLinkLabel(label) ? '' : `${prefix}${label}`,
      )
      .replace(
        /(\s*(?:وفق|بحسب|استناداً إلى|طبقاً لـ|مرجع(?:\s+تدقيق)?:)?\s*)\[([^\]]+)\]\(editorial-doc:\/\/[^)]+\)/gi,
        (_full, prefix: string, label: string) =>
          isExtrinsicAuditLinkLabel(label) ? '' : `${prefix}${label}`,
      );

    // Strip inline code references to governance docs (e.g. `2.3`, `5.1`, `Gate-0`, `2.3_Style_Guide.md`)
    cleaned = cleaned.replace(
      /\s*(?:وفق|بحسب|استناداً إلى|طبقاً لـ)?\s*`(?:00|0\.0|[0-7]\.\d{1,2}|Gate-0|GOV-CORE-\d+|[^`]*\.(?:md|json))`/gi,
      '',
    );

    // Strip inline "[موضع تدقيق: ...]", "[2.3]", "[GOV-CORE-201]", "[Gate-0]", or research trace tags "[W-01]", "[BG-02]", "[S-01]", "[C-01]", "[E-01]", "[K-01]", "[U-01]", "[A-01]"
    cleaned = cleaned.replace(
      /\s*\[(?:موضع\s+تدقيق[^[\]]*|(?:00|0\.0|[0-7]\.\d{1,2})|GOV-CORE-\d+|Gate-0|(?:W|BG|S|C|E|K|U|A|T|EVENT)-\d+(?:[-A-Z0-9]*)?)\]/gi,
      '',
    );

    // Strip robotic template English tags and stage scaffolding in headings/prose (e.g. "(5W)", "(Lead)", "(Hidden Layer)")
    cleaned = cleaned
      .replace(
        /\s*\(\s*(?:5W\+3|5W|Lead|Facts|Insight|Context|Hidden\s+Layer|Projections?|Pre-bunking|Follow\s+the\s+Money(?:\/Interests)?|Evidence\s+Trace|Quick\s+Insight|Voiceover\s+Script|Timeline\s+Table|ALG-[A-Z0-9-]+|Tier-A|Gate-0)\s*\)/gi,
        '',
      )
      .replace(
        /^(#{1,4}\s*)(?:أولاً|ثانياً|ثالثاً|رابعاً|خامساً)\s*:\s*(?:(?:تشريح\s+الحدث|عصب\s+الجغرافيا|ما\s+وراء\s+الستار|مآلات\s+الحدث)\s*[:—-]\s*)?/u,
        '$1',
      )
      .replace(
        /^\*{0,2}(?:المدخل(?:\s*\(Lead\))?|تشريح\s+الحدث|عصب\s+الجغرافيا|ما\s+وراء\s+الستار|مآلات\s+الحدث|الضربة\s+الجيوبوليتيكية|المقدمة\s+الهادئة|الخلاصة\s+المعاكسة|الضربة\s+الافتتاحية)\*{0,2}\s*:\s*/u,
        '',
      );

    // Clean orphaned separators inside parentheses after removing extrinsic citations
    cleaned = cleaned
      .replace(/\(\s*[،,؛;:]+\s*/g, '(')
      .replace(/\s*[،,؛;:]+\s*\)/g, ')');

    // Strip leftover audit meta parentheticals (e.g. "(وفق )", "(2.3)", "(صيغ العنوان وفق)", "(مبني للمعلوم...)")
    cleaned = cleaned
      .replace(
        /\s*\(\s*(?:وفق|بحسب|استناداً إلى|طبقاً لـ|صيغ\s+العنوان|مبني\s+للمعلوم|موضع\s+تدقيق|5W\+3|[0-9]+\.[0-9]+|قالب|الزاوية|المصادر)?[^)]*\)/gi,
        (match) => {
          const inner = match.slice(match.indexOf('(') + 1, -1).trim();
          if (
            !inner ||
            /^(?:وفق|بحسب|استناداً إلى|طبقاً لـ|صيغ(?:\s+العنوان(?:\s+وفق)?)?|ملاحظة تدقيق|موضع تدقيق|وثيقة|الوثيقة|قاعدة|القاعدة|بروتوكول|سياسة|دليل|قالب)?\s*(?:00|0\.0|[0-7]\.\d{1,2}|Gate-0|GOV-CORE-\d+)?$/i.test(
              inner,
            ) ||
            /^(?:مبني للمعلوم|5W\+3)/i.test(inner) ||
            /^موضع\s+تدقيق(?:$|\s|[^\p{L}\p{N}_])/iu.test(inner)
          ) {
            return '';
          }
          return match;
        },
      )
      .replace(/\s*\(\s*\)/g, '')
      .replace(/\s+([،.!؟:])/g, '$1')
      .replace(/[ \t]{2,}/g, ' ')
      .trimEnd();

    // If the entire line was an italic audit note like "*(صيغ العنوان وفق [نظام العناوين (2.2)](editorial-doc://2.2))*" that collapsed to "*()*" or "**"
    const cleanedTrimmed = cleaned.trim();
    if (
      trimmed.length > 0 &&
      (!cleanedTrimmed ||
        /^\*+\s*\*+$/.test(cleanedTrimmed) ||
        /^\*\s*\(\s*(?:صيغ(?:\s+العنوان(?:\s+وفق)?)?|وفق|بحسب|طبقاً|ملاحظة تدقيق|موضع تدقيق)?\s*\)\s*\*$/i.test(
          cleanedTrimmed,
        ))
    ) {
      continue;
    }

    kept.push(cleaned);
  }

  return kept
    .join('\n')
    .replace(/^(?:\s*---+\s*\n)+/, '')
    .replace(/(?:\n\s*---+\s*)+$/, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export function resolveArticleViewState(params: {
  rawText: string;
  explicitAuditHidden?: boolean;
  defaultViewFormat?: ArticleOutputFormat;
}): {
  hasAuditLayer: boolean;
  activeViewMode: ArticleOutputFormat;
  isAuditHidden: boolean;
  displayedMarkdown: string;
} {
  const { rawText, explicitAuditHidden, defaultViewFormat = 'clean' } = params;
  const hasAuditLayer = hasAuditAnnotations(rawText);

  if (!hasAuditLayer) {
    return {
      hasAuditLayer: false,
      activeViewMode: 'clean',
      isAuditHidden: true,
      displayedMarkdown: rawText,
    };
  }

  const defaultAuditHidden = defaultViewFormat === 'clean';
  const isAuditHidden = explicitAuditHidden ?? defaultAuditHidden;
  const activeViewMode: ArticleOutputFormat = isAuditHidden ? 'clean' : 'audited';

  if (isAuditHidden) {
    const clean = stripAuditScaffoldingToCleanArticle(rawText);
    return {
      hasAuditLayer: true,
      activeViewMode,
      isAuditHidden: true,
      displayedMarkdown: clean || rawText,
    };
  }

  return {
    hasAuditLayer: true,
    activeViewMode,
    isAuditHidden: false,
    displayedMarkdown: rawText,
  };
}

