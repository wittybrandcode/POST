import React from 'react';
import {
  CheckCircle2,
  ChevronDown,
  Download,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import type { WebGroundingSource } from '../../types/editorial';
import {
  ROLE_LABELS_AR,
  STAGE_LABELS_AR,
  getAllowedNextStages,
  recordWorkflowTransition,
  verifyAuditTrailIntegrity,
  type AuditTrailEntry,
  type EditorialRole,
  type WorkflowStage,
} from '../../utils/editorialWorkflow';
import {
  buildGhostPayload,
  buildNewsMlG2Xml,
  buildWebhookPayload,
  buildWordPressPayload,
  isSafeCmsEndpointUrl,
} from '../../utils/cmsConnectors';
import { computeSha256Hex } from '../../utils/evidenceHash';
import { downloadTextBlob } from './clipboard';

interface WorkflowCmsPanelProps {
  articleId: string;
  headline: string;
  summary: string;
  articleMarkdown: string;
  tags?: string[];
  sources?: WebGroundingSource[];
}

const ROLES: EditorialRole[] = [
  'editor',
  'fact_checker',
  'chief_editor',
  'publisher',
];

function escapeHtmlBasic(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function simpleMarkdownToHtml(markdown: string): string {
  return markdown
    .split(/\n{2,}/)
    .map((block) => block.trim())
    .filter(Boolean)
    .map((block) => {
      if (block.startsWith('# ')) return `<h1>${escapeHtmlBasic(block.slice(2))}</h1>`;
      if (block.startsWith('## ')) return `<h2>${escapeHtmlBasic(block.slice(3))}</h2>`;
      return `<p>${escapeHtmlBasic(block).replace(/\n/g, '<br/>')}</p>`;
    })
    .join('\n');
}

export function WorkflowCmsPanel({
  articleId,
  headline,
  summary,
  articleMarkdown,
  tags = [],
  sources = [],
}: WorkflowCmsPanelProps) {
  const storageKey = `post_workflow_${articleId}`;
  const [open, setOpen] = React.useState(false);
  const [role, setRole] = React.useState<EditorialRole>('editor');
  const [actorName, setActorName] = React.useState('');
  const [note, setNote] = React.useState('');
  const [stage, setStage] = React.useState<WorkflowStage>('draft');
  const [chain, setChain] = React.useState<AuditTrailEntry[]>([]);
  const [chainValid, setChainValid] = React.useState<boolean | null>(null);
  const [cmsUrl, setCmsUrl] = React.useState('');
  const [status, setStatus] = React.useState<{ ok: boolean; text: string } | null>(
    null,
  );

  React.useEffect(() => {
    try {
      const raw = window.localStorage.getItem(storageKey);
      if (!raw) return;
      const parsed = JSON.parse(raw) as {
        stage?: WorkflowStage;
        chain?: AuditTrailEntry[];
      };
      if (parsed.stage) setStage(parsed.stage);
      if (Array.isArray(parsed.chain)) setChain(parsed.chain);
    } catch {
      // Ignore storage errors
    }
  }, [storageKey]);

  const allowedNext = React.useMemo(
    () => getAllowedNextStages(stage, role),
    [stage, role],
  );

  const handleTransition = async (toStage: WorkflowStage) => {
    setStatus(null);
    try {
      const nextChain = await recordWorkflowTransition({
        chain,
        actorId: role,
        actorName: actorName.trim() || ROLE_LABELS_AR[role],
        actorRole: role,
        fromStage: stage,
        toStage,
        articleText: articleMarkdown,
        note,
      });
      setChain(nextChain);
      setStage(toStage);
      setNote('');
      const verified = await verifyAuditTrailIntegrity(nextChain);
      setChainValid(verified.valid);
      try {
        window.localStorage.setItem(
          storageKey,
          JSON.stringify({ stage: toStage, chain: nextChain }),
        );
      } catch {
        // Ignore quota errors
      }
      setStatus({
        ok: true,
        text: `تم نقل المادة إلى «${STAGE_LABELS_AR[toStage]}» وتوثيق السجل ببصمة SHA-256.`,
      });
    } catch (err) {
      setStatus({
        ok: false,
        text: err instanceof Error ? err.message : 'تعذر تحديث المرحلة.',
      });
    }
  };

  const handleExportCms = async (
    target: 'wordpress' | 'ghost' | 'webhook' | 'newsml',
  ) => {
    if (cmsUrl.trim() && !isSafeCmsEndpointUrl(cmsUrl)) {
      setStatus({
        ok: false,
        text: 'رابط الوجهة يجب أن يكون HTTPS عاماً وآمناً (يُمنع localhost أو الشبكات الخاصة).',
      });
      return;
    }
    const contentHash = await computeSha256Hex(articleMarkdown.trim());
    const input = {
      id: articleId,
      headline: headline || 'مقال تحريري',
      summary: summary || articleMarkdown.slice(0, 160),
      htmlBody: simpleMarkdownToHtml(articleMarkdown),
      tags,
      authorName: actorName.trim() || 'Editorial Desk',
      contentHash,
      sources: sources.map((s, idx) => ({
        id: `S${idx + 1}`,
        title: s.title,
        url: s.url,
      })),
    };

    if (target === 'wordpress') {
      downloadTextBlob(
        `post-wordpress-${articleId}.json`,
        JSON.stringify(buildWordPressPayload(input, 'draft'), null, 2),
        'application/json;charset=utf-8',
      );
    } else if (target === 'ghost') {
      downloadTextBlob(
        `post-ghost-${articleId}.json`,
        JSON.stringify(buildGhostPayload(input, 'draft'), null, 2),
        'application/json;charset=utf-8',
      );
    } else if (target === 'webhook') {
      downloadTextBlob(
        `post-webhook-${articleId}.json`,
        JSON.stringify(
          buildWebhookPayload(
            input,
            stage === 'published' ? 'article.published' : 'article.approved',
          ),
          null,
          2,
        ),
        'application/json;charset=utf-8',
      );
    } else {
      downloadTextBlob(
        `post-newsml-g2-${articleId}.xml`,
        buildNewsMlG2Xml(input),
        'application/xml;charset=utf-8',
      );
    }
    setStatus({ ok: true, text: `تم تنزيل حزمة ${target.toUpperCase()} القياسية.` });
  };

  return (
    <div
      data-testid="workflow-cms-panel"
      className="border-t border-[#E4E4E2] dark:border-[#2C2C33]"
    >
      <button
        type="button"
        data-testid="toggle-workflow-cms-btn"
        aria-expanded={open}
        onClick={() => setOpen((prev) => !prev)}
        className="w-full px-3 py-1.5 flex items-center justify-between text-[10.5px] font-bold text-[#18181B] dark:text-white bg-[#F6F6F5] dark:bg-[#18181B] hover:bg-[#EBEBEA] dark:hover:bg-[#27272C] border-0 transition-colors"
      >
        <span className="inline-flex items-center gap-1.5">
          <ShieldCheck className="w-3.5 h-3.5 text-[#52525B] dark:text-[#A1A1AA]" />
          <span>
            مسار الاعتماد الرباعي وتصدير CMS · الحالة: {STAGE_LABELS_AR[stage]}
          </span>
        </span>
        <ChevronDown
          data-open={open}
          className="post-chevron w-3.5 h-3.5 text-[#52525B] dark:text-[#A1A1AA]"
        />
      </button>

      <div data-open={open} className="post-accordion">
        <div className="post-accordion-inner">
          <div className="p-3 space-y-3 bg-white dark:bg-[#202024] text-[10.5px]">
            {/* 4-role workflow controls */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-1.5">
              <select
                value={role}
                onChange={(e) => setRole(e.target.value as EditorialRole)}
                aria-label="الدور التحريري"
                className="h-7 px-2 bg-[#F6F6F5] dark:bg-[#18181B] border border-[#D4D4D2] dark:border-[#3F3F46] text-[#18181B] dark:text-white font-bold"
              >
                {ROLES.map((r) => (
                  <option key={r} value={r}>
                    الدور: {ROLE_LABELS_AR[r]}
                  </option>
                ))}
              </select>
              <input
                type="text"
                value={actorName}
                onChange={(e) => setActorName(e.target.value)}
                placeholder="اسم المعتمد (اختياري)"
                className="h-7 px-2 bg-[#F6F6F5] dark:bg-[#18181B] border border-[#D4D4D2] dark:border-[#3F3F46] text-[#18181B] dark:text-white"
              />
              <input
                type="text"
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="ملاحظة التدقيق (اختياري)"
                className="h-7 px-2 bg-[#F6F6F5] dark:bg-[#18181B] border border-[#D4D4D2] dark:border-[#3F3F46] text-[#18181B] dark:text-white"
              />
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              {allowedNext.length > 0 ? (
                allowedNext.map((target) => (
                  <button
                    key={target}
                    type="button"
                    data-testid={`workflow-transition-${target}`}
                    onClick={() => void handleTransition(target)}
                    className="post-press h-7 px-2.5 bg-[#18181B] dark:bg-white text-white dark:text-[#18181B] font-bold border-0"
                  >
                    نقل إلى: {STAGE_LABELS_AR[target]}
                  </button>
                ))
              ) : (
                <span className="text-[#52525B] dark:text-[#A1A1AA]">
                  لا توجد انتقالات متاحة لهذا الدور في المرحلة الحالية.
                </span>
              )}

              {chain.length > 0 && (
                <button
                  type="button"
                  onClick={() =>
                    downloadTextBlob(
                      `post-audit-chain-${articleId}.json`,
                      JSON.stringify(chain, null, 2),
                      'application/json;charset=utf-8',
                    )
                  }
                  className="post-press h-7 px-2.5 inline-flex items-center gap-1 bg-[#EBEBEA] dark:bg-[#313138] text-[#18181B] dark:text-white font-bold border-0"
                >
                  <Download className="w-3 h-3" />
                  <span>
                    سجل التدقيق ({chain.length})
                    {chainValid === true ? ' ✓' : ''}
                  </span>
                </button>
              )}
            </div>

            {/* Standard CMS exports */}
            <div className="pt-2 border-t border-[#E4E4E2] dark:border-[#2C2C33] space-y-2">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="font-bold text-[#18181B] dark:text-white">
                  تصدير قياسي للأنظمة (CMS):
                </span>
                <input
                  type="url"
                  dir="ltr"
                  value={cmsUrl}
                  onChange={(e) => setCmsUrl(e.target.value)}
                  placeholder="https://cms.example.org/webhook (اختياري للتحقق)"
                  className="flex-1 min-w-[200px] h-7 px-2 font-mono text-[10px] bg-[#F6F6F5] dark:bg-[#18181B] border border-[#D4D4D2] dark:border-[#3F3F46] text-[#18181B] dark:text-white"
                />
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => void handleExportCms('wordpress')}
                  className="post-press h-6 px-2.5 bg-[#EBEBEA] dark:bg-[#313138] text-[#18181B] dark:text-white font-bold border-0"
                >
                  WordPress JSON
                </button>
                <button
                  type="button"
                  onClick={() => void handleExportCms('ghost')}
                  className="post-press h-6 px-2.5 bg-[#EBEBEA] dark:bg-[#313138] text-[#18181B] dark:text-white font-bold border-0"
                >
                  Ghost JSON
                </button>
                <button
                  type="button"
                  onClick={() => void handleExportCms('webhook')}
                  className="post-press h-6 px-2.5 bg-[#EBEBEA] dark:bg-[#313138] text-[#18181B] dark:text-white font-bold border-0"
                >
                  Webhook JSON
                </button>
                <button
                  type="button"
                  onClick={() => void handleExportCms('newsml')}
                  className="post-press h-6 px-2.5 bg-[#EBEBEA] dark:bg-[#313138] text-[#18181B] dark:text-white font-bold border-0"
                >
                  NewsML-G2 XML
                </button>
              </div>
            </div>

            {status && (
              <div
                className={`px-2 py-1.5 flex items-center gap-1.5 border ${
                  status.ok
                    ? 'bg-[#ECFDF5] dark:bg-[#12261F] text-[#047857] dark:text-[#34D399] border-[#A7F3D0] dark:border-[#1E4738]'
                    : 'bg-[#FEF2F2] dark:bg-[#261618] text-[#991B1B] dark:text-[#FCA5A5] border-[#FECACA] dark:border-[#522328]'
                }`}
              >
                {status.ok ? (
                  <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                ) : (
                  <XCircle className="w-3.5 h-3.5 shrink-0" />
                )}
                <span>{status.text}</span>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
