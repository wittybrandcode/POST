import React from 'react';
import {
  Compass,
  Cpu,
  Feather,
  Globe,
  Image as ImageIcon,
  Loader2,
  Paperclip,
  ShieldCheck,
} from 'lucide-react';
import type {
  AiProviderSelection,
  ComposerIntent,
  EditorialAngle,
  EditorialMode,
  PublicAiProviderOption,
} from '../../types/editorial';
import type {
  EditorialModeOption,
  SecondaryControlConfig,
} from '../../utils/editorialRules';
import type {
  ComplianceProfileDefinition,
  ComplianceProfileId,
} from '../../utils/complianceAuditor';
import { ComplianceProfilePicker } from './ComplianceProfilePicker';
import { ComposerAttachMenu } from './ComposerAttachMenu';
import {
  ComposerDropdown,
  type ComposerDropdownGroup,
} from './ComposerDropdown';
import { EditorialModePicker } from './EditorialModePicker';

interface ComposerToolbarProps {
  centeredEntryMode: boolean;
  composerIntent: ComposerIntent;
  onChangeComposerIntent: (intent: ComposerIntent) => void;
  activeComplianceProfileId: ComplianceProfileId;
  activeComplianceProfile: ComplianceProfileDefinition;
  complianceProfiles: readonly ComplianceProfileDefinition[];
  onSelectComplianceProfile: (id: ComplianceProfileId) => void;
  onSaveCustomComplianceProfile: (profile: ComplianceProfileDefinition) => void;
  onDeleteCustomComplianceProfile: (id: string) => void;
  mode: EditorialMode;
  activeModeOption: EditorialModeOption;
  angle: EditorialAngle;
  secondaryConfig: SecondaryControlConfig;
  providers: PublicAiProviderOption[];
  selectedProvider: AiProviderSelection;
  composerLocked: boolean;
  enableWebSearch: boolean;
  includeImages: boolean;
  uploadingFiles: boolean;
  attachmentsCount: number;
  maxAttachments: number;
  attachMenuOpen: boolean;
  attachMenuPos: {
    top: number;
    left: number;
    direction: 'down' | 'up';
  } | null;
  linkInputOpen: boolean;
  attachBtnRef: React.RefObject<HTMLButtonElement | null>;
  attachMenuRef: React.RefObject<HTMLDivElement | null>;
  customAngleInputRef: React.RefObject<HTMLInputElement | null>;
  onModeChange: (mode: EditorialMode) => void;
  onAngleChange: (angle: EditorialAngle) => void;
  onProviderChange?: (provider: AiProviderSelection) => void;
  onToggleWebSearch: () => void;
  onToggleIncludeImages: () => void;
  onToggleAttachMenu: () => void;
  onSelectLocalFile: () => void;
  onToggleLinkInput: () => void;
}

export function ComposerToolbar({
  centeredEntryMode,
  composerIntent,
  onChangeComposerIntent,
  activeComplianceProfileId,
  activeComplianceProfile,
  complianceProfiles,
  onSelectComplianceProfile,
  onSaveCustomComplianceProfile,
  onDeleteCustomComplianceProfile,
  mode,
  activeModeOption,
  angle,
  secondaryConfig,
  providers,
  selectedProvider,
  composerLocked,
  enableWebSearch,
  includeImages,
  uploadingFiles,
  attachmentsCount,
  maxAttachments,
  attachMenuOpen,
  attachMenuPos,
  linkInputOpen,
  attachBtnRef,
  attachMenuRef,
  customAngleInputRef,
  onModeChange,
  onAngleChange,
  onProviderChange,
  onToggleWebSearch,
  onToggleIncludeImages,
  onToggleAttachMenu,
  onSelectLocalFile,
  onToggleLinkInput,
}: ComposerToolbarProps) {
  const angleGroups = React.useMemo<ComposerDropdownGroup[]>(
    () =>
      secondaryConfig.groups.map((group) => ({
        label: group.label,
        options: group.options.map((opt) => ({
          value: opt.value,
          label: opt.label,
          hint: opt.hint,
        })),
      })),
    [secondaryConfig],
  );

  const activeAngleOption =
    secondaryConfig.options.find((opt) => opt.value === angle) ??
    secondaryConfig.options[0];
  const activeAngleLabel = activeAngleOption?.label ?? '';

  const configuredProviders = React.useMemo(
    () => providers.filter((p) => p.configured),
    [providers],
  );

  const providerGroups = React.useMemo<ComposerDropdownGroup[]>(
    () => [
      {
        label: 'المحركات المتاحة',
        options: [
          { value: 'auto', label: 'المحرك: تلقائي' },
          ...configuredProviders.map((p) => ({
            value: p.id,
            label: `${p.label} (${p.model})`,
          })),
        ],
      },
    ],
    [configuredProviders],
  );

  const activeProviderLabel =
    selectedProvider === 'auto'
      ? 'المحرك: تلقائي'
      : (() => {
          const found = configuredProviders.find(
            (p) => p.id === selectedProvider,
          );
          return found ? `${found.label} (${found.model})` : 'المحرك: تلقائي';
        })();

  return (
    <div
      data-testid="composer-toolbar"
      className={`flex flex-nowrap items-center justify-between gap-2 overflow-x-auto sm:overflow-visible bg-[#EBEBEA] dark:bg-[#27272C] shrink-0 px-3 py-2.5 ${
        centeredEntryMode
          ? 'post-reveal-up border-t border-[#D4D4D2] dark:border-[#34343D]'
          : ''
      }`}
    >
      <div className="flex flex-nowrap items-center gap-2 min-w-0 flex-1 overflow-x-auto sm:overflow-visible [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        {/* Crisp Write / Audit Intent Toggle */}
        <div
          role="radiogroup"
          aria-label="نوع العملية في المحرر"
          data-testid="composer-intent-toggle"
          className="inline-flex items-center bg-[#DEDEDA] dark:bg-[#1E1E24] p-[2px] shrink-0"
        >
          <button
            type="button"
            role="radio"
            aria-checked={composerIntent === 'write'}
            data-testid="intent-write-btn"
            disabled={composerLocked}
            onClick={() => onChangeComposerIntent('write')}
            className={`inline-flex items-center gap-1.5 h-8 px-2.5 text-[12px] font-bold border-0 rounded-none transition-colors cursor-pointer whitespace-nowrap disabled:opacity-50 ${
              composerIntent === 'write'
                ? 'bg-[#FFFFFF] dark:bg-[#31313A] text-[#18181B] dark:text-white'
                : 'bg-transparent text-[#52525B] dark:text-[#A1A1AA] hover:text-[#18181B] dark:hover:text-white'
            }`}
          >
            <Feather className="w-3.5 h-3.5 shrink-0" strokeWidth={2} aria-hidden="true" />
            <span>كتابة</span>
          </button>
          <button
            type="button"
            role="radio"
            aria-checked={composerIntent === 'audit'}
            data-testid="intent-audit-btn"
            disabled={composerLocked}
            onClick={() => onChangeComposerIntent('audit')}
            className={`inline-flex items-center gap-1.5 h-8 px-2.5 text-[12px] font-bold border-0 rounded-none transition-colors cursor-pointer whitespace-nowrap disabled:opacity-50 ${
              composerIntent === 'audit'
                ? 'bg-[#18181B] dark:bg-white text-white dark:text-[#18181B]'
                : 'bg-transparent text-[#52525B] dark:text-[#A1A1AA] hover:text-[#18181B] dark:hover:text-white'
            }`}
          >
            <ShieldCheck className="w-3.5 h-3.5 shrink-0" strokeWidth={2} aria-hidden="true" />
            <span>تحليل نص</span>
          </button>
        </div>

        {composerIntent === 'audit' ? (
          <>
            <div
              className="post-btn-pop shrink-0"
              style={{ animationDelay: '30ms' }}
            >
              <ComplianceProfilePicker
                value={activeComplianceProfileId}
                activeProfile={activeComplianceProfile}
                profiles={complianceProfiles}
                disabled={composerLocked}
                onSelect={onSelectComplianceProfile}
                onSaveCustom={onSaveCustomComplianceProfile}
                onDeleteCustom={onDeleteCustomComplianceProfile}
              />
            </div>
            <span
              data-testid="audit-mode-hint"
              className="text-[12px] text-[#52525B] dark:text-[#A1A1AA] leading-snug whitespace-nowrap truncate"
            >
              فحص فوري مقابل 80 حارساً ومواد الدستور (لا يتطلب مفتاح API)
            </span>
          </>
        ) : (
          <>
            <div
              className="post-btn-pop shrink-0"
              style={{ animationDelay: '30ms' }}
            >
              <EditorialModePicker
                value={mode}
                activeModeOption={activeModeOption}
                disabled={composerLocked}
                onSelect={onModeChange}
              />
            </div>

            <div
              className="post-btn-pop shrink-0"
              style={{ animationDelay: '75ms' }}
            >
              <ComposerDropdown
                id="editorial-angle-select"
                testId="editorial-angle-trigger"
                menuTestId="editorial-angle-menu"
                ariaLabel={secondaryConfig.ariaLabel}
                title={
                  activeAngleOption?.hint
                    ? `${secondaryConfig.ariaLabel}: ${activeAngleOption.hint}`
                    : secondaryConfig.ariaLabel
                }
                value={angle}
                displayLabel={activeAngleLabel}
                icon={<Compass className="w-4 h-4" strokeWidth={2} />}
                groups={angleGroups}
                showGroupLabels={angleGroups.length > 1 || angleGroups[0]?.options.length > 1}
                showHints
                disabled={secondaryConfig.disabled || composerLocked}
                accent={angle === 'custom' && !secondaryConfig.disabled}
                triggerClassName="min-w-[7.5rem] max-w-[11.5rem] font-semibold whitespace-nowrap"
                minMenuWidth={304}
                maxMenuHeight={460}
                onSelect={(nextVal) => {
                  const nextAngle = nextVal as EditorialAngle;
                  onAngleChange(nextAngle);
                  if (nextAngle === 'custom') {
                    window.requestAnimationFrame(() => {
                      customAngleInputRef.current?.focus();
                    });
                  }
                }}
              />
            </div>

            <div
              className="post-btn-pop shrink-0"
              style={{ animationDelay: '105ms' }}
            >
              <ComplianceProfilePicker
                value={activeComplianceProfileId}
                activeProfile={activeComplianceProfile}
                profiles={complianceProfiles}
                disabled={composerLocked}
                onSelect={onSelectComplianceProfile}
                onSaveCustom={onSaveCustomComplianceProfile}
                onDeleteCustom={onDeleteCustomComplianceProfile}
              />
            </div>

            {configuredProviders.length > 1 && onProviderChange && (
              <div
                className="post-btn-pop shrink-0"
                style={{ animationDelay: '130ms' }}
              >
                <ComposerDropdown
                  id="ai-provider-select"
                  testId="ai-provider-select"
                  menuTestId="ai-provider-menu"
                  ariaLabel="محرك الذكاء الاصطناعي المهيأ على الخادم"
                  value={selectedProvider}
                  displayLabel={activeProviderLabel}
                  icon={<Cpu className="w-4 h-4" strokeWidth={2} />}
                  groups={providerGroups}
                  disabled={composerLocked}
                  triggerClassName="max-w-[12rem] font-semibold"
                  minMenuWidth={240}
                  maxMenuHeight={260}
                  onSelect={(nextVal) =>
                    onProviderChange(nextVal as AiProviderSelection)
                  }
                />
              </div>
            )}
          </>
        )}
      </div>

      <div className="flex items-center gap-0 shrink-0">
        <button
          type="button"
          data-testid="toggle-web-search-btn"
          disabled={composerLocked}
          onClick={onToggleWebSearch}
          aria-pressed={enableWebSearch}
          aria-label="بحث حي في الويب"
          title="تفعيل البحث الحي في الويب وتحليل الروابط المرفقة"
          style={{ animationDelay: '50ms' }}
          className={`post-btn-pop post-press inline-flex items-center justify-center w-9 h-9 rounded-none border-0 shrink-0 disabled:opacity-50 disabled:cursor-not-allowed ${
            enableWebSearch
              ? 'bg-[#18181B] dark:bg-white text-white dark:text-[#18181B] hover:bg-[#3F3F46] dark:hover:bg-[#E4E4E7]'
              : 'bg-transparent text-[#52525B] dark:text-[#A1A1AA] hover:bg-[#FFFFFF] dark:hover:bg-[#313138] hover:text-[#18181B] dark:hover:text-white'
          }`}
        >
          <Globe
            className="w-[18px] h-[18px] shrink-0"
            strokeWidth={2}
            aria-hidden="true"
          />
        </button>

        <button
          type="button"
          data-testid="toggle-include-images-btn"
          disabled={composerLocked}
          onClick={onToggleIncludeImages}
          aria-pressed={includeImages}
          aria-label="صور من الإنترنت"
          title="تضمين صور موثقة من الإنترنت"
          style={{ animationDelay: '90ms' }}
          className={`post-btn-pop post-press inline-flex items-center justify-center w-9 h-9 rounded-none border-0 shrink-0 disabled:opacity-50 disabled:cursor-not-allowed ${
            includeImages
              ? 'bg-[#18181B] dark:bg-white text-white dark:text-[#18181B] hover:bg-[#3F3F46] dark:hover:bg-[#E4E4E7]'
              : 'bg-transparent text-[#52525B] dark:text-[#A1A1AA] hover:bg-[#FFFFFF] dark:hover:bg-[#313138] hover:text-[#18181B] dark:hover:text-white'
          }`}
        >
          <ImageIcon
            className="w-[18px] h-[18px] shrink-0"
            strokeWidth={2}
            aria-hidden="true"
          />
        </button>

        <div className="relative shrink-0">
          <button
            ref={attachBtnRef}
            type="button"
            data-testid="attach-document-btn"
            disabled={composerLocked || uploadingFiles}
            onClick={onToggleAttachMenu}
            aria-haspopup="menu"
            aria-expanded={attachMenuOpen}
            aria-label={
              attachmentsCount > 0
                ? `خيارات الإرفاق (${attachmentsCount})`
                : 'خيارات الإرفاق: رابط أو ملف محلي'
            }
            title="إرفاق رابط أو ملف محلي"
            style={{ animationDelay: '130ms' }}
            className={`post-btn-pop post-press relative inline-flex items-center justify-center w-9 h-9 rounded-none border-0 shrink-0 ${
              attachMenuOpen || linkInputOpen || attachmentsCount > 0
                ? 'bg-[#18181B] dark:bg-white text-white dark:text-[#18181B] hover:bg-[#3F3F46] dark:hover:bg-[#E4E4E7]'
                : 'bg-transparent text-[#52525B] dark:text-[#A1A1AA] hover:bg-[#FFFFFF] dark:hover:bg-[#313138] hover:text-[#18181B] dark:hover:text-white'
            } disabled:opacity-50 disabled:cursor-not-allowed`}
          >
            {uploadingFiles ? (
              <Loader2
                className="w-[18px] h-[18px] animate-spin shrink-0"
                aria-hidden="true"
              />
            ) : (
              <Paperclip
                className={`w-[18px] h-[18px] shrink-0 post-chevron ${
                  attachMenuOpen ? '-rotate-45' : ''
                }`}
                strokeWidth={2}
                aria-hidden="true"
              />
            )}
            {attachmentsCount > 0 && (
              <span
                key={attachmentsCount}
                aria-hidden="true"
                className="post-btn-pop absolute -top-1 -left-1 min-w-[16px] h-4 px-1 inline-flex items-center justify-center bg-[#18181B] text-white text-[10px] font-bold leading-none tabular-nums"
              >
                {attachmentsCount}
              </span>
            )}
          </button>

          {attachMenuOpen && attachMenuPos && (
            <ComposerAttachMenu
              menuRef={attachMenuRef}
              position={attachMenuPos}
              disabledLocalFile={attachmentsCount >= maxAttachments}
              linkInputOpen={linkInputOpen}
              onSelectLocalFile={onSelectLocalFile}
              onToggleLinkInput={onToggleLinkInput}
            />
          )}
        </div>
      </div>
    </div>
  );
}
