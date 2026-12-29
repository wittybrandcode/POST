import type {
  AiProviderSelection,
  ChatSession,
  EditorialRuleFile,
  EnginePreferences,
  OpenAiCompatiblePreset,
} from '../types/editorial';

const CUSTOM_RULES_KEY = 'post_custom_rules_v1';
const DISABLED_RULES_KEY = 'post_disabled_rule_ids_v1';
const EDITED_RULES_KEY = 'post_edited_rules_v1';
const SESSIONS_STORAGE_KEY = 'post_sessions_v1';
const ACTIVE_SESSION_KEY = 'post_active_session_v1';
const ENGINE_PREFS_KEY = 'post_engine_prefs_v1';
const HIDDEN_AUDIT_MAP_KEY = 'post_hidden_audit_map_v1';

export interface StorageWriteResult {
  ok: boolean;
  quotaExceeded: boolean;
  compacted?: boolean;
}

function isQuotaExceededError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const name = 'name' in err ? String((err as { name?: unknown }).name) : '';
  const code = 'code' in err ? Number((err as { code?: unknown }).code) : 0;
  return (
    name === 'QuotaExceededError' ||
    name === 'NS_ERROR_DOM_QUOTA_REACHED' ||
    code === 22 ||
    code === 1014
  );
}

const DEFAULT_ENGINE_PREFS: EnginePreferences = {
  provider: 'auto',
  openaiPreset: 'openai',
  modelOverrides: {},
  defaultArticleFormat: 'clean',
  defaultWebSearch: true,
  defaultIncludeImages: true,
};

const VALID_PROVIDERS = new Set<AiProviderSelection>([
  'auto',
  'gemini',
  'openai',
  'anthropic',
  'openrouter',
]);

const VALID_OPENAI_PRESETS = new Set<OpenAiCompatiblePreset>([
  'openai',
  'deepseek',
  'groq',
  'xai',
  'cerebras',
  'sambanova',
  'huggingface',
  'github_models',
  'mistral',
  'nvidia',
  'cohere',
  'together',
  'fireworks',
  'siliconflow',
]);

export function loadEnginePreferences(): EnginePreferences {
  try {
    const raw = window.localStorage.getItem(ENGINE_PREFS_KEY);
    if (!raw) return DEFAULT_ENGINE_PREFS;
    const parsed = JSON.parse(raw) as Partial<EnginePreferences>;
    const provider =
      parsed.provider && VALID_PROVIDERS.has(parsed.provider)
        ? parsed.provider
        : 'auto';
    const openaiPreset =
      parsed.openaiPreset && VALID_OPENAI_PRESETS.has(parsed.openaiPreset)
        ? parsed.openaiPreset
        : 'openai';
    const modelOverrides: EnginePreferences['modelOverrides'] = {};
    if (parsed.modelOverrides && typeof parsed.modelOverrides === 'object') {
      for (const [k, v] of Object.entries(parsed.modelOverrides)) {
        if (
          (k === 'gemini' || k === 'openai' || k === 'anthropic' || k === 'openrouter') &&
          typeof v === 'string' &&
          v.trim()
        ) {
          modelOverrides[k] = v.trim();
        }
      }
    }
    return {
      provider,
      openaiPreset,
      modelOverrides,
      defaultArticleFormat:
        parsed.defaultArticleFormat === 'audited' ? 'audited' : 'clean',
      defaultWebSearch: parsed.defaultWebSearch !== false,
      defaultIncludeImages: parsed.defaultIncludeImages !== false,
    };
  } catch {
    return DEFAULT_ENGINE_PREFS;
  }
}

export function saveEnginePreferences(prefs: EnginePreferences): StorageWriteResult {
  try {
    window.localStorage.setItem(ENGINE_PREFS_KEY, JSON.stringify(prefs));
    return { ok: true, quotaExceeded: false };
  } catch (err) {
    return { ok: false, quotaExceeded: isQuotaExceededError(err) };
  }
}

export function loadCustomRules(): EditorialRuleFile[] {
  try {
    const raw = window.localStorage.getItem(CUSTOM_RULES_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is EditorialRuleFile =>
        typeof item === 'object' &&
        item !== null &&
        typeof (item as EditorialRuleFile).id === 'string' &&
        typeof (item as EditorialRuleFile).filename === 'string' &&
        typeof (item as EditorialRuleFile).content === 'string',
    );
  } catch {
    return [];
  }
}

export function saveCustomRules(rules: EditorialRuleFile[]): StorageWriteResult {
  try {
    window.localStorage.setItem(CUSTOM_RULES_KEY, JSON.stringify(rules));
    return { ok: true, quotaExceeded: false };
  } catch (err) {
    return { ok: false, quotaExceeded: isQuotaExceededError(err) };
  }
}

export function loadDisabledRuleIds(): string[] {
  try {
    const raw = window.localStorage.getItem(DISABLED_RULES_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed)
      ? parsed.filter((item): item is string => typeof item === 'string')
      : [];
  } catch {
    return [];
  }
}

export function saveDisabledRuleIds(ids: string[]): void {
  try {
    window.localStorage.setItem(DISABLED_RULES_KEY, JSON.stringify(ids));
  } catch {
    // Ignore
  }
}

export function loadEditedRulesMap(): Record<string, string> {
  try {
    const raw = window.localStorage.getItem(EDITED_RULES_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (typeof parsed !== 'object' || parsed === null) return {};
    const clean: Record<string, string> = {};
    for (const [k, v] of Object.entries(parsed as Record<string, unknown>)) {
      if (typeof v === 'string') {
        clean[k] = v;
      }
    }
    return clean;
  } catch {
    return {};
  }
}

export function saveEditedRulesMap(map: Record<string, string>): StorageWriteResult {
  try {
    window.localStorage.setItem(EDITED_RULES_KEY, JSON.stringify(map));
    return { ok: true, quotaExceeded: false };
  } catch (err) {
    return { ok: false, quotaExceeded: isQuotaExceededError(err) };
  }
}

export function loadHiddenAuditMap(): Record<string, boolean> {
  try {
    const raw = window.localStorage.getItem(HIDDEN_AUDIT_MAP_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (typeof parsed !== 'object' || parsed === null) return {};
    const clean: Record<string, boolean> = {};
    for (const [k, v] of Object.entries(parsed as Record<string, unknown>)) {
      if (typeof v === 'boolean') {
        clean[k] = v;
      }
    }
    return clean;
  } catch {
    return {};
  }
}

export function saveHiddenAuditMap(
  map: Record<string, boolean>,
): StorageWriteResult {
  try {
    window.localStorage.setItem(HIDDEN_AUDIT_MAP_KEY, JSON.stringify(map));
    return { ok: true, quotaExceeded: false };
  } catch (err) {
    return { ok: false, quotaExceeded: isQuotaExceededError(err) };
  }
}

export function loadStoredSessions(): ChatSession[] {
  try {
    const raw = window.localStorage.getItem(SESSIONS_STORAGE_KEY);
    if (!raw) {
      return [];
    }
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) {
      return [];
    }
    return parsed.filter(
      (item): item is ChatSession =>
        typeof item === 'object' &&
        item !== null &&
        typeof (item as ChatSession).id === 'string' &&
        Array.isArray((item as ChatSession).messages),
    );
  } catch {
    return [];
  }
}

export function saveStoredSessions(sessions: ChatSession[]): StorageWriteResult {
  try {
    window.localStorage.setItem(SESSIONS_STORAGE_KEY, JSON.stringify(sessions));
    return { ok: true, quotaExceeded: false };
  } catch (err) {
    try {
      const compact = sessions.map((session) => ({
        ...session,
        messages: session.messages.map((msg) =>
          msg.attachments && msg.attachments.length > 0
            ? {
                ...msg,
                attachments: msg.attachments.map((doc) => ({
                  ...doc,
                  text: '',
                })),
              }
            : msg,
        ),
      }));
      window.localStorage.setItem(
        SESSIONS_STORAGE_KEY,
        JSON.stringify(compact),
      );
      return { ok: true, quotaExceeded: false, compacted: true };
    } catch (innerErr) {
      return {
        ok: false,
        quotaExceeded:
          isQuotaExceededError(innerErr) || isQuotaExceededError(err),
      };
    }
  }
}

export function loadActiveSessionId(): string | null {
  try {
    return window.localStorage.getItem(ACTIVE_SESSION_KEY);
  } catch {
    return null;
  }
}

export function saveActiveSessionId(id: string | null): void {
  try {
    if (id) {
      window.localStorage.setItem(ACTIVE_SESSION_KEY, id);
    } else {
      window.localStorage.removeItem(ACTIVE_SESSION_KEY);
    }
  } catch {
    // Ignore storage errors
  }
}

const CALIBRATION_LOG_KEY = 'post_calibration_log_v1';
const GATE0_OVERRIDES_KEY = 'post_gate0_overrides_v1';

export function loadCalibrationLog(): import('../types/editorial').CalibrationEvent[] {
  try {
    const raw = window.localStorage.getItem(CALIBRATION_LOG_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveCalibrationLog(
  events: import('../types/editorial').CalibrationEvent[],
): void {
  try {
    window.localStorage.setItem(CALIBRATION_LOG_KEY, JSON.stringify(events.slice(0, 300)));
  } catch {
    // Ignore storage quota errors cleanly
  }
}

export function loadGate0Overrides(): Record<
  string,
  import('../types/editorial').Gate0OverrideRecord
> {
  try {
    const raw = window.localStorage.getItem(GATE0_OVERRIDES_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (typeof parsed !== 'object' || parsed === null) return {};
    return parsed as Record<string, import('../types/editorial').Gate0OverrideRecord>;
  } catch {
    return {};
  }
}

export function saveGate0Overrides(
  overrides: Record<string, import('../types/editorial').Gate0OverrideRecord>,
): void {
  try {
    window.localStorage.setItem(GATE0_OVERRIDES_KEY, JSON.stringify(overrides));
  } catch {
    // Ignore storage errors
  }
}

const RULE_VERSIONS_KEY = 'post_rule_versions_v1';

export function loadRuleVersionsMap(): import('./constitutionHealth').RuleVersionsMap {
  try {
    const raw = window.localStorage.getItem(RULE_VERSIONS_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
      return {};
    }
    return parsed as import('./constitutionHealth').RuleVersionsMap;
  } catch {
    return {};
  }
}

export function saveRuleVersionsMap(
  versions: import('./constitutionHealth').RuleVersionsMap,
): { ok: boolean; quotaExceeded: boolean } {
  try {
    window.localStorage.setItem(RULE_VERSIONS_KEY, JSON.stringify(versions));
    return { ok: true, quotaExceeded: false };
  } catch (err) {
    const quotaExceeded =
      err instanceof DOMException &&
      (err.name === 'QuotaExceededError' || err.code === 22);
    return { ok: false, quotaExceeded };
  }
}

