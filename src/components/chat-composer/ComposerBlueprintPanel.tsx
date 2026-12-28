import React from 'react';
import {
  AlertTriangle,
  BookmarkCheck,
  ChevronDown,
  ChevronUp,
  ClipboardList,
  Shield,
} from 'lucide-react';
import type {
  AttachedEditorialDocument,
  EditorialAngle,
  EditorialMode,
  EditorialRuleFile,
  WebGroundingSource,
} from '../../types/editorial';
import { useLivingFactLedger } from '../../hooks/useLivingFactLedger';
import { buildEvidenceBlueprint } from '../../utils/evidenceBlueprint';
import { recallFactsForPrompt } from '../../utils/livingFactLedger';

interface ComposerBlueprintPanelProps {
  prompt: string;
  angle: EditorialAngle;
  mode: EditorialMode;
  attachments: AttachedEditorialDocument[];
  sessionSources?: WebGroundingSource[];
  rules: EditorialRuleFile[];
}

export function ComposerBlueprintPanel({
  prompt,
  angle,
  mode,
  attachments,
  sessionSources = [],
  rules,
}: ComposerBlueprintPanelProps) {
  const [open, setOpen] = React.useState(false);
  const { entries } = useLivingFactLedger();

  const recalls = React.useMemo(
    () => recallFactsForPrompt(prompt, entries),
    [entries, prompt],
  );

  const blueprint = React.useMemo(
    () =>
      open
        ? buildEvidenceBlueprint({
            prompt,
            angle,
            mode,
            sources: sessionSources,
            attachments,
            ledgerMatches: recalls.map((r) => r.entry),
            rules,
          })
        : null,
    [angle, attachments, mode, open, prompt, recalls, rules, sessionSources],
  );

  if (prompt.trim().length < 4 && attachments.length === 0) {
    return null;
  }

  return (
    <div
      data-testid="composer-blueprint-bar"
      className="px-2.5 py-1 bg-[#FFFFFF] dark:bg-[#202024] border-t border-[#E4E4E2] dark:border-[#2C2C33] text-[10px]"
    >
      <div className="flex flex-wrap items-center justify-between gap-1.5">
        <div className="flex flex-wrap items-center gap-1 min-w-0">
          {recalls.length > 0 && (
            <span
              data-testid="composer-ledger-recall"
              className="inline-flex items-center gap-1 px-1.5 py-0.5 bg-[#FFFBEB] dark:bg-[#261F12] border border-[#FDE68A] dark:border-[#4D3D1C] text-[#92400E] dark:text-[#FBBF24] font-bold"
            >
              <BookmarkCheck className="w-3 h-3 shrink-0" />
              <span>
                سجل الحقائق: {recalls.length} مطابقة (
                {recalls.some((r) => r.status === 'expired')
                  ? 'تتضمن منتهية يلزم تحديثها'
                  : 'سارية'}
                )
              </span>
            </span>
          )}
        </div>

        <button
          type="button"
          data-testid="toggle-evidence-blueprint-btn"
          aria-expanded={open}
          onClick={() => setOpen((p) => !p)}
          className="post-press inline-flex items-center gap-1 px-1.5 py-0.5 bg-[#F6F6F5] dark:bg-[#2A2A32] border border-[#D4D4D2] dark:border-[#3A3A44] font-bold text-[#18181B] dark:text-white hover:border-[#F40009] cursor-pointer rounded-none"
        >
          <ClipboardList className="w-3 h-3 text-[#F40009]" />
          <span>مخطط الأدلة قبل الصياغة</span>
          {open ? (
            <ChevronUp className="w-3 h-3" />
          ) : (
            <ChevronDown className="w-3 h-3" />
          )}
        </button>
      </div>

      {open && blueprint && (
        <div
          data-testid="composer-blueprint-details"
          className="mt-1.5 p-2 bg-[#F6F6F5] dark:bg-[#18181B] border border-[#E4E4E2] dark:border-[#2C2C33] space-y-2 max-h-36 sm:max-h-44 overflow-y-auto"
        >
          {blueprint.verifiedFacts.length > 0 && (
            <div className="space-y-1">
              <div className="font-bold text-[#047857] dark:text-[#34D399]">
                حقائق موثّقة جاهزة ({blueprint.verifiedFacts.length}/5):
              </div>
              <ul className="space-y-0.5 text-[9.5px] text-[#3F3F46] dark:text-[#D4D4D8]">
                {blueprint.verifiedFacts.map((fact) => (
                  <li key={fact.id} className="flex items-start gap-1.5">
                    <span className="px-1 bg-[#18181B] dark:bg-white text-white dark:text-[#18181B] font-mono text-[8.5px] font-bold shrink-0">
                      {fact.tier === 'ledger'
                        ? 'LEDGER'
                        : fact.tier === 'attachment'
                          ? 'DOC'
                          : `Tier-${fact.tier}`}
                    </span>
                    <span className="line-clamp-1">{fact.statement}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {blueprint.knownGaps.length > 0 && (
            <div className="space-y-0.5">
              <div className="font-bold text-[#B45309] dark:text-[#FBBF24] flex items-center gap-1">
                <AlertTriangle className="w-3 h-3" />
                <span>فجوات معلومة (لتجنب التلفيق):</span>
              </div>
              <ul className="list-disc pr-4 space-y-0.5 text-[9.5px] text-[#78350F] dark:text-[#FCD34D]">
                {blueprint.knownGaps.map((gap) => (
                  <li key={gap.id}>{gap.descriptionAr}</li>
                ))}
              </ul>
            </div>
          )}

          <div className="space-y-1">
            <div className="font-bold text-[#18181B] dark:text-white flex items-center gap-1">
              <Shield className="w-3 h-3 text-[#F40009]" />
              <span>القيود الدستورية المفعّلة لهذه الزاوية:</span>
            </div>
            <div className="flex flex-wrap gap-1">
              {blueprint.activeConstraints.map((c) => (
                <span
                  key={c.id}
                  title={c.labelAr}
                  className="inline-flex items-center gap-1 px-1.5 py-0.5 bg-[#FFFFFF] dark:bg-[#24242A] border border-[#D4D4D2] dark:border-[#34343C] text-[9.5px]"
                >
                  <span dir="ltr" className="font-mono font-bold text-[#F40009]">
                    {c.code}
                  </span>
                  <span className="truncate max-w-[200px]">{c.labelAr}</span>
                </span>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
