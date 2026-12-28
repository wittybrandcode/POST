import React from 'react';
import { createPortal } from 'react-dom';
import {
  Check,
  ChevronDown,
  Download,
  Pencil,
  Plus,
  Scale,
  Search,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  COMPLIANCE_PROFILE_CATEGORIES,
  type ComplianceProfileDefinition,
  type ComplianceProfileId,
} from '../../utils/complianceAuditor';
import {
  COMPLIANCE_PROFILES_UPDATED_EVENT,
  exportCustomComplianceProfilesJson,
  importCustomComplianceProfilesJson,
  loadCustomComplianceProfiles,
  mergeCustomComplianceProfiles,
  saveCustomComplianceProfiles,
} from '../../utils/complianceProfilesStorage';
import { CustomComplianceModal } from './CustomComplianceModal';

interface ComplianceProfilePickerProps {
  value: ComplianceProfileId;
  activeProfile: ComplianceProfileDefinition;
  profiles: readonly ComplianceProfileDefinition[];
  disabled?: boolean;
  onSelect: (id: ComplianceProfileId) => void;
  onSaveCustom: (profile: ComplianceProfileDefinition) => void;
  onDeleteCustom: (id: string) => void;
  triggerLabelOverride?: string;
  triggerClassName?: string;
  testId?: string;
  menuTestId?: string;
  compact?: boolean;
}

interface PanelCoords {
  top: number;
  left: number;
  width: number;
  maxHeight: number;
  direction: 'down' | 'up';
  isMobile: boolean;
}

const CATEGORY_SHORT_WEIGHT_LABELS: readonly {
  key: keyof ComplianceProfileDefinition['weights'];
  label: string;
}[] = [
  { key: 'redline', label: 'سيادة' },
  { key: 'lexicon', label: 'معجم' },
  { key: 'accuracy', label: 'دقة' },
  { key: 'independence', label: 'استقلال' },
  { key: 'craft', label: 'صنعة' },
];

function summarizeTopWeights(profile: ComplianceProfileDefinition): string {
  return [...CATEGORY_SHORT_WEIGHT_LABELS]
    .sort((a, b) => profile.weights[b.key] - profile.weights[a.key])
    .slice(0, 2)
    .map((item) => `${item.label} ${profile.weights[item.key]}%`)
    .join(' · ');
}

export function ComplianceProfilePicker({
  value,
  activeProfile,
  profiles,
  disabled = false,
  onSelect,
  onSaveCustom,
  onDeleteCustom,
  triggerLabelOverride,
  triggerClassName = '',
  testId = 'compliance-profile-trigger',
  menuTestId = 'compliance-profile-menu',
  compact = false,
}: ComplianceProfilePickerProps) {
  const [open, setOpen] = React.useState(false);
  const [searchQuery, setSearchQuery] = React.useState('');
  const [modalOpen, setModalOpen] = React.useState(false);
  const [editingProfile, setEditingProfile] =
    React.useState<ComplianceProfileDefinition | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = React.useState<string | null>(null);
  const [coords, setCoords] = React.useState<PanelCoords | null>(null);
  const [ioNotice, setIoNotice] = React.useState<{
    kind: 'success' | 'error';
    message: string;
  } | null>(null);

  const triggerRef = React.useRef<HTMLButtonElement | null>(null);
  const panelRef = React.useRef<HTMLDivElement | null>(null);
  const searchInputRef = React.useRef<HTMLInputElement | null>(null);
  const importInputRef = React.useRef<HTMLInputElement | null>(null);

  const customProfiles = React.useMemo(
    () => profiles.filter((p) => p.isCustom && p.id.startsWith('custom_')),
    [profiles],
  );

  const filteredProfiles = React.useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return profiles;
    return profiles.filter(
      (p) =>
        p.labelAr.toLowerCase().includes(q) ||
        p.shortLabelAr.toLowerCase().includes(q) ||
        p.descriptionAr.toLowerCase().includes(q) ||
        p.id.toLowerCase().includes(q),
    );
  }, [profiles, searchQuery]);

  const groupedSections = React.useMemo(() => {
    return COMPLIANCE_PROFILE_CATEGORIES.map((cat) => ({
      ...cat,
      items: filteredProfiles.filter((p) => p.categoryId === cat.id),
    })).filter((g) => g.items.length > 0);
  }, [filteredProfiles]);

  const computeCoords = React.useCallback((): PanelCoords => {
    const viewportW = window.innerWidth;
    const viewportH = window.innerHeight;
    const isMobile = viewportW < 640;
    if (isMobile) {
      return {
        top: 0,
        left: 0,
        width: viewportW,
        maxHeight: Math.round(viewportH * 0.82),
        direction: 'up',
        isMobile: true,
      };
    }

    const rect = triggerRef.current?.getBoundingClientRect() ?? {
      top: 120,
      bottom: 160,
      right: viewportW - 24,
      left: viewportW - 220,
      width: 200,
    };
    const margin = 12;
    const width = Math.min(460, viewportW - margin * 2);
    let left = rect.right - width;
    if (left < margin) left = margin;
    if (left + width > viewportW - margin) {
      left = Math.max(margin, viewportW - width - margin);
    }

    const spaceBelow = viewportH - rect.bottom - margin;
    const spaceAbove = rect.top - margin;
    const openUp = spaceBelow < 420 && spaceAbove > spaceBelow;
    const available = Math.max(260, openUp ? spaceAbove : spaceBelow);
    const maxHeight = Math.min(520, available);

    return {
      top: openUp ? rect.top : rect.bottom + 4,
      left,
      width,
      maxHeight,
      direction: openUp ? 'up' : 'down',
      isMobile: false,
    };
  }, []);

  const closeMenu = React.useCallback((returnFocus = false) => {
    setOpen(false);
    setSearchQuery('');
    setConfirmDeleteId(null);
    if (returnFocus) {
      window.requestAnimationFrame(() => triggerRef.current?.focus());
    }
  }, []);

  React.useEffect(() => {
    if (!open) {
      setCoords(null);
      return;
    }
    const update = () => setCoords(computeCoords());
    update();

    window.requestAnimationFrame(() => {
      searchInputRef.current?.focus({ preventScroll: true });
    });

    const onMouseDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (
        !triggerRef.current?.contains(target) &&
        !panelRef.current?.contains(target)
      ) {
        closeMenu(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        closeMenu(true);
      }
    };
    window.addEventListener('resize', update);
    window.addEventListener('scroll', update, true);
    document.addEventListener('mousedown', onMouseDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('resize', update);
      window.removeEventListener('scroll', update, true);
      document.removeEventListener('mousedown', onMouseDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open, computeCoords, closeMenu]);

  const handleOpenCreateModal = () => {
    setEditingProfile(null);
    closeMenu(false);
    setModalOpen(true);
  };

  const handleOpenEditModal = (profile: ComplianceProfileDefinition) => {
    setEditingProfile(profile);
    closeMenu(false);
    setModalOpen(true);
  };

  const showIoNotice = React.useCallback(
    (kind: 'success' | 'error', message: string) => {
      setIoNotice({ kind, message });
      window.setTimeout(() => {
        setIoNotice((prev) => (prev?.message === message ? null : prev));
      }, 4500);
    },
    [],
  );

  const handleExportProfiles = () => {
    if (customProfiles.length === 0) {
      showIoNotice('error', 'لا توجد ملفات امتثال مخصّصة لتصديرها بعد.');
      return;
    }
    try {
      const json = exportCustomComplianceProfilesJson(customProfiles);
      const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = 'post-compliance-profiles.json';
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);
      showIoNotice(
        'success',
        `تم تصدير ${customProfiles.length} ملف امتثال مخصّص.`,
      );
    } catch {
      showIoNotice('error', 'تعذّر إنشاء ملف التصدير.');
    }
  };

  const handleImportProfilesChange = async (
    e: React.ChangeEvent<HTMLInputElement>,
  ) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const raw = await file.text();
      const result = importCustomComplianceProfilesJson(raw);
      if (!result.ok) {
        showIoNotice('error', result.error);
        return;
      }
      const merged = mergeCustomComplianceProfiles(
        loadCustomComplianceProfiles(),
        result.profiles,
      );
      saveCustomComplianceProfiles(merged);
      window.dispatchEvent(new CustomEvent(COMPLIANCE_PROFILES_UPDATED_EVENT));
      showIoNotice(
        'success',
        `تم استيراد ${result.profiles.length} ملف امتثال ودمجه محلياً.`,
      );
    } catch {
      showIoNotice('error', 'تعذّر قراءة الملف المحدّد.');
    }
  };

  return (
    <div className="relative inline-flex items-center shrink-0">
      <button
        ref={triggerRef}
        type="button"
        data-testid={testId}
        disabled={disabled}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label={`ملف الامتثال: ${activeProfile.labelAr}`}
        title={`ملف الامتثال النشط: ${activeProfile.labelAr} — ${activeProfile.descriptionAr}`}
        onClick={() => setOpen((prev) => !prev)}
        className={`post-press inline-flex items-center justify-between gap-1.5 rounded-none border-0 font-semibold whitespace-nowrap focus:outline-none disabled:opacity-55 disabled:cursor-not-allowed cursor-pointer ${
          compact ? 'h-8 px-2.5 text-[12px] max-w-[12rem]' : 'h-9 px-2.5 text-[13px] max-w-[11.5rem]'
        } ${
          open
            ? 'bg-[#F40009] text-white hover:bg-[#D60008]'
            : activeProfile.isCustom && !triggerLabelOverride
              ? 'bg-[#18181B] dark:bg-white text-white dark:text-[#18181B] hover:opacity-90'
              : 'bg-transparent text-[#18181B] dark:text-white hover:bg-[#FFFFFF] dark:hover:bg-[#313138]'
        } ${triggerClassName}`}
      >
        <span className="inline-flex items-center gap-1.5 min-w-0">
          <Scale className="w-4 h-4 shrink-0" strokeWidth={2} aria-hidden="true" />
          <span className="truncate">
            {triggerLabelOverride ?? activeProfile.shortLabelAr}
          </span>
        </span>
        <ChevronDown
          aria-hidden="true"
          className={`w-3.5 h-3.5 shrink-0 post-chevron ${
            open ? 'rotate-180 text-white' : ''
          }`}
        />
      </button>

      {open &&
        coords &&
        createPortal(
          <>
            {coords.isMobile && (
              <div
                aria-hidden="true"
                onClick={() => closeMenu(false)}
                className="fixed inset-0 z-40 bg-black/50"
              />
            )}
            <div
              ref={panelRef}
              role="dialog"
              aria-modal={coords.isMobile ? 'true' : undefined}
              aria-label="اختيار ملف الامتثال أو إضافة امتثال يدوي"
              data-testid={menuTestId}
              dir="rtl"
              style={
                coords.isMobile
                  ? { maxHeight: `${coords.maxHeight}px` }
                  : {
                      position: 'fixed',
                      left: `${coords.left}px`,
                      width: `${coords.width}px`,
                      maxHeight: `${coords.maxHeight}px`,
                      ...(coords.direction === 'down'
                        ? { top: `${coords.top}px` }
                        : { bottom: `${window.innerHeight - coords.top + 4}px` }),
                    }
              }
              className={`${
                coords.isMobile
                  ? 'fixed inset-x-0 bottom-0 z-50 flex flex-col border-t border-[#DCDCD9] dark:border-[#34343D]'
                  : `z-50 flex flex-col border border-[#DCDCD9] dark:border-[#34343D] shadow-[0_14px_34px_-10px_rgba(24,24,27,0.28)] dark:shadow-[0_16px_38px_-10px_rgba(0,0,0,0.72)] ${
                      coords.direction === 'down'
                        ? 'post-menu-pop-down'
                        : 'post-menu-pop-up'
                    }`
              } bg-[#F6F6F5] dark:bg-[#18181B] text-[#18181B] dark:text-white rounded-none overflow-hidden`}
            >
              {/* Header */}
              <div className="flex items-center justify-between gap-2 px-3.5 py-2.5 border-b border-[#DCDCD9] dark:border-[#2E2E35] shrink-0">
                <div className="flex items-center gap-2 text-[12.5px] font-extrabold min-w-0">
                  <Scale className="w-4 h-4 text-[#F40009] shrink-0" strokeWidth={2} aria-hidden="true" />
                  <span className="truncate">ملف الامتثال</span>
                  <span className="text-[#71717A] dark:text-[#A1A1AA] font-semibold tabular-nums">
                    · {profiles.length} ملفاً
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => closeMenu(true)}
                  aria-label="إغلاق قائمة الامتثال"
                  className="post-press inline-flex items-center justify-center w-7 h-7 bg-transparent hover:bg-[#18181B] hover:text-white dark:hover:bg-white dark:hover:text-[#18181B] text-[#52525B] dark:text-[#A1A1AA] border-0 rounded-none cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* Search */}
              <div className="px-3.5 py-2 border-b border-[#DCDCD9] dark:border-[#2E2E35] shrink-0 bg-[#FFFFFF] dark:bg-[#202024]">
                <div className="flex items-center gap-2">
                  <Search className="w-3.5 h-3.5 text-[#71717A] dark:text-[#A1A1AA] shrink-0" aria-hidden="true" />
                  <input
                    ref={searchInputRef}
                    type="search"
                    data-testid="compliance-search-input"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="ابحث (مثال: عاجل، قانوني، اقتصادي، عدالة، صحة…)"
                    className="w-full h-7 bg-transparent text-[12.5px] text-[#18181B] dark:text-white placeholder:text-[#71717A] focus:outline-none"
                  />
                </div>
              </div>

              {/* List */}
              <div
                role="listbox"
                aria-label="ملفات الامتثال المتاحة"
                className="flex-1 min-h-0 overflow-y-auto divide-y divide-[#DCDCD9] dark:divide-[#2E2E35]"
              >
                {groupedSections.length === 0 ? (
                  <div className="px-4 py-8 text-center text-[12.5px] text-[#71717A] dark:text-[#A1A1AA]">
                    لا يوجد ملف امتثال مطابق لبحثك «{searchQuery}».
                  </div>
                ) : (
                  groupedSections.map((group) => (
                    <section key={group.id}>
                      <div className="sticky top-0 z-10 px-3.5 py-1.5 text-[10.5px] font-extrabold text-[#52525B] dark:text-[#A1A1AA] bg-[#EBEBEA] dark:bg-[#232329] border-b border-[#DCDCD9] dark:border-[#2E2E35] flex items-center justify-between">
                        <span>{group.labelAr}</span>
                        <span className="tabular-nums opacity-75">{group.items.length}</span>
                      </div>
                      <div className="divide-y divide-[#E6E6E3] dark:divide-[#26262D]">
                        {group.items.map((profile) => {
                          const isSelected = profile.id === value;
                          const isConfirmingDelete = confirmDeleteId === profile.id;
                          return (
                            <div
                              key={profile.id}
                              className={`flex items-stretch transition-colors ${
                                isSelected
                                  ? 'bg-[#F40009] text-white'
                                  : 'bg-transparent text-[#18181B] dark:text-white hover:bg-[#FFFFFF] dark:hover:bg-[#26262D]'
                              }`}
                            >
                              <button
                                type="button"
                                role="option"
                                aria-selected={isSelected}
                                data-testid={`compliance-option-${profile.id}`}
                                onClick={() => {
                                  onSelect(profile.id);
                                  closeMenu(true);
                                }}
                                className="flex-1 min-w-0 px-3.5 py-2 text-right flex flex-col gap-0.5 border-0 rounded-none bg-transparent cursor-pointer focus:outline-none"
                              >
                                <div className="flex items-center justify-between gap-2">
                                  <span className="text-[12.5px] font-bold truncate inline-flex items-center gap-1.5">
                                    {isSelected && (
                                      <Check className="w-3.5 h-3.5 shrink-0" strokeWidth={2.5} aria-hidden="true" />
                                    )}
                                    <span>{profile.labelAr}</span>
                                  </span>
                                  <span
                                    className={`text-[10.5px] font-semibold tabular-nums shrink-0 ${
                                      isSelected
                                        ? 'text-white/90'
                                        : 'text-[#71717A] dark:text-[#A1A1AA]'
                                    }`}
                                  >
                                    {summarizeTopWeights(profile)}
                                  </span>
                                </div>
                                <span
                                  className={`text-[11px] line-clamp-1 ${
                                    isSelected
                                      ? 'text-white/85'
                                      : 'text-[#52525B] dark:text-[#A1A1AA]'
                                  }`}
                                >
                                  {profile.descriptionAr}
                                  {profile.forbiddenPhrases && profile.forbiddenPhrases.length > 0
                                    ? ` · (${profile.forbiddenPhrases.length} عبارة محظورة)`
                                    : ''}
                                </span>
                              </button>

                              {profile.isCustom && (
                                <div
                                  className={`flex items-center shrink-0 border-r ${
                                    isSelected
                                      ? 'border-white/25'
                                      : 'border-[#E6E6E3] dark:border-[#2E2E35]'
                                  }`}
                                >
                                  {isConfirmingDelete ? (
                                    <div
                                      role="alertdialog"
                                      aria-label="تأكيد حذف ملف الامتثال"
                                      className="flex items-center gap-1 px-2"
                                    >
                                      <button
                                        type="button"
                                        data-testid={`confirm-delete-compliance-${profile.id}`}
                                        onClick={() => {
                                          onDeleteCustom(profile.id);
                                          setConfirmDeleteId(null);
                                        }}
                                        className="h-6 px-2 text-[10.5px] font-bold bg-[#18181B] text-white border-0 rounded-none cursor-pointer"
                                      >
                                        حذف
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => setConfirmDeleteId(null)}
                                        className={`h-6 px-1.5 text-[10.5px] font-bold bg-transparent border-0 rounded-none cursor-pointer ${
                                          isSelected ? 'text-white' : 'text-[#52525B] dark:text-[#A1A1AA]'
                                        }`}
                                      >
                                        إلغاء
                                      </button>
                                    </div>
                                  ) : (
                                    <>
                                      <button
                                        type="button"
                                        data-testid={`edit-compliance-${profile.id}`}
                                        aria-label={`تعديل ${profile.labelAr}`}
                                        onClick={() => handleOpenEditModal(profile)}
                                        className={`w-8 h-full inline-flex items-center justify-center bg-transparent border-0 rounded-none cursor-pointer ${
                                          isSelected
                                            ? 'text-white hover:bg-[#D60008]'
                                            : 'text-[#71717A] dark:text-[#A1A1AA] hover:text-[#18181B] dark:hover:text-white'
                                        }`}
                                      >
                                        <Pencil className="w-3.5 h-3.5" />
                                      </button>
                                      <button
                                        type="button"
                                        data-testid={`delete-compliance-${profile.id}`}
                                        aria-label={`حذف ${profile.labelAr}`}
                                        onClick={() => setConfirmDeleteId(profile.id)}
                                        className={`w-8 h-full inline-flex items-center justify-center bg-transparent border-0 rounded-none cursor-pointer ${
                                          isSelected
                                            ? 'text-white hover:bg-[#D60008]'
                                            : 'text-[#71717A] dark:text-[#A1A1AA] hover:text-[#F40009]'
                                        }`}
                                      >
                                        <Trash2 className="w-3.5 h-3.5" />
                                      </button>
                                    </>
                                  )}
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    </section>
                  ))
                )}
              </div>

              {/* Footer: Add Custom Profile + JSON Export/Import */}
              <div className="p-2.5 border-t border-[#DCDCD9] dark:border-[#2E2E35] bg-[#FFFFFF] dark:bg-[#202024] shrink-0 space-y-2">
                {ioNotice && (
                  <p
                    role="status"
                    data-testid="compliance-io-status"
                    className={`text-[11.5px] font-semibold px-2.5 py-1.5 border ${
                      ioNotice.kind === 'success'
                        ? 'bg-[#ECFDF5] dark:bg-[#14251F] border-[#A7F3D0] dark:border-[#234A3B] text-[#065F46] dark:text-[#A7F3D0]'
                        : 'bg-[#FEF2F2] dark:bg-[#2A1618] border-[#FECACA] dark:border-[#5C2228] text-[#B91C1C] dark:text-[#FCA5A5]'
                    }`}
                  >
                    {ioNotice.message}
                  </p>
                )}

                <button
                  type="button"
                  data-testid="open-custom-compliance-modal-btn"
                  onClick={handleOpenCreateModal}
                  className="post-press w-full h-9 px-3 inline-flex items-center justify-center gap-2 text-[12.5px] font-bold bg-[#18181B] dark:bg-white text-white dark:text-[#18181B] hover:bg-[#F40009] dark:hover:bg-[#F40009] dark:hover:text-white border-0 rounded-none cursor-pointer transition-colors focus-visible:outline-2 focus-visible:outline-[#F40009]"
                >
                  <Plus className="w-4 h-4" strokeWidth={2.5} aria-hidden="true" />
                  <span>إضافة ملف امتثال يدوي</span>
                </button>

                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    data-testid="export-custom-compliance-btn"
                    onClick={handleExportProfiles}
                    className="post-press h-8 px-2.5 inline-flex items-center justify-center gap-1.5 text-[11.5px] font-bold bg-[#F4F4F2] dark:bg-[#2A2A32] text-[#18181B] dark:text-white hover:bg-[#E7E7E4] dark:hover:bg-[#34343E] border-0 rounded-none cursor-pointer focus-visible:outline-2 focus-visible:outline-[#F40009]"
                  >
                    <Download className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    <span>تصدير JSON</span>
                  </button>
                  <button
                    type="button"
                    data-testid="import-custom-compliance-btn"
                    onClick={() => importInputRef.current?.click()}
                    className="post-press h-8 px-2.5 inline-flex items-center justify-center gap-1.5 text-[11.5px] font-bold bg-[#F4F4F2] dark:bg-[#2A2A32] text-[#18181B] dark:text-white hover:bg-[#E7E7E4] dark:hover:bg-[#34343E] border-0 rounded-none cursor-pointer focus-visible:outline-2 focus-visible:outline-[#F40009]"
                  >
                    <Upload className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    <span>استيراد JSON</span>
                  </button>
                  <input
                    ref={importInputRef}
                    type="file"
                    accept="application/json,.json"
                    data-testid="import-custom-compliance-input"
                    aria-label="استيراد ملفات الامتثال المخصّصة بصيغة JSON"
                    onChange={(e) => void handleImportProfilesChange(e)}
                    className="hidden"
                  />
                </div>
              </div>
            </div>
          </>,
          document.body,
        )}

      <CustomComplianceModal
        open={modalOpen}
        editingProfile={editingProfile}
        onClose={() => {
          setModalOpen(false);
          setEditingProfile(null);
        }}
        onSave={onSaveCustom}
      />
    </div>
  );
}
