import React from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ClipboardPaste,
  ExternalLink,
  Eye,
  EyeOff,
  Loader2,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Trash2,
  X,
  XCircle,
} from 'lucide-react';
import { isDesktopRuntime } from '../../utils/apiBase';
import {
  BYOK_PRESETS,
  isByokConfigActive,
  type ByokProfile,
} from '../../utils/byokStorage';
import { useApiKeyConnection } from '../../hooks/useApiKeyConnection';
import {
  clearTokenUsage,
  loadTokenUsageEntries,
  summarizeTokenUsage,
} from '../../utils/tokenMeter';
import { ByokCryptoVaultSection } from './ByokCryptoVaultSection';
import { ConnectionsList } from './ConnectionsList';
import { DriveSyncCard } from './DriveSyncCard';
import { ModelPicker } from './ModelPicker';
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
  const conn = useApiKeyConnection({
    active: true,
    hasConfiguredServerProvider: false,
    onChanged: onConfigChanged,
  });

  const [showKey, setShowKey] = React.useState(false);
  const [advancedOpen, setAdvancedOpen] = React.useState(() => {
    const base = conn.byok.baseUrl;
    if (!base) return false;
    return !BYOK_PRESETS.some((p) => p.baseUrl === base && p.id !== 'ollama');
  });
  const [usageSummary, setUsageSummary] = React.useState(() =>
    summarizeTokenUsage(loadTokenUsageEntries()),
  );
  const keyInputRef = React.useRef<HTMLInputElement>(null);

  React.useEffect(() => {
    const refreshUsage = () =>
      setUsageSummary(summarizeTokenUsage(loadTokenUsageEntries()));
    window.addEventListener('post:token-usage-updated', refreshUsage);
    return () =>
      window.removeEventListener('post:token-usage-updated', refreshUsage);
  }, []);

  React.useEffect(() => {
    if (!initialPresetId) return;
    const preset = BYOK_PRESETS.find((p) => p.id === initialPresetId);
    if (!preset) return;
    conn.selectPreset(preset);
    if (preset.category === 'local') setAdvancedOpen(true);
    const focusTimer = window.setTimeout(() => keyInputRef.current?.focus(), 60);
    return () => window.clearTimeout(focusTimer);
    // Apply only when initialPresetId changes
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialPresetId]);

  const handlePasteFromClipboard = async () => {
    if (typeof navigator === 'undefined' || !navigator.clipboard?.readText) {
      conn.setStatus({
        ok: false,
        errorCode: 'bad_request',
        message: 'اضغط Ctrl+V داخل الحقل للصق المفتاح.',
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
          message: 'الحافظة فارغة حالياً.',
        });
        return;
      }
      conn.applyKeyInput(text);
    } catch {
      conn.setStatus({
        ok: false,
        errorCode: 'bad_request',
        message: 'اضغط Ctrl+V داخل الحقل للصق المفتاح.',
      });
      keyInputRef.current?.focus();
    }
  };

  const combinedModels = Array.from(
    new Set(
      [
        conn.byok.model.trim(),
        ...conn.discoveredModels,
        ...(conn.activePreset?.suggestedModels ?? []),
      ].filter(Boolean),
    ),
  );

  const handleProfileRun = (prof: ByokProfile) => {
    const nextCfg = conn.applyProfile(prof);
    void conn.connect({ cfgOverride: nextCfg, modelOverride: nextCfg.model });
  };

  const isActive = isByokConfigActive(conn.byok);

  return (
    <div className="space-y-3" data-testid="byok-vault-tab">
      {/* Privacy banner + active switch */}
      <div className="p-2.5 bg-[#ECFDF5] dark:bg-[#12261F] border border-[#A7F3D0] dark:border-[#1E4738] flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex items-start gap-2 min-w-0 flex-1">
          <ShieldCheck className="w-4 h-4 text-[#047857] dark:text-[#34D399] shrink-0 mt-0.5" />
          <p className="text-[11px] leading-snug text-[#065F46] dark:text-[#A7F3D0]">
            مفتاحك يُحفظ في جهازك فقط ولا يُخزَّن على الخادم. يُفحص ويُفعَّل تلقائياً فور اللصق.
          </p>
        </div>
        <label className="inline-flex items-center gap-1.5 text-[10.5px] font-bold text-[#065F46] dark:text-[#A7F3D0] cursor-pointer shrink-0">
          <input
            type="checkbox"
            data-testid="byok-enable-toggle"
            checked={conn.byok.enabled}
            onChange={(e) =>
              conn.persistByok({ ...conn.byok, enabled: e.target.checked })
            }
            className="w-3.5 h-3.5 accent-[#047857] dark:accent-[#34D399]"
          />
          <span>{isActive ? 'مفعّل' : 'تفعيل'}</span>
        </label>
      </div>

      {/* Step 1: Smart key entry */}
      <div className="p-3.5 bg-white dark:bg-[#202024] border border-[#E4E4E2] dark:border-[#2C2C33] space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <label
            htmlFor="byok-api-key"
            className="text-[12px] font-extrabold text-[#18181B] dark:text-white"
          >
            ألصق مفتاح API هنا — سنتعرّف على المزوّد تلقائياً
          </label>
          {conn.activePreset?.keyHintUrl && (
            <a
              href={conn.activePreset.keyHintUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 text-[10.5px] font-semibold text-[#047857] dark:text-[#34D399] hover:underline"
            >
              <span>{conn.activePreset.keyHintLabel}</span>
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
            dir={conn.isLocalEndpoint && !conn.byok.apiKey ? 'rtl' : 'ltr'}
            autoComplete="off"
            spellCheck={false}
            value={conn.byok.apiKey}
            onChange={(e) => conn.applyKeyInput(e.target.value)}
            placeholder={
              conn.isLocalEndpoint
                ? 'اختياري للنموذج المحلي'
                : conn.activePreset?.keyPrefixHint ||
                  'AIza... / sk-or-... / gsk_... / sk-ant-... / sk-...'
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

          {conn.byok.apiKey && (
            <button
              type="button"
              onClick={() => conn.applyKeyInput('')}
              aria-label="مسح المفتاح"
              className="post-press h-9 w-9 inline-flex items-center justify-center bg-[#EBEBEA] dark:bg-[#2E2E35] hover:bg-[#FEF2F2] dark:hover:bg-[#261618] text-[#52525B] hover:text-[#991B1B] dark:hover:text-[#FCA5A5] border-0 shrink-0"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        {conn.detectedPresetLabel && (
          <div
            data-testid="byok-detected-badge"
            className="inline-flex items-center gap-1.5 text-[11px] font-bold text-[#047857] dark:text-[#34D399]"
          >
            <Sparkles className="w-3.5 h-3.5 shrink-0" />
            <span>تم التعرّف تلقائياً: {conn.detectedPresetLabel}</span>
          </div>
        )}

        <ModelPicker
          value={conn.byok.model}
          models={combinedModels}
          discovering={conn.discoveringModels}
          discoveredCount={conn.discoveredModels.length}
          canRefresh={conn.usingCustomKey}
          placeholder={conn.activePreset?.defaultModel || 'gemini-2.5-flash'}
          onChange={(nextModel) =>
            conn.persistByok({ ...conn.byok, model: nextModel })
          }
          onRefresh={() => void conn.fetchModelsOnly({ force: true })}
        />

        <div className="flex flex-wrap items-center gap-2 pt-1">
          <button
            type="button"
            data-testid="byok-test-models-btn"
            disabled={conn.connecting}
            onClick={() => void conn.connect({ autoSaveProfile: true })}
            className="post-press h-9 px-4 inline-flex items-center justify-center gap-1.5 bg-[#18181B] dark:bg-white text-white dark:text-[#18181B] hover:bg-[#313138] dark:hover:bg-[#E4E4E2] text-[11.5px] font-bold border-0 disabled:opacity-50 shrink-0"
          >
            {conn.connecting ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <RefreshCw className="w-3.5 h-3.5" />
            )}
            <span>فحص وتفعيل المفتاح</span>
          </button>

          {(conn.byok.apiKey || conn.byok.profiles.length > 0) && (
            <button
              type="button"
              data-testid="byok-wipe-all-btn"
              onClick={conn.wipeAll}
              className="post-press inline-flex items-center gap-1 text-[10.5px] font-bold text-[#991B1B] dark:text-[#FCA5A5] hover:underline bg-transparent border-0"
            >
              <Trash2 className="w-3 h-3" />
              <span>مسح جميع المفاتيح</span>
            </button>
          )}
        </div>

        {conn.status && (
          <div
            data-testid="byok-test-status"
            className={`px-2.5 py-2 text-[11px] flex items-center gap-2 border ${
              conn.status.ok
                ? 'bg-[#ECFDF5] dark:bg-[#12261F] text-[#047857] dark:text-[#34D399] border-[#A7F3D0] dark:border-[#1E4738]'
                : conn.status.errorCode === 'quota_exceeded' ||
                    conn.status.errorCode === 'model_unavailable'
                  ? 'bg-[#FFFBEB] dark:bg-[#272011] border-[#FDE68A] dark:border-[#594418] text-[#92400E] dark:text-[#FCD34D]'
                  : 'bg-[#FEF2F2] dark:bg-[#261618] text-[#991B1B] dark:text-[#FCA5A5] border-[#FECACA] dark:border-[#522328]'
            }`}
          >
            {conn.status.ok ? (
              <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
            ) : conn.status.errorCode === 'quota_exceeded' ||
              conn.status.errorCode === 'model_unavailable' ? (
              <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
            ) : (
              <XCircle className="w-3.5 h-3.5 shrink-0" />
            )}
            <span className="flex-1">{conn.status.message}</span>
            {typeof conn.status.latencyMs === 'number' && (
              <span dir="ltr" className="font-mono text-[10px] tabular-nums">
                {conn.status.latencyMs}ms
              </span>
            )}
          </div>
        )}
      </div>

      {/* Saved Verified Connections */}
      {conn.byok.profiles.length > 0 && (
        <ConnectionsList
          profiles={conn.byok.profiles}
          healthMap={conn.healthMap}
          activeProvider={conn.byok.activeProvider}
          activeBaseUrl={conn.byok.baseUrl}
          activeApiKey={conn.byok.apiKey}
          busy={conn.connecting}
          onActivate={handleProfileRun}
          onRetest={handleProfileRun}
          onDelete={conn.deleteProfile}
        />
      )}

      {/* Full Market Provider Grid */}
      <div className="space-y-1.5">
        <div className="text-[11px] font-bold text-[#52525B] dark:text-[#A1A1AA]">
          أو اختر المزوّد يدوياً ({BYOK_PRESETS.length} منصة متاحة)
        </div>
        <ProviderPresetGrid
          selectedPresetId={conn.activePreset?.id}
          onSelect={(preset) => {
            conn.selectPreset(preset);
            if (preset.category === 'local') setAdvancedOpen(true);
          }}
          columnsClassName="grid-cols-2 sm:grid-cols-4"
          defaultFilter="all"
        />
        {conn.activePreset?.notesAr && (
          <p className="text-[10.5px] leading-snug text-[#52525B] dark:text-[#A1A1AA]">
            {conn.activePreset.notesAr}
          </p>
        )}
      </div>

      {/* Collapsible Advanced Base URL */}
      <div className="bg-white dark:bg-[#202024] border border-[#E4E4E2] dark:border-[#2C2C33]">
        <button
          type="button"
          data-testid="byok-advanced-toggle"
          onClick={() => setAdvancedOpen((prev) => !prev)}
          aria-expanded={advancedOpen}
          className="w-full px-3 py-2 flex items-center justify-between text-[11px] font-bold text-[#18181B] dark:text-white bg-transparent border-0 hover:bg-[#F6F6F5] dark:hover:bg-[#27272C] transition-colors"
        >
          <span>إعدادات متقدمة (Base URL)</span>
          <ChevronDown
            data-open={advancedOpen}
            className="post-chevron w-3.5 h-3.5 text-[#52525B] dark:text-[#A1A1AA]"
          />
        </button>

        <div data-open={advancedOpen} className="post-accordion">
          <div className="post-accordion-inner">
            <div className="px-3 pb-3 pt-2 border-t border-[#E4E4E2] dark:border-[#2C2C33] space-y-1">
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
                value={conn.byok.baseUrl}
                onChange={(e) =>
                  conn.persistByok({ ...conn.byok, baseUrl: e.target.value })
                }
                placeholder="https://api.openai.com/v1"
                className="w-full h-8 px-2.5 text-[11px] font-mono bg-[#F6F6F5] dark:bg-[#18181B] border border-[#D4D4D2] dark:border-[#3F3F46] text-[#18181B] dark:text-white focus:outline-none focus:border-[#18181B] dark:focus:border-white"
              />
            </div>
          </div>
        </div>
      </div>

      {/* Local token meter */}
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
        currentApiKey={conn.byok.apiKey}
        currentMeta={{
          provider: conn.byok.activeProvider,
          baseUrl: conn.byok.baseUrl,
          model: conn.byok.model,
        }}
        onUnlockPayload={(payload) => conn.applyUnlockedVault(payload)}
        onClearPlainKey={() => conn.clearPlainKey(conn.byok.apiKey)}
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
