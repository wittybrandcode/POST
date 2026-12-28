import {
  Activity,
  CheckCircle2,
  KeyRound,
  RotateCcw,
  XCircle,
} from 'lucide-react';
import type {
  AiProviderSelection,
  CompatiblePresetOption,
  OpenAiCompatiblePreset,
  PublicAiProviderOption,
} from '../../types/editorial';
import { CUSTOM_MODEL_OPTION, type ProviderTestState } from './types';

interface ProviderCardProps {
  provider: PublicAiProviderOption;
  isSelected: boolean;
  activeModel: string;
  suggestions: string[];
  isCustomInput: boolean;
  isOverridden: boolean;
  hasCustomOpenAiBaseUrl: boolean;
  compatiblePresets: CompatiblePresetOption[];
  activeOpenAiPreset: OpenAiCompatiblePreset;
  testState?: ProviderTestState;
  onSelectProvider: (providerId: Exclude<AiProviderSelection, 'auto'>) => void;
  onChangeOpenAiPreset: (preset: OpenAiCompatiblePreset) => void;
  onSetCustomMode: (
    providerId: Exclude<AiProviderSelection, 'auto'>,
    enabled: boolean,
  ) => void;
  onModelChange: (
    providerId: Exclude<AiProviderSelection, 'auto'>,
    nextModel: string,
  ) => void;
  onTestProvider: (
    providerId: Exclude<AiProviderSelection, 'auto'>,
    model: string,
  ) => void;
  onAddKeyForProvider: (
    providerId: Exclude<AiProviderSelection, 'auto'>,
  ) => void;
}

export function ProviderCard({
  provider: p,
  isSelected,
  activeModel,
  suggestions,
  isCustomInput,
  isOverridden,
  hasCustomOpenAiBaseUrl,
  compatiblePresets,
  activeOpenAiPreset,
  testState,
  onSelectProvider,
  onChangeOpenAiPreset,
  onSetCustomMode,
  onModelChange,
  onTestProvider,
  onAddKeyForProvider,
}: ProviderCardProps) {
  return (
    <div
      data-testid={`provider-card-${p.id}`}
      className={`bg-white dark:bg-[#202024] p-3 space-y-2 transition-colors ${
        isSelected ? 'ring-1 ring-[#18181B] dark:ring-white' : ''
      }`}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="flex items-center gap-1.5 flex-wrap">
            <span className="text-[11.5px] font-extrabold text-[#18181B] dark:text-white">
              {p.label}
            </span>
            <span
              className={`px-1.5 py-0 text-[9.5px] font-bold ${
                p.configured
                  ? 'bg-[#ECFDF5] text-[#047857] dark:bg-[#12261F] dark:text-[#34D399]'
                  : 'bg-[#F6F6F5] text-[#71717A] dark:bg-[#27272C] dark:text-[#A1A1AA]'
              }`}
            >
              {p.configured ? 'مفعّل وجاهز' : 'غير مفعّل بعد'}
            </span>
          </div>
          <div
            dir="ltr"
            className="mt-0.5 text-[10.5px] font-mono text-[#52525B] dark:text-[#A1A1AA] truncate"
          >
            {activeModel}
          </div>
        </div>

        <button
          type="button"
          disabled={!p.configured}
          onClick={() => onSelectProvider(p.id)}
          className={`post-press border-0 h-6 px-2.5 text-[10.5px] font-bold shrink-0 ${
            !p.configured
              ? 'bg-[#EBEBEA]/60 dark:bg-[#27272C] text-[#A1A1AA] dark:text-[#71717A] cursor-not-allowed'
              : isSelected
                ? 'bg-[#18181B] dark:bg-white text-white dark:text-[#18181B]'
                : 'bg-[#EBEBEA] dark:bg-[#313138] text-[#18181B] dark:text-white hover:bg-[#18181B] hover:text-white dark:hover:bg-white dark:hover:text-[#18181B]'
          }`}
        >
          {isSelected ? 'نشط' : 'اعتماد'}
        </button>
      </div>

      {p.id === 'openai' &&
        !hasCustomOpenAiBaseUrl &&
        compatiblePresets.length > 0 && (
          <div className="space-y-1 pt-1.5 border-t border-[#E4E4E2] dark:border-[#2C2C33]">
            <label
              htmlFor="openai-compatible-preset"
              className="block text-[10.5px] font-bold text-[#52525B] dark:text-[#D4D4D8]"
            >
              نقطة الاتصال المتوافقة (OpenAI API)
            </label>
            <select
              id="openai-compatible-preset"
              value={activeOpenAiPreset}
              onChange={(e) =>
                onChangeOpenAiPreset(e.target.value as OpenAiCompatiblePreset)
              }
              className="w-full h-7 px-2 text-[11px] font-semibold text-[#18181B] dark:text-white bg-[#F6F6F5] dark:bg-[#18181B] border border-[#E4E4E2] dark:border-[#3A3A44] focus:border-[#F40009] focus:outline-none"
            >
              {compatiblePresets.map((cp) => (
                <option key={cp.id} value={cp.id}>
                  {cp.label}
                </option>
              ))}
            </select>
          </div>
        )}

      <div className="space-y-1 pt-1.5 border-t border-[#E4E4E2] dark:border-[#2C2C33]">
        <div className="flex items-center justify-between gap-2">
          <label
            htmlFor={`model-select-${p.id}`}
            className="text-[10.5px] font-bold text-[#52525B] dark:text-[#D4D4D8]"
          >
            النموذج المختار
          </label>
          {isOverridden && (
            <button
              type="button"
              onClick={() => {
                onSetCustomMode(p.id, false);
                onModelChange(p.id, p.model);
              }}
              className="post-press inline-flex items-center gap-1 h-5 px-1.5 text-[9.5px] font-bold bg-[#FFFBEB] dark:bg-[#261F12] border border-[#FDE68A] dark:border-[#4D3D1C] text-[#B45309] dark:text-[#FBBF24] hover:bg-[#B45309] hover:text-white"
            >
              <RotateCcw className="w-2.5 h-2.5" />
              <span>الافتراضي</span>
            </button>
          )}
        </div>

        <select
          id={`model-select-${p.id}`}
          dir="ltr"
          value={isCustomInput ? CUSTOM_MODEL_OPTION : activeModel}
          onChange={(e) => {
            const val = e.target.value;
            if (val === CUSTOM_MODEL_OPTION) {
              onSetCustomMode(p.id, true);
            } else {
              onSetCustomMode(p.id, false);
              onModelChange(p.id, val);
            }
          }}
          className="w-full h-7 px-2 text-[11px] font-mono text-[#18181B] dark:text-white bg-[#F6F6F5] dark:bg-[#18181B] border border-[#E4E4E2] dark:border-[#3A3A44] focus:border-[#F40009] focus:outline-none"
        >
          {suggestions.map((m) => (
            <option key={m} value={m}>
              {m}
            </option>
          ))}
          <option value={CUSTOM_MODEL_OPTION}>Custom model ID...</option>
        </select>

        {isCustomInput && (
          <input
            type="text"
            dir="ltr"
            value={activeModel}
            onChange={(e) => onModelChange(p.id, e.target.value)}
            placeholder="e.g. gemini-2.5-pro or deepseek-chat"
            aria-label={`معرّف النموذج المخصص لمزود ${p.label}`}
            className="w-full h-7 px-2 text-[11px] font-mono text-[#18181B] dark:text-white bg-[#F6F6F5] dark:bg-[#18181B] border border-[#F40009] focus:outline-none"
          />
        )}
      </div>

      <div className="pt-1.5 border-t border-[#E4E4E2] dark:border-[#2C2C33] flex flex-wrap items-center justify-between gap-1.5">
        {p.configured ? (
          <button
            type="button"
            data-testid={`test-provider-${p.id}`}
            disabled={Boolean(testState?.loading)}
            onClick={() => onTestProvider(p.id, activeModel)}
            className="post-press border-0 inline-flex items-center gap-1 h-6 px-2 text-[10.5px] font-bold bg-[#EBEBEA] dark:bg-[#313138] hover:bg-[#DCDCD9] dark:hover:bg-[#3D3D46] text-[#18181B] dark:text-white whitespace-nowrap shrink-0"
          >
            <Activity className="w-2.5 h-2.5 text-[#52525B] dark:text-[#A1A1AA] shrink-0" />
            <span>{testState?.loading ? 'جاري الفحص...' : 'فحص الاتصال'}</span>
          </button>
        ) : (
          <button
            type="button"
            data-testid={`add-key-provider-${p.id}`}
            onClick={() => onAddKeyForProvider(p.id)}
            className="post-press inline-flex items-center gap-1 h-6 px-2.5 text-[10.5px] font-bold bg-[#18181B] dark:bg-white border border-transparent text-white dark:text-[#18181B] hover:bg-[#313138] dark:hover:bg-[#E4E4E2] whitespace-nowrap"
          >
            <KeyRound className="w-2.5 h-2.5 shrink-0" />
            <span>أضف مفتاحك الآن</span>
          </button>
        )}

        {testState && !testState.loading && (
          <span
            className={`inline-flex items-center gap-1 text-[10.5px] font-bold leading-snug ${
              testState.ok
                ? 'text-[#047857] dark:text-[#34D399]'
                : 'text-[#991B1B] dark:text-[#FCA5A5]'
            }`}
          >
            {testState.ok ? (
              <CheckCircle2 className="w-3 h-3 shrink-0" />
            ) : (
              <XCircle className="w-3 h-3 shrink-0" />
            )}
            <span>
              {testState.ok && testState.latencyMs
                ? `متصل ويعمل (${testState.latencyMs}ms)`
                : testState.message}
            </span>
          </span>
        )}
      </div>
    </div>
  );
}
