import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applySegmentReplacement,
  applySegmentReplacementPreservingAudit,
  extractEditableSegments,
  findSegmentContainingMatch,
  mergeCleanedEditIntoRawMessage,
  normalizeRewrittenSegment,
  replaceMatchedTextInArticleBody,
} from './partialEdit';
import {
  buildSegmentRuleDirectives,
  stripAuditScaffoldingToCleanArticle,
} from './editorialRules';
import { autoFixGuardrailBreaches } from './policyGuardrails';
import {
  replaceArticleHeadline,
  splitArticleAndPublishPackage,
} from './publishToolkit';

const SAMPLE_FULL_ARTICLE = [
  '# عنوان رئيسي للمقال التحليلي في 2026',
  '',
  'الفقرة الأولى تشير إلى تطور الممرات البحرية خلال الربع الأول من 2026.',
  '',
  '## المحور الاقتصادي والمصادر',
  '',
  'أفادت وزارة المالية في بيان رسمي بأن الاحتياطيات النقدية استقرت عند مستويات آمنة في 2026.',
  '',
  '- نقطة ميدانية أولى حول التبادل التجاري.',
  '- نقطة ميدانية ثانية حول الاستثمارات.',
  '',
  '---',
  '### حزمة النشر الجاهزة',
  '- **عناوين بديلة (3 أنماط):**',
  '  1. [أخبار عاجلة] عنوان بديل أول للمقال',
  '- **عنوان SEO مقترح:** عنوان سيو تجريبي',
  '- **وصف ميتا (Meta Description):** وصف ميتا للمقال التجريبي.',
  '- **منشور ترويجي:** منشور قصير.',
  '- **وسوم مقترحة:** #الجزائر #اقتصاد',
].join('\n');

test('extractEditableSegments maps exact offsets and skips headings/publish package', () => {
  const { articleMarkdown } = splitArticleAndPublishPackage(SAMPLE_FULL_ARTICLE);
  const segments = extractEditableSegments(articleMarkdown);
  assert.equal(segments.length, 3);
  assert.equal(segments[0].type, 'paragraph');
  assert.match(segments[0].raw, /الممرات البحرية/);
  assert.equal(segments[1].type, 'paragraph');
  assert.match(segments[1].raw, /في بيان رسمي/);
  assert.equal(segments[2].type, 'ul');
});

test('findSegmentContainingMatch resolves both exact and Arabic-normalized phrases', () => {
  const { articleMarkdown } = splitArticleAndPublishPackage(SAMPLE_FULL_ARTICLE);
  const matched = findSegmentContainingMatch(articleMarkdown, 'في بيان رسمي');
  assert.ok(matched);
  assert.match(matched.raw, /وزارة المالية/);

  const normalizedMatch = findSegmentContainingMatch(articleMarkdown, 'افادت وزارة المالية');
  assert.ok(normalizedMatch);
  assert.equal(normalizedMatch.blockIndex, matched.blockIndex);
});

test('applySegmentReplacement splices only the target paragraph and preserves publish package', () => {
  const { articleMarkdown } = splitArticleAndPublishPackage(SAMPLE_FULL_ARTICLE);
  const target = findSegmentContainingMatch(articleMarkdown, 'في بيان رسمي');
  assert.ok(target);

  const updated = applySegmentReplacement(
    SAMPLE_FULL_ARTICLE,
    target.start,
    target.end,
    '```markdown\nأفادت وزارة المالية في بيانها الصادر بتاريخ 15 مارس 2026 بأن الاحتياطيات بلغت 68 مليار دولار.\n```',
  );

  assert.match(updated, /68 مليار دولار/);
  assert.match(updated, /الفقرة الأولى تشير إلى تطور الممرات البحرية/);
  assert.match(updated, /حزمة النشر الجاهزة/);
  assert.match(updated, /عنوان بديل أول للمقال/);
  assert.doesNotMatch(updated, /في بيان رسمي/);
});

test('normalizeRewrittenSegment strips fenced blocks and outer quotation wrappers cleanly', () => {
  assert.equal(
    normalizeRewrittenSegment('«نص فقرة معاد صياغتها بدقة.»'),
    'نص فقرة معاد صياغتها بدقة.',
  );
});

const AUDITED_ARTICLE_SAMPLE = [
  '## بطاقة التوجيه التحريري',
  '- تنبيه مرجعي: تجنّب عبارة انفراجة بعد ضغوط عند توصيف الشراكات [دليل الأسلوب (2.3)](editorial-doc://2.3).',
  '',
  '---',
  '',
  '# العنوان الرئيسي الأصلي للمقال في 2026',
  '',
  'شهدت العاصمة محادثات تقنية [دليل الأسلوب (2.3)](editorial-doc://2.3) انتهت إلى انفراجة بعد ضغوط متبادلة في قطاع الطاقة.',
  '',
  '## مصفوفة تتبع الأدلة (Evidence Trace)',
  '- [W-01] بيان وزارة الطاقة حول الحصة التعاقدية وذكر عبارة انفراجة بعد ضغوط في التعليقات السابقة.',
  '',
  '---',
  '## حزمة النشر الجاهزة',
  '- **عناوين بديلة مقترحة:**',
  '  1. [تفكيكي] كيف تتحول الشراكة الطاقوية في 2026؟',
].join('\n');

test('applySegmentReplacementPreservingAudit keeps top audit card and Evidence Trace intact when editing from clean view', () => {
  const cleanView = stripAuditScaffoldingToCleanArticle(AUDITED_ARTICLE_SAMPLE);
  const { articleMarkdown: cleanArticle } = splitArticleAndPublishPackage(cleanView);
  const seg = findSegmentContainingMatch(cleanArticle, 'محادثات تقنية');
  assert.ok(seg);

  const updated = applySegmentReplacementPreservingAudit({
    rawFullText: AUDITED_ARTICLE_SAMPLE,
    displayBaseText: cleanView,
    segmentStart: seg.start,
    segmentEnd: seg.end,
    replacementRaw:
      'أعلنت وزارة الطاقة في بيانها الرسمي للربع الأول 2026 عن توقيع بروتوكول مراجعة حسابات المصالح في قطاع الغاز.',
    expectedSegmentRaw: seg.raw,
  });

  assert.match(updated, /بطاقة التوجيه التحريري/);
  assert.match(updated, /مصفوفة تتبع الأدلة \(Evidence Trace\)/);
  assert.match(updated, /حزمة النشر الجاهزة/);
  assert.match(updated, /بروتوكول مراجعة حسابات المصالح/);
  assert.doesNotMatch(updated, /محادثات تقنية/);
});

test('autoFixGuardrailBreaches and replaceMatchedTextInArticleBody spare top audit card and Evidence Trace', () => {
  const auto = autoFixGuardrailBreaches(AUDITED_ARTICLE_SAMPLE);
  assert.equal(auto.replacementsApplied, 1);
  // Prose was fixed:
  assert.match(auto.fixedMarkdown, /انتهت إلى مراجعة حسابات المصالح متبادلة/);
  // Audit card & Evidence Trace citations remained intact:
  assert.match(auto.fixedMarkdown, /تجنّب عبارة انفراجة بعد ضغوط/);
  assert.match(auto.fixedMarkdown, /\[W-01\].*انفراجة بعد ضغوط/);

  const singleSwap = replaceMatchedTextInArticleBody(
    AUDITED_ARTICLE_SAMPLE,
    'انفراجة بعد ضغوط',
    'مراجعة حسابات المصالح',
  );
  assert.match(singleSwap, /تجنّب عبارة انفراجة بعد ضغوط/);
  assert.match(singleSwap, /انتهت إلى مراجعة حسابات المصالح متبادلة/);
});

test('replaceArticleHeadline skips H1 audit headings and mergeCleanedEditIntoRawMessage restores audit sections', () => {
  const withH1Audit = '# بطاقة التوجيه التحريري\n- ملاحظة\n\n---\n\n# العنوان القديم للمقال\n\nنص الفقرة.';
  const updatedHeadline = replaceArticleHeadline(withH1Audit, 'العنوان المعتمد الجديد');
  assert.match(updatedHeadline, /^# بطاقة التوجيه التحريري/m);
  assert.match(updatedHeadline, /^# العنوان المعتمد الجديد/m);
  assert.doesNotMatch(updatedHeadline, /العنوان القديم للمقال/);

  const cleanEdited =
    '# العنوان المحرر\n\nفقرة معدلة يدوياً.\n\n---\n\n## حزمة النشر الجاهزة\n- **الوسوم:** #طاقة';
  const merged = mergeCleanedEditIntoRawMessage(AUDITED_ARTICLE_SAMPLE, cleanEdited);
  assert.match(merged, /بطاقة التوجيه التحريري/);
  assert.match(merged, /فقرة معدلة يدوياً/);
  assert.match(merged, /مصفوفة تتبع الأدلة/);
  assert.match(merged, /#طاقة/);
});

test('buildSegmentRuleDirectives encodes disabled rules, active custom rules, and edited rules cleanly', () => {
  const directives = buildSegmentRuleDirectives(
    [
      {
        id: 'r-23a',
        filename: '2.3A_Sovereign_Lexicon_Guardrails.json',
        relativePath: '02/2.3A_Sovereign_Lexicon_Guardrails.json',
        layerId: '02_editorial',
        layerLabel: 'التحرير',
        priority: 2,
        title: 'المعجم التخصصي للخط التحريري',
        content: '{}',
        enabled: false,
        isDefault: true,
        updatedAt: 1,
      },
      {
        id: 'c-1',
        filename: 'custom_rule.md',
        relativePath: 'custom/custom_rule.md',
        layerId: 'custom',
        layerLabel: 'مخصصة',
        priority: 0,
        title: 'قاعدة الطاقة الخاصة',
        content: 'اذكر السعة بالغيغاواط عند الحديث عن المجمعات الشمسية.',
        enabled: true,
        isDefault: false,
        updatedAt: 1,
      },
    ],
    [],
  );

  assert.match(directives, /وثائق معطلة بقرار المحرر/);
  assert.match(directives, /قاعدة الطاقة الخاصة/);
  assert.match(directives, /السعة بالغيغاواط/);
});
