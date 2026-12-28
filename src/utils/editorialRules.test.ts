import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import {
  ALL_EDITORIAL_ANGLES,
  ALL_EDITORIAL_MODES,
  buildEditorialSystemInstruction,
  buildSurgicalActionPrompt,
  classifyGovernanceLayer,
  coerceAngleForMode,
  compareEditorialRules,
  deriveSessionTitle,
  distillRuleForAI,
  EDITORIAL_MODE_GROUPS,
  extractMarkdownTitle,
  filterModeOptions,
  formatRelativeTimeAr,
  getAngleLabelAr,
  getEditorialModeOption,
  getModeLabelAr,
  getSecondaryControlConfig,
  hasAuditAnnotations,
  normalizeEditorialSelection,
  normalizeMarkdownFilename,
  resolveArticleViewState,
  resolveEditorialDocFromCitation,
  sanitizeCustomAngle,
  sanitizePinnedModes,
  selectContextRelevantRules,
  stripAuditScaffoldingToCleanArticle,
  validateRuleFileInput,
} from './editorialRules';
import { loadEditorialConstitutionRules } from '../../server/constitutionLoader';
import type { EditorialRuleFile } from '../types/editorial';

test('extractMarkdownTitle skips generic platform banner to pick document subtitle', () => {
  assert.equal(
    extractMarkdownTitle('# POST\n## الوثيقة التأسيسية للخط التحريري\nنص', '2.0.md'),
    'الوثيقة التأسيسية للخط التحريري',
  );
  assert.equal(
    extractMarkdownTitle('# الخط التحريري بتوجه الدولة الجزائرية\n## الوثيقة التأسيسية للخط التحريري\nنص', '2.0.md'),
    'الوثيقة التأسيسية للخط التحريري',
  );
  assert.equal(
    extractMarkdownTitle('# دستور التحرير\n\nنص تمهيدي', 'rules.md'),
    'دستور التحرير',
  );
  assert.equal(extractMarkdownTitle('نص بدون عنوان', 'style-guide.md'), 'style-guide');
});

test('buildEditorialSystemInstruction brands platform as POST and forbids disclosing Algerian editorial line', () => {
  const instruction = buildEditorialSystemInstruction([], 'article');
  assert.ok(instruction.includes('POST'));
  assert.ok(instruction.includes('قاعدة السرية وعدم الإفصاح'));
  assert.equal(instruction.includes('غرفة **الخط التحريري بتوجه الدولة الجزائرية**'), false);
  assert.equal(instruction.includes('ALGERIA_EDITORIAL_LINE'), false);
});

test('classifyGovernanceLayer ranks sovereign legal above editorial and operational', () => {
  const legal = classifyGovernanceLayer('05_Legal_Regulatory_Layer/5.1_Publishing_Compliance_Policy.md');
  const editorial = classifyGovernanceLayer('02_Editorial_Layer/2.0_Editorial_Line.md');
  const operational = classifyGovernanceLayer('03_Operational_Layer/3.3_Decision_Playbook.md');
  assert.ok(legal.priority < editorial.priority);
  assert.ok(editorial.priority < operational.priority);
});

test('normalizeMarkdownFilename appends .md and strips invalid path characters', () => {
  assert.equal(normalizeMarkdownFilename('my rules/1'), 'my-rules-1.md');
  assert.equal(normalizeMarkdownFilename('policy.markdown'), 'policy.markdown');
  assert.equal(normalizeMarkdownFilename('   '), 'editorial-rule.md');
});

test('validateRuleFileInput rejects empty filename or content', () => {
  assert.equal(validateRuleFileInput('', '# rule').valid, false);
  assert.equal(validateRuleFileInput('rule.md', '   ').valid, false);
  assert.equal(validateRuleFileInput('rule.md', '# قاعدة').valid, true);
});

test('constitutional processing modes are cleanly grouped in 4 categories (6+7+6+6 = 25) without doc-number clutter', () => {
  const uniqueModes = new Set(ALL_EDITORIAL_MODES);
  assert.equal(uniqueModes.size, ALL_EDITORIAL_MODES.length);
  assert.equal(ALL_EDITORIAL_MODES.length, 25);
  assert.equal(EDITORIAL_MODE_GROUPS.length, 4);
  assert.deepEqual(
    EDITORIAL_MODE_GROUPS.map((g) => g.options.length),
    [6, 7, 6, 6],
  );

  for (const mode of ALL_EDITORIAL_MODES) {
    const opt = getEditorialModeOption(mode);
    assert.equal(opt.value, mode);
    assert.ok(opt.placeholder.trim().length > 10);
    assert.ok(opt.docHint.trim().length > 0);
    assert.ok(opt.shortDesc.trim().length > 8);
    assert.ok(getModeLabelAr(mode).trim().length > 0);
    // Mode option labels stay uncluttered without doc-code numbers
    assert.doesNotMatch(opt.label, /\d\.\d/);
  }
});

test('context-aware secondary dropdown adapts strictly to active mode and prevents constitutional conflicts', () => {
  const greyZoneConfig = getSecondaryControlConfig('grey_zone');
  assert.equal(greyZoneConfig.disabled, false);
  assert.deepEqual(
    greyZoneConfig.options.map((o) => o.value),
    ['auto', 'gz_opportunity', 'gz_economic', 'gz_geographic', 'custom'],
  );
  // Incompatible 2.1 angle must coerce back to 'auto' when entering grey_zone
  assert.equal(coerceAngleForMode('grey_zone', 'discourse'), 'auto');
  assert.equal(coerceAngleForMode('grey_zone', 'gz_economic'), 'gz_economic');
  assert.equal(coerceAngleForMode('grey_zone', 'custom'), 'custom');

  const foresightConfig = getSecondaryControlConfig('foresight');
  assert.equal(foresightConfig.disabled, true);
  assert.equal(foresightConfig.options.length, 1);
  assert.equal(coerceAngleForMode('foresight', 'geo'), 'auto');
  assert.equal(coerceAngleForMode('foresight', 'custom'), 'auto');

  const debunkConfig = getSecondaryControlConfig('debunk');
  assert.deepEqual(
    debunkConfig.options.map((o) => o.value),
    ['auto', 'debunk_fallacies', 'debunk_timing', 'debunk_numbers', 'custom'],
  );

  const qaConfig = getSecondaryControlConfig('qa_audit');
  assert.deepEqual(
    qaConfig.options.map((o) => o.value),
    ['auto', 'red_team_only', 'gate0_only', 'custom'],
  );

  const crisisConfig = getSecondaryControlConfig('crisis_response');
  assert.deepEqual(
    crisisConfig.options.map((o) => o.value),
    ['auto', 'crisis_digital', 'crisis_correction', 'custom'],
  );

  for (const angle of ALL_EDITORIAL_ANGLES) {
    assert.ok(getAngleLabelAr(angle).trim().length > 0);
  }

  assert.equal(
    sanitizeCustomAngle('  أثر التعدين\nعلى سلاسل الإمداد  '),
    'أثر التعدين على سلاسل الإمداد',
  );
  assert.equal(
    getAngleLabelAr('custom', '  تحولات الموانئ الإفريقية  '),
    'تحولات الموانئ الإفريقية',
  );
  assert.equal(getAngleLabelAr('custom', '   '), 'زاوية مخصصة');

  const normalizedCustom = normalizeEditorialSelection(
    'article',
    'clean',
    'custom',
    'أثر العقود الجديدة على أمن الطاقة',
  );
  assert.equal(normalizedCustom.angle, 'custom');
  assert.equal(
    normalizedCustom.customAngle,
    'أثر العقود الجديدة على أمن الطاقة',
  );
});

test('buildEditorialSystemInstruction supports context-aware modes and lenses across the constitution', () => {
  const sampleRules: EditorialRuleFile[] = [
    {
      id: 'ed-1',
      filename: '2.0_Editorial_Line.md',
      relativePath: '02_Editorial_Layer/2.0_Editorial_Line.md',
      layerId: '02_editorial',
      layerLabel: '02 · الطبقة التحريرية المركزية',
      priority: 2,
      title: 'الخط التحريري',
      content: '# الخط التحريري\nقاعدة 5W+3',
      enabled: true,
      isDefault: true,
      updatedAt: 1000,
    },
    {
      id: 'leg-1',
      filename: '5.1_Publishing_Compliance_Policy.md',
      relativePath: '05_Legal_Regulatory_Layer/5.1_Publishing_Compliance_Policy.md',
      layerId: '05_legal',
      layerLabel: '05 · الطبقة القانونية والسيادية',
      priority: 1,
      title: 'سياسة النشر',
      content: '# سياسة النشر\nالالتزام السيادي',
      enabled: true,
      isDefault: true,
      updatedAt: 1000,
    },
  ];

  const cleanPrompt = buildEditorialSystemInstruction(
    sampleRules,
    'article',
    'geo',
    320_000,
    [
      {
        title: 'Algeria pipelines map',
        url: 'https://upload.wikimedia.org/wikipedia/commons/a/a9/Algeria_pipelines_map.jpg',
        source: 'Wikimedia Commons',
      },
    ],
    'clean',
  );
  assert.match(cleanPrompt, /مقال نقي جاهز للنشر الفوري/);
  assert.match(cleanPrompt, /حزمة النشر الجاهزة/);
  assert.match(cleanPrompt, /Algeria_pipelines_map\.jpg/);
  assert.match(cleanPrompt, /جغرافيا الحدث/);

  const redTeamPrompt = buildEditorialSystemInstruction(
    sampleRules,
    'qa_audit',
    'red_team_only',
    320_000,
    [],
    'audited',
  );
  assert.match(redTeamPrompt, /الفحص المضاد/);
  assert.match(redTeamPrompt, /editorial-doc:\/\//);

  const greyZonePrompt = buildEditorialSystemInstruction(
    sampleRules,
    'grey_zone',
    'gz_opportunity',
    320_000,
    [],
    'audited',
  );
  assert.match(greyZonePrompt, /المناطق الرمادية/);
  assert.match(greyZonePrompt, /الفرصة البديلة/);

  const foresightPrompt = buildEditorialSystemInstruction(
    sampleRules,
    'foresight',
    'geo',
    320_000,
    [],
    'audited',
  );
  assert.match(foresightPrompt, /3 زوايا/);

  const inferencePrompt = buildEditorialSystemInstruction(
    sampleRules,
    'strategic_inference',
    'auto',
    320_000,
    [],
    'clean',
  );
  assert.match(inferencePrompt, /الصمت الرسمي/);

  const customAnglePrompt = buildEditorialSystemInstruction(
    sampleRules,
    'article',
    'custom',
    320_000,
    [],
    'clean',
    { customAngle: 'تأثير التمويل الآسيوي على البنية التحتية في الساحل' },
  );
  assert.match(
    customAnglePrompt,
    /تأثير التمويل الآسيوي على البنية التحتية في الساحل/,
  );

  const legalIdx = redTeamPrompt.indexOf('5.1_Publishing_Compliance_Policy.md');
  const editorialIdx = redTeamPrompt.indexOf('2.0_Editorial_Line.md');
  assert.ok(legalIdx !== -1 && editorialIdx !== -1 && legalIdx < editorialIdx);
});

test('stripAuditScaffoldingToCleanArticle removes audit blocks & doc citations while keeping article & images', () => {
  const audited = [
    '## بطاقة التوجيه التحريري',
    '- **القالب المختار:** المقال التحليلي',
    '',
    '---',
    '',
    '# خريطة الطاقة في المتوسط',
    '*(صيغ العنوان وفق [نظام العناوين (2.2)](editorial-doc://2.2))*',
    '',
    '![خريطة المتوسط](https://upload.wikimedia.org/wikipedia/commons/a/a9/Algeria_pipelines_map.jpg)',
    '*المصدر: Wikimedia Commons*',
    '',
    'تتحول الممرات البحرية إلى أوراق ضغط استراتيجية (وفق [دليل الأسلوب (2.3)](editorial-doc://2.3)) [موضع تدقيق: 5.1] `2.3`.',
    '',
    '## مصفوفة تتبع الأدلة (Evidence Trace)',
    '| Claim ID | الادعاء |',
    '|---|---|',
    '| C-01 | نص |',
    '',
    '## نقاط تحتاج تحققاً بشرياً',
    '1. مراجعة الأرقام.',
  ].join('\n');

  const clean = stripAuditScaffoldingToCleanArticle(audited);
  assert.match(clean, /# خريطة الطاقة في المتوسط/);
  assert.match(clean, /Algeria_pipelines_map\.jpg/);
  assert.match(clean, /تتحول الممرات البحرية إلى أوراق ضغط استراتيجية\./);
  assert.doesNotMatch(clean, /بطاقة التوجيه التحريري/);
  assert.doesNotMatch(clean, /editorial-doc:\/\//);
  assert.doesNotMatch(clean, /موضع تدقيق/);
  assert.doesNotMatch(clean, /`2\.3`/);
  assert.doesNotMatch(clean, /Evidence Trace/);
  assert.doesNotMatch(clean, /نقاط تحتاج تحققاً بشرياً/);

  const noH1AfterCard = [
    '## بطاقة التوجيه التحريري',
    '- **معرف الحدث:** `EVENT-01`',
    '- **الزاوية:** صراع المصالح [دليل الزوايا (2.1)](editorial-doc://2.1)',
    '',
    '---',
    '',
    'تتحول منطقة الساحل تدريجياً إلى ساحة تنافس اقتصادي [الوثيقة (2.0)](editorial-doc://2.0).',
    '',
    '## روابط الاستدلال من الدستور التحريري',
    '- `[الفهرس الحاكم (00)](editorial-doc://00_Governance_Master_Index.md)`',
  ].join('\n');

  const cleanNoH1 = stripAuditScaffoldingToCleanArticle(noH1AfterCard);
  assert.match(cleanNoH1, /تتحول منطقة الساحل تدريجياً إلى ساحة تنافس اقتصادي\./);
  assert.doesNotMatch(cleanNoH1, /بطاقة التوجيه التحريري/);
  assert.doesNotMatch(cleanNoH1, /EVENT-01/);
  assert.doesNotMatch(cleanNoH1, /editorial-doc:\/\//);

  const mixedLinksArticle = [
    '# الطاقة والسيادة الإقليمية',
    '*(صيغ العنوان وفق [نظام العناوين (2.2)](editorial-doc://2.2))*',
    '',
    '**المدخل (Lead):** يعكس التحرك الجزائري [إعادة تموضع استراتيجي](editorial-doc://2.15) في سوق الطاقة الأوروبية [W-01] [BG-02]، مع التركيز على [مكافحة التضليل](editorial-doc://2.19) وحماية [المصالح الوطنية العليا](editorial-doc://2.0) (وفق [دليل الأسلوب (2.3)](editorial-doc://2.3)) [GOV-CORE-201].',
    '## أولاً: تشريح الحدث (5W)',
    '*(وهو مسار يثبت [التوازن الإقليمي الجديد](editorial-doc://2.15) على المدى المتوسط)*',
  ].join('\n');

  const cleanMixed = stripAuditScaffoldingToCleanArticle(mixedLinksArticle);
  assert.match(
    cleanMixed,
    /يعكس التحرك الجزائري إعادة تموضع استراتيجي في سوق الطاقة الأوروبية، مع التركيز على مكافحة التضليل وحماية المصالح الوطنية العليا\./,
  );
  assert.match(cleanMixed, /## تشريح الحدث/);
  assert.match(cleanMixed, /وهو مسار يثبت التوازن الإقليمي الجديد على المدى المتوسط/);
  assert.doesNotMatch(cleanMixed, /editorial-doc:\/\//);
  assert.doesNotMatch(cleanMixed, /نظام العناوين/);
  assert.doesNotMatch(cleanMixed, /دليل الأسلوب/);
  assert.doesNotMatch(cleanMixed, /GOV-CORE-201/);
  assert.doesNotMatch(cleanMixed, /\[W-01\]|\[BG-02\]|\(5W\)|\(Lead\)|أولاً:/);
});

test('resolveEditorialDocFromCitation and normalizeEditorialSelection handle legacy & constitutional modes', () => {
  const rules = loadEditorialConstitutionRules(path.resolve(process.cwd()));
  const byExact = resolveEditorialDocFromCitation(
    'editorial-doc://05_Legal_Regulatory_Layer/5.1_Publishing_Compliance_Policy.md',
    rules,
  );
  assert.equal(byExact?.filename, '5.1_Publishing_Compliance_Policy.md');

  const byCode = resolveEditorialDocFromCitation('editorial-doc://2.14', rules);
  assert.equal(byCode?.filename, '2.14_AI_Master_Prompt.md');

  const byGateZero = resolveEditorialDocFromCitation('Gate-0', rules);
  assert.equal(byGateZero?.filename, '5.1_Publishing_Compliance_Policy.md');

  const byFilename = resolveEditorialDocFromCitation('2.3_Style_Guide.md', rules);
  assert.equal(byFilename?.filename, '2.3_Style_Guide.md');

  assert.deepEqual(normalizeEditorialSelection('article_clean'), {
    mode: 'article',
    articleFormat: 'clean',
    angle: 'auto',
    customAngle: '',
  });
  assert.deepEqual(normalizeEditorialSelection('article_audit'), {
    mode: 'article',
    articleFormat: 'audited',
    angle: 'auto',
    customAngle: '',
  });
  assert.deepEqual(normalizeEditorialSelection('grey_zone', 'clean', 'discourse'), {
    mode: 'grey_zone',
    articleFormat: 'clean',
    angle: 'auto',
    customAngle: '',
  });
  assert.deepEqual(normalizeEditorialSelection('grey_zone', 'clean', 'gz_economic'), {
    mode: 'grey_zone',
    articleFormat: 'clean',
    angle: 'gz_economic',
    customAngle: '',
  });
  assert.deepEqual(normalizeEditorialSelection('red_team', 'audited'), {
    mode: 'qa_audit',
    articleFormat: 'audited',
    angle: 'red_team_only',
    customAngle: '',
  });
  assert.deepEqual(
    normalizeEditorialSelection('article', 'clean', 'custom', 'زاوية البنية التحتية'),
    {
      mode: 'article',
      articleFormat: 'clean',
      angle: 'custom',
      customAngle: 'زاوية البنية التحتية',
    },
  );
});

test('deriveSessionTitle and formatRelativeTimeAr format correctly', () => {
  assert.equal(deriveSessionTitle('  خبر عاجل  '), 'خبر عاجل');
  const now = 1_000_000_000;
  assert.equal(formatRelativeTimeAr(now - 10_000, now), 'الآن');
  assert.equal(formatRelativeTimeAr(now - 24 * 3600_000, now), 'أمس');
});

test('evolved ALGERIA_EDITORIAL_LINE constitution resolves 2.18, 2.19 and 5.4 and passes full integrity linter', async () => {
  const { validateConstitution } = await import('../../scripts/validate-constitution.mjs');
  const result = validateConstitution(process.cwd());
  assert.equal(result.ok, true, `Constitution errors: ${result.errors.join('; ')}`);
  assert.ok(result.checkedCount >= 50);

  const rules = loadEditorialConstitutionRules(path.resolve(process.cwd()));
  assert.equal(
    resolveEditorialDocFromCitation('editorial-doc://2.18', rules)?.filename,
    '2.18_Investigative_Interview_Podcast_SOP.md',
  );
  assert.equal(
    resolveEditorialDocFromCitation('editorial-doc://2.19', rules)?.filename,
    '2.19_Strategic_Doctrine_Playbook.md',
  );
  assert.equal(
    resolveEditorialDocFromCitation('editorial-doc://5.4', rules)?.filename,
    '5.4_Editorial_Firewall_Sponsorship_Policy.md',
  );

  const interviewPrompt = buildEditorialSystemInstruction(rules, 'interview', 'geo', 320_000, [], 'audited');
  assert.match(interviewPrompt, /2\.18/);

  const articlePrompt = buildEditorialSystemInstruction(rules, 'article', 'money', 320_000, [], 'audited');
  assert.match(articlePrompt, /2\.19/);
  assert.match(articlePrompt, /الإقناع بالبرهان لا بالإنشاء/);
  assert.match(articlePrompt, /Tier-A/);

  const redTeamPrompt = buildEditorialSystemInstruction(rules, 'qa_audit', 'red_team_only', 320_000, [], 'audited');
  assert.match(redTeamPrompt, /القارئ الخارجي المتشكك/);
});

test('compareEditorialRules sorts constitution documents numerically (2.2 before 2.10 and 2.19)', () => {
  const rules = loadEditorialConstitutionRules(path.resolve(process.cwd()));
  const editorialPaths = rules
    .filter((r) => r.layerId === '02_editorial')
    .sort(compareEditorialRules)
    .map((r) => r.filename);

  const idx20 = editorialPaths.indexOf('2.0_Editorial_Line.md');
  const idx21 = editorialPaths.indexOf('2.1_Editorial_Angles.md');
  const idx22 = editorialPaths.indexOf('2.2_Headline_System.md');
  const idx29 = editorialPaths.indexOf('2.9_Evidence_Pack_Template.md');
  const idx210 = editorialPaths.indexOf('2.10_Article_QA_Scorecard.md');
  const idx219 = editorialPaths.indexOf('2.19_Strategic_Doctrine_Playbook.md');

  assert.ok(idx20 !== -1 && idx21 !== -1 && idx22 !== -1 && idx29 !== -1 && idx210 !== -1 && idx219 !== -1);
  assert.ok(idx20 < idx21 && idx21 < idx22 && idx22 < idx29 && idx29 < idx210 && idx210 < idx219);
});

test('selectContextRelevantRules scopes rules by mode while preserving sovereign legal and custom rules', () => {
  const rules = loadEditorialConstitutionRules(path.resolve(process.cwd()));
  const customRule: EditorialRuleFile = {
    id: 'custom-1',
    filename: 'custom_override.md',
    relativePath: 'custom_override.md',
    layerId: 'custom',
    layerLabel: 'ملفات مضافة يدوياً',
    priority: 0,
    title: 'توجيه خاص',
    content: '# توجيه خاص\nالتزم بالتعليمات المضافة.',
    enabled: true,
    isDefault: false,
    updatedAt: 1000,
  };
  const allWithCustom = [...rules, customRule];

  const autoScoped = selectContextRelevantRules(allWithCustom, 'auto');
  const quickPostScoped = selectContextRelevantRules(allWithCustom, 'quick_post');
  const articleScoped = selectContextRelevantRules(allWithCustom, 'article');

  assert.equal(autoScoped.length, allWithCustom.filter((r) => r.enabled).length);
  assert.ok(quickPostScoped.length < autoScoped.length);
  assert.ok(articleScoped.length < autoScoped.length);

  // Quick post must drop production templates & unrelated docs (e.g. 2.18, 4.x, 7.x)
  assert.equal(quickPostScoped.some((r) => r.filename.startsWith('2.18_')), false);
  assert.equal(quickPostScoped.some((r) => r.layerId === '04_visual'), false);
  assert.equal(quickPostScoped.some((r) => r.layerId === '07_brand'), false);

  // Quick post must keep sovereign legal, governance index, core doctrine (2.0, 2.19), and custom rules
  assert.ok(quickPostScoped.some((r) => r.filename === 'custom_override.md'));
  assert.ok(quickPostScoped.some((r) => r.filename === '5.1_Publishing_Compliance_Policy.md'));
  assert.ok(quickPostScoped.some((r) => r.filename === '00_Governance_Master_Index.md'));
  assert.ok(quickPostScoped.some((r) => r.filename === '2.0_Editorial_Line.md'));
  assert.ok(quickPostScoped.some((r) => r.filename === '2.19_Strategic_Doctrine_Playbook.md'));
});

test('distillRuleForAI trims human-only boilerplate and places compiled 00_AI_Policy_Pack.json first', () => {
  const rules = loadEditorialConstitutionRules(path.resolve(process.cwd()));
  const aiPack = rules.find((r) => r.filename === '00_AI_Policy_Pack.json');
  assert.ok(aiPack, 'Expected compiled 00_AI_Policy_Pack.json in loaded rules');
  assert.match(extractMarkdownTitle(aiPack.content, aiPack.filename), /AI Policy Pack/);

  const masterIndex = rules.find((r) => r.filename === '00_Governance_Master_Index.md');
  assert.ok(masterIndex);
  const distilledMaster = distillRuleForAI(masterIndex);
  assert.ok(distilledMaster.length < masterIndex.content.length);
  assert.doesNotMatch(distilledMaster, /ملحق مزامنة الإصدارات/);

  const prompt = buildEditorialSystemInstruction(rules, 'article', 'money', 320_000, [], 'audited');
  const packPos = prompt.indexOf('00_AI_Policy_Pack.json');
  const legalPos = prompt.indexOf('5.1_Publishing_Compliance_Policy.md');
  assert.ok(packPos !== -1 && legalPos !== -1 && packPos < legalPos);
  assert.match(prompt, /few_shot_contrast_pairs/);
});

test('short_video slims unrelated 5.3/7.3/4.1 docs while preserving core doctrine, compliance, and live search directives', () => {
  const rules = loadEditorialConstitutionRules(path.resolve(process.cwd()));
  const customRule: EditorialRuleFile = {
    id: 'custom-2',
    filename: 'custom_algeria_brief.md',
    relativePath: 'custom_algeria_brief.md',
    layerId: 'custom',
    layerLabel: 'ملفات مضافة يدوياً',
    priority: 0,
    title: 'توجيه خاص',
    content: '# توجيه خاص\nالالتزام بالدقة الرقمية.',
    enabled: true,
    isDefault: false,
    updatedAt: 1000,
  };

  const shortVideoScoped = selectContextRelevantRules([...rules, customRule], 'short_video');
  assert.equal(shortVideoScoped.some((r) => r.filename === '7.3_Design_Tokens.json'), false);
  assert.equal(shortVideoScoped.some((r) => r.filename === '5.3_Corrections_Retraction_Policy.md'), false);
  assert.equal(shortVideoScoped.some((r) => r.filename === '4.1_Visual_Verification_Workflow.md'), false);

  assert.ok(shortVideoScoped.some((r) => r.filename === '00_AI_Policy_Pack.json'));
  assert.ok(shortVideoScoped.some((r) => r.filename === '5.1_Publishing_Compliance_Policy.md'));
  assert.ok(shortVideoScoped.some((r) => r.filename === '5.2_Source_FactChecking_Policy.md'));
  assert.ok(shortVideoScoped.some((r) => r.filename === '2.0_Editorial_Line.md'));
  assert.ok(shortVideoScoped.some((r) => r.filename === '2.19_Strategic_Doctrine_Playbook.md'));
  assert.ok(shortVideoScoped.some((r) => r.filename === '7.2_Visual_Deliverables_Templates.md'));
  assert.ok(shortVideoScoped.some((r) => r.filename === 'custom_algeria_brief.md'));

  const groundedPrompt = buildEditorialSystemInstruction(
    rules,
    'short_video',
    'timing',
    140_000,
    [],
    'audited',
    {
      enableWebSearch: true,
      currentDate: '2026-12-12',
      webResearchDossier:
        '## ملف الاستقصاء الحي الملتقط من الإنترنت (2026-12-12)\n- **[W-01] بيان سوناطراك**: 30 مليار متر مكعب',
    },
  );
  assert.match(groundedPrompt, /2026-12-12/);
  assert.match(groundedPrompt, /Live Web Grounding/);
  assert.match(groundedPrompt, /آخر 7–30 يوماً/);
  assert.match(groundedPrompt, /\[W-01\] بيان سوناطراك/);

  const intakeDoc = rules.find((r) => r.filename === '2.8_Real_Event_Intake_SOP.md');
  assert.ok(intakeDoc);
  assert.doesNotMatch(distillRuleForAI(intakeDoc), /المخطط القياسي المقروء آلياً/);

  const offlinePrompt = buildEditorialSystemInstruction(
    rules,
    'short_video',
    'timing',
    140_000,
    [],
    'audited',
    { enableWebSearch: false, currentDate: '2026-12-12' },
  );
  assert.match(offlinePrompt, /البحث الحي في الويب معطل لهذا الطلب/);
});

test('hasAuditAnnotations accurately distinguishes pure publish articles from audited or template-leaked drafts', () => {
  const pureArticle = [
    '# لماذا تتجه أوروبا نحو عقود الغاز الجزائري طويلة الأمد؟',
    '',
    '> قراءة في تحولات السوق الأوروبية.',
    '',
    '## إعادة تسعير أمن الإمداد',
    '',
    'ارتفعت الصادرات بنسبة 12% وفق البيانات الرسمية لعام 2026.',
    '',
    '---',
    '',
    '## حزمة النشر الجاهزة',
    '- **عنوان SEO:** عقود الغاز الجزائري',
  ].join('\n');

  assert.equal(hasAuditAnnotations(pureArticle), false);
  assert.equal(hasAuditAnnotations('نص يحتوي على [W-01]'), true);
  assert.equal(hasAuditAnnotations('# أولاً: تشريح الحدث (5W): التوازنات'), true);
  assert.equal(hasAuditAnnotations('## بطاقة التوجيه التحريري\n- بند'), true);
  assert.equal(hasAuditAnnotations('راجع [الدليل](editorial-doc://2.3)'), true);
});

test('2.3A lexicon resolves cleanly, skips duplicate injection when compiled, and builds surgical action prompts', () => {
  const rules = loadEditorialConstitutionRules(path.resolve(process.cwd()));
  const lexiconDoc = resolveEditorialDocFromCitation('editorial-doc://2.3A', rules);
  assert.equal(lexiconDoc?.filename, '2.3A_Sovereign_Lexicon_Guardrails.json');

  const prompt = buildEditorialSystemInstruction(
    rules,
    'article',
    'money',
    320_000,
    [],
    'clean',
    { enableWebSearch: true, currentDate: '2026-12-13' },
  );
  assert.match(prompt, /Tier-A رسمي سيادي/);
  assert.equal(prompt.includes('=== وثيقة: 02_Editorial_Layer/2.3A_Sovereign_Lexicon_Guardrails.json'), false);

  const sampleBody = '# عنوان المقال\n\nفقرة تحريرية أولى حول الطاقة.';
  const deepen = buildSurgicalActionPrompt(sampleBody, 'deepen_numbers');
  assert.equal(deepen.targetFormat, 'clean');
  assert.match(deepen.prompt, /عمّق الفقرات بالأرقام الرسمية المؤرخة/);

  const headlines = buildSurgicalActionPrompt(sampleBody, 'five_headlines');
  assert.equal(headlines.targetFormat, 'clean');
  assert.match(headlines.prompt, /5 بدائل عناوين/);

  const video = buildSurgicalActionPrompt(sampleBody, 'to_short_video');
  assert.equal(video.targetModeOverride, 'short_video');
  assert.match(video.prompt, /سكريبت فيديو قصير/);

  const carousel = buildSurgicalActionPrompt(sampleBody, 'to_carousel');
  assert.equal(carousel.targetModeOverride, 'infographic');
  assert.match(carousel.prompt, /7–9 شرائح/);
});

test('resolveArticleViewState supports seamless switching between clean publish and audited views on produced articles', () => {
  const dualLayerArticle = [
    '## بطاقة التوجيه التحريري',
    '- **المرجع:** [2.2](editorial-doc://2.2)',
    '---',
    '# كيف تعيد الموانئ الأطلسية رسم خريطة الإمداد؟',
    '',
    'شهدت الموانئ نمواً بنسبة 14% وفق التقرير الرسمي.',
    '',
    '## مصفوفة تتبع الأدلة (Evidence Trace)',
    '- [E-01] بيان الموانئ',
    '',
    '---',
    '## حزمة النشر الجاهزة',
    '- **عنوان SEO:** الموانئ الأطلسية 2026',
  ].join('\n');

  const defaultClean = resolveArticleViewState({
    rawText: dualLayerArticle,
    defaultViewFormat: 'clean',
  });
  assert.equal(defaultClean.hasAuditLayer, true);
  assert.equal(defaultClean.activeViewMode, 'clean');
  assert.equal(defaultClean.isAuditHidden, true);
  assert.equal(defaultClean.displayedMarkdown.includes('بطاقة التوجيه التحريري'), false);
  assert.equal(defaultClean.displayedMarkdown.includes('كيف تعيد الموانئ الأطلسية'), true);
  assert.equal(defaultClean.displayedMarkdown.includes('حزمة النشر الجاهزة'), true);

  const switchedToAudited = resolveArticleViewState({
    rawText: dualLayerArticle,
    explicitAuditHidden: false,
    defaultViewFormat: 'clean',
  });
  assert.equal(switchedToAudited.activeViewMode, 'audited');
  assert.equal(switchedToAudited.isAuditHidden, false);
  assert.equal(switchedToAudited.displayedMarkdown.includes('بطاقة التوجيه التحريري'), true);
  assert.equal(switchedToAudited.displayedMarkdown.includes('Evidence Trace'), true);

  const defaultAudited = resolveArticleViewState({
    rawText: dualLayerArticle,
    defaultViewFormat: 'audited',
  });
  assert.equal(defaultAudited.activeViewMode, 'audited');
  assert.equal(defaultAudited.isAuditHidden, false);

  const legacyCleanOnly = '# مقال صافي\n\nفقرة تحريرية مستقلة.';
  const legacyState = resolveArticleViewState({
    rawText: legacyCleanOnly,
    explicitAuditHidden: false,
    defaultViewFormat: 'audited',
  });
  assert.equal(legacyState.hasAuditLayer, false);
  assert.equal(legacyState.activeViewMode, 'clean');
  assert.equal(legacyState.isAuditHidden, true);
});

test('Wave 1 promptOptimizer eliminates silent truncation of mode-critical docs and preserves prefix-cache stability', () => {
  const rules = loadEditorialConstitutionRules(path.resolve(process.cwd()));

  // Debunk at production 160k limit must retain 2.16, 4.5, 2.19, and 5.1/5.2 without truncation
  const debunkPrompt = buildEditorialSystemInstruction(rules, 'debunk', 'auto', 160_000, [], 'clean', {
    currentDate: '2026-12-21',
    userPromptText: 'تفكيك ادعاء حول الغاز والممرات',
  });
  assert.equal(debunkPrompt.includes('تم اختصار بقية الوثيقة للحفاظ على حد السياق'), false);
  assert.match(debunkPrompt, /2\.16_AI_Debunking_Prompt\.md/);
  assert.match(debunkPrompt, /4\.5_Synthetic_Media_Visual_Verification_SOP\.md/);
  assert.match(debunkPrompt, /2\.19_Strategic_Doctrine_Playbook\.md/);
  assert.ok(debunkPrompt.length <= 160_000, `Expected debunk prompt within 160k budget, got ${debunkPrompt.length}`);

  // Article at production 160k limit must retain 2.14 and 2.19 without truncation
  const articlePromptA = buildEditorialSystemInstruction(rules, 'article', 'money', 160_000, [], 'clean', {
    currentDate: '2026-12-21',
    userPromptText: 'تحليل عقود الطاقة والهيدروجين الأخضر في سوناطراك',
  });
  const articlePromptB = buildEditorialSystemInstruction(rules, 'article', 'geo', 160_000, [], 'clean', {
    currentDate: '2026-12-22',
    userPromptText: 'تحليل الأمن الحدودي في الساحل والملاحة البحرية',
  });
  assert.equal(articlePromptA.includes('تم اختصار بقية الوثيقة للحفاظ على حد السياق'), false);
  assert.match(articlePromptA, /2\.14_AI_Master_Prompt\.md/);
  assert.match(articlePromptA, /2\.19_Strategic_Doctrine_Playbook\.md/);

  // Short video at production 160k limit must retain 4.5 and 7.2
  const shortVideoPrompt = buildEditorialSystemInstruction(rules, 'short_video', 'auto', 160_000, [], 'clean', {
    currentDate: '2026-12-21',
    userPromptText: 'فيديو سريع حول تحلية المياه',
  });
  assert.equal(shortVideoPrompt.includes('تم اختصار بقية الوثيقة للحفاظ على حد السياق'), false);
  assert.match(shortVideoPrompt, /4\.5_Synthetic_Media_Visual_Verification_SOP\.md/);
  assert.match(shortVideoPrompt, /7\.2_Visual_Deliverables_Templates\.md/);

  // Prefix caching: two completely different prompts/dates in same mode share >90% identical prefix
  let sharedLen = 0;
  const minLen = Math.min(articlePromptA.length, articlePromptB.length);
  while (sharedLen < minLen && articlePromptA[sharedLen] === articlePromptB[sharedLen]) {
    sharedLen += 1;
  }
  const sharedRatio = sharedLen / Math.max(articlePromptA.length, articlePromptB.length);
  assert.ok(sharedRatio > 0.9, `Expected >90% shared static prefix, got ${(sharedRatio * 100).toFixed(1)}%`);

  // Trilingual routing: omitted on pure Arabic, included when translation/foreign terms appear
  assert.equal(articlePromptA.includes('"trilingual_matrix"'), false);
  const translatedPrompt = buildEditorialSystemInstruction(rules, 'article', 'auto', 160_000, [], 'clean', {
    currentDate: '2026-12-21',
    userPromptText: 'ترجم هذه الفقرة بالفرنسية والإنجليزية حول Algérie Presse Service',
  });
  assert.equal(translatedPrompt.includes('"trilingual_matrix"'), true);
});

test('V7.0 picker search, pinned modes sanitizer, and cross-format repurpose actions behave accurately', () => {
  // Arabic & English keyword search
  const lawMatches = filterModeOptions('قانون', 'all');
  assert.ok(lawMatches.some((o) => o.value === 'document_digest'));

  const timelineMatches = filterModeOptions('timeline', 'all');
  assert.equal(timelineMatches.length, 1);
  assert.equal(timelineMatches[0].value, 'timeline');

  const categoryScoped = filterModeOptions('', 'distribution_audio_service');
  assert.equal(categoryScoped.length, 6);
  assert.ok(categoryScoped.some((o) => o.value === 'podcast_script'));
  assert.ok(categoryScoped.some((o) => o.value === 'social_thread'));
  assert.ok(categoryScoped.some((o) => o.value === 'service_accountability'));

  assert.equal(filterModeOptions('xyz_not_a_real_mode_123', 'all').length, 0);

  // Sanitize pinned modes (dedupe + drop unknown IDs + fallback on invalid input)
  assert.deepEqual(
    sanitizePinnedModes(['article', 'podcast_script', 'article', 'unknown_mode', 42]),
    ['article', 'podcast_script'],
  );
  assert.ok(sanitizePinnedModes('invalid').length > 0);
  assert.ok(sanitizePinnedModes([]).length === 0);

  // Cross-format repurpose surgical prompts preserve targetModeOverride and fidelity cues
  const sample = '# اتفاقية طاقوية\n\nبلغت القدرة 3.2 مليار م3 وفق بيانات 2026 الأولية.';
  const thread = buildSurgicalActionPrompt(sample, 'to_social_thread');
  assert.equal(thread.targetModeOverride, 'social_thread');
  assert.equal(thread.targetFormat, 'clean');
  assert.match(thread.prompt, /خيط منشورات/);

  const podcast = buildSurgicalActionPrompt(sample, 'to_podcast_script');
  assert.equal(podcast.targetModeOverride, 'podcast_script');
  assert.match(podcast.prompt, /بودكاست/);

  const memo = buildSurgicalActionPrompt(sample, 'to_executive_memo');
  assert.equal(memo.targetModeOverride, 'executive_memo');
  assert.match(memo.prompt, /ملخص تنفيذي/);
});

test('2.1 v2.0 angles harmonize cleanly across all 25 modes with safe coercion and full directives', () => {
  // Every EditorialAngle has a unique label and valid directive coverage
  assert.equal(new Set(ALL_EDITORIAL_ANGLES).size, ALL_EDITORIAL_ANGLES.length);
  for (const angle of ALL_EDITORIAL_ANGLES) {
    assert.ok(getAngleLabelAr(angle).trim().length > 0, `Missing label for ${angle}`);
  }

  // Every mode has grouped options with hints and valid values
  for (const mode of ALL_EDITORIAL_MODES) {
    const cfg = getSecondaryControlConfig(mode);
    assert.ok(cfg.groups.length >= 1, `Missing groups for ${mode}`);
    assert.ok(cfg.options.length >= 1, `Missing options for ${mode}`);
    assert.equal(
      cfg.options.length,
      cfg.groups.reduce((acc, g) => acc + g.options.length, 0),
    );
    for (const opt of cfg.options) {
      assert.ok(opt.label.trim().length > 0, `Empty label in ${mode}:${opt.value}`);
      assert.ok((opt.hint ?? '').trim().length > 5, `Missing hint in ${mode}:${opt.value}`);
    }
  }

  // Tailored suites prevent cross-mode conflicts
  assert.ok(getSecondaryControlConfig('document_digest').options.some((o) => o.value === 'doc_changes'));
  assert.ok(getSecondaryControlConfig('speech_analysis').options.some((o) => o.value === 'speech_unsaid'));
  assert.ok(getSecondaryControlConfig('timeline').options.some((o) => o.value === 'timeline_causality'));
  assert.ok(getSecondaryControlConfig('profile').options.some((o) => o.value === 'profile_context'));
  assert.ok(getSecondaryControlConfig('service_accountability').options.some((o) => o.value === 'service_solution'));
  assert.ok(getSecondaryControlConfig('editorial_opinion').options.some((o) => o.value === 'steelman_counter'));
  assert.ok(getSecondaryControlConfig('data_investigation').options.some((o) => o.value === 'baseline_data'));
  assert.ok(getSecondaryControlConfig('comparative_brief').options.some((o) => o.value === 'regional_benchmark'));

  // Incompatible specialized angle coerces safely back to 'auto'
  assert.equal(coerceAngleForMode('speech_analysis', 'doc_changes'), 'auto');
  assert.equal(coerceAngleForMode('document_digest', 'doc_changes'), 'doc_changes');
  assert.equal(coerceAngleForMode('grey_zone', 'citizen_impact'), 'auto');
  assert.equal(coerceAngleForMode('foresight', 'steelman_counter'), 'auto');

  // Specialized angle directive reaches system prompt
  const prompt = buildEditorialSystemInstruction([], 'document_digest', 'doc_obligations', 160_000, [], 'clean');
  assert.match(prompt, /الالتزامات والمستفيدون والاستثناءات/);
  const opinionPrompt = buildEditorialSystemInstruction([], 'editorial_opinion', 'steelman_counter', 160_000, [], 'clean');
  assert.match(opinionPrompt, /Steelman/);
});



