import React from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ClipboardPaste,
  ExternalLink,
  Eye,
  EyeOff,
  Globe,
  Image as ImageIcon,
  Loader2,
  Plus,
  RefreshCw,
  Settings,
  ShieldCheck,
  Sparkles,
  Trash2,
  X,
  XCircle,
} from 'lucide-react';
import { isDesktopRuntime } from '../utils/apiBase';
import {
  BYOK_PRESETS,
  type ByokConfig,
  type ByokPresetOption,
  type ByokProfile,
} from '../utils/byokStorage';
import { useApiKeyConnection } from '../hooks/useApiKeyConnection';
import type {
  AiProviderSelection,
  CompatiblePresetOption,
  EnginePreferences,
  PublicAiProviderOption,
} from '../types/editorial';
import { PWAInstallButton } from './PWAInstallButton';
import { ByokCryptoVaultSection } from './engine-control/ByokCryptoVaultSection';
import { ConnectionsList } from './engine-control/ConnectionsList';
import { DriveSyncCard } from './engine-control/DriveSyncCard';
import { EnvKeysGuideTab } from './engine-control/EnvKeysGuideTab';
import { ModelPicker } from './engine-control/ModelPicker';
import { ProviderPresetGrid } from './engine-control/ProviderPresetGrid';
import { WorkspaceStorageCard } from './engine-control/WorkspaceStorageCard';
import { UpdateCheckerCard } from './UpdateCheckerCard';

interface EngineControlModalProps {
  open: boolean;
  initialPanel?: 'none' | 'vault' | 'guide';
  providers: PublicAiProviderOption[];
  compatiblePresets: CompatiblePresetOption[];
  hasCustomOpenAiBaseUrl?: boolean;
  preferences: EnginePreferences;
  onClose: () => void;
  onSavePreferences: (next: EnginePreferences) => void;
  onRefreshProviders: () => Promise<void>;
}

const FEATURED_PRESET_IDS = ['gemini', 'openrouter', 'groq', 'openai', 'anthropic'];

export function EngineControlModal({
  open,
  initialPanel = 'none',
  providers,
  preferences,
  onClose,
  onSavePreferences,
  onRefreshProviders,
}: EngineControlModalProps) {
  const [draft, setDraft] = React.useState<EnginePreferences>(preferences);
  const [modelDraft, setModelDraft] = React.useState('');
  const [showKey, setShowKey] = React.useState(false);
  const [showAllPlatforms, setShowAllPlatforms] = React.useState(false);
  const [showSaveLabel, setShowSaveLabel] = React.useState(false);
  const [profileLabel, setProfileLabel] = React.useState('');
  const [advancedOpen, setAdvancedOpen] = React.useState(false);
  const [extraPanel, setExtraPanel] = React.useState<'none' | 'vault' | 'guide'>('none');
  const [refreshing, setRefreshing] = React.useState(false);
  const [copiedId, setCopiedId] = React.useState<string | null>(null);

  const keyInputRef = React.useRef<HTMLInputElement>(null);
  const desktopMode = isDesktopRuntime();

  const configuredServerProvider = React.useMemo(
    () => providers.find((p) => p.configured) ?? null,
    [providers],
  );

  const activeServerTarget = React.useMemo(
    () =>
      draft.provider !== 'auto'
        ? providers.find((p) => p.id === draft.provider) ?? null
        : configuredServerProvider,
    [configuredServerProvider, draft.provider, providers],
  );

  const conn = useApiKeyConnection({
    active: open,
    preferredServerProviderId: activeServerTarget?.id,
    hasConfiguredServerProvider: Boolean(configuredServerProvider),
  });

  // Reset modal-local UI state when opened
  React.useEffect(() => {
    if (!open) return;
    setDraft(preferences);
    setShowKey(false);
    setShowAllPlatforms(false);
    setShowSaveLabel(false);
    setProfileLabel('');
    setAdvancedOpen(initialPanel !== 'none');
    setExtraPanel(initialPanel);
    setCopiedId(null);

    const serverTarget =
      preferences.provider !== 'auto'
        ? providers.find((p) => p.id === preferences.provider)
        : providers.find((p) => p.configured);

    if (conn.usingCustomKey && conn.byok.model.trim()) {
      setModelDraft(conn.byok.model.trim());
    } else if (serverTarget) {
      setModelDraft(
        preferences.modelOverrides[serverTarget.id] ?? serverTarget.model,
      );
    } else {
      setModelDraft(conn.byok.model.trim() || BYOK_PRESETS[0].defaultModel);
    }
    // Intentionally run on modal open / initialPanel change only
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, initialPanel]);

  // Keep modelDraft synchronized when auto-connect selects a better editorial model
  React.useEffect(() => {
    if (!open) return;
    if (conn.usingCustomKey && conn.byok.model.trim()) {
      setModelDraft(conn.byok.model.trim());
    }
  }, [open, conn.usingCustomKey, conn.byok.model]);

  React.useEffect(() => {
    if (!open) return;
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleEsc);
    return () => window.removeEventListener('keydown', handleEsc);
  }, [open, onClose]);

  if (!open) return null;

  const featuredPresets = FEATURED_PRESET_IDS.map((id) =>
    BYOK_PRESETS.find((p) => p.id === id),
  ).filter((p): p is ByokPresetOption => Boolean(p));

  const isSelectedOutsideFeatured =
    Boolean(conn.activePreset) &&
    !FEATURED_PRESET_IDS.includes(conn.activePreset!.id);

  const combinedModels = Array.from(
    new Set(
      [
        modelDraft.trim(),
        ...conn.discoveredModels,
        ...(conn.usingCustomKey || conn.activePreset
          ? conn.activePreset?.suggestedModels ?? []
          : []),
        ...(!conn.usingCustomKey && activeServerTarget
          ? [
              activeServerTarget.model,
              ...(activeServerTarget.suggestedModels ?? []),
            ]
          : []),
        ...(conn.usingCustomKey
          ? providers.find((p) => p.id === conn.byok.activeProvider)?.suggestedModels ?? []
          : []),
      ].filter(Boolean),
    ),
  );

  const handleKeyChange = (raw: string) => {
    const res = conn.applyKeyInput(raw);
    if (!raw.trim() && activeServerTarget) {
      setModelDraft(
        draft.modelOverrides[activeServerTarget.id] ?? activeServerTarget.model,
      );
      return;
    }
    if (res.nextModel) {
      setModelDraft(res.nextModel);
    }
  };

  const handlePaste = async () => {
    if (typeof navigator === 'undefined' || !navigator.clipboard?.readText) {
      conn.setStatus({
        ok: false,
        errorCode: 'bad_request',
        message: 'اضغط Ctrl+V داخل خانة المفتاح.',
      });
      keyInputRef.current?.focus();
      return;
    }
    try {
      const text = await navigator.clipboard.readText();
      if (!text.trim()) {
        conn.setStatus({
          ok: false,
          errorCode: 'missing_key',
          message: 'الحافظة فارغة.',
        });
        return;
      }
      handleKeyChange(text);
    } catch {
      conn.setStatus({
        ok: false,
        errorCode: 'bad_request',
        message: 'اضغط Ctrl+V داخل خانة المفتاح.',
      });
      keyInputRef.current?.focus();
    }
  };

  const handleSelectPreset = (preset: ByokPresetOption) => {
    conn.selectPreset(preset);
    setModelDraft(preset.defaultModel);
    if (preset.category === 'local') {
      setAdvancedOpen(true);
    }
  };

  const handleConnectClick = async () => {
    const res = await conn.connect({
      modelOverride: modelDraft,
      autoSaveProfile: true,
      profileLabel: profileLabel.trim() || undefined,
    });
    if (res?.ok && res.selectedModel) {
      setModelDraft(res.selectedModel);
    }
  };

  const handleSaveCustomProfile = () => {
    const saved = conn.saveCurrentProfile(profileLabel, modelDraft);
    if (!saved) return;
    setProfileLabel('');
    setShowSaveLabel(false);
    conn.setStatus({
      ok: true,
      errorCode: 'ok',
      message: `تم حفظ الاتصال باسم: ${saved}`,
    });
  };

  const handleActivateProfile = (profile: ByokProfile) => {
    const nextCfg = conn.applyProfile(profile);
    setModelDraft(nextCfg.model || conn.activePreset?.defaultModel || '');
    void conn.connect({ cfgOverride: nextCfg, modelOverride: nextCfg.model });
  };

  const handleRetestProfile = (profile: ByokProfile) => {
    const nextCfg = conn.applyProfile(profile);
    setModelDraft(nextCfg.model || '');
    void conn.connect({ cfgOverride: nextCfg, modelOverride: nextCfg.model });
  };

  const handleWipeAll = () => {
    conn.wipeAll();
    if (configuredServerProvider) {
      setModelDraft(
        draft.modelOverrides[configuredServerProvider.id] ??
          configuredServerProvider.model,
      );
    } else {
      setModelDraft(BYOK_PRESETS[0].defaultModel);
    }
  };

  const handleRefreshProviders = async () => {
    setRefreshing(true);
    try {
      await onRefreshProviders();
    } finally {
      setRefreshing(false);
    }
  };

  const handleCopyText = async (id: string, value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedId(id);
      window.setTimeout(() => setCopiedId(null), 1800);
    } catch {
      // Clipboard may be restricted
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanModel = modelDraft.trim();

    if (conn.usingCustomKey) {
      const nextByok: ByokConfig = {
        ...conn.byok,
        enabled: true,
        apiKey: conn.cleanKey,
        baseUrl: conn.byok.baseUrl.trim(),
        model: cleanModel,
      };
      conn.persistByok(nextByok);
      onSavePreferences(draft);
      onClose();
      return;
    }

    conn.persistByok({
      ...conn.byok,
      enabled: false,
      apiKey: '',
      model: cleanModel,
    });

    const nextOverrides = { ...draft.modelOverrides };
    if (activeServerTarget) {
      if (!cleanModel || cleanModel === activeServerTarget.model) {
        delete nextOverrides[activeServerTarget.id];
      } else {
        nextOverrides[activeServerTarget.id] = cleanModel;
      }
    }
    onSavePreferences({
      ...draft,
      modelOverrides: nextOverrides,
    });
    onClose();
  };

  return (
    <div
      className="post-backdrop-in fixed inset-0 z-50 flex items-center justify-center bg-[#18181B]/65 dark:bg-black/80 p-3 sm:p-5"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby="engine-control-modal-title"
      data-testid="engine-control-modal"
    >
      <form
        dir="rtl"
        onSubmit={handleSubmit}
        onClick={(e) => e.stopPropagation()}
        className="post-modal-in w-full max-w-[540px] max-h-[92vh] flex flex-col bg-[#F6F6F5] dark:bg-[#18181B] border border-[#E4E4E2] dark:border-[#2C2C33] overflow-hidden shadow-2xl"
      >
        {/* Header */}
        <div className="px-4 py-3 bg-white dark:bg-[#202024] border-b border-[#E4E4E2] dark:border-[#2C2C33] flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <Settings className="w-4 h-4 text-[#F40009] shrink-0" />
            <h2
              id="engine-control-modal-title"
              className="text-[13.5px] font-extrabold text-[#18181B] dark:text-white truncate"
            >
              إعدادات الذكاء والمفاتيح
            </h2>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق إعدادات الذكاء"
            data-testid="close-engine-control-btn"
            className="post-press border-0 inline-flex items-center justify-center w-7 h-7 bg-[#EBEBEA] dark:bg-[#313138] hover:bg-[#18181B] dark:hover:bg-white text-[#18181B] dark:text-white hover:text-white dark:hover:text-[#18181B] shrink-0"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto px-4 py-3.5 space-y-3.5">
          {/* Live Connection Status Card */}
          {conn.status ? (
            <div
              data-testid="byok-test-status"
              className={`px-3 py-2.5 border flex items-start gap-2.5 ${
                conn.status.ok
                  ? 'bg-[#ECFDF5] dark:bg-[#12261F] border-[#A7F3D0] dark:border-[#1E4738] text-[#065F46] dark:text-[#A7F3D0]'
                  : conn.status.errorCode === 'quota_exceeded' ||
                      conn.status.errorCode === 'model_unavailable'
                    ? 'bg-[#FFFBEB] dark:bg-[#272011] border-[#FDE68A] dark:border-[#594418] text-[#92400E] dark:text-[#FCD34D]'
                    : 'bg-[#FEF2F2] dark:bg-[#261618] border-[#FECACA] dark:border-[#522328] text-[#991B1B] dark:text-[#FCA5A5]'
              }`}
            >
              {conn.status.ok ? (
                <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-[#047857] dark:text-[#34D399]" />
              ) : conn.status.errorCode === 'quota_exceeded' ||
                conn.status.errorCode === 'model_unavailable' ? (
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              ) : (
                <XCircle className="w-4 h-4 shrink-0 mt-0.5" />
              )}
              <div className="min-w-0 flex-1 space-y-0.5">
                <div className="text-[11.5px] font-bold leading-snug">
                  {conn.status.message}
                </div>
                {(typeof conn.status.latencyMs === 'number' ||
                  (conn.status.ok && conn.status.modelsCount)) && (
                  <div className="flex flex-wrap items-center gap-2 text-[10px] opacity-85 tabular-nums">
                    {typeof conn.status.latencyMs === 'number' && (
                      <span dir="ltr" className="font-mono">
                        {conn.status.latencyMs}ms
                      </span>
                    )}
                    {conn.status.ok &&
                      typeof conn.status.modelsCount === 'number' &&
                      conn.status.modelsCount > 0 && (
                        <span>
                          {conn.status.modelsCount} نموذج تحريري جاهز
                        </span>
                      )}
                  </div>
                )}
              </div>
            </div>
          ) : conn.activeHealth?.status === 'verified' ? (
            <div className="px-3 py-2 bg-[#ECFDF5] dark:bg-[#12261F] border border-[#A7F3D0] dark:border-[#1E4738] flex items-center justify-between gap-2 text-[11px] text-[#065F46] dark:text-[#A7F3D0]">
              <div className="flex items-center gap-2 min-w-0">
                <CheckCircle2 className="w-4 h-4 text-[#047857] dark:text-[#34D399] shrink-0" />
                <span className="font-bold truncate">
                  متصل وموثّق:{' '}
                  {conn.usingCustomKey
                    ? conn.activePreset?.shortLabel ?? conn.byok.activeProvider
                    : configuredServerProvider?.label ?? 'الخادم'}
                </span>
              </div>
              {typeof conn.activeHealth.latencyMs === 'number' && (
                <span dir="ltr" className="font-mono text-[10px] opacity-85 shrink-0">
                  {conn.activeHealth.latencyMs}ms
                </span>
              )}
            </div>
          ) : (
            <div className="px-3 py-2 bg-[#ECFDF5]/70 dark:bg-[#12261F]/70 border border-[#A7F3D0]/80 dark:border-[#1E4738] flex items-center gap-2 text-[10.5px] text-[#065F46] dark:text-[#A7F3D0]">
              <ShieldCheck className="w-3.5 h-3.5 text-[#047857] dark:text-[#34D399] shrink-0" />
              <span className="leading-snug">
                محلي بالكامل وبلا تسجيل دخول — مفاتيحك تُحفظ في جهازك فقط ولا تُخزَّن على الخادم.
              </span>
            </div>
          )}

          {/* Step 1: Smart API Key Entry */}
          <div className="p-3 bg-white dark:bg-[#202024] border border-[#E4E4E2] dark:border-[#2C2C33] space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label
                htmlFor="simple-api-key-input"
                className="text-[12px] font-extrabold text-[#18181B] dark:text-white"
              >
                1. ألصق مفتاح API
              </label>
              {conn.activePreset?.keyHintUrl && (
                <a
                  href={conn.activePreset.keyHintUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-[10.5px] font-bold text-[#047857] dark:text-[#34D399] hover:underline"
                >
                  <span>{conn.activePreset.keyHintLabel}</span>
                  <ExternalLink className="w-2.5 h-2.5" />
                </a>
              )}
            </div>

            {/* Quick top 5 platforms + expandable full market */}
            <div className="flex flex-wrap items-center gap-1">
              {featuredPresets.map((preset) => {
                const selected = conn.activePreset?.id === preset.id;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => handleSelectPreset(preset)}
                    className={`h-6 px-2 text-[10px] font-bold border transition-colors ${
                      selected
                        ? 'bg-[#18181B] dark:bg-white text-white dark:text-[#18181B] border-[#18181B] dark:border-white'
                        : 'bg-[#F6F6F5] dark:bg-[#18181B] text-[#52525B] dark:text-[#D4D4D8] border-[#D4D4D2] dark:border-[#3F3F46] hover:text-[#18181B] dark:hover:text-white'
                    }`}
                  >
                    {preset.shortLabel}
                  </button>
                );
              })}
              <button
                type="button"
                data-testid="toggle-all-platforms-btn"
                onClick={() => setShowAllPlatforms((prev) => !prev)}
                className={`h-6 px-2 inline-flex items-center gap-1 text-[10px] font-bold border transition-colors ${
                  showAllPlatforms || isSelectedOutsideFeatured
                    ? 'bg-[#F40009]/10 text-[#F40009] border-[#F40009]/40'
                    : 'bg-transparent text-[#52525B] dark:text-[#A1A1AA] border-dashed border-[#D4D4D2] dark:border-[#3F3F46] hover:text-[#18181B] dark:hover:text-white'
                }`}
              >
                <span>
                  {isSelectedOutsideFeatured
                    ? conn.activePreset?.shortLabel
                    : `كل المنصات (${BYOK_PRESETS.length})`}
                </span>
                <ChevronDown
                  data-open={showAllPlatforms}
                  className="post-chevron w-3 h-3"
                />
              </button>
            </div>

            {showAllPlatforms && (
              <div className="pt-1 border-t border-[#E4E4E2] dark:border-[#2C2C33] space-y-1.5">
                <ProviderPresetGrid
                  selectedPresetId={conn.activePreset?.id}
                  onSelect={(preset) => {
                    handleSelectPreset(preset);
                    setShowAllPlatforms(false);
                  }}
                  columnsClassName="grid-cols-2 sm:grid-cols-3"
                  defaultFilter="all"
                />
                {conn.activePreset?.notesAr && (
                  <p className="text-[10px] leading-snug text-[#71717A] dark:text-[#A1A1AA]">
                    {conn.activePreset.notesAr}
                  </p>
                )}
              </div>
            )}

            {/* Key input row */}
            <div className="flex items-center gap-1">
              <input
                ref={keyInputRef}
                id="simple-api-key-input"
                data-testid="byok-api-key-input"
                type={showKey ? 'text' : 'password'}
                dir={conn.isLocalEndpoint && !conn.byok.apiKey ? 'rtl' : 'ltr'}
                autoComplete="off"
                spellCheck={false}
                value={conn.byok.apiKey}
                onChange={(e) => handleKeyChange(e.target.value)}
                placeholder={
                  conn.isLocalEndpoint
                    ? 'اختياري للنموذج المحلي (يعمل بلا مفتاح)'
                    : conn.activePreset?.keyPrefixHint ||
                      'AIza... / sk-or-... / gsk_... / sk-ant-... / sk-...'
                }
                className="flex-1 min-w-0 h-10 px-3 text-[12px] font-mono bg-[#F6F6F5] dark:bg-[#18181B] border border-[#D4D4D2] dark:border-[#3F3F46] text-[#18181B] dark:text-white focus:outline-none focus:border-[#18181B] dark:focus:border-white"
              />
              <button
                type="button"
                data-testid="byok-paste-btn"
                onClick={() => void handlePaste()}
                title="لصق المفتاح من الحافظة"
                aria-label="لصق المفتاح"
                className="post-press h-10 w-10 inline-flex items-center justify-center bg-[#EBEBEA] dark:bg-[#2E2E35] hover:bg-[#18181B] dark:hover:bg-white text-[#18181B] dark:text-white hover:text-white dark:hover:text-[#18181B] border-0 shrink-0"
              >
                <ClipboardPaste className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setShowKey((prev) => !prev)}
                title={showKey ? 'إخفاء المفتاح' : 'إظهار المفتاح'}
                aria-label={showKey ? 'إخفاء المفتاح' : 'إظهار المفتاح'}
                className="post-press h-10 w-10 inline-flex items-center justify-center bg-[#EBEBEA] dark:bg-[#2E2E35] hover:bg-[#DCDCD9] dark:hover:bg-[#3A3A44] text-[#18181B] dark:text-white border-0 shrink-0"
              >
                {showKey ? (
                  <EyeOff className="w-3.5 h-3.5" />
                ) : (
                  <Eye className="w-3.5 h-3.5" />
                )}
              </button>
              {conn.byok.apiKey && (
                <button
                  type="button"
                  onClick={() => handleKeyChange('')}
                  title="مسح المفتاح"
                  aria-label="مسح المفتاح"
                  className="post-press h-10 w-10 inline-flex items-center justify-center bg-[#EBEBEA] dark:bg-[#2E2E35] hover:bg-[#FEF2F2] dark:hover:bg-[#261618] text-[#52525B] hover:text-[#991B1B] dark:hover:text-[#FCA5A5] border-0 shrink-0"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 text-[10.5px] text-[#71717A] dark:text-[#A1A1AA]">
              {conn.connecting ? (
                <span className="inline-flex items-center gap-1.5 font-bold text-[#18181B] dark:text-white">
                  <Loader2 className="w-3 h-3 animate-spin" />
                  <span>جاري التحقق التلقائي وجلب النماذج...</span>
                </span>
              ) : conn.detectedPresetLabel ? (
                <span
                  data-testid="byok-detected-badge"
                  className="inline-flex items-center gap-1 font-bold text-[#047857] dark:text-[#34D399]"
                >
                  <Sparkles className="w-3 h-3 shrink-0" />
                  <span>تم التعرّف تلقائياً: {conn.detectedPresetLabel}</span>
                </span>
              ) : conn.usingCustomKey ? (
                <span className="font-semibold text-[#047857] dark:text-[#34D399]">
                  {conn.activePreset?.shortLabel ?? conn.byok.activeProvider}
                  {conn.isLocalEndpoint && !conn.cleanKey ? ' (محلي بلا مفتاح)' : ''}
                </span>
              ) : configuredServerProvider ? (
                <span>
                  يعمل الآن بمفتاح الخادم الافتراضي ({configuredServerProvider.label})
                </span>
              ) : (
                <span>
                  الصق المفتاح وسيتم التعرّف عليه وفحصه وجلب النماذج وحفظه تلقائياً.
                </span>
              )}

              {conn.usingCustomKey && !showSaveLabel && (
                <button
                  type="button"
                  onClick={() => setShowSaveLabel(true)}
                  className="inline-flex items-center gap-1 text-[10px] font-bold text-[#52525B] dark:text-[#A1A1AA] hover:text-[#18181B] dark:hover:text-white bg-transparent border-0 underline"
                >
                  <Plus className="w-2.5 h-2.5" />
                  <span>حفظ باسم مخصّص</span>
                </button>
              )}
            </div>

            {conn.usingCustomKey && showSaveLabel && (
              <div className="flex items-center gap-1.5 pt-1 border-t border-[#E4E4E2] dark:border-[#2C2C33]">
                <input
                  type="text"
                  data-testid="byok-profile-label-input"
                  value={profileLabel}
                  onChange={(e) => setProfileLabel(e.target.value)}
                  placeholder="اسم مختصر (مثل: Groq مجاني / مفتاح العمل)"
                  className="flex-1 min-w-0 h-7 px-2.5 text-[10.5px] bg-[#F6F6F5] dark:bg-[#18181B] border border-[#D4D4D2] dark:border-[#3F3F46] text-[#18181B] dark:text-white focus:outline-none"
                />
                <button
                  type="button"
                  data-testid="byok-save-profile-btn"
                  onClick={handleSaveCustomProfile}
                  className="post-press h-7 px-2.5 bg-[#18181B] dark:bg-white text-white dark:text-[#18181B] text-[10.5px] font-bold border-0 shrink-0"
                >
                  حفظ
                </button>
                <button
                  type="button"
                  onClick={() => setShowSaveLabel(false)}
                  aria-label="إلغاء التسمية"
                  className="h-7 w-7 inline-flex items-center justify-center bg-[#EBEBEA] dark:bg-[#2E2E35] text-[#52525B] dark:text-[#D4D4D8] border-0 shrink-0"
                >
                  <X className="w-3 h-3" />
                </button>
              </div>
            )}
          </div>

          {/* Step 2: Smart Curated Model Picker */}
          <div className="p-3 bg-white dark:bg-[#202024] border border-[#E4E4E2] dark:border-[#2C2C33]">
            <ModelPicker
              label="2. اختر النموذج"
              value={modelDraft}
              models={combinedModels}
              discovering={conn.discoveringModels}
              discoveredCount={conn.discoveredModels.length}
              canRefresh={conn.usingCustomKey || Boolean(activeServerTarget?.configured)}
              placeholder={
                conn.activePreset?.defaultModel ||
                activeServerTarget?.model ||
                'gemini-2.5-flash'
              }
              onChange={(nextModel) => {
                setModelDraft(nextModel);
                if (conn.usingCustomKey) {
                  conn.setByok((prev) => ({ ...prev, model: nextModel }));
                }
              }}
              onRefresh={() =>
                void conn.fetchModelsOnly({
                  force: true,
                  serverProviderId: activeServerTarget?.id,
                })
              }
            />
          </div>

          {/* Step 3: Saved Verified Connections */}
          {conn.byok.profiles.length > 0 && (
            <ConnectionsList
              profiles={conn.byok.profiles}
              healthMap={conn.healthMap}
              activeProvider={conn.byok.activeProvider}
              activeBaseUrl={conn.byok.baseUrl}
              activeApiKey={conn.byok.apiKey}
              busy={conn.connecting}
              onActivate={handleActivateProfile}
              onRetest={handleRetestProfile}
              onDelete={conn.deleteProfile}
            />
          )}

          {/* Collapsible Advanced Options */}
          <div className="pt-1 border-t border-[#E4E4E2] dark:border-[#2C2C33]">
            <button
              type="button"
              data-testid="byok-advanced-toggle"
              aria-expanded={advancedOpen}
              onClick={() => setAdvancedOpen((prev) => !prev)}
              className="w-full py-1.5 flex items-center justify-between text-[11px] font-bold text-[#52525B] dark:text-[#A1A1AA] hover:text-[#18181B] dark:hover:text-white bg-transparent border-0"
            >
              <span>إعدادات متقدمة والتخزين المحلي</span>
              <ChevronDown
                data-open={advancedOpen}
                className="post-chevron w-3.5 h-3.5"
              />
            </button>

            <div data-open={advancedOpen} className="post-accordion">
              <div className="post-accordion-inner">
                <div className="pt-2.5 space-y-3">
                  {/* Base URL */}
                  <div className="space-y-1">
                    <label
                      htmlFor="byok-base-url"
                      className="text-[10.5px] font-bold text-[#52525B] dark:text-[#A1A1AA] block"
                    >
                      عنوان الخادم (Base URL) — لأي مزوّد متوافق مع OpenAI أو محلي
                    </label>
                    <input
                      id="byok-base-url"
                      data-testid="byok-base-url-input"
                      type="url"
                      dir="ltr"
                      value={conn.byok.baseUrl}
                      onChange={(e) =>
                        conn.setByok((prev) => ({ ...prev, baseUrl: e.target.value }))
                      }
                      placeholder="https://api.openai.com/v1"
                      className="w-full h-8 px-2.5 text-[11px] font-mono bg-white dark:bg-[#202024] border border-[#D4D4D2] dark:border-[#3F3F46] text-[#18181B] dark:text-white focus:outline-none focus:border-[#18181B] dark:focus:border-white"
                    />
                  </div>

                  {/* Server provider override */}
                  {!conn.usingCustomKey && providers.some((p) => p.configured) && (
                    <div className="space-y-1">
                      <label
                        htmlFor="server-provider-select"
                        className="text-[10.5px] font-bold text-[#52525B] dark:text-[#A1A1AA] block"
                      >
                        مزوّد الخادم
                      </label>
                      <select
                        id="server-provider-select"
                        value={draft.provider}
                        onChange={(e) => {
                          const next = e.target.value as AiProviderSelection;
                          setDraft((prev) => ({ ...prev, provider: next }));
                          const target =
                            next !== 'auto'
                              ? providers.find((p) => p.id === next)
                              : configuredServerProvider;
                          if (target) {
                            setModelDraft(
                              draft.modelOverrides[target.id] ?? target.model,
                            );
                          }
                        }}
                        className="w-full h-8 px-2.5 text-[11px] font-semibold bg-white dark:bg-[#202024] border border-[#D4D4D2] dark:border-[#3F3F46] text-[#18181B] dark:text-white"
                      >
                        <option value="auto">تلقائي (Auto)</option>
                        {providers
                          .filter((p) => p.configured)
                          .map((p) => (
                            <option key={p.id} value={p.id}>
                              {p.label}
                            </option>
                          ))}
                      </select>
                    </div>
                  )}

                  {/* Compact Editorial Defaults */}
                  <div className="space-y-1.5">
                    <div className="text-[10.5px] font-bold text-[#52525B] dark:text-[#A1A1AA]">
                      الافتراضيات عند بدء مقال
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() =>
                          setDraft((prev) => ({
                            ...prev,
                            defaultArticleFormat:
                              prev.defaultArticleFormat === 'clean'
                                ? 'audited'
                                : 'clean',
                          }))
                        }
                        className="h-7 px-2.5 text-[10.5px] font-bold bg-white dark:bg-[#202024] border border-[#D4D4D2] dark:border-[#3F3F46] text-[#18181B] dark:text-white"
                      >
                        العرض: {draft.defaultArticleFormat === 'clean' ? 'نشر صافي' : 'بتدقيق الوثائق'}
                      </button>
                      <button
                        type="button"
                        aria-pressed={draft.defaultWebSearch}
                        onClick={() =>
                          setDraft((prev) => ({
                            ...prev,
                            defaultWebSearch: !prev.defaultWebSearch,
                          }))
                        }
                        className={`h-7 px-2.5 inline-flex items-center gap-1 text-[10.5px] font-bold border ${
                          draft.defaultWebSearch
                            ? 'bg-[#18181B] dark:bg-white text-white dark:text-[#18181B] border-[#18181B] dark:border-white'
                            : 'bg-white dark:bg-[#202024] text-[#52525B] dark:text-[#A1A1AA] border-[#D4D4D2] dark:border-[#3F3F46]'
                        }`}
                      >
                        <Globe className="w-3 h-3" />
                        <span>بحث ويب</span>
                      </button>
                      <button
                        type="button"
                        aria-pressed={draft.defaultIncludeImages}
                        onClick={() =>
                          setDraft((prev) => ({
                            ...prev,
                            defaultIncludeImages: !prev.defaultIncludeImages,
                          }))
                        }
                        className={`h-7 px-2.5 inline-flex items-center gap-1 text-[10.5px] font-bold border ${
                          draft.defaultIncludeImages
                            ? 'bg-[#18181B] dark:bg-white text-white dark:text-[#18181B] border-[#18181B] dark:border-white'
                            : 'bg-white dark:bg-[#202024] text-[#52525B] dark:text-[#A1A1AA] border-[#D4D4D2] dark:border-[#3F3F46]'
                        }`}
                      >
                        <ImageIcon className="w-3 h-3" />
                        <span>صور</span>
                      </button>
                    </div>
                  </div>

                  {/* Secondary utility actions */}
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1.5 border-t border-[#E4E4E2] dark:border-[#2C2C33]">
                    <div className="flex flex-wrap items-center gap-2.5">
                      <button
                        type="button"
                        onClick={() =>
                          setExtraPanel((p) => (p === 'vault' ? 'none' : 'vault'))
                        }
                        className="text-[10.5px] font-bold text-[#52525B] dark:text-[#A1A1AA] hover:text-[#18181B] dark:hover:text-white underline bg-transparent border-0"
                      >
                        التشفير والتخزين المحلي
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setExtraPanel((p) => (p === 'guide' ? 'none' : 'guide'))
                        }
                        className="text-[10.5px] font-bold text-[#52525B] dark:text-[#A1A1AA] hover:text-[#18181B] dark:hover:text-white underline bg-transparent border-0"
                      >
                        دليل الخادم
                      </button>
                      <button
                        type="button"
                        data-testid="refresh-providers-btn"
                        disabled={refreshing}
                        onClick={() => void handleRefreshProviders()}
                        className="inline-flex items-center gap-1 text-[10.5px] font-bold text-[#52525B] dark:text-[#A1A1AA] hover:text-[#18181B] dark:hover:text-white bg-transparent border-0"
                      >
                        <RefreshCw
                          className={`w-2.5 h-2.5 ${refreshing ? 'animate-spin' : ''}`}
                        />
                        <span>تحديث</span>
                      </button>
                    </div>

                    {(conn.byok.apiKey || conn.byok.profiles.length > 0) && (
                      <button
                        type="button"
                        data-testid="byok-wipe-all-btn"
                        onClick={handleWipeAll}
                        className="inline-flex items-center gap-1 text-[10.5px] font-bold text-[#991B1B] dark:text-[#FCA5A5] hover:underline bg-transparent border-0"
                      >
                        <Trash2 className="w-3 h-3" />
                        <span>مسح الكل</span>
                      </button>
                    )}
                  </div>

                  {extraPanel === 'vault' && (
                    <div className="space-y-2.5 pt-1">
                      <WorkspaceStorageCard />
                      <ByokCryptoVaultSection
                        currentApiKey={conn.byok.apiKey}
                        currentMeta={{
                          provider: conn.byok.activeProvider,
                          baseUrl: conn.byok.baseUrl,
                          model: modelDraft.trim() || conn.byok.model,
                        }}
                        onUnlockPayload={(payload) => {
                          conn.applyUnlockedVault(payload);
                          if (payload.model) setModelDraft(payload.model);
                        }}
                        onClearPlainKey={() => conn.clearPlainKey(conn.byok.apiKey)}
                      />
                      {!desktopMode && (
                        <details className="bg-white dark:bg-[#202024] border border-[#E4E4E2] dark:border-[#2C2C33]">
                          <summary className="px-3 py-2 text-[10.5px] font-bold text-[#52525B] dark:text-[#A1A1AA] cursor-pointer hover:text-[#18181B] dark:hover:text-white">
                            مزامنة Google Drive الاختيارية (للويب فقط)
                          </summary>
                          <div className="border-t border-[#E4E4E2] dark:border-[#2C2C33]">
                            <DriveSyncCard />
                          </div>
                        </details>
                      )}
                    </div>
                  )}

                  {extraPanel === 'guide' && (
                    <div className="pt-1">
                      <EnvKeysGuideTab
                        providers={providers}
                        copiedId={copiedId}
                        onCopyText={(id, val) => void handleCopyText(id, val)}
                      />
                    </div>
                  )}

                  <UpdateCheckerCard variant="card" />
                  <PWAInstallButton />
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="px-4 py-2.5 bg-white dark:bg-[#202024] border-t border-[#E4E4E2] dark:border-[#2C2C33] flex items-center justify-between gap-2 shrink-0">
          <button
            type="button"
            data-testid="byok-test-models-btn"
            disabled={conn.connecting}
            onClick={() => void handleConnectClick()}
            className="post-press border-0 h-8 px-3 inline-flex items-center gap-1.5 text-[11px] font-bold text-[#18181B] dark:text-white bg-[#EBEBEA] dark:bg-[#313138] hover:bg-[#DCDCD9] dark:hover:bg-[#3D3D46] disabled:opacity-50"
          >
            {conn.connecting ? (
              <Loader2 className="w-3 h-3 animate-spin" />
            ) : (
              <RefreshCw className="w-3 h-3" />
            )}
            <span>فحص وتفعيل</span>
          </button>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={onClose}
              className="post-press border-0 h-8 px-3 text-[11px] font-bold text-[#18181B] dark:text-white bg-[#EBEBEA] dark:bg-[#313138] hover:bg-[#DCDCD9] dark:hover:bg-[#3D3D46]"
            >
              إلغاء
            </button>
            <button
              type="submit"
              data-testid="save-engine-control-btn"
              className="post-press border-0 h-8 px-4 text-[11px] font-bold text-white bg-[#F40009] hover:bg-[#D60008]"
            >
              حفظ
            </button>
          </div>
        </div>
      </form>
    </div>
  );
}
