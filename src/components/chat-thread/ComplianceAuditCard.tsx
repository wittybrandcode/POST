import React from 'react';
import {
  AlertTriangle,
  BookOpen,
  Check,
  CheckCircle2,
  Columns2,
  Copy,
  Info,
  MessageSquarePlus,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Wand2,
  X,
} from 'lucide-react';
import {
  COMPLIANCE_PROFILES,
  DEFAULT_COMPLIANCE_PROFILE_ID,
  applyComplianceFixes,
  formatComplianceReportMarkdown,
  runExternalComplianceAudit,
  type ComplianceAuditReport,
  type ComplianceAutoFixResult,
  type ComplianceProfileDefinition,
  type ComplianceProfileId,
  type ComplianceSeverity,
} from '../../utils/complianceAuditor';
import {
  getAllComplianceProfiles,
  resolveComplianceProfileById,
} from '../../utils/complianceProfilesStorage';
import {
  getCommentsForMessage,
  loadReviewComments,
} from '../../utils/reviewComments';
import type { EditorialRuleFile } from '../../types/editorial';
import { ComplianceProfilePicker } from '../chat-composer/ComplianceProfilePicker';
import { EditorialReviewPanel } from './EditorialReviewPanel';

const QUICK_PRIMARY_PROFILE_IDS: readonly string[] = [
  'broadcast_intl',
  'official_agency',
  'economic_brief',
  'digital_social',
];

interface ComplianceAuditCardProps {
  messageId?: string;
  report: ComplianceAuditReport;
  sourceText?: string;
  rules?: EditorialRuleFile[];
  complianceProfiles?: readonly ComplianceProfileDefinition[];
  customComplianceProfiles?: readonly ComplianceProfileDefinition[];
  onSaveCustomComplianceProfile?: (profile: ComplianceProfileDefinition) => void;
  onDeleteCustomComplianceProfile?: (id: string) => void;
  onOpenDocLink: (docRef: string) => void;
  onDeepAuditWithAi?: (sourceText: string) => void;
  disableAiAction?: boolean;
}

const SEVERITY_LABEL: Record<ComplianceSeverity, string> = {
  error: 'تجاوز إلزامي',
  warn: 'تنبيه تحريري',
  info: 'ملاحظة أسلوبية',
};

const SEVERITY_COLOR: Record<ComplianceSeverity, string> = {
  error: 'text-[#B91C1C] dark:text-[#FCA5A5]',
  warn: 'text-[#B45309] dark:text-[#FCD34D]',
  info: 'text-[#52525B] dark:text-[#A1A1AA]',
};

const VERDICT_STYLES: Record<
  ComplianceAuditReport['verdict'],
  { accent: string; bar: string; Icon: React.FC<{ className?: string }> }
> = {
  aligned: {
    accent: 'text-[#047857] dark:text-[#34D399]',
    bar: 'bg-[#047857] dark:bg-[#34D399]',
    Icon: ShieldCheck,
  },
  review: {
    accent: 'text-[#B45309] dark:text-[#FCD34D]',
    bar: 'bg-[#D97706] dark:bg-[#FBBF24]',
    Icon: AlertTriangle,
  },
  non_compliant: {
    accent: 'text-[#B91C1C] dark:text-[#F87171]',
    bar: 'bg-[#F40009]',
    Icon: ShieldAlert,
  },
};

export function ComplianceAuditCard({
  messageId,
  report,
  sourceText,
  rules,
  complianceProfiles,
  customComplianceProfiles = [],
  onSaveCustomComplianceProfile,
  onDeleteCustomComplianceProfile,
  onOpenDocLink,
  onDeepAuditWithAi,
  disableAiAction = false,
}: ComplianceAuditCardProps) {
  const effectiveMessageId = messageId ?? `audit_${report.auditedAt}`;
  const [copied, setCopied] = React.useState(false);
  const [copiedFixed, setCopiedFixed] = React.useState(false);
  const [activeProfileId, setActiveProfileId] = React.useState<ComplianceProfileId>(
    report.profileId ?? DEFAULT_COMPLIANCE_PROFILE_ID,
  );
  const [workingText, setWorkingText] = React.useState<string>(sourceText ?? '');
  const [pendingFix, setPendingFix] = React.useState<{
    result: ComplianceAutoFixResult;
    labelAr: string;
  } | null>(null);
  const [compareOpen, setCompareOpen] = React.useState(false);
  const [compareProfileId, setCompareProfileId] = React.useState<ComplianceProfileId>(() => {
    const base = report.profileId ?? DEFAULT_COMPLIANCE_PROFILE_ID;
    return base === 'official_agency' ? 'digital_social' : 'official_agency';
  });
  const [reviewOpen, setReviewOpen] = React.useState(false);
  const [openCommentsCount, setOpenCommentsCount] = React.useState<number>(() =>
    getCommentsForMessage(loadReviewComments(), effectiveMessageId).filter(
      (c) => c.status === 'open',
    ).length,
  );
  const cardRef = React.useRef<HTMLElement | null>(null);

  const allProfiles = React.useMemo<readonly ComplianceProfileDefinition[]>(
    () =>
      complianceProfiles && complianceProfiles.length > 0
        ? complianceProfiles
        : getAllComplianceProfiles(customComplianceProfiles),
    [complianceProfiles, customComplianceProfiles],
  );

  const activeProfile = React.useMemo(
    () =>
      allProfiles.find((p) => p.id === activeProfileId) ??
      resolveComplianceProfileById(activeProfileId, customComplianceProfiles),
    [activeProfileId, allProfiles, customComplianceProfiles],
  );

  const compareProfile = React.useMemo(
    () =>
      allProfiles.find((p) => p.id === compareProfileId) ??
      resolveComplianceProfileById(compareProfileId, customComplianceProfiles),
    [compareProfileId, allProfiles, customComplianceProfiles],
  );

  const quickProfiles = React.useMemo(() => {
    const primaries = QUICK_PRIMARY_PROFILE_IDS.map((id) =>
      COMPLIANCE_PROFILES.find((p) => p.id === id),
    ).filter((p): p is ComplianceProfileDefinition => Boolean(p));
    if (
      activeProfile &&
      !primaries.some((p) => p.id === activeProfile.id)
    ) {
      return [activeProfile, ...primaries.slice(0, 3)];
    }
    return primaries;
  }, [activeProfile]);

  React.useEffect(() => {
    setActiveProfileId(report.profileId ?? DEFAULT_COMPLIANCE_PROFILE_ID);
    setWorkingText(sourceText ?? '');
    setPendingFix(null);
  }, [report.profileId, report.auditedAt, sourceText]);

  React.useEffect(() => {
    setOpenCommentsCount(
      getCommentsForMessage(loadReviewComments(), effectiveMessageId).filter(
        (c) => c.status === 'open',
      ).length,
    );
  }, [effectiveMessageId]);

  const hasTextModifications = Boolean(sourceText && workingText !== sourceText);

  const activeReport = React.useMemo(() => {
    const baseProfile = report.profileId ?? DEFAULT_COMPLIANCE_PROFILE_ID;
    const isCustomSelected = Boolean(activeProfile.isCustom);
    if (
      activeProfileId === baseProfile &&
      !isCustomSelected &&
      !hasTextModifications
    ) {
      return report;
    }
    const textToAudit = workingText.trim() || sourceText?.trim() || '';
    if (!textToAudit) {
      return report;
    }
    return runExternalComplianceAudit(textToAudit, {
      rules,
      sourceLabel: hasTextModifications
        ? `${report.analyzedSourceLabel} (منقّح)`
        : report.analyzedSourceLabel,
      checkedGuardsCount: report.checkedGuardsCount,
      profile: activeProfile,
      customProfiles: customComplianceProfiles,
    });
  }, [
    activeProfile,
    activeProfileId,
    customComplianceProfiles,
    hasTextModifications,
    report,
    rules,
    sourceText,
    workingText,
  ]);

  const compareReport = React.useMemo(() => {
    if (!compareOpen) return null;
    const textToAudit = workingText.trim() || sourceText?.trim() || '';
    if (!textToAudit) return null;
    return runExternalComplianceAudit(textToAudit, {
      rules,
      sourceLabel: report.analyzedSourceLabel,
      checkedGuardsCount: report.checkedGuardsCount,
      profile: compareProfile,
      customProfiles: customComplianceProfiles,
    });
  }, [
    compareOpen,
    compareProfile,
    customComplianceProfiles,
    report.analyzedSourceLabel,
    report.checkedGuardsCount,
    rules,
    sourceText,
    workingText,
  ]);

  const fixableCount = React.useMemo(
    () =>
      activeReport.violations.filter(
        (v) =>
          Boolean(v.matchedText?.trim() && v.safeSwap?.trim()) &&
          (workingText || sourceText || '').includes(v.matchedText!.trim()),
      ).length,
    [activeReport.violations, sourceText, workingText],
  );

  const verdictMeta = VERDICT_STYLES[activeReport.verdict];
  const VerdictIcon = verdictMeta.Icon;

  React.useEffect(() => {
    cardRef.current?.scrollIntoView({ behavior: 'auto', block: 'start' });
  }, []);

  const handleCopyReport = async () => {
    try {
      await navigator.clipboard.writeText(formatComplianceReportMarkdown(activeReport));
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard may be restricted inside sandboxed iframe
    }
  };

  const handlePreviewFixAll = () => {
    const targetText = workingText || sourceText || '';
    if (!targetText.trim()) return;
    const res = applyComplianceFixes(targetText, activeReport.violations);
    if (res.appliedCount > 0) {
      setPendingFix({
        result: res,
        labelAr: `معاينة الإصلاح التلقائي (${res.appliedCount} مواضع)`,
      });
    }
  };

  const handlePreviewSingleFix = (violationIndex: number) => {
    const targetText = workingText || sourceText || '';
    if (!targetText.trim()) return;
    const res = applyComplianceFixes(targetText, activeReport.violations, {
      onlyViolationIndex: violationIndex,
    });
    if (res.appliedCount > 0) {
      const v = activeReport.violations[violationIndex];
      setPendingFix({
        result: res,
        labelAr: `معاينة بديل ${v?.id ?? 'الملاحظة'}`,
      });
    }
  };

  const handleApplyPendingFix = () => {
    if (!pendingFix) return;
    setWorkingText(pendingFix.result.fixedText);
    setPendingFix(null);
  };

  const handleCopyFixedText = async () => {
    if (!pendingFix) return;
    try {
      await navigator.clipboard.writeText(pendingFix.result.fixedText);
      setCopiedFixed(true);
      window.setTimeout(() => setCopiedFixed(false), 2000);
    } catch {
      // Clipboard may be restricted inside sandboxed iframe
    }
  };

  const handleReviewCountChange = React.useCallback((openCount: number) => {
    setOpenCommentsCount(openCount);
  }, []);

  return (
    <article
      ref={cardRef}
      dir="rtl"
      data-testid="compliance-audit-card"
      className="scroll-mt-4 bg-[#FFFFFF] dark:bg-[#202024] border border-[#E4E4E2] dark:border-[#2E2E36] p-5 sm:p-7 space-y-6 post-reveal-up"
    >
      {/* Header: Score, Verdict, Actions */}
      <header className="pb-5 border-b border-[#EAEAE6] dark:border-[#2C2C34] flex flex-col sm:flex-row sm:items-start justify-between gap-4">
        <div className="space-y-2 min-w-0">
          <div className="flex items-center gap-2 text-[12px] text-[#71717A] dark:text-[#9CA3AF]">
            <VerdictIcon className={`w-4 h-4 shrink-0 ${verdictMeta.accent}`} />
            <span className={`font-bold ${verdictMeta.accent}`}>
              {activeReport.verdictLabelAr}
            </span>
            <span aria-hidden="true">·</span>
            <span className="tabular-nums">{activeReport.wordCount} كلمة</span>
            <span aria-hidden="true">·</span>
            <span>{activeReport.analyzedSourceLabel}</span>
          </div>

          <h2 className="text-[20px] sm:text-[22px] font-extrabold text-[#18181B] dark:text-white leading-snug">
            تقرير الامتثال للخط التحريري
          </h2>

          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[12.5px] text-[#52525B] dark:text-[#B4B4BC]">
            <span className="tabular-nums">
              <strong className={activeReport.errorCount > 0 ? 'text-[#B91C1C] dark:text-[#FCA5A5]' : ''}>
                {activeReport.errorCount}
              </strong>{' '}
              تجاوز إلزامي
            </span>
            <span aria-hidden="true">·</span>
            <span className="tabular-nums">
              <strong className={activeReport.warningCount > 0 ? 'text-[#B45309] dark:text-[#FCD34D]' : ''}>
                {activeReport.warningCount}
              </strong>{' '}
              تنبيه تحريري
            </span>
            <span aria-hidden="true">·</span>
            <span className="tabular-nums">
              <strong>{activeReport.infoCount}</strong> ملاحظة أسلوبية
            </span>
            <span aria-hidden="true">·</span>
            <span className="text-[#71717A] dark:text-[#9CA3AF] tabular-nums">
              فحص {activeReport.checkedGuardsCount} حارساً
            </span>
          </div>
        </div>

        {/* Score readout */}
        <div className="flex sm:flex-col items-baseline sm:items-end gap-2 sm:gap-1 shrink-0">
          <div
            data-testid="compliance-alignment-score"
            className="text-[36px] sm:text-[42px] font-extrabold leading-none tracking-tight tabular-nums text-[#18181B] dark:text-white"
          >
            {activeReport.alignmentScore}
            <span className="text-[18px] font-bold text-[#71717A] dark:text-[#9CA3AF] mr-0.5">
              %
            </span>
          </div>
          <span className="text-[11.5px] text-[#71717A] dark:text-[#9CA3AF]">
            درجة الانتماء للدستور
          </span>
        </div>
      </header>

      {/* Thin score hairline */}
      <div className="h-[3px] w-full bg-[#ECECE8] dark:bg-[#2C2C34] overflow-hidden">
        <div
          className={`h-full transition-all duration-500 ${verdictMeta.bar}`}
          style={{ width: `${activeReport.alignmentScore}%` }}
        />
      </div>

      {/* Instant Compliance Profile Switcher + Side-by-Side Comparison */}
      {sourceText?.trim() && (
        <div className="space-y-3">
          <div
            data-testid="compliance-profile-switcher"
            className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
          >
            <div className="flex items-center gap-2 overflow-x-auto pb-0.5 sm:pb-0 min-w-0">
              <span className="text-[12px] font-bold text-[#71717A] dark:text-[#9CA3AF] whitespace-nowrap shrink-0">
                ملف الامتثال:
              </span>
              <div
                role="radiogroup"
                aria-label="ملف الامتثال التحريري"
                className="inline-flex items-center border border-[#E4E4E2] dark:border-[#2E2E36] bg-[#FAFAF9] dark:bg-[#19191E] shrink-0 flex-nowrap"
              >
                {quickProfiles.map((profile) => {
                  const selected = activeProfileId === profile.id;
                  return (
                    <button
                      key={profile.id}
                      type="button"
                      role="radio"
                      aria-checked={selected}
                      data-testid={`compliance-profile-${profile.id}`}
                      title={`${profile.labelAr} — ${profile.descriptionAr}`}
                      onClick={() => setActiveProfileId(profile.id)}
                      className={`post-press h-8 px-2.5 text-[12px] font-bold whitespace-nowrap rounded-none border-0 transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-[#F40009] ${
                        selected
                          ? 'bg-[#18181B] text-white dark:bg-white dark:text-[#18181B]'
                          : 'bg-transparent text-[#52525B] dark:text-[#A1A1AA] hover:text-[#18181B] dark:hover:text-white'
                      }`}
                    >
                      {profile.shortLabelAr}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0 flex-wrap">
              {onSaveCustomComplianceProfile && onDeleteCustomComplianceProfile && (
                <ComplianceProfilePicker
                  value={activeProfileId}
                  activeProfile={activeProfile}
                  profiles={allProfiles}
                  onSelect={(nextId) => setActiveProfileId(nextId)}
                  onSaveCustom={(saved) => {
                    onSaveCustomComplianceProfile(saved);
                    setActiveProfileId(saved.id);
                  }}
                  onDeleteCustom={(id) => {
                    onDeleteCustomComplianceProfile(id);
                    if (activeProfileId === id) {
                      setActiveProfileId(DEFAULT_COMPLIANCE_PROFILE_ID);
                    }
                  }}
                  triggerLabelOverride={`الكل (${allProfiles.length})`}
                  testId="audit-card-profile-picker-btn"
                  menuTestId="audit-card-profile-picker-menu"
                  compact
                  triggerClassName="border border-[#E4E4E2] dark:border-[#2E2E36] bg-[#FAFAF9] dark:bg-[#19191E]"
                />
              )}

              <button
                type="button"
                data-testid="toggle-compare-profiles-btn"
                aria-expanded={compareOpen}
                onClick={() => setCompareOpen((prev) => !prev)}
                className={`post-press h-8 px-2.5 inline-flex items-center gap-1.5 text-[12px] font-bold whitespace-nowrap border rounded-none cursor-pointer focus-visible:outline-2 focus-visible:outline-[#F40009] ${
                  compareOpen
                    ? 'bg-[#F40009] text-white border-[#F40009]'
                    : 'bg-[#FAFAF9] dark:bg-[#19191E] text-[#18181B] dark:text-white border-[#E4E4E2] dark:border-[#2E2E36] hover:bg-[#EFEFED] dark:hover:bg-[#2A2A32]'
                }`}
              >
                <Columns2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>مقارنة ملفين</span>
              </button>
            </div>
          </div>

          {compareOpen && compareReport && (
            <section
              data-testid="compliance-comparison-panel"
              aria-label="مقارنة ملفين للامتثال التحريري"
              className="bg-[#FAFAF9] dark:bg-[#19191E] border border-[#E4E4E2] dark:border-[#2E2E36] p-4 space-y-3"
            >
              <div className="flex flex-wrap items-center justify-between gap-2.5">
                <div className="flex flex-wrap items-center gap-2 text-[12.5px]">
                  <span className="font-extrabold text-[#18181B] dark:text-white">
                    {activeProfile.shortLabelAr}
                  </span>
                  <span className="text-[#71717A] dark:text-[#9CA3AF]">مقابل</span>
                  <select
                    aria-label="اختيار الملف الثاني للمقارنة"
                    data-testid="compare-profile-select"
                    value={compareProfileId}
                    onChange={(e) => setCompareProfileId(e.target.value)}
                    className="h-8 px-2 text-[12px] font-bold bg-[#FFFFFF] dark:bg-[#202024] text-[#18181B] dark:text-white border border-[#D4D4D2] dark:border-[#34343D] rounded-none focus-visible:outline-2 focus-visible:outline-[#F40009]"
                  >
                    {allProfiles.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.labelAr}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="flex flex-wrap items-center gap-3 text-[12px] tabular-nums">
                  {(() => {
                    const deltaScore = activeReport.alignmentScore - compareReport.alignmentScore;
                    const deltaSign = deltaScore > 0 ? '+' : '';
                    const deltaErrors = activeReport.errorCount - compareReport.errorCount;
                    const deltaWarns = activeReport.warningCount - compareReport.warningCount;
                    return (
                      <>
                        <span className="font-bold text-[#18181B] dark:text-white">
                          النتيجة: {activeReport.alignmentScore}% / {compareReport.alignmentScore}%
                        </span>
                        <span
                          dir="ltr"
                          className={`inline-block unicode-bidi-isolate font-extrabold ${
                            deltaScore > 0
                              ? 'text-[#047857] dark:text-[#34D399]'
                              : deltaScore < 0
                                ? 'text-[#B91C1C] dark:text-[#FCA5A5]'
                                : 'text-[#71717A] dark:text-[#9CA3AF]'
                          }`}
                        >
                          {`Δ ${deltaSign}${deltaScore}%`}
                        </span>
                        <span className="text-[#52525B] dark:text-[#A1A1AA]">
                          تجاوزات: {deltaErrors > 0 ? `+${deltaErrors}` : deltaErrors} · تنبيهات:{' '}
                          {deltaWarns > 0 ? `+${deltaWarns}` : deltaWarns}
                        </span>
                      </>
                    );
                  })()}
                </div>
              </div>

              <div className="overflow-x-auto -mx-1 px-1">
                <table className="w-full min-w-[520px] text-right text-[12px] border-collapse">
                  <thead>
                    <tr className="border-b border-[#E4E4E2] dark:border-[#2E2E36] text-[#71717A] dark:text-[#9CA3AF]">
                      <th className="py-1.5 pl-3 font-bold whitespace-nowrap">المعيار</th>
                      <th className="py-1.5 px-2 font-bold tabular-nums whitespace-nowrap">
                        الوزن ({activeProfile.shortLabelAr} / {compareProfile.shortLabelAr})
                      </th>
                      <th className="py-1.5 px-2 font-bold tabular-nums whitespace-nowrap">
                        {activeProfile.shortLabelAr}
                      </th>
                      <th className="py-1.5 px-2 font-bold tabular-nums whitespace-nowrap">
                        {compareProfile.shortLabelAr}
                      </th>
                      <th className="py-1.5 pr-2 font-bold tabular-nums whitespace-nowrap">الفارق (نقاط)</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#ECECE8] dark:divide-[#26262D]">
                    {activeReport.criteria.map((critA) => {
                      const critB = compareReport.criteria.find((c) => c.id === critA.id);
                      const scoreA = critA.score;
                      const scoreB = critB?.score ?? 0;
                      const diffPts = Math.round((scoreA - scoreB) * 10) / 10;
                      return (
                        <tr key={critA.id}>
                          <td className="py-2 pl-3 font-semibold text-[#18181B] dark:text-white whitespace-nowrap">
                            <span dir="ltr" className="font-mono text-[10.5px] text-[#71717A] dark:text-[#9CA3AF] ml-1.5">
                              {critA.id}
                            </span>
                            {critA.label}
                          </td>
                          <td className="py-2 px-2 tabular-nums whitespace-nowrap text-[#52525B] dark:text-[#B4B4BC]">
                            {critA.weight}% / {critB?.weight ?? 0}%
                          </td>
                          <td className="py-2 px-2 font-bold tabular-nums whitespace-nowrap text-[#18181B] dark:text-white">
                            {scoreA} <span className="text-[10.5px] font-normal text-[#71717A]">({critA.outOf10}/10)</span>
                          </td>
                          <td className="py-2 px-2 font-bold tabular-nums whitespace-nowrap text-[#52525B] dark:text-[#B4B4BC]">
                            {scoreB} <span className="text-[10.5px] font-normal text-[#71717A]">({critB?.outOf10 ?? 0}/10)</span>
                          </td>
                          <td
                            dir="ltr"
                            className={`py-2 pr-2 font-bold tabular-nums whitespace-nowrap ${
                              diffPts > 0
                                ? 'text-[#047857] dark:text-[#34D399]'
                                : diffPts < 0
                                  ? 'text-[#B91C1C] dark:text-[#FCA5A5]'
                                  : 'text-[#71717A] dark:text-[#9CA3AF]'
                            }`}
                          >
                            {diffPts > 0 ? `+${diffPts}` : diffPts}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </section>
          )}
        </div>
      )}

      {/* Detected Dossiers */}
      {activeReport.detectedDossiers.length > 0 && (
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[12.5px] text-[#52525B] dark:text-[#B4B4BC]">
          <span className="font-bold text-[#18181B] dark:text-white">
            الملفات المرتبطة:
          </span>
          {activeReport.detectedDossiers.map((d, idx) => (
            <React.Fragment key={d.code}>
              {idx > 0 && <span aria-hidden="true">·</span>}
              <span>{d.name}</span>
            </React.Fragment>
          ))}
        </div>
      )}

      {/* Violations list + Instant Auto-Fix */}
      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-[#EAEAE6] dark:border-[#2C2C34]">
          <h3 className="text-[14.5px] font-extrabold text-[#18181B] dark:text-white">
            الملاحظات والتجاوزات المرتبطة بمواد الدستور
          </h3>
          <div className="flex flex-wrap items-center gap-2">
            {fixableCount > 0 && (
              <button
                type="button"
                data-testid="auto-fix-all-btn"
                onClick={handlePreviewFixAll}
                className="post-press inline-flex items-center gap-1.5 h-8 px-2.5 text-[12px] font-bold text-white bg-[#047857] dark:bg-[#10B981] dark:text-[#092018] hover:opacity-90 border-0 rounded-none cursor-pointer focus-visible:outline-2 focus-visible:outline-[#F40009]"
              >
                <Wand2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>إصلاح تلقائي ({fixableCount})</span>
              </button>
            )}

            {hasTextModifications && (
              <button
                type="button"
                data-testid="restore-original-audit-text-btn"
                onClick={() => {
                  setWorkingText(sourceText ?? '');
                  setPendingFix(null);
                }}
                className="post-press inline-flex items-center gap-1 h-8 px-2.5 text-[12px] font-semibold text-[#52525B] dark:text-[#B4B4BC] bg-[#F4F4F2] dark:bg-[#2A2A32] hover:text-[#18181B] dark:hover:text-white border-0 rounded-none cursor-pointer focus-visible:outline-2 focus-visible:outline-[#F40009]"
              >
                <RotateCcw className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>الأصل</span>
              </button>
            )}

            <button
              type="button"
              data-testid="toggle-review-panel-btn"
              aria-expanded={reviewOpen}
              onClick={() => setReviewOpen((prev) => !prev)}
              className={`post-press inline-flex items-center gap-1.5 h-8 px-2.5 text-[12px] font-semibold border-0 rounded-none cursor-pointer focus-visible:outline-2 focus-visible:outline-[#F40009] ${
                reviewOpen
                  ? 'bg-[#18181B] text-white dark:bg-white dark:text-[#18181B]'
                  : 'text-[#18181B] dark:text-white bg-[#F4F4F2] dark:bg-[#2A2A32] hover:bg-[#E7E7E4] dark:hover:bg-[#34343E]'
              }`}
            >
              <MessageSquarePlus className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>ملاحظات التحرير ({openCommentsCount})</span>
            </button>

            <button
              type="button"
              data-testid="copy-compliance-report-btn"
              onClick={() => void handleCopyReport()}
              className="post-press inline-flex items-center gap-1.5 h-8 px-2.5 text-[12px] font-semibold text-[#18181B] dark:text-white bg-[#F4F4F2] dark:bg-[#2A2A32] hover:bg-[#E7E7E4] dark:hover:bg-[#34343E] border-0 rounded-none cursor-pointer focus-visible:outline-2 focus-visible:outline-[#F40009]"
            >
              {copied ? (
                <>
                  <Check className="w-3.5 h-3.5 text-[#047857] dark:text-[#34D399]" aria-hidden="true" />
                  <span>نُسخ التقرير</span>
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>نسخ التقرير</span>
                </>
              )}
            </button>

            {sourceText && onDeepAuditWithAi && (
              <button
                type="button"
                data-testid="deep-audit-ai-btn"
                disabled={disableAiAction}
                onClick={() => onDeepAuditWithAi(workingText || sourceText)}
                className="post-press inline-flex items-center gap-1.5 h-8 px-3 text-[12px] font-bold text-white bg-[#18181B] dark:bg-white dark:text-[#18181B] hover:bg-[#F40009] dark:hover:bg-[#F40009] dark:hover:text-white border-0 rounded-none cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed transition-colors focus-visible:outline-2 focus-visible:outline-[#F40009]"
              >
                <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
                <span>تعميق بالذكاء الاصطناعي</span>
              </button>
            )}
          </div>
        </div>

        {/* Inline Auto-Fix Diff Preview */}
        {pendingFix && (
          <div
            data-testid="auto-fix-diff-panel"
            className="border border-[#A7F3D0] dark:border-[#234A3B] bg-[#F7FDF9] dark:bg-[#101E19] p-4 space-y-3"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-[12.5px] font-extrabold text-[#065F46] dark:text-[#A7F3D0]">
                <Wand2 className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>{pendingFix.labelAr}</span>
              </div>
              <button
                type="button"
                aria-label="إغلاق معاينة الإصلاح"
                onClick={() => setPendingFix(null)}
                className="w-7 h-7 inline-flex items-center justify-center text-[#065F46] dark:text-[#A7F3D0] hover:bg-[#D1FAE5] dark:hover:bg-[#1B332A] border-0 bg-transparent rounded-none cursor-pointer"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>

            <div className="space-y-1 text-[13px] leading-[1.85] max-h-60 overflow-y-auto bg-[#FFFFFF] dark:bg-[#161918] border border-[#D1FAE5] dark:border-[#234A3B] p-3">
              {pendingFix.result.diff.lines.map((line, lineIdx) => {
                if (line.type === 'unchanged') {
                  return (
                    <div key={lineIdx} className="text-[#71717A] dark:text-[#9CA3AF]">
                      {line.text || '\u00A0'}
                    </div>
                  );
                }
                const isRemoved = line.type === 'removed';
                return (
                  <div
                    key={lineIdx}
                    className={`px-2 py-0.5 ${
                      isRemoved
                        ? 'bg-[#FEF2F2] dark:bg-[#2E1618] text-[#991B1B] dark:text-[#FCA5A5]'
                        : 'bg-[#ECFDF5] dark:bg-[#132920] text-[#065F46] dark:text-[#A7F3D0]'
                    }`}
                  >
                    <span className="font-mono text-[11px] ml-2 select-none" aria-hidden="true">
                      {isRemoved ? '−' : '+'}
                    </span>
                    {line.wordSpans && line.wordSpans.length > 0
                      ? line.wordSpans.map((span, sIdx) => (
                          <span
                            key={sIdx}
                            className={
                              span.type === 'removed'
                                ? 'bg-[#FECACA] dark:bg-[#5C2228] line-through'
                                : span.type === 'added'
                                  ? 'bg-[#A7F3D0] dark:bg-[#1F4A3A] font-bold'
                                  : ''
                            }
                          >
                            {span.text}
                          </span>
                        ))
                      : line.text}
                  </div>
                );
              })}
            </div>

            <div className="flex flex-wrap items-center justify-end gap-2">
              <button
                type="button"
                data-testid="copy-fixed-text-btn"
                onClick={() => void handleCopyFixedText()}
                className="post-press inline-flex items-center gap-1.5 h-8 px-3 text-[12px] font-bold bg-[#FFFFFF] dark:bg-[#202024] text-[#18181B] dark:text-white border border-[#D4D4D2] dark:border-[#34343D] rounded-none cursor-pointer focus-visible:outline-2 focus-visible:outline-[#F40009]"
              >
                {copiedFixed ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-[#047857] dark:text-[#34D399]" aria-hidden="true" />
                    <span>نُسخ النص المنقّح</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>نسخ النسخة المنقّحة</span>
                  </>
                )}
              </button>
              <button
                type="button"
                data-testid="apply-fixed-reaudit-btn"
                onClick={handleApplyPendingFix}
                className="post-press inline-flex items-center gap-1.5 h-8 px-3 text-[12px] font-bold bg-[#047857] dark:bg-[#10B981] text-white dark:text-[#092018] border-0 rounded-none cursor-pointer focus-visible:outline-2 focus-visible:outline-[#F40009]"
              >
                <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                <span>اعتماد وإعادة الفحص</span>
              </button>
            </div>
          </div>
        )}

        {activeReport.violations.length === 0 ? (
          <div className="py-5 px-4 bg-[#ECFDF5]/60 dark:bg-[#14251F]/60 border border-[#A7F3D0] dark:border-[#234A3B] flex items-start gap-3">
            <CheckCircle2
              className="w-5 h-5 text-[#047857] dark:text-[#34D399] shrink-0 mt-0.5"
              aria-hidden="true"
            />
            <div className="space-y-1 text-[13.5px]">
              <p className="font-bold text-[#065F46] dark:text-[#A7F3D0]">
                لم تُرصد تجاوزات مصطلحية أو سيادية في النص المحلَّل.
              </p>
              <p className="text-[#047857] dark:text-[#6EE7B7] leading-relaxed">
                اجتاز النص فحص {activeReport.checkedGuardsCount} حارساً حتمياً، بما فيها قواعد الاستقلالية والتحقق الكمي والدستور 2020 (المادتان 31 و91) والسجل الزمني للمعطيات.
              </p>
            </div>
          </div>
        ) : (
          <ul className="divide-y divide-[#EAEAE6] dark:divide-[#2C2C34]">
            {activeReport.violations.map((v, idx) => {
              const canFix = Boolean(
                v.matchedText?.trim() &&
                  v.safeSwap?.trim() &&
                  (workingText || sourceText || '').includes(v.matchedText.trim()),
              );
              return (
                <li key={`${v.id}-${idx}`} className="py-4 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2 text-[12px]">
                      <span className={`font-bold ${SEVERITY_COLOR[v.severity]}`}>
                        {v.severity === 'info' && (
                          <Info className="w-3.5 h-3.5 inline ml-1 -mt-0.5" aria-hidden="true" />
                        )}
                        {SEVERITY_LABEL[v.severity]}
                      </span>
                      <span aria-hidden="true" className="text-[#A1A1AA]">·</span>
                      <span dir="ltr" className="font-mono text-[11.5px] text-[#71717A] dark:text-[#9CA3AF]">
                        {v.id}
                      </span>
                    </div>

                    <button
                      type="button"
                      onClick={() => onOpenDocLink(v.ruleRef)}
                      className="inline-flex items-center gap-1 text-[12px] font-semibold text-[#18181B] dark:text-[#E4E4E7] hover:text-[#F40009] dark:hover:text-[#FF6B6F] underline underline-offset-4 bg-transparent border-0 p-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-[#F40009]"
                    >
                      <BookOpen className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                      <span dir="auto" className="unicode-bidi-isolate">
                        {v.ruleRef}
                      </span>
                    </button>
                  </div>

                  <p className="text-[14px] leading-[1.8] text-[#27272A] dark:text-[#E4E4E7]">
                    {v.reason}
                  </p>

                  {v.matchedText && (
                    <p className="text-[12.5px] px-3 py-1.5 bg-[#FAFAF9] dark:bg-[#19191E] border border-[#EAEAE6] dark:border-[#2C2C34] text-[#52525B] dark:text-[#B4B4BC]">
                      <span className="font-bold text-[#71717A] dark:text-[#9CA3AF]">
                        الموضع المرصود:{' '}
                      </span>
                      «{v.matchedText}»
                    </p>
                  )}

                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <p className="text-[13px] leading-[1.75] text-[#047857] dark:text-[#34D399] flex-1 min-w-[200px]">
                      <span className="font-bold">الصياغة المعتمدة: </span>
                      <span className="text-[#27272A] dark:text-[#D4D4D8]">
                        {v.recommendation}
                      </span>
                    </p>

                    {canFix && (
                      <button
                        type="button"
                        data-testid={`apply-fix-${v.id}-${idx}`}
                        onClick={() => handlePreviewSingleFix(idx)}
                        className="post-press shrink-0 inline-flex items-center gap-1 h-7 px-2.5 text-[11.5px] font-bold bg-[#ECFDF5] dark:bg-[#14251F] text-[#047857] dark:text-[#34D399] border border-[#A7F3D0] dark:border-[#234A3B] rounded-none cursor-pointer hover:bg-[#047857] hover:text-white dark:hover:bg-[#10B981] dark:hover:text-[#092018] focus-visible:outline-2 focus-visible:outline-[#F40009]"
                      >
                        <Wand2 className="w-3 h-3 shrink-0" aria-hidden="true" />
                        <span>تطبيق البديل</span>
                      </button>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {/* Compact 5-Criteria Scorecard */}
      {activeReport.criteria.length > 0 && (
        <section className="pt-4 border-t border-[#EAEAE6] dark:border-[#2C2C34] space-y-3">
          <h3 className="text-[13px] font-bold text-[#71717A] dark:text-[#9CA3AF]">
            مؤشرات الجودة الخمسة (QA)
            {activeReport.profileLabelAr ? ` — ${activeReport.profileLabelAr}` : ''}
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
            {activeReport.criteria.map((c) => (
              <div
                key={c.id}
                className="p-3 bg-[#FAFAF9] dark:bg-[#19191E] border border-[#EAEAE6] dark:border-[#2C2C34] space-y-1.5"
              >
                <div className="flex items-baseline justify-between gap-2">
                  <span dir="ltr" className="font-mono text-[11px] text-[#71717A] dark:text-[#9CA3AF]">
                    {c.id} · {c.weight}%
                  </span>
                  <span className="text-[14px] font-extrabold tabular-nums text-[#18181B] dark:text-white">
                    {c.outOf10}/10
                  </span>
                </div>
                <div className="text-[11.5px] font-semibold text-[#27272A] dark:text-[#E4E4E7] leading-snug">
                  {c.label}
                </div>
                <div className="h-[2px] w-full bg-[#E4E4E2] dark:bg-[#2C2C34]">
                  <div
                    className={`h-full ${
                      c.outOf10 >= 8
                        ? 'bg-[#047857] dark:bg-[#34D399]'
                        : c.outOf10 >= 6
                          ? 'bg-[#D97706] dark:bg-[#FBBF24]'
                          : 'bg-[#F40009]'
                    }`}
                    style={{ width: `${Math.min(100, c.outOf10 * 10)}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Craft Notes */}
      {activeReport.craftNotes.length > 0 && (
        <section className="pt-3 border-t border-[#EAEAE6] dark:border-[#2C2C34] space-y-1.5">
          <h3 className="text-[12.5px] font-bold text-[#71717A] dark:text-[#9CA3AF]">
            ملاحظات الصياغة والإيقاع اللغوي ({activeReport.craftScore}/100)
          </h3>
          <ul className="list-disc pr-5 space-y-1 text-[13px] text-[#52525B] dark:text-[#B4B4BC] leading-[1.75]">
            {activeReport.craftNotes.map((note, idx) => (
              <li key={idx}>{note}</li>
            ))}
          </ul>
        </section>
      )}

      {/* Editorial Review Comments / Track Changes Notes */}
      {reviewOpen && (
        <EditorialReviewPanel
          messageId={effectiveMessageId}
          onCountChange={handleReviewCountChange}
        />
      )}
    </article>
  );
}
