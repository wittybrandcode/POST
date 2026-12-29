import React from 'react';
import {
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
  Trash2,
  X,
  XCircle,
} from 'lucide-react';
import {
  buildAuthorizedHeaders,
  notifyAccessGateRequired,
} from '../utils/accessGate';
import { isDesktopRuntime, resolveApiUrl } from '../utils/apiBase';
import {
  BYOK_MAX_PROFILES,
  BYOK_PRESETS,
  buildByokHeadersFromConfig,
  clearByokConfig,
  createEmptyByokConfig,
  detectProviderFromApiKey,
  findByokPreset,
  isByokConfigActive,
  isLocalByokBaseUrl,
  loadByokConfig,
  saveByokConfig,
  shouldPreservePresetOnDetect,
  sortModelsFreeFirst,
  type ByokConfig,
  type ByokPresetOption,
  type ByokProfile,
} from '../utils/byokStorage';
import { formatDiagnosticArabic } from '../utils/errorDiagnostics';
import type {
  AiProviderSelection,
  CompatiblePresetOption,
  EnginePreferences,
  PublicAiProviderOption,
} from '../types/editorial';
import { PWAInstallButton } from './PWAInstallButton';
import { EnvKeysGuideTab } from './engine-control/EnvKeysGuideTab';
import { ByokCryptoVaultSection } from './engine-control/ByokCryptoVaultSection';
import { DriveSyncCard } from './engine-control/DriveSyncCard';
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

export function EngineControlModal({
  open,
  initialPanel = 'none',
  providers,
  preferences,
  onClose,
  onSavePreferences,
  onRefreshProviders,
}: EngineControlModalProps) {
  const [byok, setByok] = React.useState<ByokConfig>(() => loadByokConfig());
  const [draft, setDraft] = React.useState<EnginePreferences>(preferences);
  const [showKey, setShowKey] = React.useState(false);
  const [advancedOpen, setAdvancedOpen] = React.useState(false);
  const [extraPanel, setExtraPanel] = React.useState<'none' | 'vault' | 'guide'>('none');
  const [detectedPresetLabel, setDetectedPresetLabel] = React.useState<string | null>(null);
  const [discoveredModels, setDiscoveredModels] = React.useState<string[]>([]);
  const [modelDraft, setModelDraft] = React.useState('');
  const [profileLabel, setProfileLabel] = React.useState('');
  const [testing, setTesting] = React.useState(false);
  const [refreshing, setRefreshing] = React.useState(false);
  const [copiedId, setCopiedId] = React.useState<string | null>(null);
  const [status, setStatus] = React.useState<{
    ok: boolean;
    message: string;
    latencyMs?: number;
  } | null>(null);

  const keyInputRef = React.useRef<HTMLInputElement>(null);
  const desktopMode = isDesktopRuntime();

  const configuredServerProvider = React.useMemo(
    () => providers.find((p) => p.configured) ?? null,
    [providers],
  );

  React.useEffect(() => {
    if (!open) return;
    const loadedByok = loadByokConfig();
    setByok(loadedByok);
    setDraft(preferences);
    setShowKey(false);
    setAdvancedOpen(initialPanel !== 'none');
    setExtraPanel(initialPanel);
    setDetectedPresetLabel(null);
    setDiscoveredModels([]);
    setProfileLabel('');
    setStatus(null);
    setCopiedId(null);

    const activeServerProvider =
      preferences.provider !== 'auto'
        ? providers.find((p) => p.id === preferences.provider)
        : providers.find((p) => p.configured);

    if (loadedByok.model.trim() && isByokConfigActive(loadedByok)) {
      setModelDraft(loadedByok.model.trim());
    } else if (activeServerProvider) {
      setModelDraft(
        preferences.modelOverrides[activeServerProvider.id] ??
          activeServerProvider.model,
      );
    } else {
      setModelDraft(loadedByok.model.trim() || BYOK_PRESETS[0].defaultModel);
    }
  }, [open, initialPanel, preferences, providers]);

  React.useEffect(() => {
    if (!open) return;
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleEsc);
    return () => window.removeEventListener('keydown', handleEsc);
  }, [open, onClose]);

  if (!open) return null;

  const activePreset: ByokPresetOption | undefined = findByokPreset(
    byok.activeProvider,
    byok.baseUrl,
  );

  const isLocalEndpoint = isLocalByokBaseUrl(byok.baseUrl);
  const usingCustomKey = Boolean(byok.apiKey.trim()) || isLocalEndpoint;

  const activeServerTarget =
    draft.provider !== 'auto'
      ? providers.find((p) => p.id === draft.provider)
      : configuredServerProvider;

  const suggestionSet = new Set<string>(sortModelsFreeFirst(discoveredModels));
  if (usingCustomKey || activePreset) {
    for (const m of sortModelsFreeFirst(activePreset?.suggestedModels ?? [])) {
      suggestionSet.add(m);
    }
    const matchingProvider = providers.find((p) => p.id === byok.activeProvider);
    for (const m of matchingProvider?.suggestedModels ?? []) suggestionSet.add(m);
  } else if (activeServerTarget) {
    suggestionSet.add(activeServerTarget.model);
    for (const m of activeServerTarget.suggestedModels ?? []) suggestionSet.add(m);
  } else {
    for (const m of BYOK_PRESETS[0].suggestedModels) suggestionSet.add(m);
  }
  const modelSuggestions = Array.from(suggestionSet).filter(Boolean);

  const applyKeyValue = (rawValue: string) => {
    const trimmed = rawValue.trim();
    setStatus(null);

    if (!trimmed) {
      setDetectedPresetLabel(null);
      setDiscoveredModels([]);
      setByok((prev) => ({
        ...prev,
        apiKey: '',
        enabled: isLocalEndpoint,
      }));
      if (activeServerTarget) {
        setModelDraft(
          draft.modelOverrides[activeServerTarget.id] ?? activeServerTarget.model,
        );
      }
      return;
    }

    const detected = detectProviderFromApiKey(trimmed);
    const keepCurrent = shouldPreservePresetOnDetect(activePreset?.id, detected?.id);

    if (detected && !keepCurrent) {
      const switched = activePreset?.id !== detected.id;
      if (switched) setDiscoveredModels([]);
      setDetectedPresetLabel(detected.shortLabel);
      const nextModel = switched
        ? detected.defaultModel
        : modelDraft.trim() || detected.defaultModel;
      setModelDraft(nextModel);
      setByok((prev) => ({
        ...prev,
        enabled: true,
        apiKey: trimmed,
        activeProvider: detected.provider,
        baseUrl: detected.baseUrl,
        model: nextModel,
      }));
      return;
    }

    setDetectedPresetLabel(null);
    setByok((prev) => ({
      ...prev,
      enabled: true,
      apiKey: trimmed,
    }));
  };

  const handlePaste = async () => {
    if (typeof navigator === 'undefined' || !navigator.clipboard?.readText) {
      setStatus({ ok: false, message: 'اضغط Ctrl+V داخل خانة المفتاح.' });
      keyInputRef.current?.focus();
      return;
    }
    try {
      const text = await navigator.clipboard.readText();
      if (!text.trim()) {
        setStatus({ ok: false, message: 'الحافظة فارغة.' });
        return;
      }
      applyKeyValue(text);
    } catch {
      setStatus({ ok: false, message: 'اضغط Ctrl+V داخل خانة المفتاح.' });
      keyInputRef.current?.focus();
    }
  };

  const handleSelectPreset = (preset: ByokPresetOption) => {
    setDiscoveredModels([]);
    setDetectedPresetLabel(null);
    setStatus(null);
    setModelDraft(preset.defaultModel);
    setByok((prev) => ({
      ...prev,
      enabled: Boolean(prev.apiKey.trim()) || !preset.requiresKey,
      activeProvider: preset.provider,
      baseUrl: preset.baseUrl,
      model: preset.defaultModel,
    }));
  };

  const handleSaveProfile = () => {
    const cleanKey = byok.apiKey.trim();
    const cleanBase = byok.baseUrl.trim();
    if (!cleanKey && !isLocalByokBaseUrl(cleanBase)) return;

    const label =
      profileLabel.trim() ||
      activePreset?.shortLabel ||
      `${byok.activeProvider}`;
    const newProfile: ByokProfile = {
      id: `byok_${Date.now()}`,
      label,
      provider: byok.activeProvider,
      apiKey: cleanKey,
      baseUrl: cleanBase || undefined,
      model: modelDraft.trim() || activePreset?.defaultModel || undefined,
      updatedAt: Date.now(),
    };
    const nextProfiles = [newProfile, ...byok.profiles].slice(0, BYOK_MAX_PROFILES);
    const nextByok: ByokConfig = {
      ...byok,
      enabled: true,
      apiKey: cleanKey,
      baseUrl: cleanBase,
      model: newProfile.model ?? '',
      profiles: nextProfiles,
    };
    setByok(nextByok);
    saveByokConfig(nextByok);
    setProfileLabel('');
    setStatus({ ok: true, message: `تم حفظ المفتاح في القائمة السريعة: ${label}` });
  };

  const handleApplyProfile = (profile: ByokProfile) => {
    setDiscoveredModels([]);
    setDetectedPresetLabel(null);
    setStatus({ ok: true, message: `تم التبديل إلى: ${profile.label}` });
    const nextModel = profile.model ?? '';
    setModelDraft(nextModel);
    const nextByok: ByokConfig = {
      ...byok,
      enabled: true,
      activeProvider: profile.provider,
      apiKey: profile.apiKey,
      baseUrl: profile.baseUrl ?? '',
      model: nextModel,
    };
    setByok(nextByok);
    saveByokConfig(nextByok);
  };

  const handleDeleteProfile = (id: string) => {
    const nextProfiles = byok.profiles.filter((p) => p.id !== id);
    const nextByok: ByokConfig = { ...byok, profiles: nextProfiles };
    setByok(nextByok);
    saveByokConfig(nextByok);
  };

  const handleTestConnection = async () => {
    setTesting(true);
    setStatus(null);
    try {
      if (usingCustomKey) {
        const tempCfg: ByokConfig = {
          ...byok,
          enabled: true,
          model: modelDraft.trim(),
        };
        const headers = buildByokHeadersFromConfig(tempCfg);
        if (Object.keys(headers).length === 0) {
          setStatus({
            ok: false,
            message: 'ألصق مفتاح API أولاً (أو اختر مزوّداً محلياً مثل Ollama).',
          });
          keyInputRef.current?.focus();
          return;
        }

        const modelsResp = await fetch(resolveApiUrl('/api/providers/models'), {
          method: 'POST',
          headers: {
            ...buildAuthorizedHeaders({ 'Content-Type': 'application/json' }),
            ...headers,
          },
        });
        const modelsJson = (await modelsResp.json()) as {
          ok?: boolean;
          models?: string[];
          message?: string;
        };
        const fetched = Array.isArray(modelsJson.models)
          ? sortModelsFreeFirst(modelsJson.models)
          : [];
        if (fetched.length > 0) {
          setDiscoveredModels(fetched);
          if (!modelDraft.trim()) setModelDraft(fetched[0]);
        }

        const testResp = await fetch(resolveApiUrl('/api/providers/test'), {
          method: 'POST',
          headers: {
            ...buildAuthorizedHeaders({ 'Content-Type': 'application/json' }),
            ...headers,
          },
          body: JSON.stringify({
            provider: tempCfg.activeProvider,
            model: modelDraft.trim() || fetched[0] || undefined,
          }),
        });
        if (testResp.status === 401 || testResp.status === 403) {
          notifyAccessGateRequired();
        }
        const testJson = (await testResp.json()) as {
          ok?: boolean;
          message?: string;
          latencyMs?: number;
        };
        const ok = Boolean(testJson.ok || (modelsJson.ok && fetched.length > 0));
        setStatus({
          ok,
          message: ok
            ? testJson.message ||
              (fetched.length > 0
                ? `الاتصال ناجح — تم جلب ${fetched.length} نموذج.`
                : 'الاتصال ناجح والمفتاح جاهز.')
            : formatDiagnosticArabic(
                testJson.message || modelsJson.message,
                testResp.status || modelsResp.status,
              ),
          latencyMs: testJson.latencyMs,
        });
        return;
      }

      if (!activeServerTarget) {
        setStatus({
          ok: false,
          message: 'اختر منصة مجانية أو مدفوعة من القائمة وألصق مفتاحك أعلاه.',
        });
        return;
      }

      const resp = await fetch(resolveApiUrl('/api/providers/test'), {
        method: 'POST',
        headers: buildAuthorizedHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({
          provider: activeServerTarget.id,
          model: modelDraft.trim() || activeServerTarget.model,
          compatiblePreset:
            activeServerTarget.id === 'openai'
              ? draft.openaiPreset || 'openai'
              : undefined,
        }),
      });
      if (resp.status === 401 || resp.status === 403) {
        notifyAccessGateRequired();
      }
      const data = (await resp.json()) as {
        ok?: boolean;
        message?: string;
        latencyMs?: number;
      };
      setStatus({
        ok: Boolean(data.ok),
        message: data.ok
          ? data.message || 'اتصال الخادم ناجح.'
          : formatDiagnosticArabic(data.message, resp.status),
        latencyMs: data.latencyMs,
      });
    } catch (err) {
      setStatus({
        ok: false,
        message: formatDiagnosticArabic(
          err instanceof Error ? err.message : 'Failed to fetch',
        ),
      });
    } finally {
      setTesting(false);
    }
  };

  const handleRefresh = async () => {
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

  const handleWipeKey = () => {
    clearByokConfig();
    setByok(createEmptyByokConfig());
    setDetectedPresetLabel(null);
    setDiscoveredModels([]);
    setStatus(null);
    if (configuredServerProvider) {
      setModelDraft(
        draft.modelOverrides[configuredServerProvider.id] ??
          configuredServerProvider.model,
      );
    } else {
      setModelDraft(BYOK_PRESETS[0].defaultModel);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanModel = modelDraft.trim();

    if (usingCustomKey) {
      const nextByok: ByokConfig = {
        ...byok,
        enabled: true,
        apiKey: byok.apiKey.trim(),
        baseUrl: byok.baseUrl.trim(),
        model: cleanModel,
      };
      saveByokConfig(nextByok);
      onSavePreferences(draft);
      onClose();
      return;
    }

    // Preserve saved profiles even when clearing the active key
    saveByokConfig({
      ...byok,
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
        className="post-modal-in w-full max-w-[560px] max-h-[92vh] flex flex-col bg-[#F6F6F5] dark:bg-[#18181B] border border-[#E4E4E2] dark:border-[#2C2C33] overflow-hidden shadow-2xl"
      >
        {/* Header */}
        <div className="px-4 py-3 bg-white dark:bg-[#202024] border-b border-[#E4E4E2] dark:border-[#2C2C33] flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <Settings className="w-4 h-4 text-[#F40009] shrink-0" />
            <div className="min-w-0">
              <h2
                id="engine-control-modal-title"
                className="text-[13.5px] font-extrabold text-[#18181B] dark:text-white truncate"
              >
                إعدادات الذكاء والمفاتيح (محلي بالكامل)
              </h2>
            </div>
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
          {/* Local-only privacy assurance */}
          <div className="px-2.5 py-2 bg-[#ECFDF5] dark:bg-[#12261F] border border-[#A7F3D0] dark:border-[#1E4738] flex items-center gap-2 text-[10.5px] text-[#065F46] dark:text-[#A7F3D0]">
            <ShieldCheck className="w-3.5 h-3.5 text-[#047857] dark:text-[#34D399] shrink-0" />
            <span className="leading-snug">
              بلا تسجيل دخول — مفاتيحك ومقالاتك تُحفظ محلياً على جهازك فقط. يدعم المنصات المجانية والمدفوعة والنماذج المحلية.
            </span>
          </div>

          {/* 1. Provider Market Selector (All / Free / Flagship / Local) */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11.5px] font-bold text-[#18181B] dark:text-white">
                اختر المنصة ({BYOK_PRESETS.length} مزوّد متاح)
              </span>
              {activePreset?.keyHintUrl && (
                <a
                  href={activePreset.keyHintUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-[10.5px] font-bold text-[#047857] dark:text-[#34D399] hover:underline"
                >
                  <span>{activePreset.keyHintLabel}</span>
                  <ExternalLink className="w-2.5 h-2.5" />
                </a>
              )}
            </div>

            <ProviderPresetGrid
              selectedPresetId={activePreset?.id}
              onSelect={handleSelectPreset}
              columnsClassName="grid-cols-2 sm:grid-cols-3"
              defaultFilter="all"
            />

            {activePreset?.notesAr && (
              <p className="text-[10.5px] leading-snug text-[#52525B] dark:text-[#A1A1AA]">
                {activePreset.notesAr}
              </p>
            )}
          </div>

          {/* 2. API Key Field */}
          <div className="space-y-1.5">
            <label
              htmlFor="simple-api-key-input"
              className="text-[11.5px] font-bold text-[#18181B] dark:text-white block"
            >
              مفتاح API {activePreset ? `(${activePreset.shortLabel})` : ''}
            </label>

            <div className="flex items-center gap-1">
              <input
                ref={keyInputRef}
                id="simple-api-key-input"
                data-testid="byok-api-key-input"
                type={showKey ? 'text' : 'password'}
                dir="ltr"
                autoComplete="off"
                spellCheck={false}
                value={byok.apiKey}
                onChange={(e) => applyKeyValue(e.target.value)}
                placeholder={
                  isLocalEndpoint
                    ? 'اختياري للنموذج المحلي (يعمل بلا مفتاح)'
                    : activePreset?.keyPrefixHint
                      ? `مثال: ${activePreset.keyPrefixHint}`
                      : 'AIza... / sk-or-... / gsk_... / csk-... / hf_... / sk-ant-... / sk-...'
                }
                className="flex-1 min-w-0 h-9 px-3 text-[12px] font-mono bg-white dark:bg-[#202024] border border-[#D4D4D2] dark:border-[#3F3F46] text-[#18181B] dark:text-white focus:outline-none focus:border-[#18181B] dark:focus:border-white"
              />
              <button
                type="button"
                data-testid="byok-paste-btn"
                onClick={() => void handlePaste()}
                title="لصق المفتاح من الحافظة"
                aria-label="لصق المفتاح"
                className="post-press h-9 w-9 inline-flex items-center justify-center bg-[#EBEBEA] dark:bg-[#2E2E35] hover:bg-[#18181B] dark:hover:bg-white text-[#18181B] dark:text-white hover:text-white dark:hover:text-[#18181B] border-0 shrink-0"
              >
                <ClipboardPaste className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setShowKey((prev) => !prev)}
                title={showKey ? 'إخفاء المفتاح' : 'إظهار المفتاح'}
                aria-label={showKey ? 'إخفاء المفتاح' : 'إظهار المفتاح'}
                className="post-press h-9 w-9 inline-flex items-center justify-center bg-[#EBEBEA] dark:bg-[#2E2E35] hover:bg-[#DCDCD9] dark:hover:bg-[#3A3A44] text-[#18181B] dark:text-white border-0 shrink-0"
              >
                {showKey ? (
                  <EyeOff className="w-3.5 h-3.5" />
                ) : (
                  <Eye className="w-3.5 h-3.5" />
                )}
              </button>
              {byok.apiKey && (
                <button
                  type="button"
                  onClick={() => applyKeyValue('')}
                  title="مسح المفتاح"
                  aria-label="مسح المفتاح"
                  className="post-press h-9 w-9 inline-flex items-center justify-center bg-[#EBEBEA] dark:bg-[#2E2E35] hover:bg-[#FEF2F2] dark:hover:bg-[#261618] text-[#52525B] hover:text-[#991B1B] dark:hover:text-[#FCA5A5] border-0 shrink-0"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            <p className="text-[10.5px] leading-snug text-[#52525B] dark:text-[#A1A1AA]">
              {detectedPresetLabel ? (
                <span
                  data-testid="byok-detected-badge"
                  className="font-bold text-[#047857] dark:text-[#34D399]"
                >
                  تم التعرّف تلقائياً: {detectedPresetLabel}
                </span>
              ) : usingCustomKey ? (
                <span className="font-semibold text-[#047857] dark:text-[#34D399]">
                  المزوّد النشط: {activePreset?.shortLabel ?? byok.activeProvider}
                  {isLocalEndpoint && !byok.apiKey.trim() ? ' (محلي بلا مفتاح)' : ''}
                </span>
              ) : configuredServerProvider ? (
                <span>
                  يعمل حالياً بالمفتاح الافتراضي للخادم ({configuredServerProvider.label})
                </span>
              ) : (
                <span>ألصق أي مفتاح وسنتعرّف على المنصة تلقائياً (أو اختر Ollama / LM Studio محلياً).</span>
              )}
            </p>
          </div>

          {/* 3. Model Name Field */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <label
                htmlFor="simple-model-input"
                className="text-[11.5px] font-bold text-[#18181B] dark:text-white"
              >
                النموذج (Model)
              </label>
              {discoveredModels.length > 0 && (
                <span className="text-[10px] font-bold text-[#047857] dark:text-[#34D399] tabular-nums">
                  {discoveredModels.length} نموذج متاح
                </span>
              )}
            </div>
            {discoveredModels.length > 0 ? (
              <select
                id="simple-model-input"
                data-testid="byok-model-input"
                dir="ltr"
                value={modelDraft}
                onChange={(e) => setModelDraft(e.target.value)}
                className="w-full h-9 px-3 text-[12px] font-mono bg-white dark:bg-[#202024] border border-[#D4D4D2] dark:border-[#3F3F46] text-[#18181B] dark:text-white focus:outline-none focus:border-[#18181B] dark:focus:border-white"
              >
                {modelSuggestions.map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </select>
            ) : (
              <>
                <input
                  id="simple-model-input"
                  data-testid="byok-model-input"
                  type="text"
                  dir="ltr"
                  list="post-model-suggestions"
                  autoComplete="off"
                  spellCheck={false}
                  value={modelDraft}
                  onChange={(e) => setModelDraft(e.target.value)}
                  placeholder={activePreset?.defaultModel || 'gemini-2.5-flash'}
                  className="w-full h-9 px-3 text-[12px] font-mono bg-white dark:bg-[#202024] border border-[#D4D4D2] dark:border-[#3F3F46] text-[#18181B] dark:text-white focus:outline-none focus:border-[#18181B] dark:focus:border-white"
                />
                <datalist id="post-model-suggestions">
                  {modelSuggestions.map((m) => (
                    <option key={m} value={m} />
                  ))}
                </datalist>
              </>
            )}
          </div>

          {/* 4. Quick Saved Multi-Key Profiles Switcher */}
          <div className="p-2.5 bg-white dark:bg-[#202024] border border-[#E4E4E2] dark:border-[#2C2C33] space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[10.5px] font-bold text-[#18181B] dark:text-white">
                مفاتيحي المحفوظة للتبديل السريع ({byok.profiles.length}/{BYOK_MAX_PROFILES})
              </span>
            </div>
            <div className="flex items-center gap-1.5">
              <input
                type="text"
                data-testid="byok-profile-label-input"
                value={profileLabel}
                onChange={(e) => setProfileLabel(e.target.value)}
                placeholder="اسم مختصر (مثل: Groq مجاني / Claude للتحقيق)"
                className="flex-1 min-w-0 h-7 px-2.5 text-[10.5px] bg-[#F6F6F5] dark:bg-[#18181B] border border-[#D4D4D2] dark:border-[#3F3F46] text-[#18181B] dark:text-white focus:outline-none"
              />
              <button
                type="button"
                data-testid="byok-save-profile-btn"
                disabled={!usingCustomKey}
                onClick={handleSaveProfile}
                className="post-press h-7 px-2.5 inline-flex items-center gap-1 bg-[#EBEBEA] dark:bg-[#2E2E35] hover:bg-[#18181B] dark:hover:bg-white text-[#18181B] dark:text-white hover:text-white dark:hover:text-[#18181B] text-[10.5px] font-bold border-0 disabled:opacity-45 shrink-0"
              >
                <Plus className="w-3 h-3" />
                <span>حفظ بالقائمة</span>
              </button>
            </div>
            {byok.profiles.length > 0 && (
              <div className="flex flex-wrap gap-1">
                {byok.profiles.map((prof) => {
                  const isCurrent =
                    prof.apiKey === byok.apiKey &&
                    (prof.baseUrl ?? '') === byok.baseUrl &&
                    prof.provider === byok.activeProvider;
                  return (
                    <div
                      key={prof.id}
                      className={`inline-flex items-center gap-1 border text-[10px] ${
                        isCurrent
                          ? 'bg-[#18181B] dark:bg-white text-white dark:text-[#18181B] border-[#18181B] dark:border-white'
                          : 'bg-[#F6F6F5] dark:bg-[#18181B] text-[#18181B] dark:text-white border-[#D4D4D2] dark:border-[#3F3F46]'
                      }`}
                    >
                      <button
                        type="button"
                        data-testid={`byok-apply-profile-${prof.id}`}
                        onClick={() => handleApplyProfile(prof)}
                        className="px-2 py-1 font-bold bg-transparent border-0 text-inherit truncate max-w-[190px]"
                      >
                        {prof.label}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteProfile(prof.id)}
                        aria-label={`حذف ${prof.label}`}
                        className="pl-1.5 py-1 bg-transparent border-0 text-current opacity-65 hover:opacity-100"
                      >
                        <X className="w-2.5 h-2.5" />
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Connection test feedback */}
          {status && (
            <div
              data-testid="byok-test-status"
              className={`px-3 py-2 text-[11px] flex items-center gap-2 border ${
                status.ok
                  ? 'bg-[#ECFDF5] dark:bg-[#12261F] text-[#047857] dark:text-[#34D399] border-[#A7F3D0] dark:border-[#1E4738]'
                  : 'bg-[#FEF2F2] dark:bg-[#261618] text-[#991B1B] dark:text-[#FCA5A5] border-[#FECACA] dark:border-[#522328]'
              }`}
            >
              {status.ok ? (
                <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
              ) : (
                <XCircle className="w-3.5 h-3.5 shrink-0" />
              )}
              <span className="flex-1">{status.message}</span>
              {typeof status.latencyMs === 'number' && (
                <span dir="ltr" className="font-mono text-[10px] tabular-nums">
                  {status.latencyMs}ms
                </span>
              )}
            </div>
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
              <span>خيارات متقدمة والتخزين المحلي</span>
              <ChevronDown
                data-open={advancedOpen}
                className="post-chevron w-3.5 h-3.5"
              />
            </button>

            <div data-open={advancedOpen} className="post-accordion">
              <div className="post-accordion-inner">
                <div className="pt-2.5 space-y-3.5">
                  {/* Base URL */}
                  <div className="space-y-1">
                    <label
                      htmlFor="byok-base-url"
                      className="text-[10.5px] font-bold text-[#52525B] dark:text-[#A1A1AA] block"
                    >
                      عنوان الخادم (Base URL) — لأي مزوّد متوافق مع OpenAI
                    </label>
                    <input
                      id="byok-base-url"
                      data-testid="byok-base-url-input"
                      type="url"
                      dir="ltr"
                      value={byok.baseUrl}
                      onChange={(e) =>
                        setByok((prev) => ({ ...prev, baseUrl: e.target.value }))
                      }
                      placeholder="https://api.openai.com/v1"
                      className="w-full h-8 px-2.5 text-[11px] font-mono bg-white dark:bg-[#202024] border border-[#D4D4D2] dark:border-[#3F3F46] text-[#18181B] dark:text-white focus:outline-none focus:border-[#18181B] dark:focus:border-white"
                    />
                  </div>

                  {/* Server provider override (when not using BYOK) */}
                  {!usingCustomKey && providers.some((p) => p.configured) && (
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
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-[#E4E4E2] dark:border-[#2C2C33]">
                    <div className="flex flex-wrap items-center gap-2">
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
                        onClick={() => void handleRefresh()}
                        className="inline-flex items-center gap-1 text-[10.5px] font-bold text-[#52525B] dark:text-[#A1A1AA] hover:text-[#18181B] dark:hover:text-white bg-transparent border-0"
                      >
                        <RefreshCw
                          className={`w-2.5 h-2.5 ${refreshing ? 'animate-spin' : ''}`}
                        />
                        <span>تحديث</span>
                      </button>
                    </div>

                    {(byok.apiKey || byok.profiles.length > 0) && (
                      <button
                        type="button"
                        data-testid="byok-wipe-all-btn"
                        onClick={handleWipeKey}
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
                        currentApiKey={byok.apiKey}
                        onUnlockKey={(decrypted) => applyKeyValue(decrypted)}
                        onClearPlainKey={() =>
                          setByok((prev) => ({ ...prev, apiKey: '' }))
                        }
                      />
                      {!desktopMode && (
                        <details className="bg-white dark:bg-[#202024] border border-[#E4E4E2] dark:border-[#2C2C33]">
                          <summary className="px-3 py-2 text-[10.5px] font-bold text-[#52525B] dark:text-[#A1A1AA] cursor-pointer hover:text-[#18181B] dark:hover:text-white">
                            مزامنة Google Drive الاختيارية (للويب فقط — غير مطلوبة محلياً)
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
            disabled={testing}
            onClick={() => void handleTestConnection()}
            className="post-press border-0 h-8 px-3 inline-flex items-center gap-1.5 text-[11px] font-bold text-[#18181B] dark:text-white bg-[#EBEBEA] dark:bg-[#313138] hover:bg-[#DCDCD9] dark:hover:bg-[#3D3D46] disabled:opacity-50"
          >
            {testing ? (
              <Loader2 className="w-3 h-3 animate-spin" />
            ) : (
              <RefreshCw className="w-3 h-3" />
            )}
            <span>فحص وجلب النماذج</span>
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
