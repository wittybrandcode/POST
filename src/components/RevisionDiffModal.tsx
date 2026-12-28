import React from 'react';
import {
  Check,
  GitCompare,
  History,
  RotateCcw,
  X,
} from 'lucide-react';
import type { MessageRevision } from '../types/editorial';
import {
  computeLineDiff,
  type DiffLineEntry,
} from '../utils/textDiff';
import { splitArticleAndPublishPackage } from '../utils/publishToolkit';
import { stripAuditScaffoldingToCleanArticle } from '../utils/editorialRules';

interface RevisionDiffModalProps {
  open: boolean;
  messageId: string | null;
  currentText: string;
  revisions: MessageRevision[];
  canRestore: boolean;
  onRestoreRevision: (messageId: string, revision: MessageRevision) => void;
  onClose: () => void;
}

function formatRevisionTimeAr(ts: number): string {
  try {
    return new Date(ts).toLocaleTimeString('ar-DZ', {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
  } catch {
    return '';
  }
}

function toReadableArticleText(raw: string): string {
  const withoutAudit = stripAuditScaffoldingToCleanArticle(raw);
  const { articleMarkdown } = splitArticleAndPublishPackage(withoutAudit);
  return (articleMarkdown || withoutAudit || raw).trim();
}

export function RevisionDiffModal({
  open,
  messageId,
  currentText,
  revisions,
  canRestore,
  onRestoreRevision,
  onClose,
}: RevisionDiffModalProps) {
  const effectiveRevisions = React.useMemo<MessageRevision[]>(() => {
    if (revisions.length > 0) {
      const last = revisions[revisions.length - 1];
      if (last.text === currentText) return revisions;
      return [
        ...revisions,
        {
          id: 'rev-live-current',
          labelAr: 'النسخة الحالية',
          text: currentText,
          createdAt: Date.now(),
          action: 'manual_edit',
        },
      ];
    }
    return currentText
      ? [
          {
            id: 'rev-live-only',
            labelAr: 'المسودة الحالية',
            text: currentText,
            createdAt: Date.now(),
            action: 'initial',
          },
        ]
      : [];
  }, [currentText, revisions]);

  const [baseId, setBaseId] = React.useState<string>('');
  const [targetId, setTargetId] = React.useState<string>('');
  const [changesOnly, setChangesOnly] = React.useState(false);
  const [compareBodyOnly, setCompareBodyOnly] = React.useState(true);

  React.useEffect(() => {
    if (!open || effectiveRevisions.length === 0) return;
    const latest = effectiveRevisions[effectiveRevisions.length - 1];
    const prev =
      effectiveRevisions.length >= 2
        ? effectiveRevisions[effectiveRevisions.length - 2]
        : latest;
    setBaseId(prev.id);
    setTargetId(latest.id);
  }, [effectiveRevisions, messageId, open]);

  React.useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose, open]);

  if (!open || !messageId) return null;

  const baseRev =
    effectiveRevisions.find((r) => r.id === baseId) ??
    effectiveRevisions[0] ??
    null;
  const targetRev =
    effectiveRevisions.find((r) => r.id === targetId) ??
    effectiveRevisions[effectiveRevisions.length - 1] ??
    null;

  const oldCompared = baseRev
    ? compareBodyOnly
      ? toReadableArticleText(baseRev.text)
      : baseRev.text
    : '';
  const newCompared = targetRev
    ? compareBodyOnly
      ? toReadableArticleText(targetRev.text)
      : targetRev.text
    : '';

  const diff = computeLineDiff(oldCompared, newCompared);
  const visibleLines: DiffLineEntry[] = changesOnly
    ? diff.lines.filter((l) => l.type !== 'unchanged')
    : diff.lines;

  const isTargetDifferentFromLive = Boolean(baseRev && baseRev.text !== currentText);

  return (
    <div
      className="post-backdrop-in fixed inset-0 z-50 flex items-center justify-center p-2.5 sm:p-4 bg-[#18181B]/70 dark:bg-black/80"
      role="dialog"
      aria-modal="true"
      aria-labelledby="revision-diff-modal-title"
      data-testid="revision-diff-modal"
      onClick={onClose}
    >
      <div
        className="post-modal-in w-full max-w-4xl max-h-[90vh] bg-[#F6F6F5] dark:bg-[#18181B] shadow-2xl flex flex-col overflow-hidden rounded-none"
        onClick={(e) => e.stopPropagation()}
      >
        <header className="px-4 py-2.5 bg-[#FFFFFF] dark:bg-[#202024] border-b border-[#E4E4E2] dark:border-[#2C2C33] flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <GitCompare className="w-4 h-4 text-[#52525B] dark:text-[#A1A1AA] shrink-0" />
            <div className="min-w-0">
              <h2
                id="revision-diff-modal-title"
                className="text-sm font-extrabold text-[#18181B] dark:text-white truncate"
              >
                سجل النسخ والمقارنة البصرية (4.2)
              </h2>
              <p className="text-[10.5px] text-[#52525B] dark:text-[#A1A1AA]">
                قارن التعديلات بين مراحل الصياغة واستعد أي نسخة بنقرة واحدة
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق سجل النسخ"
            data-testid="close-revision-diff-btn"
            className="post-press w-7 h-7 inline-flex items-center justify-center bg-[#EBEBEA] dark:bg-[#313138] hover:bg-[#18181B] dark:hover:bg-white text-[#18181B] dark:text-white hover:text-white dark:hover:text-[#18181B] border-0 rounded-none shrink-0"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </header>

        <div className="px-4 py-2.5 bg-[#EBEBEA] dark:bg-[#242429] flex flex-wrap items-center justify-between gap-2 text-[11px] shrink-0">
          <div className="flex flex-wrap items-center gap-2">
            <label className="flex items-center gap-1.5 font-bold text-[#18181B] dark:text-white">
              <span>الأساس (من):</span>
              <select
                data-testid="revision-base-select"
                value={baseRev?.id ?? ''}
                onChange={(e) => setBaseId(e.target.value)}
                className="h-6 px-2 text-[11px] font-semibold bg-[#FFFFFF] dark:bg-[#18181B] text-[#18181B] dark:text-white border-0 rounded-none focus:outline-none"
              >
                {effectiveRevisions.map((rev, idx) => (
                  <option key={rev.id} value={rev.id}>
                    #{idx + 1} · {rev.labelAr} ({formatRevisionTimeAr(rev.createdAt)})
                  </option>
                ))}
              </select>
            </label>

            <label className="flex items-center gap-1.5 font-bold text-[#18181B] dark:text-white">
              <span>المقارنة (إلى):</span>
              <select
                data-testid="revision-target-select"
                value={targetRev?.id ?? ''}
                onChange={(e) => setTargetId(e.target.value)}
                className="h-6 px-2 text-[11px] font-semibold bg-[#FFFFFF] dark:bg-[#18181B] text-[#18181B] dark:text-white border-0 rounded-none focus:outline-none"
              >
                {effectiveRevisions.map((rev, idx) => (
                  <option key={rev.id} value={rev.id}>
                    #{idx + 1} · {rev.labelAr} ({formatRevisionTimeAr(rev.createdAt)})
                  </option>
                ))}
              </select>
            </label>
          </div>

          <div className="flex flex-wrap items-center gap-1">
            <button
              type="button"
              onClick={() => setCompareBodyOnly((prev) => !prev)}
              className={`h-6 px-2 text-[10px] font-bold border-0 rounded-none transition-colors ${
                compareBodyOnly
                  ? 'bg-[#18181B] dark:bg-white text-white dark:text-[#18181B]'
                  : 'bg-[#FFFFFF] dark:bg-[#313138] text-[#18181B] dark:text-white'
              }`}
            >
              {compareBodyOnly ? 'المتن الصحفي فقط' : 'النص الخام الكامل'}
            </button>
            <button
              type="button"
              onClick={() => setChangesOnly((prev) => !prev)}
              className={`post-press h-6 px-2 text-[10px] font-bold border-0 rounded-none ${
                changesOnly
                  ? 'bg-[#18181B] dark:bg-white text-white dark:text-[#18181B]'
                  : 'bg-[#FFFFFF] dark:bg-[#313138] text-[#18181B] dark:text-white'
              }`}
            >
              {changesOnly ? 'التغييرات فقط' : 'كل الأسطر'}
            </button>
          </div>
        </div>

        <div className="px-4 py-1.5 bg-[#FFFFFF] dark:bg-[#202024] border-b border-[#E4E4E2] dark:border-[#2C2C33] flex flex-wrap items-center justify-between gap-2 text-[10.5px] shrink-0">
          <div className="flex items-center gap-2 font-bold">
            <History className="w-3.5 h-3.5 text-[#52525B] dark:text-[#A1A1AA]" />
            <span>إجمالي النسخ المحفوظة:</span>
            <span dir="ltr" className="font-mono tabular-nums">
              {effectiveRevisions.length}
            </span>
            <span aria-hidden="true" className="text-[#71717A]">
              ·
            </span>
            <span dir="ltr" className="font-mono text-[#047857] dark:text-[#34D399]">
              +{diff.addedLines}
            </span>
            <span dir="ltr" className="font-mono text-[#991B1B] dark:text-[#FCA5A5]">
              -{diff.removedLines}
            </span>
          </div>

          {baseRev && (
            <button
              type="button"
              data-testid="restore-revision-btn"
              disabled={!canRestore || !isTargetDifferentFromLive}
              onClick={() => {
                onRestoreRevision(messageId, baseRev);
                onClose();
              }}
              className="inline-flex items-center gap-1 h-6 px-2.5 text-[10.5px] font-bold bg-[#F40009] hover:bg-[#D60008] disabled:opacity-45 disabled:cursor-not-allowed text-white border-0 rounded-none transition-colors"
            >
              <RotateCcw className="w-3 h-3" />
              <span>استعادة نسخة الأساس ({baseRev.labelAr})</span>
            </button>
          )}
        </div>

        <div
          data-testid="revision-diff-body"
          className="flex-1 overflow-y-auto p-3 sm:p-4 space-y-1 text-[12px] leading-relaxed font-sans"
        >
          {!diff.hasChanges ? (
            <div className="p-4 bg-[#FFFFFF] dark:bg-[#202024] text-center text-xs text-[#52525B] dark:text-[#A1A1AA] space-y-1">
              <div className="inline-flex items-center gap-1.5 font-bold text-[#18181B] dark:text-white">
                <Check className="w-3.5 h-3.5 text-[#047857] dark:text-[#34D399]" />
                <span>النسختان متطابقتان في النطاق المختار</span>
              </div>
              <p>
                اختر نسخة أقدم من قائمة «الأساس (من)» لمعاينة الفروقات النصية.
              </p>
            </div>
          ) : (
            visibleLines.map((line, index) => {
              const rowClass =
                line.type === 'added'
                  ? 'bg-[#ECFDF5] dark:bg-[#12261F] text-[#065F46] dark:text-[#A7F3D0] border-r-2 border-[#047857] dark:border-[#34D399]'
                  : line.type === 'removed'
                    ? 'bg-[#FEF2F2] dark:bg-[#261618] text-[#991B1B] dark:text-[#FCA5A5] border-r-2 border-[#B91C1C] dark:border-[#F87171]'
                    : 'bg-[#FFFFFF] dark:bg-[#202024] text-[#52525B] dark:text-[#D4D4D8]';

              const marker =
                line.type === 'added' ? '+' : line.type === 'removed' ? '-' : ' ';

              return (
                <div
                  key={`diff-line-${index}`}
                  data-diff-type={line.type}
                  className={`flex items-start gap-2 px-2.5 py-1 rounded-none ${rowClass}`}
                >
                  <span
                    dir="ltr"
                    className="w-8 shrink-0 font-mono text-[10px] opacity-70 tabular-nums select-none text-left"
                  >
                    {marker}
                    {line.newLineNo ?? line.oldLineNo ?? ''}
                  </span>
                  <div className="flex-1 min-w-0 whitespace-pre-wrap break-words">
                    {line.wordSpans ? (
                      line.wordSpans.map((span, sIdx) => (
                        <span
                          key={`span-${sIdx}`}
                          className={
                            span.type === 'added'
                              ? 'bg-[#047857] dark:bg-[#059669] text-white font-bold px-0.5'
                              : span.type === 'removed'
                                ? 'bg-[#991B1B] text-white line-through px-0.5'
                                : ''
                          }
                        >
                          {span.text}
                        </span>
                      ))
                    ) : (
                      line.text || '\u00A0'
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
