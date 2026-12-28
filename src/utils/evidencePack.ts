import type {
  EditorialAngle,
  EditorialMode,
  Gate0OverrideRecord,
  WebGroundingSource,
} from '../types/editorial';
import {
  analyzeBlockQuantitativeAttribution,
  extractQuantitativeMatches,
  type ArticleQaScorecard,
} from './policyGuardrails';
import { splitArticleAndPublishPackage } from './publishToolkit';

export interface ExtractedQuantitativeClaim {
  claimId: string;
  paragraphIndex: number;
  excerpt: string;
  numbers: string[];
  anchored: boolean;
}

export interface EditorialEvidencePack {
  schema: 'editorial-evidence-pack/2.9';
  generatedAt: string;
  sessionId?: string;
  messageId?: string;
  mode: EditorialMode;
  angle: EditorialAngle;
  headline: string;
  wordCount: number;
  verdict: ArticleQaScorecard['verdict'];
  verdictLabelAr: string;
  totalScore: number;
  gate0Passed: boolean;
  qa004Capped: boolean;
  gate0Override: Gate0OverrideRecord | null;
  criteria: ArticleQaScorecard['criteria'];
  claims: ExtractedQuantitativeClaim[];
  sources: WebGroundingSource[];
  guardrailFindings: ArticleQaScorecard['guardrailAudit']['findings'];
  advisoryFindings: NonNullable<
    ArticleQaScorecard['guardrailAudit']['advisoryFindings']
  >;
}

export function extractQuantitativeClaimsForPack(
  markdown: string,
): ExtractedQuantitativeClaim[] {
  const { articleMarkdown } = splitArticleAndPublishPackage(markdown);
  if (!articleMarkdown) return [];

  const blocks = articleMarkdown
    .replace(/\r\n/g, '\n')
    .split(/\n{2,}/)
    .map((b) => b.trim())
    .filter(Boolean);

  const claims: ExtractedQuantitativeClaim[] = [];
  let claimSeq = 1;

  blocks.forEach((block, idx) => {
    if (
      /^#{1,6}\s+/.test(block) ||
      /^(?:-{3,}|\*{3,}|_{3,})$/.test(block) ||
      /^!\[/.test(block)
    ) {
      return;
    }

    const matches = extractQuantitativeMatches(block);
    if (matches.length === 0) return;

    const quantAnalysis = analyzeBlockQuantitativeAttribution(block);
    const cleanExcerpt = block.replace(/\s+/g, ' ').slice(0, 160);
    claims.push({
      claimId: `CLM-${String(claimSeq).padStart(2, '0')}`,
      paragraphIndex: idx + 1,
      excerpt: `${cleanExcerpt}${block.length > 160 ? '…' : ''}`,
      numbers: Array.from(new Set(matches)).slice(0, 8),
      anchored: quantAnalysis.anchored,
    });
    claimSeq += 1;
  });

  return claims;
}

export function buildEditorialEvidencePack(params: {
  sessionId?: string;
  messageId?: string;
  articleMarkdown: string;
  mode: EditorialMode;
  angle?: EditorialAngle;
  sources?: WebGroundingSource[];
  qaScorecard: ArticleQaScorecard;
  gate0Override?: Gate0OverrideRecord | null;
  nowIso?: string;
}): EditorialEvidencePack {
  const { publishPackage } = splitArticleAndPublishPackage(
    params.articleMarkdown,
  );
  const claims = extractQuantitativeClaimsForPack(params.articleMarkdown);

  return {
    schema: 'editorial-evidence-pack/2.9',
    generatedAt: params.nowIso ?? new Date().toISOString(),
    sessionId: params.sessionId,
    messageId: params.messageId,
    mode: params.mode,
    angle: params.angle ?? 'auto',
    headline: publishPackage.headline || 'مادة تحريرية بدون عنوان رئيسي',
    wordCount: publishPackage.wordCount,
    verdict: params.qaScorecard.verdict,
    verdictLabelAr: params.qaScorecard.verdictLabelAr,
    totalScore: params.qaScorecard.totalScore,
    gate0Passed: params.qaScorecard.gate0Passed,
    qa004Capped: params.qaScorecard.qa004Capped,
    gate0Override: params.gate0Override ?? null,
    criteria: params.qaScorecard.criteria,
    claims,
    sources: params.sources ?? [],
    guardrailFindings: params.qaScorecard.guardrailAudit.findings,
    advisoryFindings: params.qaScorecard.guardrailAudit.advisoryFindings ?? [],
  };
}

export function formatEvidencePackMarkdown(pack: EditorialEvidencePack): string {
  const lines: string[] = [
    `# حزمة الأدلة والإسناد التحريري (2.9 Evidence Pack)`,
    '',
    `- **العنوان:** ${pack.headline}`,
    `- **تاريخ التوليد:** ${pack.generatedAt}`,
    `- **المسار والزاوية:** ${pack.mode} / ${pack.angle}`,
    `- **درجة الجودة (2.10):** ${pack.totalScore}/100 — ${pack.verdictLabelAr}`,
    `- **حالة بوابة Gate-0 (5.1):** ${
      pack.gate0Override
        ? `متجاوزة بتوقيع رئيس التحرير (${pack.gate0Override.approvedBy}): ${pack.gate0Override.reason}`
        : pack.gate0Passed && !pack.qa004Capped
          ? 'مجتازة'
          : 'معلّقة — تتطلب معالجة'
    }`,
    '',
    '## 1. جدول الادعاءات الكمية والأرقام داخل المتن (5.2 §6)',
  ];

  if (pack.claims.length === 0) {
    lines.push('- لا توجد مؤشرات كمية رقمية مرصودة في المتن.');
  } else {
    lines.push('| المعرف | الفقرة | الأرقام المرصودة | الإسناد الزمني/المؤسسي | المقتطف |');
    lines.push('| :--- | :--- | :--- | :--- | :--- |');
    for (const c of pack.claims) {
      lines.push(
        `| ${c.claimId} | #${c.paragraphIndex} | ${c.numbers.join(' · ')} | ${c.anchored ? 'مسند' : 'يحتاج إسناداً'} | ${c.excerpt.replace(/\|/g, ' ')} |`,
      );
    }
  }

  lines.push('', '## 2. المصادر الحية الموثقة (Tier Classification)');
  if (pack.sources.length === 0) {
    lines.push('- لم تُرفق روابط ويب حية مع هذه الجلسة.');
  } else {
    pack.sources.forEach((src, i) => {
      lines.push(
        `${i + 1}. [${src.tier ?? 'BG'}] ${src.title} — ${src.url}`,
      );
    });
  }

  lines.push('', '## 3. مخرجات الحارس الحتمي والملاحظات الاستئناسية (2.3A / 5.5)');
  if (pack.guardrailFindings.length === 0) {
    lines.push('- لا توجد مخالفات حتمية أو تحذيرات بنية.');
  } else {
    for (const f of pack.guardrailFindings) {
      lines.push(`- [${f.severity.toUpperCase()} · ${f.ref}] ${f.message}`);
    }
  }

  if (pack.advisoryFindings.length > 0) {
    lines.push('', '### إرشادات السياق للمراجعة البشرية:');
    for (const adv of pack.advisoryFindings) {
      lines.push(
        `- [${adv.ref} · ${adv.domain}] «${adv.matchedText}»: ${adv.guidance}`,
      );
    }
  }

  return lines.join('\n');
}
