import React from 'react';
import {
  ChevronDown,
  Download,
  FileCode2,
  FlaskConical,
  GitCompareArrows,
  History,
  RotateCcw,
  Trash2,
} from 'lucide-react';
import type { EditorialRuleFile } from '../../types/editorial';
import type { RuleVersionEntry } from '../../utils/constitutionHealth';
import { evaluateRuleReviewStatus } from '../../utils/policyGuardrails';
import {
  runLiveConstitutionImpactTest,
  type LiveRuleImpactReport,
} from '../../utils/ruleImpactTester';
import { LexiconGuardrailsPreview } from './LexiconGuardrailsPreview';
import {
  RuleDiffAndHistoryPanel,
  type RulePanelMode,
} from './RuleDiffAndHistoryPanel';
import { RuleImpactReportBox } from './RuleImpactReportBox';

interface RuleItemCardProps {
  rule: EditorialRuleFile;
  originalContent?: string;
  versions: RuleVersionEntry[];
  allRules: EditorialRuleFile[];
  isExpanded: boolean;
  isEdited: boolean;
  impactReport?: LiveRuleImpactReport;
  itemRef: (el: HTMLLIElement | null) => void;
  onToggleRule: (id: string) => void;
  onToggleExpand: (id: string) => void;
  onEditRule: (id: string, content: string) => void;
  onResetRule: (id: string) => void;
  onSaveVersion: (id: string, note: string) => void;
  onRestoreVersion: (id: string, versionId: string) => void;
  onDeleteVersion: (id: string, versionId: string) => void;
  onDownloadRule: (rule: EditorialRuleFile) => void;
  onDeleteCustomRule: (id: string) => void;
  onSetImpactReport: (id: string, report: LiveRuleImpactReport | null) => void;
}

export function RuleItemCard({
  rule,
  originalContent,
  versions,
  allRules,
  isExpanded,
  isEdited,
  impactReport,
  itemRef,
  onToggleRule,
  onToggleExpand,
  onEditRule,
  onResetRule,
  onSaveVersion,
  onRestoreVersion,
  onDeleteVersion,
  onDownloadRule,
  onDeleteCustomRule,
  onSetImpactReport,
}: RuleItemCardProps) {
  const reviewStatus = evaluateRuleReviewStatus(rule);
  const [panelMode, setPanelMode] = React.useState<RulePanelMode>(null);

  return (
    <li ref={itemRef} className="bg-white dark:bg-[#202024] overflow-hidden">
      <div className="px-3 py-2 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div className="flex items-start sm:items-center gap-2.5 min-w-0">
          <input
            type="checkbox"
            checked={rule.enabled}
            onChange={() => onToggleRule(rule.id)}
            aria-label={`تفعيل وثيقة ${rule.relativePath}`}
            className="mt-0.5 sm:mt-0 w-3.5 h-3.5 accent-[#18181B] dark:accent-[#E4E4E7] shrink-0 cursor-pointer"
          />
          <div className="min-w-0 flex-1">
            <div className="text-[13px] font-bold text-[#18181B] dark:text-white leading-snug break-words">
              {rule.title}
            </div>
            <div className="mt-0.5 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[11px] text-[#52525B] dark:text-[#A1A1AA]">
              <span className="inline-flex items-center gap-1 min-w-0 max-w-full">
                <FileCode2 className="w-2.5 h-2.5 shrink-0" />
                <span dir="ltr" className="font-mono break-all">
                  {rule.relativePath}
                </span>
              </span>
              <span aria-hidden="true">·</span>
              <span>{rule.layerLabel}</span>
              <span aria-hidden="true">·</span>
              <span
                className={
                  rule.enabled
                    ? 'text-[#047857] dark:text-[#34D399] font-semibold'
                    : 'text-[#71717A] dark:text-[#A1A1AA] font-semibold'
                }
              >
                {rule.enabled ? 'مفعّلة' : 'معطّلة'}
              </span>
              {isEdited && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="text-[#B45309] dark:text-[#FBBF24] font-bold">معدّلة محلياً</span>
                </>
              )}
              {reviewStatus.status !== 'untracked' && (
                <>
                  <span aria-hidden="true">·</span>
                  <span
                    data-testid={`review-status-${reviewStatus.status}`}
                    className={
                      reviewStatus.status === 'overdue'
                        ? 'text-[#991B1B] dark:text-[#FCA5A5] font-bold'
                        : reviewStatus.status === 'due_soon'
                          ? 'text-[#B45309] dark:text-[#FBBF24] font-semibold'
                          : 'text-[#52525B] dark:text-[#A1A1AA]'
                    }
                  >
                    {reviewStatus.labelAr}
                  </span>
                </>
              )}
            </div>
          </div>
        </div>

        <div className="flex items-center justify-end gap-1 shrink-0">
          {isEdited && (
            <button
              type="button"
              onClick={() => onResetRule(rule.id)}
              title="استعادة النص الأصلي للوثيقة"
              aria-label={`استعادة النص الأصلي لوثيقة ${rule.relativePath}`}
              className="post-press inline-flex items-center justify-center w-7 h-7 text-[#991B1B] dark:text-[#FCA5A5] bg-[#FEF2F2] dark:bg-[#261618] border border-[#FECACA] dark:border-[#522328] hover:bg-[#991B1B] hover:text-white"
            >
              <RotateCcw className="w-3 h-3" />
            </button>
          )}

          <button
            type="button"
            data-testid="download-rule-btn"
            onClick={() => onDownloadRule(rule)}
            title={`تنزيل ${rule.filename}`}
            aria-label={`تنزيل وثيقة ${rule.relativePath}`}
            className="post-press border-0 inline-flex items-center justify-center w-7 h-7 text-[#18181B] dark:text-white bg-[#EBEBEA] dark:bg-[#313138] hover:bg-[#DCDCD9] dark:hover:bg-[#3D3D46]"
          >
            <Download className="w-3 h-3" />
          </button>

          <button
            type="button"
            onClick={() => onToggleExpand(rule.id)}
            aria-expanded={isExpanded}
            aria-label={`عرض وتحرير ${rule.relativePath}`}
            className={`post-press border-0 inline-flex items-center gap-1 h-7 px-2.5 text-[11px] font-semibold whitespace-nowrap ${
              isExpanded
                ? 'bg-[#18181B] text-white dark:bg-white dark:text-[#18181B]'
                : 'text-[#18181B] dark:text-white bg-[#EBEBEA] dark:bg-[#313138] hover:bg-[#DCDCD9] dark:hover:bg-[#3D3D46]'
            }`}
          >
            <span>{isExpanded ? 'إخفاء' : 'عرض / تحرير'}</span>
            <ChevronDown
              className={`post-chevron w-3 h-3 ${isExpanded ? 'rotate-180' : ''}`}
            />
          </button>

          {!rule.isDefault && (
            <button
              type="button"
              onClick={() => onDeleteCustomRule(rule.id)}
              aria-label={`حذف ملف ${rule.filename}`}
              className="post-press inline-flex items-center justify-center w-7 h-7 text-[#991B1B] dark:text-[#FCA5A5] bg-[#FEF2F2] dark:bg-[#261618] border border-[#FECACA] dark:border-[#522328] hover:bg-[#991B1B] hover:text-white"
            >
              <Trash2 className="w-3 h-3" />
            </button>
          )}
        </div>
      </div>

      <div className="post-accordion" data-open={isExpanded ? 'true' : 'false'}>
        <div className="post-accordion-inner">
          {isExpanded && (
            <div className="px-3 pb-3 pt-2.5 border-t border-[#E4E4E2] dark:border-[#2C2C33] space-y-2">
              {rule.filename === '2.3A_Sovereign_Lexicon_Guardrails.json' && (
                <LexiconGuardrailsPreview rule={rule} />
              )}

              <div>
                <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
                  <label
                    htmlFor={`edit-rule-${rule.id}`}
                    className="block text-[11px] font-semibold text-[#52525B] dark:text-[#A1A1AA]"
                  >
                    محتوى الوثيقة (يُحفظ التعديل محلياً ويُطبّق فوراً على المحرر الذكي)
                  </label>
                  <div className="flex flex-wrap items-center gap-1">
                    {isEdited && originalContent !== undefined && (
                      <button
                        type="button"
                        data-testid="toggle-rule-diff-btn"
                        onClick={() =>
                          setPanelMode((prev) => (prev === 'diff' ? null : 'diff'))
                        }
                        className={`post-press inline-flex items-center gap-1 h-6 px-2 text-[10.5px] font-bold rounded-none whitespace-nowrap ${
                          panelMode === 'diff'
                            ? 'bg-[#18181B] dark:bg-white text-white dark:text-[#18181B] border border-transparent'
                            : 'bg-[#FFFBEB] dark:bg-[#261F12] text-[#B45309] dark:text-[#FBBF24] border border-[#FDE68A] dark:border-[#4D3D1C] hover:bg-[#B45309] hover:text-white'
                        }`}
                      >
                        <GitCompareArrows className="w-2.5 h-2.5" aria-hidden="true" />
                        <span>مقارنة بالأصل</span>
                      </button>
                    )}

                    <button
                      type="button"
                      data-testid="toggle-rule-history-btn"
                      onClick={() =>
                        setPanelMode((prev) =>
                          prev === 'history' ? null : 'history',
                        )
                      }
                      className={`post-press border-0 inline-flex items-center gap-1 h-6 px-2 text-[10.5px] font-bold rounded-none whitespace-nowrap ${
                        panelMode === 'history'
                          ? 'bg-[#18181B] dark:bg-white text-white dark:text-[#18181B]'
                          : 'bg-[#EBEBEA] dark:bg-[#313138] text-[#18181B] dark:text-white hover:bg-[#DCDCD9] dark:hover:bg-[#3D3D46]'
                      }`}
                    >
                      <History className="w-2.5 h-2.5" aria-hidden="true" />
                      <span>
                        سجل النسخ{versions.length > 0 ? ` (${versions.length})` : ''}
                      </span>
                    </button>

                    <button
                      type="button"
                      data-testid="run-rule-impact-test-btn"
                      onClick={() =>
                        onSetImpactReport(
                          rule.id,
                          runLiveConstitutionImpactTest(rule, allRules),
                        )
                      }
                      className="post-press border-0 inline-flex items-center gap-1 h-6 px-2.5 text-[10.5px] font-bold bg-[#18181B] dark:bg-white text-white dark:text-[#18181B] hover:bg-[#313138] dark:hover:bg-[#E4E4E2] rounded-none whitespace-nowrap"
                    >
                      <FlaskConical className="w-2.5 h-2.5" aria-hidden="true" />
                      <span>اختبار الأثر الدستوري</span>
                    </button>
                  </div>
                </div>

                {panelMode && (
                  <div className="mb-2 post-bar-slide">
                    <RuleDiffAndHistoryPanel
                      mode={panelMode}
                      isJson={rule.filename.endsWith('.json')}
                      originalContent={originalContent}
                      currentContent={rule.content}
                      versions={versions}
                      onSaveVersion={(note) => onSaveVersion(rule.id, note)}
                      onRestoreVersion={(verId) => onRestoreVersion(rule.id, verId)}
                      onDeleteVersion={(verId) => onDeleteVersion(rule.id, verId)}
                      onClose={() => setPanelMode(null)}
                    />
                  </div>
                )}

                {impactReport && (
                  <RuleImpactReportBox
                    report={impactReport}
                    onClose={() => onSetImpactReport(rule.id, null)}
                  />
                )}

                <textarea
                  id={`edit-rule-${rule.id}`}
                  dir={rule.filename.endsWith('.json') ? 'ltr' : 'rtl'}
                  rows={10}
                  value={rule.content}
                  onChange={(e) => onEditRule(rule.id, e.target.value)}
                  className={`w-full p-2.5 text-xs leading-relaxed text-[#18181B] dark:text-white bg-[#F6F6F5] dark:bg-[#18181B] border border-[#E4E4E2] dark:border-[#3A3A44] focus:border-[#18181B] dark:focus:border-white focus:outline-none ${rule.filename.endsWith('.json') ? 'font-mono text-left' : ''}`}
                />
              </div>
            </div>
          )}
        </div>
      </div>
    </li>
  );
}
