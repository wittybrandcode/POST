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
  RefreshCw,
  Settings,
  Trash2,
  X,
  XCircle,
} from 'lucide-react';
import {
  buildAuthorizedHeaders,
  notifyAccessGateRequired,
} from '../utils/accessGate';
import { resolveApiUrl } from '../utils/apiBase';
import {
  BYOK_PRESETS,
  buildByokHeadersFromConfig,
  clearByokConfig,
  createEmptyByokConfig,
  detectProviderFromApiKey,
  isByokConfigActive,
  loadByokConfig,
  saveByokConfig,
  type ByokConfig,
  type ByokPresetOption,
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

const DEFAULT_MODEL_SUGGESTIONS: Record<string, string[]> = {
  gemini: ['gemini-3.5-flash', 'gemini-2.5-flash', 'gemini-2.5-pro'],
  openai: ['gpt-4o', 'gpt-4o-mini', 'o4-mini'],
  anthropic: ['claude-sonnet-4-20250514', 'claude-3-7-sonnet-20250219', 'claude-3-5-haiku-20241022'],
  openrouter: ['google/gemini-2.5-flash', 'google/gemini-2.5-pro', 'anthropic/claude-sonnet-4', 'openai/gpt-4o'],
  deepseek: ['deepseek-chat', 'deepseek-reasoner'],
  groq: ['llama-3.3-70b-versatile', 'qwen-qwq-32b', 'gemma2-9b-it'],
  xai: ['grok-3-mini', 'grok-3'],
  ollama: ['qwen2.5:14b', 'llama3.1:8b', 'gemma3:12b'],
};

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
  const [testing, setTesting] = React.useState(false);
  const [refreshing, setRefreshing] = React.useState(false);
  const [copiedId, setCopiedId] = React.useState<string | null>(null);
  const [status, setStatus] = React.useState<{
    ok: boolean;
    message: string;
    latencyMs?: number;
  } | null>(null);

  const keyInputRef = React.useRef<HTMLInputElement>(null);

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
      setModelDraft(loadedByok.model.trim() || 'gemini-3.5-flash');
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

  const activePreset: ByokPresetOption | undefined = BYOK_PRESETS.find(
    (p) =>
      p.provider === byok.activeProvider &&
      (p.baseUrl === byok.baseUrl || (!p.baseUrl && !byok.baseUrl)),
  );

  const isLocalEndpoint = /^https?:\/\/(?:localhost|127\.0\.0\.1|\[\:\:1\])/i.test(
    byok.baseUrl.trim(),
  );
  const usingCustomKey = Boolean(byok.apiKey.trim()) || isLocalEndpoint;

  const activeServerTarget =
    draft.provider !== 'auto'
      ? providers.find((p) => p.id === draft.provider)
      : configuredServerProvider;

  const suggestionSet = new Set<string>(discoveredModels);
  if (usingCustomKey) {
    const presetList =
      (activePreset && DEFAULT_MODEL_SUGGESTIONS[activePreset.id]) || [];
    for (const m of presetList) suggestionSet.add(m);
    const matchingProvider = providers.find((p) => p.id === byok.activeProvider);
    for (const m of matchingProvider?.suggestedModels ?? []) suggestionSet.add(m);
  } else if (activeServerTarget) {
    suggestionSet.add(activeServerTarget.model);
    for (const m of activeServerTarget.suggestedModels ?? []) suggestionSet.add(m);
  } else {
    for (const m of DEFAULT_MODEL_SUGGESTIONS.gemini) suggestionSet.add(m);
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
    const keepCurrentDeepSeek =
      detected?.id === 'openai' && activePreset?.id === 'deepseek';

    if (detected && !keepCurrentDeepSeek) {
      const switched = activePreset?.id !== detected.id;
      if (switched) setDiscoveredModels([]);
      setDetectedPresetLabel(detected.label);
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
          setStatus({ ok: false, message: 'ألصق مفتاح API أولاً.' });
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
          ? modelsJson.models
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
            ? testJson.message || 'الاتصال ناجح والمفتاح جاهز.'
            : formatDiagnosticArabic(
                testJson.message || modelsJson.message,
                testResp.status || modelsResp.status,
              ),
          latencyMs: testJson.latencyMs,
        });
        return;
      }

      if (!activeServerTarget) {
        setStatus({ ok: false, message: 'لا يوجد مفتاح مفعّل بعد. ألصق مفتاحك أعلاه.' });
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
      setModelDraft('gemini-3.5-flash');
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

    // No custom key: clear active BYOK flag so server default works seamlessly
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
        className="post-modal-in w-full max-w-[460px] max-h-[92vh] flex flex-col bg-[#F6F6F5] dark:bg-[#18181B] border border-[#E4E4E2] dark:border-[#2C2C33] overflow-hidden shadow-2xl"
      >
        {/* Minimal Header */}
        <div className="px-4 py-3 bg-white dark:bg-[#202024] border-b border-[#E4E4E2] dark:border-[#2C2C33] flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <Settings className="w-4 h-4 text-[#F40009] shrink-0" />
            <h2
              id="engine-control-modal-title"
              className="text-[13.5px] font-extrabold text-[#18181B] dark:text-white truncate"
            >
              إعدادات الذكاء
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

        {/* Ultra-minimal Body: API Key + Model Name + Collapsible Advanced */}
        <div className="flex-1 overflow-y-auto px-4 py-4 space-y-4">
          {/* 1. API Key Field */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <label
                htmlFor="simple-api-key-input"
                className="text-[11.5px] font-bold text-[#18181B] dark:text-white"
              >
                مفتاح API
              </label>
              {activePreset?.keyHintUrl && (
                <a
                  href={activePreset.keyHintUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-[10.5px] font-semibold text-[#52525B] dark:text-[#A1A1AA] hover:text-[#18181B] dark:hover:text-white underline"
                >
                  <span>احصل على مفتاح</span>
                  <ExternalLink className="w-2.5 h-2.5" />
                </a>
              )}
            </div>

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
                    ? 'اختياري للنموذج المحلي'
                    : 'AIza... / sk-... / sk-ant-...'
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
                  المزوّد النشط: {activePreset?.label ?? byok.activeProvider}
                </span>
              ) : configuredServerProvider ? (
                <span>
                  يعمل حالياً بالمفتاح الافتراضي للخادم ({configuredServerProvider.label})
                </span>
              ) : (
                <span>ألصق مفتاح المزوّد وسنتعرّف عليه تلقائياً (يُحفظ في متصفحك فقط).</span>
              )}
            </p>
          </div>

          {/* 2. Model Name Field */}
          <div className="space-y-1.5">
            <label
              htmlFor="simple-model-input"
              className="text-[11.5px] font-bold text-[#18181B] dark:text-white block"
            >
              النموذج (Model)
            </label>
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
              placeholder="gemini-3.5-flash"
              className="w-full h-9 px-3 text-[12px] font-mono bg-white dark:bg-[#202024] border border-[#D4D4D2] dark:border-[#3F3F46] text-[#18181B] dark:text-white focus:outline-none focus:border-[#18181B] dark:focus:border-white"
            />
            <datalist id="post-model-suggestions">
              {modelSuggestions.map((m) => (
                <option key={m} value={m} />
              ))}
            </datalist>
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
              <span>خيارات متقدمة</span>
              <ChevronDown
                data-open={advancedOpen}
                className="post-chevron w-3.5 h-3.5"
              />
            </button>

            <div data-open={advancedOpen} className="post-accordion">
              <div className="post-accordion-inner">
                <div className="pt-2.5 space-y-3.5">
                  {/* Manual Provider Presets */}
                  <div className="space-y-1.5">
                    <div className="text-[10.5px] font-bold text-[#52525B] dark:text-[#A1A1AA]">
                      اختيار المزوّد يدوياً
                    </div>
                    <div className="grid grid-cols-2 gap-1">
                      {BYOK_PRESETS.map((preset) => {
                        const selected = activePreset?.id === preset.id;
                        return (
                          <button
                            key={preset.id}
                            type="button"
                            data-testid={`byok-preset-${preset.id}`}
                            onClick={() => handleSelectPreset(preset)}
                            className={`post-press px-2 py-1.5 text-right border text-[10.5px] font-bold truncate transition-colors ${
                              selected
                                ? 'bg-[#18181B] dark:bg-white text-white dark:text-[#18181B] border-[#18181B] dark:border-white'
                                : 'bg-white dark:bg-[#202024] text-[#18181B] dark:text-white border-[#E4E4E2] dark:border-[#2C2C33] hover:bg-[#EBEBEA] dark:hover:bg-[#2C2C33]'
                            }`}
                          >
                            {preset.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Base URL */}
                  <div className="space-y-1">
                    <label
                      htmlFor="byok-base-url"
                      className="text-[10.5px] font-bold text-[#52525B] dark:text-[#A1A1AA] block"
                    >
                      عنوان الخادم (Base URL)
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
                        التشفير والمزامنة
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
                        <span>مسح</span>
                      </button>
                    )}
                  </div>

                  {extraPanel === 'vault' && (
                    <div className="space-y-2.5 pt-1">
                      <ByokCryptoVaultSection
                        currentApiKey={byok.apiKey}
                        onUnlockKey={(decrypted) => applyKeyValue(decrypted)}
                        onClearPlainKey={() =>
                          setByok((prev) => ({ ...prev, apiKey: '' }))
                        }
                      />
                      <WorkspaceStorageCard />
                      <DriveSyncCard />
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

        {/* Minimal Footer */}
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
            <span>فحص</span>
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
