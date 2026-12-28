import React from 'react';
import {
  GitCompareArrows,
  History,
  RotateCcw,
  Save,
  Trash2,
  X,
} from 'lucide-react';
import type { RuleVersionEntry } from '../../utils/constitutionHealth';
import { computeLineDiff } from '../../utils/textDiff';

export type RulePanelMode = 'diff' | 'history' | null;

interface RuleDiffAndHistoryPanelProps {
  mode: Exclude<RulePanelMode, null>;
  isJson: boolean;
  originalContent?: string;
  currentContent: string;
  versions: RuleVersionEntry[];
  onSaveVersion: (note: string) => void;
  onRestoreVersion: (versionId: string) => void;
  onDeleteVersion: (versionId: string) => void;
  onClose: () => void;
}

function formatVersionTime(ts: number): string {
  try {
    return new Intl.DateTimeFormat('ar', {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    }).format(new Date(ts));
  } catch {
    return '';
  }
}

export function RuleDiffAndHistoryPanel({
  mode,
  isJson,
  originalContent,
  currentContent,
  versions,
  onSaveVersion,
  onRestoreVersion,
  onDeleteVersion,
  onClose,
}: RuleDiffAndHistoryPanelProps) {
  const [noteDraft, setNoteDraft] = React.useState('');
  const [selectedVersionId, setSelectedVersionId] = React.useState<string | null>(
    null,
  );

  const selectedVersion = versions.find((v) => v.id === selectedVersionId) ?? null;

  const baseForDiff =
    mode === 'history' && selectedVersion
      ? selectedVersion.content
      : originalContent;

  const diff = React.useMemo(() => {
    if (baseForDiff === undefined) return null;
    return computeLineDiff(baseForDiff, currentContent);
  }, [baseForDiff, currentContent]);

  const changedLines = React.useMemo(() => {
    if (!diff) return [];
    const relevant = diff.lines.filter((line) => line.type !== 'unchanged');
    return relevant.length > 0 ? relevant : diff.lines.slice(0, 20);
  }, [diff]);

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    onSaveVersion(noteDraft);
    setNoteDraft('');
  };

  return (
    <div
      data-testid={`rule-panel-${mode}`}
      className="post-bar-slide p-2.5 bg-[#F6F6F5] dark:bg-[#18181B] space-y-2 rounded-none"
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 text-[11px] font-bold text-[#18181B] dark:text-white">
          {mode === 'diff' ? (
            <>
              <GitCompareArrows
                className="w-3.5 h-3.5 text-[#52525B] dark:text-[#A1A1AA]"
                aria-hidden="true"
              />
              <span>مقارنة التعديل الحالي بالأصل</span>
              {diff && diff.hasChanges && (
                <span
                  dir="ltr"
                  className="font-mono text-[10px] font-bold px-1.5 py-0.5 bg-[#EBEBEA] dark:bg-[#27272C] text-[#18181B] dark:text-white"
                >
                  +{diff.addedLines} / -{diff.removedLines}
                </span>
              )}
            </>
          ) : (
            <>
              <History
                className="w-3.5 h-3.5 text-[#52525B] dark:text-[#A1A1AA]"
                aria-hidden="true"
              />
              <span>سجل نسخ الوثيقة ({versions.length})</span>
            </>
          )}
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="إغلاق اللوحة"
          className="post-press border-0 inline-flex items-center justify-center w-5 h-5 bg-[#EBEBEA] dark:bg-[#313138] hover:bg-[#18181B] dark:hover:bg-white text-[#18181B] dark:text-white hover:text-white dark:hover:text-[#18181B] rounded-none transition-colors"
        >
          <X className="w-2.5 h-2.5" aria-hidden="true" />
        </button>
      </div>

      {mode === 'history' && (
        <form onSubmit={handleSave} className="flex flex-col sm:flex-row gap-1.5">
          <input
            type="text"
            value={noteDraft}
            onChange={(e) => setNoteDraft(e.target.value)}
            data-testid="rule-version-note-input"
            placeholder="سبب التعديل أو وصف مختصر للنسخة (اختياري)…"
            className="flex-1 h-7 px-2 text-[11px] bg-white dark:bg-[#202024] border border-[#E4E4E2] dark:border-[#3A3A44] focus:border-[#18181B] dark:focus:border-white focus:outline-none text-[#18181B] dark:text-white"
          />
          <button
            type="submit"
            data-testid="save-rule-version-btn"
            className="post-press inline-flex items-center justify-center gap-1 h-7 px-3 text-[11px] font-bold bg-[#F40009] hover:bg-[#D60008] text-white border-0 rounded-none whitespace-nowrap shrink-0"
          >
            <Save className="w-3 h-3" aria-hidden="true" />
            <span>حفظ نسخة</span>
          </button>
        </form>
      )}

      {mode === 'history' &&
        (versions.length === 0 ? (
          <p className="text-[11px] text-[#52525B] dark:text-[#A1A1AA] py-1">
            لا توجد نسخ محفوظة بعد لهذه الوثيقة. احفظ نسخة قبل إجراء تعديلات كبيرة لتتمكن من المقارنة والاسترجاع لاحقاً.
          </p>
        ) : (
          <ul
            data-testid="rule-version-list"
            className="space-y-1 max-h-40 overflow-y-auto"
          >
            {versions.map((ver) => {
              const isSelected = selectedVersionId === ver.id;
              return (
                <li
                  key={ver.id}
                  className={`p-2 flex flex-wrap items-center justify-between gap-2 text-[11px] ${
                    isSelected
                      ? 'bg-[#FFFFFF] dark:bg-[#27272C] ring-1 ring-[#18181B] dark:ring-white'
                      : 'bg-[#FFFFFF] dark:bg-[#202024]'
                  }`}
                >
                  <div className="min-w-0 flex-1">
                    <div className="font-bold text-[#18181B] dark:text-white truncate">
                      {ver.note}
                    </div>
                    <div className="text-[10px] text-[#52525B] dark:text-[#A1A1AA] tabular-nums">
                      {formatVersionTime(ver.createdAt)} · {ver.content.length}{' '}
                      حرف
                    </div>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() =>
                        setSelectedVersionId((prev) =>
                          prev === ver.id ? null : ver.id,
                        )
                      }
                      className="post-press h-6 px-2 text-[10px] font-bold bg-[#EBEBEA] dark:bg-[#313138] hover:bg-[#DCDCD9] dark:hover:bg-[#3D3D46] text-[#18181B] dark:text-white border-0 rounded-none"
                    >
                      {isSelected ? 'إخفاء الفرق' : 'مقارنة'}
                    </button>
                    <button
                      type="button"
                      onClick={() => onRestoreVersion(ver.id)}
                      title="استعادة هذه النسخة"
                      className="post-press inline-flex items-center gap-1 h-6 px-2 text-[10px] font-bold bg-[#18181B] dark:bg-white text-white dark:text-[#18181B] hover:bg-[#3F3F46] dark:hover:bg-[#E4E4E7] border-0 rounded-none transition-colors"
                    >
                      <RotateCcw className="w-2.5 h-2.5" aria-hidden="true" />
                      <span>استعادة</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        if (selectedVersionId === ver.id) {
                          setSelectedVersionId(null);
                        }
                        onDeleteVersion(ver.id);
                      }}
                      aria-label="حذف النسخة"
                      className="post-press inline-flex items-center justify-center w-6 h-6 bg-transparent text-[#71717A] hover:bg-[#991B1B] hover:text-white border-0 rounded-none transition-colors"
                    >
                      <Trash2 className="w-3 h-3" aria-hidden="true" />
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        ))}

      {(mode === 'diff' || (mode === 'history' && selectedVersion)) &&
        diff && (
          <div className="space-y-1">
            {!diff.hasChanges ? (
              <p className="text-[11px] text-[#52525B] dark:text-[#A1A1AA] py-1">
                لا توجد فروقات؛ النص الحالي مطابق تماماً للنسخة المقارنة.
              </p>
            ) : (
              <div
                dir={isJson ? 'ltr' : 'rtl'}
                data-testid="rule-diff-lines"
                className={`max-h-56 overflow-y-auto bg-white dark:bg-[#202024] border border-[#E4E4E2] dark:border-[#2E2E36] text-[11px] leading-relaxed ${
                  isJson ? 'font-mono text-left' : ''
                }`}
              >
                {changedLines.map((line, idx) => (
                  <div
                    key={idx}
                    className={`px-2.5 py-1 flex items-start gap-2 border-b border-black/5 dark:border-white/5 last:border-b-0 ${
                      line.type === 'added'
                        ? 'bg-[#ECFDF5] dark:bg-[#12261F] text-[#065F46] dark:text-[#A7F3D0]'
                        : line.type === 'removed'
                          ? 'bg-[#FEF2F2] dark:bg-[#261618] text-[#991B1B] dark:text-[#FCA5A5]'
                          : 'text-[#52525B] dark:text-[#A1A1AA]'
                    }`}
                  >
                    <span
                      dir="ltr"
                      className={`font-mono font-bold text-[10px] shrink-0 select-none ${
                        line.type === 'added'
                          ? 'text-[#047857] dark:text-[#34D399]'
                          : line.type === 'removed'
                            ? 'text-[#DC2626] dark:text-[#F87171]'
                            : ''
                      }`}
                    >
                      {line.type === 'added'
                        ? '+'
                        : line.type === 'removed'
                          ? '-'
                          : '·'}
                    </span>
                    <span className="break-words whitespace-pre-wrap min-w-0 flex-1">
                      {line.text || ' '}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
    </div>
  );
}
