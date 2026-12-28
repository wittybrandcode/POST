import React from 'react';
import { createPortal } from 'react-dom';
import {
  Plus,
  RotateCcw,
  ShieldCheck,
  X,
} from 'lucide-react';
import {
  COMPLIANCE_PROFILES,
  type ComplianceCategory,
  type ComplianceProfileDefinition,
} from '../../utils/complianceAuditor';
import {
  createCustomComplianceProfile,
  normalizeProfileWeights,
} from '../../utils/complianceProfilesStorage';

interface CustomComplianceModalProps {
  open: boolean;
  editingProfile?: ComplianceProfileDefinition | null;
  onClose: () => void;
  onSave: (profile: ComplianceProfileDefinition) => void;
}

const WEIGHT_FIELDS: readonly {
  key: ComplianceCategory;
  code: string;
  label: string;
  hint: string;
}[] = [
  {
    key: 'redline',
    code: 'QA-001',
    label: 'الخطوط الحمراء والسيادة',
    hint: 'ثوابت الدستور والسيادة وخطوط التحرير الإلزامية',
  },
  {
    key: 'lexicon',
    code: 'QA-002',
    label: 'المعجم السيادي والمصطلحات',
    hint: 'المصطلحات المعتمدة والأسماء المؤسساتية الحالية',
  },
  {
    key: 'accuracy',
    code: 'QA-004',
    label: 'الدقة والأرقام والإسناد',
    hint: 'الأرقام والتواريخ والمصادر الرسمية وقرينة البراءة',
  },
  {
    key: 'independence',
    code: 'QA-003',
    label: 'الاستقلالية والتوازن',
    hint: 'حياد الطرح وغياب الترويج أو تضارب المصالح',
  },
  {
    key: 'craft',
    code: 'QA-005',
    label: 'الصنعة والنبرة والإيجاز',
    hint: 'جودة الإيقاع والوضوح وتفادي الكليشيهات',
  },
];

const QUICK_TEMPLATES: readonly { id: string; label: string }[] = [
  { id: 'official_agency', label: 'قالب رسمي' },
  { id: 'economic_brief', label: 'قالب اقتصادي' },
  { id: 'investigative_long', label: 'قالب استقصائي' },
  { id: 'digital_social', label: 'قالب رقمي' },
];

export function CustomComplianceModal({
  open,
  editingProfile = null,
  onClose,
  onSave,
}: CustomComplianceModalProps) {
  const [labelAr, setLabelAr] = React.useState('');
  const [shortLabelAr, setShortLabelAr] = React.useState('');
  const [descriptionAr, setDescriptionAr] = React.useState('');
  const [weights, setWeights] = React.useState<Record<ComplianceCategory, number>>({
    redline: 30,
    lexicon: 20,
    accuracy: 25,
    independence: 15,
    craft: 10,
  });
  const [warnPenalty, setWarnPenalty] = React.useState(5);
  const [errorPenalty, setErrorPenalty] = React.useState(16);
  const [forbiddenPhrasesRaw, setForbiddenPhrasesRaw] = React.useState('');
  const [customPhraseSeverity, setCustomPhraseSeverity] = React.useState<'warn' | 'error'>('warn');
  const [guidanceNoteAr, setGuidanceNoteAr] = React.useState('');
  const [errorMsg, setErrorMsg] = React.useState<string | null>(null);

  const nameInputRef = React.useRef<HTMLInputElement | null>(null);

  React.useEffect(() => {
    if (!open) return;
    if (editingProfile) {
      setLabelAr(editingProfile.labelAr);
      setShortLabelAr(editingProfile.shortLabelAr);
      setDescriptionAr(editingProfile.descriptionAr);
      setWeights({ ...editingProfile.weights });
      setWarnPenalty(editingProfile.warnPenalty);
      setErrorPenalty(editingProfile.errorPenalty);
      setForbiddenPhrasesRaw((editingProfile.forbiddenPhrases ?? []).join('\n'));
      setCustomPhraseSeverity(editingProfile.customPhraseSeverity ?? 'warn');
      setGuidanceNoteAr(editingProfile.guidanceNoteAr ?? '');
    } else {
      setLabelAr('');
      setShortLabelAr('');
      setDescriptionAr('');
      setWeights({
        redline: 30,
        lexicon: 20,
        accuracy: 25,
        independence: 15,
        craft: 10,
      });
      setWarnPenalty(5);
      setErrorPenalty(16);
      setForbiddenPhrasesRaw('');
      setCustomPhraseSeverity('warn');
      setGuidanceNoteAr('');
    }
    setErrorMsg(null);
    window.requestAnimationFrame(() => nameInputRef.current?.focus());
  }, [open, editingProfile]);

  React.useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open || typeof document === 'undefined') return null;

  const weightSum = WEIGHT_FIELDS.reduce((acc, f) => acc + (Number(weights[f.key]) || 0), 0);
  const previewNormalized = normalizeProfileWeights(weights);

  const applyTemplate = (templateId: string) => {
    const found = COMPLIANCE_PROFILES.find((p) => p.id === templateId);
    if (!found) return;
    setWeights({ ...found.weights });
    setWarnPenalty(found.warnPenalty);
    setErrorPenalty(found.errorPenalty);
  };

  const handleNormalize = () => {
    setWeights(normalizeProfileWeights(weights));
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!labelAr.trim()) {
      setErrorMsg('يرجى إدخال اسم ملف الامتثال قبل الحفظ.');
      nameInputRef.current?.focus();
      return;
    }
    try {
      const profile = createCustomComplianceProfile({
        id: editingProfile?.id,
        labelAr,
        shortLabelAr,
        descriptionAr,
        weights,
        warnPenalty,
        errorPenalty,
        forbiddenPhrasesRaw,
        customPhraseSeverity,
        guidanceNoteAr,
      });
      onSave(profile);
      onClose();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'تعذّر حفظ ملف الامتثال.');
    }
  };

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label={editingProfile ? 'تعديل ملف امتثال يدوي' : 'إضافة ملف امتثال يدوي'}
      data-testid="custom-compliance-modal"
      dir="rtl"
      className="fixed inset-0 z-[70] flex items-center justify-center p-3 sm:p-5 bg-black/55 backdrop-blur-[2px]"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-2xl max-h-[90vh] flex flex-col bg-[#F6F6F5] dark:bg-[#1B1B20] text-[#18181B] dark:text-white border border-[#D4D4D2] dark:border-[#34343D] rounded-none shadow-[0_24px_60px_-16px_rgba(0,0,0,0.45)] overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between gap-3 px-5 py-3.5 border-b border-[#DCDCD9] dark:border-[#2E2E36] bg-[#FFFFFF] dark:bg-[#222228] shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <ShieldCheck className="w-5 h-5 text-[#F40009] shrink-0" strokeWidth={2} aria-hidden="true" />
            <div className="min-w-0">
              <h2 className="text-[15px] font-extrabold leading-snug truncate">
                {editingProfile ? 'تعديل ملف الامتثال اليدوي' : 'إضافة ملف امتثال يدوي'}
              </h2>
              <p className="text-[11.5px] text-[#71717A] dark:text-[#A1A1AA] truncate">
                حدّد أوزان المعايير الخمسة والعبارات المحظورة الخاصة بغرفة تحريرك (يُحفظ محلياً).
              </p>
            </div>
          </div>
          <button
            type="button"
            data-testid="custom-compliance-close-btn"
            onClick={onClose}
            aria-label="إغلاق نافذة الامتثال اليدوي"
            className="post-press inline-flex items-center justify-center w-8 h-8 bg-transparent hover:bg-[#18181B] hover:text-white dark:hover:bg-white dark:hover:text-[#18181B] text-[#52525B] dark:text-[#A1A1AA] border-0 rounded-none cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Form Body */}
        <form onSubmit={handleSubmit} className="flex flex-col flex-1 min-h-0">
          <div className="flex-1 overflow-y-auto px-5 py-4 space-y-5">
            {errorMsg && (
              <div
                role="alert"
                className="px-3.5 py-2.5 text-[12.5px] font-semibold bg-[#FEF2F2] dark:bg-[#3A1619] border border-[#FECACA] dark:border-[#7F1D1D] text-[#B91C1C] dark:text-[#FCA5A5]"
              >
                {errorMsg}
              </div>
            )}

            {/* Names */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <label className="sm:col-span-2 flex flex-col gap-1.5">
                <span className="text-[12px] font-bold text-[#18181B] dark:text-white">
                  اسم ملف الامتثال <span className="text-[#F40009]">*</span>
                </span>
                <input
                  ref={nameInputRef}
                  type="text"
                  data-testid="custom-compliance-name-input"
                  value={labelAr}
                  onChange={(e) => {
                    setLabelAr(e.target.value);
                    if (errorMsg) setErrorMsg(null);
                  }}
                  maxLength={60}
                  placeholder="مثال: نشرة الطاقة والتصدير"
                  className="h-9 px-3 bg-[#FFFFFF] dark:bg-[#16161A] border border-[#D4D4D2] dark:border-[#34343D] rounded-none text-[13px] text-[#18181B] dark:text-white placeholder:text-[#71717A] focus:outline-none focus:border-[#18181B] dark:focus:border-white"
                />
              </label>

              <label className="flex flex-col gap-1.5">
                <span className="text-[12px] font-bold text-[#18181B] dark:text-white">
                  اسم مختصر للشريط
                </span>
                <input
                  type="text"
                  data-testid="custom-compliance-short-input"
                  value={shortLabelAr}
                  onChange={(e) => setShortLabelAr(e.target.value)}
                  maxLength={22}
                  placeholder="مثال: طاقة وتصدير"
                  className="h-9 px-3 bg-[#FFFFFF] dark:bg-[#16161A] border border-[#D4D4D2] dark:border-[#34343D] rounded-none text-[13px] text-[#18181B] dark:text-white placeholder:text-[#71717A] focus:outline-none focus:border-[#18181B] dark:focus:border-white"
                />
              </label>
            </div>

            <label className="flex flex-col gap-1.5">
              <span className="text-[12px] font-bold text-[#18181B] dark:text-white">
                وصف مختصر للنطاق التحريري
              </span>
              <input
                type="text"
                value={descriptionAr}
                onChange={(e) => setDescriptionAr(e.target.value)}
                maxLength={180}
                placeholder="ما الذي يركّز عليه هذا الملف أثناء تقييم المقال أو السكريبت؟"
                className="h-9 px-3 bg-[#FFFFFF] dark:bg-[#16161A] border border-[#D4D4D2] dark:border-[#34343D] rounded-none text-[13px] text-[#18181B] dark:text-white placeholder:text-[#71717A] focus:outline-none focus:border-[#18181B] dark:focus:border-white"
              />
            </label>

            {/* Weights */}
            <section className="space-y-3 pt-3 border-t border-[#DCDCD9] dark:border-[#2E2E36]">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <h3 className="text-[13px] font-extrabold">أوزان المعايير الخمسة (QA)</h3>
                  <span
                    className={`text-[11.5px] font-bold tabular-nums px-2 py-0.5 ${
                      weightSum === 100
                        ? 'bg-[#ECFDF5] dark:bg-[#142B22] text-[#047857] dark:text-[#34D399]'
                        : 'bg-[#FFFBEB] dark:bg-[#332610] text-[#B45309] dark:text-[#FCD34D]'
                    }`}
                  >
                    المجموع: {weightSum}%
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  {QUICK_TEMPLATES.map((tpl) => (
                    <button
                      key={tpl.id}
                      type="button"
                      onClick={() => applyTemplate(tpl.id)}
                      className="post-press h-7 px-2 text-[11px] font-semibold bg-[#EBEBEA] dark:bg-[#27272F] hover:bg-[#18181B] hover:text-white dark:hover:bg-white dark:hover:text-[#18181B] text-[#52525B] dark:text-[#D4D4D8] border-0 rounded-none cursor-pointer"
                    >
                      {tpl.label}
                    </button>
                  ))}
                  {weightSum !== 100 && (
                    <button
                      type="button"
                      data-testid="normalize-weights-btn"
                      onClick={handleNormalize}
                      className="post-press inline-flex items-center gap-1 h-7 px-2 text-[11px] font-bold bg-[#18181B] dark:bg-white text-white dark:text-[#18181B] border-0 rounded-none cursor-pointer"
                    >
                      <RotateCcw className="w-3 h-3" aria-hidden="true" />
                      <span>موازنة 100%</span>
                    </button>
                  )}
                </div>
              </div>

              <div className="space-y-2.5">
                {WEIGHT_FIELDS.map((field) => {
                  const val = weights[field.key];
                  const normalizedVal = previewNormalized[field.key];
                  return (
                    <div
                      key={field.key}
                      className="grid grid-cols-[1fr_auto] sm:grid-cols-[248px_1fr_72px] items-center gap-2 sm:gap-3 bg-[#FFFFFF] dark:bg-[#16161A] border border-[#E4E4E2] dark:border-[#2E2E36] px-3 py-2"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 text-[12px] font-bold">
                          <span dir="ltr" className="font-mono text-[10.5px] text-[#71717A] dark:text-[#A1A1AA] whitespace-nowrap shrink-0">
                            {field.code}
                          </span>
                          <span className="truncate">{field.label}</span>
                        </div>
                        <p className="text-[10.5px] text-[#71717A] dark:text-[#A1A1AA] truncate">
                          {field.hint}
                        </p>
                      </div>
                      <input
                        type="range"
                        min={0}
                        max={60}
                        step={5}
                        aria-label={field.label}
                        value={val}
                        onChange={(e) =>
                          setWeights((prev) => ({
                            ...prev,
                            [field.key]: Number(e.target.value),
                          }))
                        }
                        className="hidden sm:block w-full accent-[#F40009] cursor-pointer"
                      />
                      <div className="flex items-center justify-end gap-1">
                        <input
                          type="number"
                          min={0}
                          max={100}
                          aria-label={`وزن ${field.label}`}
                          value={val}
                          onChange={(e) =>
                            setWeights((prev) => ({
                              ...prev,
                              [field.key]: Math.max(0, Math.min(100, Number(e.target.value) || 0)),
                            }))
                          }
                          className="w-12 h-7 text-center text-[12px] font-bold tabular-nums bg-[#F6F6F5] dark:bg-[#222228] border border-[#D4D4D2] dark:border-[#34343D] rounded-none"
                        />
                        <span className="text-[11px] font-bold text-[#71717A] dark:text-[#A1A1AA]">%</span>
                      </div>
                      {weightSum !== 100 && (
                        <span className="col-span-full text-[10.5px] text-[#71717A] dark:text-[#A1A1AA] tabular-nums">
                          الوزن الفعلي عند الحفظ بعد التوازن التلقائي: {normalizedVal}%
                        </span>
                      )}
                    </div>
                  );
                })}
              </div>
            </section>

            {/* Penalties */}
            <section className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-3 border-t border-[#DCDCD9] dark:border-[#2E2E36]">
              <label className="flex flex-col gap-1">
                <span className="text-[12px] font-bold">
                  خصم كل تنبيه تحريري ({warnPenalty} نقطة)
                </span>
                <input
                  type="range"
                  min={1}
                  max={15}
                  value={warnPenalty}
                  onChange={(e) => setWarnPenalty(Number(e.target.value))}
                  className="w-full accent-[#D97706] cursor-pointer"
                />
              </label>

              <label className="flex flex-col gap-1">
                <span className="text-[12px] font-bold">
                  خصم كل تجاوز إلزامي ({errorPenalty} نقطة)
                </span>
                <input
                  type="range"
                  min={5}
                  max={35}
                  value={errorPenalty}
                  onChange={(e) => setErrorPenalty(Number(e.target.value))}
                  className="w-full accent-[#F40009] cursor-pointer"
                />
              </label>
            </section>

            {/* Custom Forbidden Phrases */}
            <section className="space-y-2.5 pt-3 border-t border-[#DCDCD9] dark:border-[#2E2E36]">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-[12.5px] font-extrabold">
                  عبارات محظورة خاصة بهذا الملف (اختياري)
                </span>
                <div className="inline-flex items-center border border-[#D4D4D2] dark:border-[#34343D] bg-[#FFFFFF] dark:bg-[#16161A]">
                  <button
                    type="button"
                    onClick={() => setCustomPhraseSeverity('warn')}
                    className={`h-7 px-2.5 text-[11px] font-bold border-0 rounded-none cursor-pointer ${
                      customPhraseSeverity === 'warn'
                        ? 'bg-[#D97706] text-white'
                        : 'text-[#52525B] dark:text-[#A1A1AA]'
                    }`}
                  >
                    تنبيه
                  </button>
                  <button
                    type="button"
                    onClick={() => setCustomPhraseSeverity('error')}
                    className={`h-7 px-2.5 text-[11px] font-bold border-0 rounded-none cursor-pointer ${
                      customPhraseSeverity === 'error'
                        ? 'bg-[#F40009] text-white'
                        : 'text-[#52525B] dark:text-[#A1A1AA]'
                    }`}
                  >
                    تجاوز إلزامي
                  </button>
                </div>
              </div>
              <textarea
                data-testid="custom-compliance-phrases-input"
                value={forbiddenPhrasesRaw}
                onChange={(e) => setForbiddenPhrasesRaw(e.target.value)}
                rows={3}
                placeholder={'عبارة واحدة في كل سطر أو مفصولة بفاصلة، مثال:\nمصادر سرية\nربما مؤكد'}
                className="w-full p-2.5 bg-[#FFFFFF] dark:bg-[#16161A] border border-[#D4D4D2] dark:border-[#34343D] rounded-none text-[12.5px] text-[#18181B] dark:text-white placeholder:text-[#71717A] focus:outline-none focus:border-[#18181B] dark:focus:border-white"
              />
              <input
                type="text"
                value={guidanceNoteAr}
                onChange={(e) => setGuidanceNoteAr(e.target.value)}
                maxLength={200}
                placeholder="ملاحظة الصياغة البديلة التي تظهر للمحرر عند رصد إحدى العبارات أعلاه (اختياري)"
                className="w-full h-9 px-3 bg-[#FFFFFF] dark:bg-[#16161A] border border-[#D4D4D2] dark:border-[#34343D] rounded-none text-[12.5px] text-[#18181B] dark:text-white placeholder:text-[#71717A] focus:outline-none focus:border-[#18181B] dark:focus:border-white"
              />
            </section>
          </div>

          {/* Footer */}
          <div className="flex items-center justify-between gap-3 px-5 py-3 border-t border-[#DCDCD9] dark:border-[#2E2E36] bg-[#FFFFFF] dark:bg-[#222228] shrink-0">
            <button
              type="button"
              onClick={onClose}
              className="post-press h-9 px-4 text-[12.5px] font-bold bg-[#EBEBEA] dark:bg-[#2C2C34] text-[#18181B] dark:text-white hover:bg-[#D4D4D2] dark:hover:bg-[#3A3A44] border-0 rounded-none cursor-pointer"
            >
              إلغاء
            </button>
            <button
              type="submit"
              data-testid="custom-compliance-save-btn"
              className="post-press inline-flex items-center gap-1.5 h-9 px-5 text-[12.5px] font-bold bg-[#18181B] dark:bg-white text-white dark:text-[#18181B] hover:bg-[#F40009] dark:hover:bg-[#F40009] dark:hover:text-white border-0 rounded-none cursor-pointer transition-colors"
            >
              <Plus className="w-4 h-4" strokeWidth={2.5} aria-hidden="true" />
              <span>{editingProfile ? 'حفظ التعديل وتفعيله' : 'إضافة الملف وتفعيله'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>,
    document.body,
  );
}
