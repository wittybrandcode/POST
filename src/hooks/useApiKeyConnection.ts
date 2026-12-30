import React from 'react';
import {
  buildAuthorizedHeaders,
  notifyAccessGateRequired,
} from '../utils/accessGate';
import { resolveApiUrl } from '../utils/apiBase';
import {
  buildConnectionFingerprint,
  clearKeyHealthMap,
  loadKeyHealthMap,
  mapErrorCodeToHealthStatus,
  saveKeyHealthMap,
  upsertSavedProfile,
  type ConnectProviderResponse,
  type KeyHealthMeta,
  type ProviderErrorCode,
} from '../utils/apiKeyManager';
import {
  clearEncryptedVault,
  type VaultSecretPayload,
} from '../utils/byokCrypto';
import {
  BYOK_MAX_PROFILES,
  BYOK_PRESETS,
  buildByokHeadersFromConfig,
  clearByokConfig,
  createEmptyByokConfig,
  detectProviderFromApiKey,
  findByokPreset,
  isLocalByokBaseUrl,
  loadByokConfig,
  normalizeApiKeyInput,
  saveByokConfig,
  shouldPreservePresetOnDetect,
  sortModelsFreeFirst,
  type ByokConfig,
  type ByokPresetOption,
  type ByokProfile,
  type ByokProviderId,
} from '../utils/byokStorage';
import { formatDiagnosticArabic } from '../utils/errorDiagnostics';

export interface ConnectionStatusFeedback {
  ok: boolean;
  errorCode: ProviderErrorCode;
  message: string;
  latencyMs?: number;
  modelsCount?: number;
}

export interface UseApiKeyConnectionOptions {
  active: boolean;
  preferredServerProviderId?: string;
  hasConfiguredServerProvider: boolean;
  onChanged?: () => void;
}

/**
 * Single source of truth hook for API key lifecycle:
 * paste -> normalize -> auto-detect -> atomic /api/providers/connect ->
 * curate models -> persist health metadata & verified key.
 */
export function useApiKeyConnection(options: UseApiKeyConnectionOptions) {
  const [byok, setByok] = React.useState<ByokConfig>(() => loadByokConfig());
  const [healthMap, setHealthMap] = React.useState<Record<string, KeyHealthMeta>>(
    () => loadKeyHealthMap(),
  );
  const [detectedPresetLabel, setDetectedPresetLabel] = React.useState<string | null>(null);
  const [discoveredModels, setDiscoveredModels] = React.useState<string[]>([]);
  const [connecting, setConnecting] = React.useState(false);
  const [discoveringModels, setDiscoveringModels] = React.useState(false);
  const [status, setStatus] = React.useState<ConnectionStatusFeedback | null>(null);

  const abortRef = React.useRef<AbortController | null>(null);
  const lastModelFetchSigRef = React.useRef('');
  const lastAutoConnectSigRef = React.useRef('');
  const onChangedRef = React.useRef(options.onChanged);
  onChangedRef.current = options.onChanged;

  const persistByok = React.useCallback((next: ByokConfig) => {
    setByok(next);
    saveByokConfig(next);
    onChangedRef.current?.();
  }, []);

  const recordHealth = React.useCallback(
    (fingerprint: string, meta: KeyHealthMeta) => {
      setHealthMap((prev) => {
        const next = { ...prev, [fingerprint]: meta };
        saveKeyHealthMap(next);
        return next;
      });
    },
    [],
  );

  // Reset transient state when modal/panel re-opens without auto-probing already saved keys
  React.useEffect(() => {
    if (!options.active) {
      abortRef.current?.abort();
      return;
    }
    const loaded = loadByokConfig();
    const loadedKey = normalizeApiKeyInput(loaded.apiKey);
    setByok(loaded);
    setHealthMap(loadKeyHealthMap());
    setDetectedPresetLabel(null);
    setDiscoveredModels([]);
    setStatus(null);
    setConnecting(false);
    setDiscoveringModels(false);
    lastModelFetchSigRef.current = '';
    lastAutoConnectSigRef.current = loadedKey
      ? buildConnectionFingerprint(loaded.activeProvider, loaded.baseUrl, loadedKey)
      : '';
  }, [options.active]);

  React.useEffect(() => () => abortRef.current?.abort(), []);

  const activePreset: ByokPresetOption | undefined = findByokPreset(
    byok.activeProvider,
    byok.baseUrl,
  );
  const cleanKey = normalizeApiKeyInput(byok.apiKey);
  const isLocalEndpoint = isLocalByokBaseUrl(byok.baseUrl);
  const usingCustomKey = Boolean(cleanKey) || isLocalEndpoint;
  const activeFingerprint = buildConnectionFingerprint(
    usingCustomKey ? byok.activeProvider : options.preferredServerProviderId || 'gemini',
    usingCustomKey ? byok.baseUrl : '',
    usingCustomKey ? cleanKey : 'server-default',
  );
  const activeHealth = healthMap[activeFingerprint] ?? null;

  const fetchModelsOnly = React.useCallback(
    async (opts?: { force?: boolean; cfgOverride?: ByokConfig; serverProviderId?: string }) => {
      const targetCfg = opts?.cfgOverride ?? byok;
      const key = normalizeApiKeyInput(targetCfg.apiKey);
      const local = isLocalByokBaseUrl(targetCfg.baseUrl);
      const isCustom = Boolean(key) || local;
      const serverProv = opts?.serverProviderId ?? options.preferredServerProviderId;

      if (isCustom && !local && key.length < 12) return [];
      if (!isCustom && !options.hasConfiguredServerProvider) return [];

      const sig = isCustom
        ? `m:${buildConnectionFingerprint(targetCfg.activeProvider, targetCfg.baseUrl, key)}`
        : `m:server:${serverProv ?? 'default'}`;

      if (!opts?.force && lastModelFetchSigRef.current === sig) return discoveredModels;
      lastModelFetchSigRef.current = sig;

      setDiscoveringModels(true);
      try {
        const headers = isCustom
          ? buildByokHeadersFromConfig({
              ...targetCfg,
              enabled: true,
              apiKey: key,
              baseUrl: targetCfg.baseUrl.trim(),
            })
          : {};
        const resp = await fetch(resolveApiUrl('/api/providers/models'), {
          method: 'POST',
          headers: {
            ...buildAuthorizedHeaders({ 'Content-Type': 'application/json' }),
            ...headers,
          },
          body: JSON.stringify({
            provider: isCustom ? targetCfg.activeProvider : serverProv,
          }),
        });
        const json = (await resp.json().catch(() => ({}))) as {
          ok?: boolean;
          models?: string[];
        };
        const fetched = Array.isArray(json.models)
          ? sortModelsFreeFirst(json.models)
          : [];
        if (fetched.length > 0) {
          setDiscoveredModels(fetched);
        }
        return fetched;
      } catch {
        return [];
      } finally {
        setDiscoveringModels(false);
      }
    },
    [
      byok,
      discoveredModels,
      options.hasConfiguredServerProvider,
      options.preferredServerProviderId,
    ],
  );

  /**
   * Atomic 1-call Connect flow via POST /api/providers/connect:
   * discovers models, verifies live completion, auto-selects best editorial model,
   * updates health metadata, and auto-saves verified credentials.
   */
  const connect = React.useCallback(
    async (opts?: {
      cfgOverride?: ByokConfig;
      modelOverride?: string;
      serverProviderId?: string;
      autoSaveProfile?: boolean;
      profileLabel?: string;
    }): Promise<ConnectProviderResponse | null> => {
      const targetCfg = opts?.cfgOverride ?? byok;
      const key = normalizeApiKeyInput(targetCfg.apiKey);
      const base = targetCfg.baseUrl.trim();
      const local = isLocalByokBaseUrl(base);
      const isCustom = Boolean(key) || local;
      const targetModel = (opts?.modelOverride ?? targetCfg.model).trim();
      const serverProv = opts?.serverProviderId ?? options.preferredServerProviderId;

      if (!isCustom && !options.hasConfiguredServerProvider) {
        setStatus({
          ok: false,
          errorCode: 'missing_key',
          message: 'ألصق مفتاح API أو اختر مزوّداً محلياً مثل Ollama للبدء.',
        });
        return null;
      }

      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;

      setConnecting(true);
      setStatus(null);
      try {
        const preparedCfg: ByokConfig = {
          ...targetCfg,
          enabled: isCustom,
          apiKey: key,
          baseUrl: base,
          model: targetModel,
        };
        const headers = isCustom ? buildByokHeadersFromConfig(preparedCfg) : {};
        const resp = await fetch(resolveApiUrl('/api/providers/connect'), {
          method: 'POST',
          headers: {
            ...buildAuthorizedHeaders({ 'Content-Type': 'application/json' }),
            ...headers,
          },
          body: JSON.stringify({
            provider: isCustom ? preparedCfg.activeProvider : serverProv,
            model: targetModel || undefined,
          }),
          signal: controller.signal,
        });

        const json = (await resp.json().catch(() => ({}))) as Partial<ConnectProviderResponse>;
        if ((resp.status === 401 || resp.status === 403) && !json.errorCode) {
          notifyAccessGateRequired();
        }
        if (controller.signal.aborted) return null;

        const models = Array.isArray(json.models)
          ? sortModelsFreeFirst(json.models)
          : [];
        if (models.length > 0) {
          setDiscoveredModels(models);
        }

        const errorCode: ProviderErrorCode =
          json.errorCode ?? (json.ok ? 'ok' : resp.ok ? 'server_error' : 'invalid_key');
        const fp = buildConnectionFingerprint(
          isCustom ? preparedCfg.activeProvider : serverProv || json.provider || 'gemini',
          isCustom ? base : '',
          isCustom ? key : 'server-default',
        );

        const nextHealth: KeyHealthMeta = {
          status: mapErrorCodeToHealthStatus(errorCode, resp.status),
          lastCheckedAt: Date.now(),
          latencyMs: json.latencyMs,
          modelsCount: json.editorialModelsCount ?? models.length,
          lastModel: json.selectedModel || targetModel || undefined,
          ...(json.ok ? {} : { lastError: json.message }),
        };
        recordHealth(fp, nextHealth);

        if (json.ok) {
          const finalModel = json.selectedModel || targetModel;
          let updatedProfiles = preparedCfg.profiles;
          if (isCustom && opts?.autoSaveProfile) {
            const preset = findByokPreset(preparedCfg.activeProvider, base);
            const label =
              opts.profileLabel?.trim() ||
              preset?.shortLabel ||
              preparedCfg.activeProvider;
            updatedProfiles = upsertSavedProfile(
              preparedCfg.profiles,
              {
                label,
                provider: preparedCfg.activeProvider,
                apiKey: key,
                baseUrl: base || undefined,
                model: finalModel || undefined,
              },
              BYOK_MAX_PROFILES,
            ).profiles;
          }
          if (isCustom) {
            persistByok({
              ...preparedCfg,
              enabled: true,
              model: finalModel,
              profiles: updatedProfiles,
            });
          }
          setStatus({
            ok: true,
            errorCode: 'ok',
            message: json.message || 'متصل وجاهز للتحرير.',
            latencyMs: json.latencyMs,
            modelsCount: json.editorialModelsCount ?? models.length,
          });
        } else {
          setStatus({
            ok: false,
            errorCode,
            message: formatDiagnosticArabic(json.message, resp.status),
            latencyMs: json.latencyMs,
          });
        }
        return json as ConnectProviderResponse;
      } catch (err) {
        if (controller.signal.aborted) return null;
        const msg = formatDiagnosticArabic(
          err instanceof Error ? err.message : 'Failed to fetch',
        );
        setStatus({
          ok: false,
          errorCode: 'network',
          message: msg,
        });
        return null;
      } finally {
        if (abortRef.current === controller) {
          setConnecting(false);
        }
      }
    },
    [
      byok,
      options.hasConfiguredServerProvider,
      options.preferredServerProviderId,
      persistByok,
      recordHealth,
    ],
  );

  // Auto-load live models for the active server key when the modal opens with no custom key
  React.useEffect(() => {
    if (!options.active || usingCustomKey || !options.hasConfiguredServerProvider) {
      return;
    }
    const timer = window.setTimeout(() => {
      void fetchModelsOnly({ serverProviderId: options.preferredServerProviderId });
    }, 100);
    return () => window.clearTimeout(timer);
  }, [
    options.active,
    usingCustomKey,
    options.hasConfiguredServerProvider,
    options.preferredServerProviderId,
    fetchModelsOnly,
  ]);

  // Auto-connect when a user pastes a realistic API key (debounced)
  React.useEffect(() => {
    if (!options.active || !usingCustomKey) return;
    if (!isLocalEndpoint && cleanKey.length < 18) return;
    if (isLocalEndpoint && !cleanKey) return; // Don't auto-probe local URL until user taps connect
    const sig = buildConnectionFingerprint(byok.activeProvider, byok.baseUrl, cleanKey);
    if (lastAutoConnectSigRef.current === sig) return;

    const timer = window.setTimeout(() => {
      lastAutoConnectSigRef.current = sig;
      void connect({ cfgOverride: byok, autoSaveProfile: true });
    }, 750);
    return () => window.clearTimeout(timer);
  }, [
    options.active,
    usingCustomKey,
    isLocalEndpoint,
    cleanKey,
    byok,
    connect,
  ]);

  const applyKeyInput = React.useCallback(
    (rawValue: string): { nextModel?: string; switchedPreset: boolean } => {
      const cleaned = normalizeApiKeyInput(rawValue);
      setStatus(null);
      if (!cleaned) {
        setDetectedPresetLabel(null);
        setDiscoveredModels([]);
        lastAutoConnectSigRef.current = '';
        lastModelFetchSigRef.current = '';
        setByok((prev) => ({
          ...prev,
          apiKey: '',
          enabled: isLocalByokBaseUrl(prev.baseUrl),
        }));
        return { switchedPreset: false };
      }

      const detected = detectProviderFromApiKey(cleaned);
      const keepCurrent = shouldPreservePresetOnDetect(activePreset?.id, detected?.id);

      if (detected && !keepCurrent) {
        const switched = activePreset?.id !== detected.id;
        if (switched) {
          setDiscoveredModels([]);
          lastModelFetchSigRef.current = '';
        }
        setDetectedPresetLabel(detected.shortLabel);
        const nextModel = switched ? detected.defaultModel : byok.model || detected.defaultModel;
        setByok((prev) => ({
          ...prev,
          enabled: true,
          apiKey: cleaned,
          activeProvider: detected.provider,
          baseUrl: detected.baseUrl,
          model: nextModel,
        }));
        return { nextModel, switchedPreset: switched };
      }

      setDetectedPresetLabel(null);
      setByok((prev) => ({
        ...prev,
        enabled: true,
        apiKey: cleaned,
      }));
      return { switchedPreset: false };
    },
    [activePreset?.id, byok.model],
  );

  const selectPreset = React.useCallback((preset: ByokPresetOption) => {
    abortRef.current?.abort();
    setDiscoveredModels([]);
    setDetectedPresetLabel(null);
    setStatus(null);
    lastModelFetchSigRef.current = '';
    lastAutoConnectSigRef.current = '';
    setByok((prev) => ({
      ...prev,
      enabled: Boolean(normalizeApiKeyInput(prev.apiKey)) || !preset.requiresKey,
      activeProvider: preset.provider,
      baseUrl: preset.baseUrl,
      model: preset.defaultModel,
    }));
  }, []);

  const saveCurrentProfile = React.useCallback(
    (label: string, modelOverride?: string) => {
      const key = normalizeApiKeyInput(byok.apiKey);
      const base = byok.baseUrl.trim();
      if (!key && !isLocalByokBaseUrl(base)) return null;
      const preset = findByokPreset(byok.activeProvider, base);
      const finalLabel = label.trim() || preset?.shortLabel || byok.activeProvider;
      const model = modelOverride?.trim() || byok.model.trim() || preset?.defaultModel;
      const { profiles } = upsertSavedProfile(
        byok.profiles,
        {
          label: finalLabel,
          provider: byok.activeProvider,
          apiKey: key,
          baseUrl: base || undefined,
          model,
        },
        BYOK_MAX_PROFILES,
      );
      const next: ByokConfig = {
        ...byok,
        enabled: true,
        apiKey: key,
        baseUrl: base,
        model: model ?? '',
        profiles,
      };
      persistByok(next);
      return finalLabel;
    },
    [byok, persistByok],
  );

  const applyProfile = React.useCallback(
    (profile: ByokProfile) => {
      abortRef.current?.abort();
      setDiscoveredModels([]);
      setDetectedPresetLabel(null);
      setStatus(null);
      lastModelFetchSigRef.current = '';
      lastAutoConnectSigRef.current = '';
      const next: ByokConfig = {
        ...byok,
        enabled: true,
        activeProvider: profile.provider,
        apiKey: normalizeApiKeyInput(profile.apiKey),
        baseUrl: profile.baseUrl ?? '',
        model: profile.model ?? '',
      };
      persistByok(next);
      return next;
    },
    [byok, persistByok],
  );

  const deleteProfile = React.useCallback(
    (id: string) => {
      persistByok({
        ...byok,
        profiles: byok.profiles.filter((p) => p.id !== id),
      });
    },
    [byok, persistByok],
  );

  const clearPlainKey = React.useCallback(
    (targetKey?: string) => {
      abortRef.current?.abort();
      const target = normalizeApiKeyInput(targetKey ?? byok.apiKey);
      const nextProfiles = target
        ? byok.profiles.filter((p) => normalizeApiKeyInput(p.apiKey) !== target)
        : byok.profiles;
      const keepLocal = isLocalByokBaseUrl(byok.baseUrl);
      const next: ByokConfig = {
        ...byok,
        apiKey: '',
        enabled: keepLocal,
        profiles: nextProfiles,
      };
      setDetectedPresetLabel(null);
      setDiscoveredModels([]);
      lastModelFetchSigRef.current = '';
      lastAutoConnectSigRef.current = '';
      persistByok(next);
    },
    [byok, persistByok],
  );

  const applyUnlockedVault = React.useCallback(
    (payload: VaultSecretPayload) => {
      const cleanedKey = normalizeApiKeyInput(payload.apiKey);
      if (!cleanedKey) return;
      const validProviders: ByokProviderId[] = [
        'gemini',
        'openai',
        'anthropic',
        'openrouter',
      ];
      const hasValidProvider =
        typeof payload.provider === 'string' &&
        validProviders.includes(payload.provider as ByokProviderId);

      if (hasValidProvider) {
        setStatus(null);
        setDiscoveredModels([]);
        lastModelFetchSigRef.current = '';
        lastAutoConnectSigRef.current = '';
        const nextProvider = payload.provider as ByokProviderId;
        const nextBase = payload.baseUrl ?? '';
        const preset = findByokPreset(nextProvider, nextBase);
        setDetectedPresetLabel(preset?.shortLabel ?? null);
        setByok((prev) => ({
          ...prev,
          enabled: true,
          activeProvider: nextProvider,
          apiKey: cleanedKey,
          baseUrl: nextBase,
          model: payload.model ?? preset?.defaultModel ?? prev.model,
        }));
        return;
      }
      applyKeyInput(cleanedKey);
    },
    [applyKeyInput],
  );

  const wipeAll = React.useCallback(() => {
    abortRef.current?.abort();
    clearByokConfig();
    clearKeyHealthMap();
    clearEncryptedVault();
    setByok(createEmptyByokConfig());
    setHealthMap({});
    setDetectedPresetLabel(null);
    setDiscoveredModels([]);
    setStatus(null);
    lastModelFetchSigRef.current = '';
    lastAutoConnectSigRef.current = '';
    onChangedRef.current?.();
  }, []);

  return {
    byok,
    setByok,
    persistByok,
    healthMap,
    activeHealth,
    activeFingerprint,
    activePreset,
    cleanKey,
    isLocalEndpoint,
    usingCustomKey,
    detectedPresetLabel,
    discoveredModels,
    discoveringModels,
    connecting,
    status,
    setStatus,
    connect,
    fetchModelsOnly,
    applyKeyInput,
    applyUnlockedVault,
    clearPlainKey,
    selectPreset,
    saveCurrentProfile,
    applyProfile,
    deleteProfile,
    wipeAll,
    defaultPreset: BYOK_PRESETS[0],
  };
}
