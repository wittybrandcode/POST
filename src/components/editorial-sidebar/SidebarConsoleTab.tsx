import React from 'react';
import {
  Activity,
  ChevronDown,
  Cpu,
  Database,
  Download,
  Sparkles,
  Trash2,
  Upload,
} from 'lucide-react';
import type {
  CalibrationEvent,
  ChatSession,
  EditorialRuleFile,
} from '../../types/editorial';
import {
  buildCalibrationReport62,
  suggestRulesFromCalibrationLog,
  type CalibrationRuleSuggestion,
} from '../../utils/calibrationLog';
import { computeNewsroomKpis } from '../../utils/newsroomKpis';
import { SidebarFactLedgerCard } from './SidebarFactLedgerCard';

export interface SidebarQaSnapshot {
  totalScore: number;
  verdictLabelAr: string;
  wordCount: number;
  findingsCount: number;
  advisoryCount: number;
}

interface SidebarConsoleTabProps {
  qaSnapshot?: SidebarQaSnapshot | null;
  calibrationEvents: CalibrationEvent[];
  sessions: ChatSession[];
  rules: EditorialRuleFile[];
  storageEngineLabel: string;
  onExportCalibrationReport?: (format: 'json' | 'md') => void;
  onClearCalibrationLog?: () => void;
  onApproveCalibrationSuggestion?: (
    suggestion: CalibrationRuleSuggestion,
  ) => void;
  onExportWorkspaceBackup?: () => void;
  onImportWorkspaceBackup?: (rawJson: string) => {
    ok: boolean;
    messageAr: string;
  };
}

export function SidebarConsoleTab({
  qaSnapshot,
  calibrationEvents,
  sessions,
  rules,
  storageEngineLabel,
  onExportCalibrationReport,
  onClearCalibrationLog,
  onApproveCalibrationSuggestion,
  onExportWorkspaceBackup,
  onImportWorkspaceBackup,
}: SidebarConsoleTabProps) {
  const [shortcutsExpanded, setShortcutsExpanded] = React.useState(true);
  const backupFileInputRef = React.useRef<HTMLInputElement | null>(null);
  const [backupStatus, setBackupStatus] = React.useState<{
    ok: boolean;
    messageAr: string;
  } | null>(null);

  const newsroomKpis = React.useMemo(
    () => computeNewsroomKpis(sessions),
    [sessions],
  );

  const calibrationReport = React.useMemo(
    () =>
      buildCalibrationReport62({
        events: calibrationEvents,
        sessions,
        rules,
      }),
    [calibrationEvents, rules, sessions],
  );

  const calibrationSuggestions = React.useMemo(
    () =>
      suggestRulesFromCalibrationLog({
        events: calibrationEvents,
        existingRules: rules,
      }),
    [calibrationEvents, rules],
  );

  return (
    <div className="space-y-2.5">
      <section className="rounded-none bg-[#FFFFFF] dark:bg-[#27272C]">
        <header className="px-2.5 py-1.5 bg-[#E4E4E2] dark:bg-[#2E2E35] flex items-center gap-1.5 text-[11px] font-bold">
          <Activity className="w-3 h-3 text-[#52525B] dark:text-[#A1A1AA]" />
          <span>قراءة الجودة الحالية (2.10)</span>
        </header>
        <div className="p-2 space-y-1.5 text-[11px]">
          {qaSnapshot ? (
            <>
              <div className="grid grid-cols-2 gap-1.5">
                <div className="p-2 bg-[#F6F6F5] dark:bg-[#18181B]">
                  <div className="text-[9.5px] text-[#52525B] dark:text-[#A1A1AA]">
                    درجة الامتثال
                  </div>
                  <div
                    dir="ltr"
                    className={`text-sm font-mono font-bold tabular-nums text-right ${
                      qaSnapshot.totalScore >= 85
                        ? 'text-[#047857] dark:text-[#34D399]'
                        : qaSnapshot.totalScore >= 65
                          ? 'text-[#B45309] dark:text-[#FBBF24]'
                          : 'text-[#B91C1C] dark:text-[#FCA5A5]'
                    }`}
                  >
                    {qaSnapshot.totalScore}/100
                  </div>
                </div>
                <div className="p-2 bg-[#F6F6F5] dark:bg-[#18181B]">
                  <div className="text-[9.5px] text-[#52525B] dark:text-[#A1A1AA]">
                    عدد الكلمات
                  </div>
                  <div
                    dir="ltr"
                    className="text-sm font-mono font-bold tabular-nums text-[#18181B] dark:text-white text-right"
                  >
                    {qaSnapshot.wordCount}
                  </div>
                </div>
              </div>
              <div className="p-2 bg-[#F6F6F5] dark:bg-[#202024] text-[10.5px]">
                <div className="font-bold">{qaSnapshot.verdictLabelAr}</div>
                <div className="mt-0.5 text-[#52525B] dark:text-[#A1A1AA] tabular-nums">
                  مخالفات: {qaSnapshot.findingsCount} · إرشادات سياق:{' '}
                  {qaSnapshot.advisoryCount}
                </div>
              </div>
            </>
          ) : (
            <p className="text-[10.5px] text-[#52525B] dark:text-[#A1A1AA]">
              ستظهر مؤشرات الجودة هنا تلقائياً عند وجود مقال مكتمل في الجلسة.
            </p>
          )}
        </div>
      </section>

      <section
        data-testid="sidebar-newsroom-kpis"
        className="rounded-none bg-[#FFFFFF] dark:bg-[#27272C]"
      >
        <header className="px-2.5 py-1.5 bg-[#E4E4E2] dark:bg-[#2E2E35] flex items-center justify-between text-[11px] font-bold">
          <span>مؤشرات غرفة التحرير (محلي)</span>
          <span className="font-mono text-[9.5px] text-[#52525B] dark:text-[#A1A1AA] tabular-nums">
            {newsroomKpis.completedArticles} مقال
          </span>
        </header>
        <div className="p-2 grid grid-cols-2 gap-1.5 text-[10.5px]">
          <div className="p-1.5 bg-[#F6F6F5] dark:bg-[#18181B]">
            <div className="text-[9.5px] text-[#52525B] dark:text-[#A1A1AA]">
              نسبة الإسناد بمصادر
            </div>
            <div
              dir="ltr"
              className="font-mono font-bold tabular-nums text-right text-[#18181B] dark:text-white"
            >
              {newsroomKpis.sourcedRatePercent}%
            </div>
          </div>
          <div className="p-1.5 bg-[#F6F6F5] dark:bg-[#18181B]">
            <div className="text-[9.5px] text-[#52525B] dark:text-[#A1A1AA]">
              متوسط طول المقال
            </div>
            <div
              dir="ltr"
              className="font-mono font-bold tabular-nums text-right text-[#18181B] dark:text-white"
            >
              {newsroomKpis.averageWordsPerArticle} w
            </div>
          </div>
        </div>
      </section>

      <SidebarFactLedgerCard />

      <section className="rounded-none bg-[#FFFFFF] dark:bg-[#27272C]">
        <button
          type="button"
          onClick={() => setShortcutsExpanded((prev) => !prev)}
          aria-expanded={shortcutsExpanded}
          className="post-press w-full flex items-center justify-between px-2.5 py-1.5 bg-[#E4E4E2] dark:bg-[#2E2E35] text-[11px] font-bold border-0 rounded-none"
        >
          <span className="flex items-center gap-1.5">
            <Cpu className="w-3 h-3 text-[#52525B] dark:text-[#A1A1AA]" />
            <span>اختصارات غرفة التحرير</span>
          </span>
          <ChevronDown
            className={`post-chevron w-3 h-3 text-[#52525B] dark:text-[#A1A1AA] ${shortcutsExpanded ? 'rotate-180' : ''}`}
          />
        </button>
        <div className="post-accordion" data-open={shortcutsExpanded ? 'true' : 'false'}>
          <div className="post-accordion-inner">
            <div className="p-2 space-y-1 text-[10.5px]">
              <div className="flex items-center justify-between px-2 py-1 bg-[#F6F6F5] dark:bg-[#202024]">
                <span>بحث داخل المقال</span>
                <kbd
                  dir="ltr"
                  className="font-mono text-[9.5px] px-1 py-0.5 bg-[#FFFFFF] dark:bg-[#18181B]"
                >
                  Ctrl+F
                </kbd>
              </div>
              <div className="flex items-center justify-between px-2 py-1 bg-[#F6F6F5] dark:bg-[#202024]">
                <span>إرسال الطلب</span>
                <kbd
                  dir="ltr"
                  className="font-mono text-[9.5px] px-1 py-0.5 bg-[#FFFFFF] dark:bg-[#18181B]"
                >
                  Enter
                </kbd>
              </div>
              <div className="flex items-center justify-between px-2 py-1 bg-[#F6F6F5] dark:bg-[#202024]">
                <span>سطر جديد</span>
                <kbd
                  dir="ltr"
                  className="font-mono text-[9.5px] px-1 py-0.5 bg-[#FFFFFF] dark:bg-[#18181B]"
                >
                  Shift+Enter
                </kbd>
              </div>
            </div>
          </div>
        </div>
      </section>

      <section
        data-testid="sidebar-calibration-section"
        className="rounded-none bg-[#FFFFFF] dark:bg-[#27272C]"
      >
        <header className="px-2.5 py-1.5 bg-[#E4E4E2] dark:bg-[#2E2E35] flex items-center justify-between text-[11px] font-bold">
          <span>سجل المعايرة الدورية (6.2 / 6.3)</span>
          <span dir="ltr" className="font-mono text-[9.5px] text-[#52525B] dark:text-[#A1A1AA] tabular-nums">
            {calibrationReport.totalCalibrationEvents} حدث
          </span>
        </header>
        <div className="p-2 space-y-2 text-[10.5px]">
          <div className="grid grid-cols-2 gap-1.5">
            <div className="p-1.5 bg-[#F6F6F5] dark:bg-[#18181B]">
              <div className="text-[9.5px] text-[#52525B] dark:text-[#A1A1AA]">
                متوسط QA / Gate-0
              </div>
              <div
                dir="ltr"
                className="font-mono font-bold tabular-nums text-[#18181B] dark:text-white text-right"
              >
                {calibrationReport.averageQaScore} ·{' '}
                {calibrationReport.gate0PassRatePercent}%
              </div>
            </div>
            <div className="p-1.5 bg-[#F6F6F5] dark:bg-[#18181B]">
              <div className="text-[9.5px] text-[#52525B] dark:text-[#A1A1AA]">
                الإصلاح / التجاوز
              </div>
              <div
                dir="ltr"
                className="font-mono font-bold tabular-nums text-[#18181B] dark:text-white text-right"
              >
                {calibrationReport.eventCounts.guardrail_autofix +
                  calibrationReport.eventCounts.inline_lint_fix +
                  calibrationReport.eventCounts.partial_rewrite}{' '}
                / {calibrationReport.eventCounts.gate0_override}
              </div>
            </div>
          </div>

          {calibrationReport.topRecurringRules.length > 0 && (
            <div className="p-1.5 bg-[#F6F6F5] dark:bg-[#202024] space-y-1">
              <div className="font-bold text-[#52525B] dark:text-[#A1A1AA]">
                الأكثر تكراراً في الجلسات:
              </div>
              <div className="flex flex-wrap gap-1">
                {calibrationReport.topRecurringRules.slice(0, 4).map((r) => (
                  <span
                    key={r.ruleRef}
                    dir="ltr"
                    className="px-1 py-0.5 bg-[#FFFFFF] dark:bg-[#18181B] font-mono text-[9.5px] font-bold"
                  >
                    {r.ruleRef}: {r.count}
                  </span>
                ))}
              </div>
            </div>
          )}

          {calibrationSuggestions.length > 0 && (
            <div
              data-testid="calibration-rule-suggestions"
              className="p-1.5 bg-[#FFFBEB] dark:bg-[#261F12] border border-[#FDE68A] dark:border-[#4D3D1C] space-y-1.5"
            >
              <div className="flex items-center gap-1 font-bold text-[#B45309] dark:text-[#FBBF24]">
                <Sparkles className="w-3 h-3 shrink-0" />
                <span>اقتراحات قواعد 2.3A التلقائية (4.3)</span>
              </div>
              <div className="space-y-1.5">
                {calibrationSuggestions.map((sugg) => (
                  <div
                    key={sugg.id}
                    className="p-1.5 bg-[#FFFFFF] dark:bg-[#18181B] space-y-1"
                  >
                    <div className="flex items-center justify-between gap-1 font-bold text-[10px]">
                      <span className="truncate">{sugg.title}</span>
                      <span
                        dir="ltr"
                        className="font-mono text-[#B45309] dark:text-[#FBBF24] shrink-0"
                      >
                        {sugg.count}x
                      </span>
                    </div>
                    <p className="text-[9.5px] text-[#52525B] dark:text-[#A1A1AA] leading-snug">
                      {sugg.rationaleAr}
                    </p>
                    {onApproveCalibrationSuggestion && (
                      <button
                        type="button"
                        data-testid="approve-calibration-rule-btn"
                        onClick={() => onApproveCalibrationSuggestion(sugg)}
                        className="post-press w-full h-5 px-2 text-[9.5px] font-bold bg-[#18181B] dark:bg-white hover:bg-[#313138] dark:hover:bg-[#E4E4E2] text-white dark:text-[#18181B] border-0 rounded-none"
                      >
                        اعتماد كقاعدة مخصصة
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}

          {onExportCalibrationReport && (
            <div className="flex flex-wrap items-center gap-1 pt-0.5">
              <button
                type="button"
                data-testid="export-calibration-md-btn"
                onClick={() => onExportCalibrationReport('md')}
                className="post-press flex-1 inline-flex items-center justify-center gap-1 h-6 px-2 text-[10px] font-bold bg-[#18181B] dark:bg-white text-white dark:text-[#18181B] hover:bg-[#313138] dark:hover:bg-[#E4E4E2] border-0 rounded-none whitespace-nowrap"
              >
                <Download className="w-2.5 h-2.5" />
                <span>تقرير 6.2 (MD)</span>
              </button>
              <button
                type="button"
                data-testid="export-calibration-json-btn"
                onClick={() => onExportCalibrationReport('json')}
                className="post-press inline-flex items-center justify-center gap-1 h-6 px-2 text-[10px] font-bold bg-[#EBEBEA] dark:bg-[#313138] hover:bg-[#18181B] dark:hover:bg-white text-[#18181B] dark:text-white hover:text-white dark:hover:text-[#18181B] border-0 rounded-none whitespace-nowrap"
              >
                <span>JSON</span>
              </button>
              {onClearCalibrationLog && calibrationEvents.length > 0 && (
                <button
                  type="button"
                  onClick={onClearCalibrationLog}
                  aria-label="مسح سجل المعايرة"
                  title="مسح سجل المعايرة"
                  className="post-press inline-flex items-center justify-center w-6 h-6 bg-[#EBEBEA] dark:bg-[#313138] hover:bg-[#991B1B] text-[#52525B] dark:text-[#A1A1AA] hover:text-white border-0 rounded-none"
                >
                  <Trash2 className="w-2.5 h-2.5" />
                </button>
              )}
            </div>
          )}
        </div>
      </section>

      {(onExportWorkspaceBackup || onImportWorkspaceBackup) && (
        <section
          data-testid="workspace-backup-section"
          className="rounded-none bg-[#FFFFFF] dark:bg-[#27272C]"
        >
          <header className="px-2.5 py-1.5 bg-[#E4E4E2] dark:bg-[#2E2E35] flex items-center justify-between text-[11px] font-bold">
            <span className="flex items-center gap-1.5">
              <Database className="w-3 h-3 text-[#52525B] dark:text-[#A1A1AA]" />
              <span>تخزين ونسخ مساحة العمل (4.4)</span>
            </span>
            <span
              dir="ltr"
              data-testid="storage-engine-badge"
              className="font-mono text-[9.5px] text-[#52525B] dark:text-[#A1A1AA]"
            >
              {storageEngineLabel}
            </span>
          </header>
          <div className="p-2 space-y-1.5 text-[10.5px]">
            <div className="flex flex-wrap items-center gap-1">
              {onExportWorkspaceBackup && (
                <button
                  type="button"
                  data-testid="export-workspace-backup-btn"
                  onClick={onExportWorkspaceBackup}
                  className="post-press flex-1 inline-flex items-center justify-center gap-1 h-6 px-2 text-[10px] font-bold bg-[#18181B] dark:bg-white text-white dark:text-[#18181B] hover:bg-[#313138] dark:hover:bg-[#E4E4E2] border-0 rounded-none whitespace-nowrap"
                >
                  <Download className="w-2.5 h-2.5" />
                  <span>تصدير النسخة (.json)</span>
                </button>
              )}
              {onImportWorkspaceBackup && (
                <>
                  <input
                    ref={backupFileInputRef}
                    type="file"
                    accept=".json,application/json"
                    data-testid="import-workspace-backup-input"
                    className="hidden"
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (!file) return;
                      const reader = new FileReader();
                      reader.onload = () => {
                        const raw =
                          typeof reader.result === 'string' ? reader.result : '';
                        const res = onImportWorkspaceBackup(raw);
                        setBackupStatus(res);
                      };
                      reader.readAsText(file);
                      e.target.value = '';
                    }}
                  />
                  <button
                    type="button"
                    data-testid="import-workspace-backup-btn"
                    onClick={() => backupFileInputRef.current?.click()}
                    className="post-press inline-flex items-center justify-center gap-1 h-6 px-2 text-[10px] font-bold bg-[#EBEBEA] dark:bg-[#313138] hover:bg-[#18181B] dark:hover:bg-white text-[#18181B] dark:text-white hover:text-white dark:hover:text-[#18181B] border-0 rounded-none whitespace-nowrap"
                  >
                    <Upload className="w-2.5 h-2.5" />
                    <span>استيراد</span>
                  </button>
                </>
              )}
            </div>
            {backupStatus && (
              <div
                data-testid="workspace-backup-status"
                className={`px-2 py-1 text-[10px] font-semibold border ${
                  backupStatus.ok
                    ? 'bg-[#ECFDF5] dark:bg-[#12261F] border-[#A7F3D0] dark:border-[#1F4D3C] text-[#047857] dark:text-[#34D399]'
                    : 'bg-[#FEF2F2] dark:bg-[#261618] border-[#FECACA] dark:border-[#522328] text-[#991B1B] dark:text-[#FCA5A5]'
                }`}
              >
                {backupStatus.messageAr}
              </div>
            )}
          </div>
        </section>
      )}
    </div>
  );
}
