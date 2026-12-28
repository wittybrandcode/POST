import fs from 'node:fs';
import path from 'node:path';
import {
  compileLexiconJson,
  hasLexiconShards,
} from './lib/lexiconCompiler.mjs';

const ROOT_DIR = process.cwd();

function stripMdFormatting(text) {
  return String(text || '')
    .replace(/\*\*/g, '')
    .replace(/`/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function parseMarkdownTableRows(sectionText) {
  const rows = [];
  for (const rawLine of sectionText.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line.startsWith('|')) continue;
    const cells = line
      .split('|')
      .slice(1, -1)
      .map((c) => stripMdFormatting(c));
    if (cells.length === 0) continue;
    if (cells.every((c) => /^-+$/.test(c.replace(/:/g, '')))) continue;
    rows.push(cells);
  }
  return rows;
}

function extractSection(content, headingPrefix) {
  const idx = content.indexOf(headingPrefix);
  if (idx === -1) return '';
  const rest = content.slice(idx);
  const nextH2 = rest.slice(headingPrefix.length).search(/\n##\s+/);
  if (nextH2 === -1) return rest;
  return rest.slice(0, headingPrefix.length + nextH2);
}

function csvEscape(value) {
  const str = String(value ?? '');
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function generateDesignTokensCsv(baseDir = ROOT_DIR) {
  const constitutionDir = path.join(baseDir, 'ALGERIA_EDITORIAL_LINE');
  const jsonPath = path.join(constitutionDir, '07_Brand_Visual_Identity/7.3_Design_Tokens.json');
  const csvPath = path.join(constitutionDir, '07_Brand_Visual_Identity/7.3_Design_Tokens.csv');
  const raw = JSON.parse(fs.readFileSync(jsonPath, 'utf8'));

  const rows = [['Category', 'Token', 'Value', 'Usage']];
  function walk(obj, prefix = []) {
    for (const [k, v] of Object.entries(obj)) {
      if (v && typeof v === 'object' && 'value' in v) {
        const tokenKey = [...prefix, k].join('.');
        const category = prefix[0] || 'token';
        rows.push([category, tokenKey, String(v.value), String(v.usage || '')]);
      } else if (v && typeof v === 'object') {
        walk(v, [...prefix, k]);
      }
    }
  }
  walk(raw.tokens || {});

  const csvContent = rows.map((row) => row.map(csvEscape).join(',')).join('\n') + '\n';
  fs.writeFileSync(csvPath, csvContent, 'utf8');
  return { count: rows.length - 1, csvPath };
}

export function compileAiPolicyPack(baseDir = ROOT_DIR) {
  const constitutionDir = path.join(baseDir, 'ALGERIA_EDITORIAL_LINE');
  const masterMd = fs.readFileSync(path.join(constitutionDir, '00_Governance_Master_Index.md'), 'utf8');
  const styleMd = fs.readFileSync(path.join(constitutionDir, '02_Editorial_Layer/2.3_Style_Guide.md'), 'utf8');
  const doctrineMd = fs.readFileSync(path.join(constitutionDir, '02_Editorial_Layer/2.19_Strategic_Doctrine_Playbook.md'), 'utf8');
  const complianceMd = fs.readFileSync(path.join(constitutionDir, '05_Legal_Regulatory_Layer/5.1_Publishing_Compliance_Policy.md'), 'utf8');
  const factCheckMd = fs.readFileSync(path.join(constitutionDir, '05_Legal_Regulatory_Layer/5.2_Source_FactChecking_Policy.md'), 'utf8');
  const qaMd = fs.readFileSync(path.join(constitutionDir, '02_Editorial_Layer/2.10_Article_QA_Scorecard.md'), 'utf8');
  const universalPath = path.join(constitutionDir, '02_Editorial_Layer/2.20_Universal_Topic_And_Register_Protocol.md');
  const universalMd = fs.existsSync(universalPath) ? fs.readFileSync(universalPath, 'utf8') : '';
  const legislativePath = path.join(constitutionDir, '05_Legal_Regulatory_Layer/5.6_Legislative_Reference_Matrix.md');
  const legislativeMd = fs.existsSync(legislativePath) ? fs.readFileSync(legislativePath, 'utf8') : '';

  const masterVersionMatch = masterMd.match(/\*\*الإصدار:\*\*\s*([0-9]+\.[0-9]+)/);
  const masterVersion = masterVersionMatch ? masterVersionMatch[1] : '2.6';

  // 1. Parse 2.3 §3 vocabulary & §6 diplomatic lexicon
  const vocabRows = parseMarkdownTableRows(extractSection(styleMd, '## 3. معجم المصطلحات المعتمدة')).slice(1);
  const vocabulary = vocabRows.map((cells) => ({
    preferred: cells[0] || '',
    avoid: cells[1] || '',
  })).filter((item) => item.preferred && item.avoid);

  const diplomaticRows = parseMarkdownTableRows(extractSection(styleMd, '## 6. المعجم الدبلوماسي والسيادي الموحد')).slice(1);
  const diplomatic = diplomaticRows.map((cells) => ({
    context: cells[0] || '',
    preferred: cells[1] || '',
    forbidden: cells[2] || '',
    ref: cells[3] || '2.3',
  })).filter((item) => item.context && item.preferred);

  // 2. Parse 5.2 §6 Sectoral Tier-A Index
  const tierARows = parseMarkdownTableRows(extractSection(factCheckMd, '## 6. فهرس المرجعيات الرقمية الوطنية القطاعية')).slice(1);
  const tierASectoralSources = tierARows.map((cells) => ({
    sector: cells[0] || '',
    authorities: cells[1] || '',
    indicators: cells[2] || '',
  })).filter((item) => item.sector && item.authorities);

  // 3. Parse 2.19 §2 & §3 Strategic Dossiers
  const dossierRows = parseMarkdownTableRows(extractSection(doctrineMd, '## 2. مصفوفة الملفات الاستراتيجية الخمسة')).slice(1);
  const dossierCodes = ['ALG-SAHEL', 'ALG-CORRIDOR', 'ALG-ECON', 'ALG-DIPLO', 'ALG-SHIELD'];
  const stanceSection = extractSection(doctrineMd, '## 3. بطاقات التموضع القياسية');
  const stanceBlocks = stanceSection.split(/\n###\s+/).slice(1);

  const strategicDossiers = dossierRows.map((cells, idx) => {
    const code = dossierCodes[idx] || `ALG-${idx + 1}`;
    const block = stanceBlocks[idx] || '';
    const qMatch = block.match(/\*\*السؤال المركزي:\*\*\s*(.+)/);
    const vMatch = block.match(/\*\*العنصر البصري الإلزامي:\*\*\s*(.+)/);
    const cMatch = block.match(/\*\*عقدة الاستنتاج:\*\*\s*(.+)/);
    return {
      code,
      name: cells[0] || '',
      invariant: cells[1] || '',
      tier_a_sources: cells[2] || '',
      preferred_angles: cells[3] || '',
      prohibited_traps: cells[4] || '',
      central_question: qMatch ? stripMdFormatting(qMatch[1]) : '',
      mandatory_visual: vMatch ? stripMdFormatting(vMatch[1]) : '',
      conclusion_anchor: cMatch ? stripMdFormatting(cMatch[1]) : '',
    };
  });

  // 4. Parse 5.1 Gate-0 red lines
  const gate0Section = extractSection(complianceMd, '## 2. معايير الإساءة');
  const gate0RedLines = [];
  for (const line of gate0Section.split(/\r?\n/)) {
    const m = line.match(/^\d+\.\s+\*\*(.+?):\*\*/);
    if (m) gate0RedLines.push(stripMdFormatting(m[1]));
  }

  // 5. Parse 2.10 QA weights
  const qaRows = parseMarkdownTableRows(extractSection(qaMd, '## 3. محاور الدرجة التحريرية')).slice(1);
  const qaWeights = qaRows
    .filter((cells) => /^QA-\d+$/i.test(cells[0] || ''))
    .map((cells) => ({
      id: cells[0],
      criterion: cells[1],
      weight: cells[2],
    }));

  // 5b. Parse 2.20 Universal Topic Protocol, Constructive Accountability & Tone Registers
  const metaFallbackRows = universalMd
    ? parseMarkdownTableRows(extractSection(universalMd, '## 1. بروتوكول الموضوع المجهول')).slice(1)
    : [];
  const metaFallbackProtocol = metaFallbackRows
    .map((cells) => ({
      axis: cells[0] || '',
      question: cells[1] || '',
      rule: cells[2] || '',
    }))
    .filter((item) => item.axis && item.rule);

  const accountabilityRows = universalMd
    ? parseMarkdownTableRows(extractSection(universalMd, '## 2. ميثاق النقد المهني البنّاء')).slice(1)
    : [];
  const constructiveAccountabilityRules = accountabilityRows
    .map((cells) => ({
      pillar: cells[0] || '',
      requirement: cells[1] || '',
      avoid: cells[2] || '',
      preferred: cells[3] || '',
    }))
    .filter((item) => item.pillar && item.requirement);

  const registerRows = universalMd
    ? parseMarkdownTableRows(extractSection(universalMd, '## 3. مصفوفة النبرة والحرارة اللغوية')).slice(1)
    : [];
  const toneRegisters = registerRows
    .map((cells) => ({
      register: cells[0] || '',
      domains: cells[1] || '',
      cadence: cells[2] || '',
      avoid: cells[3] || '',
    }))
    .filter((item) => item.register && item.domains);

  // 5c. Parse 5.6 Legislative Reference Matrix (populated in Injection 3)
  const legislativeRows = legislativeMd
    ? parseMarkdownTableRows(extractSection(legislativeMd, '## 1. مصفوفة المرجعيات التشريعية')).slice(1)
    : [];
  const legislativeAnchors = legislativeRows
    .map((cells) => ({
      topic: cells[0] || '',
      framework: cells[1] || '',
      editorial_rule: cells[2] || '',
      verification_status: cells[3] || '',
    }))
    .filter((item) => item.topic && item.editorial_rule);

  // 6. Compile modular lexicon shards (editorial-lexicon/) -> 2.3A_Sovereign_Lexicon_Guardrails.json, then load
  if (hasLexiconShards(baseDir)) {
    compileLexiconJson(baseDir);
  }
  const lexiconExtPath = path.join(
    constitutionDir,
    '02_Editorial_Layer/2.3A_Sovereign_Lexicon_Guardrails.json',
  );
  let domainGlossaries = [];
  let deterministicLexiconGuards = [];
  let advisoryChecksCount = 0;
  let extraDiplomaticRules = [];
  let fewShotContrastPairs = [];
  let trilingualMatrix = [];

  if (fs.existsSync(lexiconExtPath)) {
    const ext = JSON.parse(fs.readFileSync(lexiconExtPath, 'utf8'));
    if (Array.isArray(ext.domain_glossaries)) {
      domainGlossaries = ext.domain_glossaries;
    }
    if (Array.isArray(ext.deterministic_guards)) {
      deterministicLexiconGuards = ext.deterministic_guards;
    }
    if (Array.isArray(ext.advisory_checks)) {
      advisoryChecksCount = ext.advisory_checks.length;
    }
    if (Array.isArray(ext.extra_diplomatic_rules)) {
      extraDiplomaticRules = ext.extra_diplomatic_rules;
    }
    if (Array.isArray(ext.few_shot_contrast_pairs)) {
      fewShotContrastPairs = ext.few_shot_contrast_pairs;
    }
    if (Array.isArray(ext.trilingual_equivalence_matrix)) {
      trilingualMatrix = ext.trilingual_equivalence_matrix;
    }
  }

  const mergedDiplomatic = [...diplomatic, ...extraDiplomaticRules];

  // 6b. Load central Dynamic Facts Registry (00_Dynamic_Facts.json)
  const dynamicFactsPath = path.join(constitutionDir, '00_Dynamic_Facts.json');
  let dynamicFactsDigest = [];
  if (fs.existsSync(dynamicFactsPath)) {
    const rawFacts = JSON.parse(fs.readFileSync(dynamicFactsPath, 'utf8'));
    if (Array.isArray(rawFacts.facts)) {
      dynamicFactsDigest = rawFacts.facts
        .filter((f) => f && f.id && f.subject_ar && f.canonical_statement_ar)
        .map((f) => ({
          id: String(f.id),
          category: String(f.category || ''),
          subject_ar: String(f.subject_ar),
          canonical_statement_ar: String(f.canonical_statement_ar),
          forbidden_stale_patterns: Array.isArray(f.forbidden_stale_patterns)
            ? f.forbidden_stale_patterns.map(String)
            : [],
          status: String(f.status || 'active'),
          effective_date: String(f.effective_date || ''),
          expires_at: String(f.expires_at || ''),
          source_ref: String(f.source_ref || ''),
        }));
    }
  }

  const pack = {
    meta: {
      version: '1.0',
      last_reviewed: '2026-12-27',
      review_cycle: 'مع كل تحديث',
      schema: 'editorial-ai-policy-pack/v1',
      title: 'حزمة السياسات المهيكلة للذكاء الاصطناعي (Compiled AI Policy Pack)',
      compiled_from_master_version: masterVersion,
      single_source_note: 'Generated automatically from ALGERIA_EDITORIAL_LINE/*.md & editorial-lexicon/ shards via npm run compile:policy',
    },
    governance_priority: [
      '05_legal (Gate-0 Sovereign Compliance, 5.5 Defamation/IP/Source Shield, 5.6 Legislative Anchors & Tier-A)',
      '02_editorial (2.0 + 2.19 + 2.20 + 2.21 + 2.5 + 2.3 + 2.3A)',
      '03_operational (Workflow, RACI & Crisis)',
      '01_strategic (1.1 + 1.2 Dual Audience)',
      '07_brand & 04_visual',
      '06_analytical',
    ],
    gate0_red_lines: gate0RedLines,
    data_freshness_rule: {
      ref: '5.2 §6',
      mandatory: true,
      per_paragraph: true,
      rule: 'أرفق تاريخ وسنة وفصل النشرية الرسمية أو مرجعية Tier-A/B داخل كل فقرة تحتوي أرقاماً أو نسباً كمية، واحظر استخدام بيانات متجاوزة زمنياً.',
    },
    qa_gate: {
      ref: '2.10 + 2.12',
      pass_min_score: 85,
      review_min_score: 70,
      qa004_min_score_out_of_10: 7,
      hard_cap_block: 'يُعلّق النشر ولو تجاوزت الدرجة 85 إذا نزل QA-004 عن 7/10 أو سجل اختبار 2.12 صدعاً/انهياراً.',
      weights: qaWeights,
    },
    live_grounding_protocol: {
      ref: '2.6 + 2.14 + 5.2 + 5.5',
      research_first: true,
      rules: [
        'استخدم أداة البحث الحي في الويب وقراءة الروابط قبل الصياغة لاستخلاص وقائع وتواريخ وأرقام حقيقية ومؤرخة (آخر 7-30 يوماً عند تغطية حدث جارٍ).',
        'قدّم المصادر الرسمية الجزائرية [Tier-A] (APS، الوزارات، بنك الجزائر، ONS، سوناطراك) على المصادر الثانوية وخلفيات Wikipedia.',
        'ادمج الأسماء الرسمية والعقود والميزانيات والممرات الجغرافية في صلب التحليل بسلاسة صحفية خالية من وسوم السقالة المنهجية، والتزم بحق الرد ومنع التشهير التجاري (5.5).',
      ],
    },
    lexicon: {
      diplomatic: mergedDiplomatic,
      style_vocabulary: vocabulary,
      domain_glossaries: domainGlossaries,
      trilingual_matrix: trilingualMatrix,
      deterministic_guards: deterministicLexiconGuards,
      advisory_checks_count: advisoryChecksCount,
    },
    tier_a_sectoral_sources: tierASectoralSources,
    strategic_dossiers: strategicDossiers,
    meta_fallback_protocol: metaFallbackProtocol,
    constructive_accountability_rules: constructiveAccountabilityRules,
    tone_registers: toneRegisters,
    legislative_anchors: legislativeAnchors,
    dynamic_facts_digest: dynamicFactsDigest,
    few_shot_contrast_pairs: fewShotContrastPairs,
  };

  return pack;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const pack = compileAiPolicyPack(ROOT_DIR);
  const outPath = path.join(ROOT_DIR, 'ALGERIA_EDITORIAL_LINE/00_AI_Policy_Pack.json');
  fs.writeFileSync(outPath, `${JSON.stringify(pack, null, 2)}\n`, 'utf8');
  const csvResult = generateDesignTokensCsv(ROOT_DIR);
  console.log(
    `Compiled AI Policy Pack v${pack.meta.version} (${pack.strategic_dossiers.length} dossiers, ${pack.lexicon.domain_glossaries.length} domain glossaries, ${pack.lexicon.trilingual_matrix.length} trilingual terms, ${pack.lexicon.diplomatic.length} diplomatic rules, ${pack.lexicon.deterministic_guards.length} deterministic guards, ${pack.lexicon.advisory_checks_count} advisory checks, ${pack.few_shot_contrast_pairs.length} contrast pairs, ${pack.meta_fallback_protocol.length} fallback axes, ${pack.tone_registers.length} registers, ${pack.legislative_anchors.length} legal anchors, ${pack.dynamic_facts_digest.length} dynamic facts) + ${csvResult.count} design tokens CSV -> ${path.relative(ROOT_DIR, outPath)}`,
  );
}
