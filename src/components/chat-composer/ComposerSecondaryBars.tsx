import React from 'react';
import { Compass, X } from 'lucide-react';
import type { EditorialAngle } from '../../types/editorial';
import type { detectStrategicDossiers } from '../../utils/policyGuardrails';

interface ComposerSecondaryBarsProps {
  showCustomAngleBar: boolean;
  customAngle: string;
  composerLocked: boolean;
  canSubmit: boolean;
  customAngleInputRef: React.RefObject<HTMLInputElement | null>;
  textareaRef: React.RefObject<HTMLTextAreaElement | null>;
  onCustomAngleChange: (value: string) => void;
  onAngleChange: (angle: EditorialAngle) => void;
  onSubmit: () => void;
  detectedDossiers: ReturnType<typeof detectStrategicDossiers>;
}

export function ComposerSecondaryBars({
  showCustomAngleBar,
  customAngle,
  composerLocked,
  canSubmit,
  customAngleInputRef,
  textareaRef,
  onCustomAngleChange,
  onAngleChange,
  onSubmit,
  detectedDossiers,
}: ComposerSecondaryBarsProps) {
  return (
    <>
      {showCustomAngleBar && (
        <div
          data-testid="custom-angle-bar"
          className="post-bar-expand flex items-center gap-1.5 px-2.5 py-1 bg-[#EBEBEA] dark:bg-[#27272C]"
        >
          <Compass
            aria-hidden="true"
            className="w-3 h-3 text-[#F40009] shrink-0"
          />
          <label
            htmlFor="custom-angle-input"
            className="text-[11px] font-bold text-[#18181B] dark:text-white whitespace-nowrap shrink-0"
          >
            زاوية مخصصة:
          </label>
          <input
            ref={customAngleInputRef}
            id="custom-angle-input"
            data-testid="custom-angle-input"
            type="text"
            dir="rtl"
            disabled={composerLocked}
            maxLength={180}
            value={customAngle}
            onChange={(e) => onCustomAngleChange(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                if (canSubmit) {
                  onSubmit();
                } else {
                  textareaRef.current?.focus();
                }
              }
            }}
            placeholder="اكتب زاوية التحليل المطلوبة يدوياً…"
            className="w-full min-w-0 h-6 px-2 text-[11px] text-right bg-[#FFFFFF] dark:bg-[#18181B] text-[#18181B] dark:text-white placeholder:text-[#71717A] dark:placeholder:text-[#71717A] rounded-none focus:outline-none transition-colors disabled:opacity-55 disabled:cursor-not-allowed"
          />
          <button
            type="button"
            data-testid="clear-custom-angle-btn"
            disabled={composerLocked}
            onClick={() => {
              onCustomAngleChange('');
              onAngleChange('auto');
            }}
            aria-label="إلغاء الزاوية اليدوية والعودة إلى زاوية تلقائية"
            title="إلغاء الزاوية اليدوية"
            className="post-btn-pop post-press inline-flex items-center justify-center w-6 h-6 text-[#52525B] dark:text-[#A1A1AA] hover:text-white bg-[#FFFFFF] dark:bg-[#313138] hover:bg-[#F40009] disabled:opacity-45 disabled:cursor-not-allowed border-0 rounded-none shrink-0"
          >
            <X className="w-3 h-3" />
          </button>
        </div>
      )}

      {detectedDossiers.length > 0 && (
        <div
          data-testid="composer-dossier-routing"
          className="post-bar-expand flex flex-wrap items-center gap-1 px-2.5 py-1 bg-[#FFFFFF] dark:bg-[#202024] text-[10px]"
        >
          <span className="font-bold text-[#F40009] whitespace-nowrap">
            التوجيه التخصصي (2.19):
          </span>
          {detectedDossiers.map((d, idx) => (
            <span
              key={d.code}
              data-testid={`dossier-badge-${d.code}`}
              title={`${d.invariant} — Tier-A: ${d.tierASources}`}
              style={{ animationDelay: `${idx * 45}ms` }}
              className="post-chip-in inline-flex items-center gap-1 px-1.5 py-0.5 bg-[#EBEBEA] dark:bg-[#27272C] text-[#18181B] dark:text-white font-semibold rounded-none"
            >
              <span
                dir="ltr"
                className="font-mono text-[9.5px] text-[#F40009] font-bold"
              >
                {d.code}
              </span>
              <span>{d.name}</span>
            </span>
          ))}
        </div>
      )}
    </>
  );
}
