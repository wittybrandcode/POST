import React from 'react';
import {
  CheckCircle2,
  ChevronDown,
  ClipboardPaste,
  ExternalLink,
  Eye,
  EyeOff,
  Loader2,
  Plus,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Trash2,
  X,
  XCircle,
} from 'lucide-react';
import { buildAuthorizedHeaders } from '../../utils/accessGate';
import { isDesktopRuntime, resolveApiUrl } from '../../utils/apiBase';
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
} from '../../utils/byokStorage';
import { formatDiagnosticArabic } from '../../utils/errorDiagnostics';
import {
  clearTokenUsage,
  loadTokenUsageEntries,
  summarizeTokenUsage,
} from '../../utils/tokenMeter';
import { ByokCryptoVaultSection } from './ByokCryptoVaultSection';
import { DriveSyncCard } from './DriveSyncCard';
import { ProviderPresetGrid } from './ProviderPresetGrid';
import { WorkspaceStorageCard } from './WorkspaceStorageCard';

interface ByokVaultTabProps {
  initialPresetId?: string | null;
  onConfigChanged?: () => void;
}

export function ByokVaultTab({
  initialPresetId,
  onConfigChanged,
}: ByokVaultTabProps) {
  const [config, setConfig] = React.useState<ByokConfig>(() => loadByokConfig());
  const [showKey, setShowKey] = React.useState(false);
  const [detectedPresetLabel, setDetectedPresetLabel] = React.useState<
    string | null
  >(null);
  const [advancedOpen, setAdvancedOpen] = React.useState(() => {
    const initial = loadByokConfig();
    if (!initial.baseUrl) return false;
    return !BYOK_PRESETS.some(
      (p) => p.baseUrl === initial.baseUrl && p.id !== 'ollama',
    );
  });
  const [profilesOpen, setProfilesOpen] = React.useState(false);
  const [usageSummary, setUsageSummary] = React.useState(() =>
    summarizeTokenUsage(loadTokenUsageEntries()),
  );
  React.useEffect(() => {
    const refreshUsage = () =>
      setUsageSummary(summarizeTokenUsage(loadTokenUsageEntries()));
    window.addEventListener('post:token-usage-updated', refreshUsage);
    return () =>
      window.removeEventListener('post:token-usage-updated', refreshUsage);
  }, []);
  const [profileLabel, setProfileLabel] = React.useState('');
  const [discoveredModels, setDiscoveredModels] = React.useState<string[]>([]);
  const [testing, setTesting] = React.useState(false);
  const [clipboardNotice, setClipboardNotice] = React.useState<string | null>(
    null,
  );
  const [status, setStatus] = React.useState<{
    ok: boolean;
    message: string;
    latencyMs?: number;
  } | null>(null);
  const keyInputRef = React.useRef<HTMLInputElement>(null);
  const onConfigChangedRef = React.useRef(onConfigChanged);
  onConfigChangedRef.current = onConfigChanged;

  const persist = React.useCallback((next: ByokConfig) => {
    setConfig(next);
    saveByokConfig(next);
    onConfigChangedRef.current?.();
  }, []);

  React.useEffect(() => {
    if (!initialPresetId) return;
    const preset = BYOK_PRESETS.find((p) => p.id === initialPresetId);
    if (!preset) return;
    setDiscoveredModels([]);
    setDetectedPresetLabel(null);
    setStatus(null);
    setConfig((prev) => {
      const next: ByokConfig = {
        ...prev,
        activeProvider: preset.provider,
        baseUrl: preset.baseUrl,
        model: preset.defaultModel,
      };
      saveByokConfig(next);
      return next;
    });
    if (preset.category === 'local') {
      setAdvancedOpen(true);
    }
    onConfigChangedRef.current?.();
    const focusTimer = window.setTimeout(() => keyInputRef.current?.focus(), 60);
    return () => window.clearTimeout(focusTimer);
  }, [initialPresetId]);

  const activePreset: ByokPresetOption | undefined = findByokPreset(
    config.activeProvider,
    config.baseUrl,
  );

  const applyKeyInput = (rawValue: string) => {
    const trimmed = rawValue.trim();
    setClipboardNotice(null);
    setStatus(null);

    if (!trimmed) {
      setDetectedPresetLabel(null);
      setDiscoveredModels([]);
      persist({ ...config, apiKey: '' });
      return;
    }

    const detected = detectProviderFromApiKey(trimmed);
    const shouldKeepCurrent = shouldPreservePresetOnDetect(
      activePreset?.id,
      detected?.id,
    );

    if (detected && !shouldKeepCurrent) {
      const switchedPreset = activePreset?.id !== detected.id;
      if (switchedPreset) {
        setDiscoveredModels([]);
      }
      setDetectedPresetLabel(detected.shortLabel);
      persist({
        ...config,
        enabled: true,
        apiKey: trimmed,
        activeProvider: detected.provider,
        baseUrl: detected.baseUrl,
        model: switchedPreset
          ? detected.defaultModel
          : config.model || detected.defaultModel,
      });
      return;
    }

    setDetectedPresetLabel(null);
    persist({
      ...config,
      enabled: true,
      apiKey: trimmed,
    });
  };

  const handlePasteFromClipboard = async () => {
    setClipboardNotice(null);
    if (
      typeof navigator === 'undefined' ||
      !navigator.clipboard?.readText
    ) {
      setClipboardNotice('اضغط Ctrl+V داخل الحقل للصق المفتاح.');
      keyInputRef.current?.focus();
      return;
    }
    try {
      const text = await navigator.clipboard.readText();
      if (!text.trim()) {
        setClipboardNotice('الحافظة فارغة حالياً.');
        return;
      }
      applyKeyInput(text);
    } catch {
      setClipboardNotice('اضغط Ctrl+V داخل الحقل للصق المفتاح.');
      keyInputRef.current?.focus();
    }
  };

  const handleSelectPreset = (preset: ByokPresetOption) => {
    setDiscoveredModels([]);
    setDetectedPresetLabel(null);
    setStatus(null);
    if (preset.category === 'local') {
      setAdvancedOpen(true);
    }
    persist({
      ...config,
      enabled: Boolean(config.apiKey.trim()) || !preset.requiresKey,
      activeProvider: preset.provider,
      baseUrl: preset.baseUrl,
      model: preset.defaultModel,
    });
  };

  const handleTestAndFetchModels = async () => {
    const tempCfg: ByokConfig = { ...config, enabled: true };
    const headers = buildByokHeadersFromConfig(tempCfg);
    if (Object.keys(headers).length === 0) {
      setStatus({
        ok: false,
        message: 'يرجى لصق مفتاح API أولاً (أو اختيار Ollama / LM Studio للعمل المحلي).',
      });
      keyInputRef.current?.focus();
      return;
    }

    persist(tempCfg);
    setTesting(true);
    setStatus(null);
    try {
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

      const fetchedModels = Array.isArray(modelsJson.models)
        ? sortModelsFreeFirst(modelsJson.models)
        : [];
      if (fetchedModels.length > 0) {
        setDiscoveredModels(fetchedModels);
        if (!tempCfg.model.trim()) {
          persist({ ...tempCfg, model: fetchedModels[0] });
        }
      }

      const testResp = await fetch(resolveApiUrl('/api/providers/test'), {
        method: 'POST',
        headers: {
          ...buildAuthorizedHeaders({ 'Content-Type': 'application/json' }),
          ...headers,
        },
        body: JSON.stringify({
          provider: tempCfg.activeProvider,
          model: tempCfg.model || fetchedModels[0] || undefined,
        }),
      });
      const testJson = (await testResp.json()) as {
        ok?: boolean;
        message?: string;
        latencyMs?: number;
      };

      const ok = Boolean(
        testJson.ok || (modelsJson.ok && fetchedModels.length > 0),
      );
      setStatus({
        ok,
        message: ok
          ? testJson.message || modelsJson.message || 'تم التحقق وتفعيل المفتاح بنجاح.'
          : formatDiagnosticArabic(
              testJson.message || modelsJson.message,
              testResp.status || modelsResp.status,
            ),
        latencyMs: testJson.latencyMs,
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

  const handleSaveProfile = () => {
    const label =
      profileLabel.trim() ||
      activePreset?.label ||
      `${config.activeProvider} (${config.model || 'افتراضي'})`;
    const newProfile: ByokProfile = {
      id: `byok_${Date.now()}`,
      label,
      provider: config.activeProvider,
      apiKey: config.apiKey.trim(),
      baseUrl: config.baseUrl.trim() || undefined,
      model: config.model.trim() || undefined,
      updatedAt: Date.now(),
    };
    const nextProfiles = [newProfile, ...config.profiles].slice(0, BYOK_MAX_PROFILES);
    persist({ ...config, enabled: true, profiles: nextProfiles });
    setProfileLabel('');
  };

  const handleApplyProfile = (profile: ByokProfile) => {
    setDiscoveredModels([]);
    setDetectedPresetLabel(null);
    setStatus(null);
    persist({
      ...config,
      enabled: true,
      activeProvider: profile.provider,
      apiKey: profile.apiKey,
      baseUrl: profile.baseUrl ?? '',
      model: profile.model ?? '',
    });
  };

  const handleDeleteProfile = (id: string) => {
    persist({
      ...config,
      profiles: config.profiles.filter((p) => p.id !== id),
    });
  };

  const handleWipeAll = () => {
    clearByokConfig();
    const empty = createEmptyByokConfig();
    setConfig(empty);
    setDetectedPresetLabel(null);
    setDiscoveredModels([]);
    setStatus(null);
    onConfigChanged?.();
  };

  const isActive = isByokConfigActive(config);

  return (
    <div className="space-y-3" data-testid="byok-vault-tab">
      {/* Compact privacy banner + active switch */}
      <div className="p-2.5 bg-[#ECFDF5] dark:bg-[#12261F] border border-[#A7F3D0] dark:border-[#1E4738] flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex items-start gap-2 min-w-0 flex-1">
          <ShieldCheck className="w-4 h-4 text-[#047857] dark:text-[#34D399] shrink-0 mt-0.5" />
          <p className="text-[11px] leading-snug text-[#065F46] dark:text-[#A7F3D0]">
            مفتاحك يُحفظ في متصفحك فقط ولا يُخزَّن على الخادم. يُفعَّل تلقائياً فور
            اللصق.
          </p>
        </div>
        <label className="inline-flex items-center gap-1.5 text-[10.5px] font-bold text-[#065F46] dark:text-[#A7F3D0] cursor-pointer shrink-0">
          <input
            type="checkbox"
            data-testid="byok-enable-toggle"
            checked={config.enabled}
            onChange={(e) => persist({ ...config, enabled: e.target.checked })}
            className="w-3.5 h-3.5 accent-[#047857] dark:accent-[#34D399]"
          />
          <span>{isActive ? 'مفعّل' : 'تفعيل'}</span>
        </label>
      </div>

      {/* Step 1: Smart key entry box (auto-detects provider & auto-enables) */}
      <div className="p-3.5 bg-white dark:bg-[#202024] border border-[#E4E4E2] dark:border-[#2C2C33] space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <label
            htmlFor="byok-api-key"
            className="text-[12px] font-extrabold text-[#18181B] dark:text-white"
          >
            ألصق مفتاح API هنا — سنتعرّف على المزوّد تلقائياً
          </label>
          {activePreset && (
            <a
              href={activePreset.keyHintUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 text-[10.5px] font-semibold text-[#52525B] dark:text-[#A1A1AA] hover:text-[#18181B] dark:hover:text-white underline"
            >
              <span>{activePreset.keyHintLabel}</span>
              <ExternalLink className="w-3 h-3" />
            </a>
          )}
        </div>

        <div className="flex items-center gap-1.5">
          <input
            ref={keyInputRef}
            id="byok-api-key"
            data-testid="byok-api-key-input"
            type={showKey ? 'text' : 'password'}
            dir="ltr"
            autoComplete="off"
            spellCheck={false}
            value={config.apiKey}
            onChange={(e) => applyKeyInput(e.target.value)}
            placeholder={
              activePreset && !activePreset.requiresKey
                ? 'اختياري للنموذج المحلي'
                : 'AIza... / sk-or-... / gsk_... / csk-... / hf_... / sk-ant-... / sk-...'
            }
            className="flex-1 h-9 px-3 text-[12px] font-mono bg-[#F6F6F5] dark:bg-[#18181B] border border-[#D4D4D2] dark:border-[#3F3F46] text-[#18181B] dark:text-white focus:outline-none focus:border-[#18181B] dark:focus:border-white"
          />

          <button
            type="button"
            data-testid="byok-paste-btn"
            onClick={() => void handlePasteFromClipboard()}
            className="post-press h-9 px-3 inline-flex items-center gap-1.5 bg-[#EBEBEA] dark:bg-[#2E2E35] hover:bg-[#18181B] dark:hover:bg-white text-[#18181B] dark:text-white hover:text-white dark:hover:text-[#18181B] text-[11px] font-bold border-0 shrink-0"
          >
            <ClipboardPaste className="w-3.5 h-3.5" />
            <span>لصق</span>
          </button>

          <button
            type="button"
            onClick={() => setShowKey((prev) => !prev)}
            aria-label={showKey ? 'إخفاء المفتاح' : 'إظهار المفتاح'}
            className="post-press h-9 w-9 inline-flex items-center justify-center bg-[#EBEBEA] dark:bg-[#2E2E35] hover:bg-[#DCDCD9] dark:hover:bg-[#3A3A44] text-[#18181B] dark:text-white border-0 shrink-0"
          >
            {showKey ? (
              <EyeOff className="w-3.5 h-3.5" />
            ) : (
              <Eye className="w-3.5 h-3.5" />
            )}
          </button>

          {config.apiKey && (
            <button
              type="button"
              onClick={() => applyKeyInput('')}
              aria-label="مسح المفتاح"
              className="post-press h-9 w-9 inline-flex items-center justify-center bg-[#EBEBEA] dark:bg-[#2E2E35] hover:bg-[#FEF2F2] dark:hover:bg-[#261618] text-[#52525B] hover:text-[#991B1B] dark:hover:text-[#FCA5A5] border-0 shrink-0"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        {(detectedPresetLabel || clipboardNotice) && (
          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
            {detectedPresetLabel && (
              <span
                data-testid="byok-detected-badge"
                className="inline-flex items-center gap-1.5 font-bold text-[#047857] dark:text-[#34D399]"
              >
                <Sparkles className="w-3.5 h-3.5 shrink-0" />
                <span>تم التعرّف تلقائياً: {detectedPresetLabel}</span>
              </span>
            )}
            {clipboardNotice && (
              <span className="text-[#B45309] dark:text-[#FBBF24] font-semibold">
                {clipboardNotice}
              </span>
            )}
          </div>
        )}

        {/* Primary single action + active model picker when discovered */}
        <div className="flex flex-col sm:flex-row sm:items-center gap-2 pt-1">
          <button
            type="button"
            data-testid="byok-test-models-btn"
            disabled={testing}
            onClick={() => void handleTestAndFetchModels()}
            className="post-press h-9 px-4 inline-flex items-center justify-center gap-1.5 bg-[#18181B] dark:bg-white text-white dark:text-[#18181B] hover:bg-[#313138] dark:hover:bg-[#E4E4E2] text-[11.5px] font-bold border-0 disabled:opacity-50 shrink-0"
          >
            {testing ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <RefreshCw className="w-3.5 h-3.5" />
            )}
            <span>فحص وتفعيل المفتاح</span>
          </button>

          {discoveredModels.length > 0 ? (
            <select
              id="byok-model-quick"
              data-testid="byok-model-select"
              dir="ltr"
              value={config.model}
              onChange={(e) => persist({ ...config, model: e.target.value })}
              aria-label="اختيار النموذج المتاح"
              className="flex-1 h-9 px-2.5 text-[11px] font-mono bg-[#F6F6F5] dark:bg-[#18181B] border border-[#D4D4D2] dark:border-[#3F3F46] text-[#18181B] dark:text-white"
            >
              {discoveredModels.map((m) => (
                <option key={m} value={m}>
                  {m}
                </option>
              ))}
            </select>
          ) : (
            <div className="inline-flex flex-wrap items-center gap-1.5 text-[11px] text-[#52525B] dark:text-[#A1A1AA]">
              <span>المزوّد النشط:</span>
              <strong className="text-[#18181B] dark:text-white">
                {activePreset?.label ?? config.activeProvider}
              </strong>
              {config.model && (
                <span dir="ltr" className="font-mono text-[10.5px]">
                  ({config.model})
                </span>
              )}
            </div>
          )}
        </div>

        {status && (
          <div
            data-testid="byok-test-status"
            className={`px-2.5 py-2 text-[11px] flex items-center gap-2 border ${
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
      </div>

      {/* Step 2: Full Market Provider Selector (Free / Flagship / Local) */}
      <div className="space-y-1.5">
        <div className="text-[11px] font-bold text-[#52525B] dark:text-[#A1A1AA]">
          أو اختر المزوّد يدوياً ({BYOK_PRESETS.length} منصة متاحة)
        </div>
        <ProviderPresetGrid
          selectedPresetId={activePreset?.id}
          onSelect={handleSelectPreset}
          columnsClassName="grid-cols-2 sm:grid-cols-4"
          defaultFilter="all"
        />
        {activePreset?.notesAr && (
          <p className="text-[10.5px] leading-snug text-[#52525B] dark:text-[#A1A1AA]">
            {activePreset.notesAr}
          </p>
        )}
      </div>

      {/* Collapsible Advanced Settings (Base URL + Model ID) */}
      <div className="bg-white dark:bg-[#202024] border border-[#E4E4E2] dark:border-[#2C2C33]">
        <button
          type="button"
          data-testid="byok-advanced-toggle"
          onClick={() => setAdvancedOpen((prev) => !prev)}
          aria-expanded={advancedOpen}
          className="w-full px-3 py-2 flex items-center justify-between text-[11px] font-bold text-[#18181B] dark:text-white bg-transparent border-0 hover:bg-[#F6F6F5] dark:hover:bg-[#27272C] transition-colors"
        >
          <span>إعدادات متقدمة (Base URL / اسم النموذج)</span>
          <ChevronDown
            data-open={advancedOpen}
            className="post-chevron w-3.5 h-3.5 text-[#52525B] dark:text-[#A1A1AA]"
          />
        </button>

        <div data-open={advancedOpen} className="post-accordion">
          <div className="post-accordion-inner">
            <div className="px-3 pb-3 pt-1 grid grid-cols-1 sm:grid-cols-2 gap-2.5 border-t border-[#E4E4E2] dark:border-[#2C2C33]">
              <div className="space-y-1">
                <label
                  htmlFor="byok-base-url"
                  className="text-[10.5px] font-bold text-[#52525B] dark:text-[#D4D4D8] block"
                >
                  عنوان الخادم Base URL
                </label>
                <input
                  id="byok-base-url"
                  data-testid="byok-base-url-input"
                  type="url"
                  dir="ltr"
                  value={config.baseUrl}
                  onChange={(e) =>
                    persist({ ...config, baseUrl: e.target.value })
                  }
                  placeholder="https://api.openai.com/v1"
                  className="w-full h-8 px-2.5 text-[11px] font-mono bg-[#F6F6F5] dark:bg-[#18181B] border border-[#D4D4D2] dark:border-[#3F3F46] text-[#18181B] dark:text-white focus:outline-none focus:border-[#18181B] dark:focus:border-white"
                />
              </div>

              <div className="space-y-1">
                <label
                  htmlFor="byok-model"
                  className="text-[10.5px] font-bold text-[#52525B] dark:text-[#D4D4D8] block"
                >
                  اسم النموذج Model
                </label>
                <input
                  id="byok-model"
                  data-testid="byok-model-input"
                  type="text"
                  dir="ltr"
                  value={config.model}
                  onChange={(e) =>
                    persist({ ...config, model: e.target.value })
                  }
                  placeholder="gemini-2.5-flash / gpt-4o / llama-3.3-70b-versatile"
                  className="w-full h-8 px-2.5 text-[11px] font-mono bg-[#F6F6F5] dark:bg-[#18181B] border border-[#D4D4D2] dark:border-[#3F3F46] text-[#18181B] dark:text-white focus:outline-none focus:border-[#18181B] dark:focus:border-white"
                />
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Collapsible Saved Profiles */}
      <div className="bg-white dark:bg-[#202024] border border-[#E4E4E2] dark:border-[#2C2C33]">
        <button
          type="button"
          data-testid="byok-profiles-toggle"
          onClick={() => setProfilesOpen((prev) => !prev)}
          aria-expanded={profilesOpen}
          className="w-full px-3 py-2 flex items-center justify-between text-[11px] font-bold text-[#18181B] dark:text-white bg-transparent border-0 hover:bg-[#F6F6F5] dark:hover:bg-[#27272C] transition-colors"
        >
          <span>
            ملفات محفوظة للتبديل السريع ({config.profiles.length})
          </span>
          <ChevronDown
            data-open={profilesOpen}
            className="post-chevron w-3.5 h-3.5 text-[#52525B] dark:text-[#A1A1AA]"
          />
        </button>

        <div data-open={profilesOpen} className="post-accordion">
          <div className="post-accordion-inner">
            <div className="px-3 pb-3 pt-2 space-y-2 border-t border-[#E4E4E2] dark:border-[#2C2C33]">
              <div className="flex items-center gap-1.5">
                <input
                  type="text"
                  value={profileLabel}
                  onChange={(e) => setProfileLabel(e.target.value)}
                  placeholder="اسم مختصر (مثل: مفتاح المسودات السريعة)"
                  className="flex-1 h-7 px-2.5 text-[11px] bg-[#F6F6F5] dark:bg-[#18181B] border border-[#D4D4D2] dark:border-[#3F3F46] text-[#18181B] dark:text-white focus:outline-none"
                />
                <button
                  type="button"
                  disabled={!config.apiKey.trim() && !isLocalByokBaseUrl(config.baseUrl)}
                  onClick={handleSaveProfile}
                  className="post-press h-7 px-2.5 inline-flex items-center gap-1 bg-[#EBEBEA] dark:bg-[#2E2E35] hover:bg-[#18181B] dark:hover:bg-white text-[#18181B] dark:text-white hover:text-white dark:hover:text-[#18181B] text-[10.5px] font-bold border-0 disabled:opacity-45"
                >
                  <Plus className="w-3 h-3" />
                  <span>حفظ</span>
                </button>
              </div>

              {(config.apiKey || config.profiles.length > 0) && (
                <div className="flex justify-end">
                  <button
                    type="button"
                    data-testid="byok-wipe-all-btn"
                    onClick={handleWipeAll}
                    className="post-press inline-flex items-center gap-1 text-[10.5px] font-bold text-[#991B1B] dark:text-[#FCA5A5] hover:underline bg-transparent border-0"
                  >
                    <Trash2 className="w-3 h-3" />
                    <span>مسح جميع المفاتيح المحفوظة</span>
                  </button>
                </div>
              )}

              {config.profiles.length > 0 && (
                <div className="space-y-1">
                  {config.profiles.map((prof) => (
                    <div
                      key={prof.id}
                      className="flex items-center justify-between gap-2 px-2.5 py-1.5 bg-[#F6F6F5] dark:bg-[#18181B] border border-[#E4E4E2] dark:border-[#2C2C33]"
                    >
                      <button
                        type="button"
                        onClick={() => handleApplyProfile(prof)}
                        className="flex-1 text-right bg-transparent border-0 text-[11px] font-bold text-[#18181B] dark:text-white hover:underline truncate"
                      >
                        {prof.label}{' '}
                        <span
                          dir="ltr"
                          className="font-mono text-[10px] text-[#71717A] dark:text-[#A1A1AA]"
                        >
                          · {prof.provider}
                          {prof.model ? ` / ${prof.model}` : ''}
                        </span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteProfile(prof.id)}
                        aria-label={`حذف ${prof.label}`}
                        className="w-6 h-6 inline-flex items-center justify-center bg-transparent border-0 text-[#71717A] hover:text-[#991B1B] dark:hover:text-[#FCA5A5]"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Compact local token/cost estimate meter */}
      <div
        data-testid="byok-token-meter"
        className="px-3 py-2 bg-[#F6F6F5] dark:bg-[#18181B] border border-[#E4E4E2] dark:border-[#2C2C33] flex flex-wrap items-center justify-between gap-2 text-[10.5px] text-[#52525B] dark:text-[#A1A1AA]"
      >
        <div className="flex flex-wrap items-center gap-2 tabular-nums">
          <span className="font-bold text-[#18181B] dark:text-white">
            الاستهلاك التقديري (محلي):
          </span>
          <span>{usageSummary.totalRequests} طلب</span>
          <span>·</span>
          <span dir="ltr" className="font-mono">
            {(
              usageSummary.totalInputTokens + usageSummary.totalOutputTokens
            ).toLocaleString('en-US')}{' '}
            tokens
          </span>
          {usageSummary.totalCachedTokens > 0 && (
            <>
              <span>·</span>
              <span
                data-testid="vault-cached-tokens"
                className="font-bold text-[#047857] dark:text-[#34D399]"
                title="إجمالي التوكنز المسترجعة من الكاش لدى مزوّدي الذكاء الاصطناعي"
              >
                كاش:{' '}
                <span dir="ltr" className="font-mono">
                  {usageSummary.totalCachedTokens.toLocaleString('en-US')}
                </span>
              </span>
            </>
          )}
          <span>·</span>
          <span dir="ltr" className="font-mono">
            ~${usageSummary.totalCostUsd.toFixed(4)}
          </span>
        </div>
        {usageSummary.totalRequests > 0 && (
          <button
            type="button"
            onClick={() => {
              clearTokenUsage();
              setUsageSummary(summarizeTokenUsage([]));
            }}
            className="text-[10px] font-bold text-[#71717A] hover:text-[#18181B] dark:hover:text-white underline bg-transparent border-0"
          >
            تصفير العداد
          </button>
        )}
      </div>

      <ByokCryptoVaultSection
        currentApiKey={config.apiKey}
        onUnlockKey={(decrypted) => applyKeyInput(decrypted)}
        onClearPlainKey={() => persist({ ...config, apiKey: '' })}
      />

      <WorkspaceStorageCard />

      {!isDesktopRuntime() && (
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
  );
}
