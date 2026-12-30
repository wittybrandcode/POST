import {
  CheckCircle2,
  RefreshCw,
  Trash2,
  AlertTriangle,
  XCircle,
  Clock,
} from 'lucide-react';
import {
  buildConnectionFingerprint,
  maskApiKey,
  type KeyHealthMeta,
} from '../../utils/apiKeyManager';
import { findByokPreset, type ByokProfile } from '../../utils/byokStorage';

interface ConnectionsListProps {
  profiles: ByokProfile[];
  healthMap: Record<string, KeyHealthMeta>;
  activeProvider: string;
  activeBaseUrl: string;
  activeApiKey: string;
  busy: boolean;
  onActivate: (profile: ByokProfile) => void;
  onRetest: (profile: ByokProfile) => void;
  onDelete: (id: string) => void;
}

function renderHealthPill(meta: KeyHealthMeta | undefined) {
  if (!meta || meta.status === 'unverified') {
    return (
      <span className="inline-flex items-center gap-1 text-[9.5px] font-semibold text-[#71717A] dark:text-[#A1A1AA]">
        <Clock className="w-2.5 h-2.5" />
        <span>غير مفحوص</span>
      </span>
    );
  }
  if (meta.status === 'verified') {
    return (
      <span className="inline-flex items-center gap-1 text-[9.5px] font-bold text-[#047857] dark:text-[#34D399]">
        <CheckCircle2 className="w-2.5 h-2.5" />
        <span>
          موثّق{typeof meta.latencyMs === 'number' ? ` · ${meta.latencyMs}ms` : ''}
        </span>
      </span>
    );
  }
  if (meta.status === 'quota' || meta.status === 'model_error') {
    return (
      <span className="inline-flex items-center gap-1 text-[9.5px] font-bold text-[#B45309] dark:text-[#FBBF24]">
        <AlertTriangle className="w-2.5 h-2.5" />
        <span>{meta.status === 'quota' ? 'نفدت الحصة' : 'مشكلة نموذج'}</span>
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 text-[9.5px] font-bold text-[#991B1B] dark:text-[#FCA5A5]">
      <XCircle className="w-2.5 h-2.5" />
      <span>{meta.status === 'invalid' ? 'مفتاح مرفوض' : 'غير متصل'}</span>
    </span>
  );
}

export function ConnectionsList({
  profiles,
  healthMap,
  activeProvider,
  activeBaseUrl,
  activeApiKey,
  busy,
  onActivate,
  onRetest,
  onDelete,
}: ConnectionsListProps) {
  if (profiles.length === 0) return null;

  return (
    <div className="space-y-1.5" data-testid="saved-connections-list">
      <div className="text-[11px] font-bold text-[#52525B] dark:text-[#A1A1AA]">
        مفاتيحي المتصلة ({profiles.length})
      </div>
      <div className="space-y-1.5">
        {profiles.map((prof) => {
          const isCurrent =
            prof.provider === activeProvider &&
            (prof.baseUrl ?? '').trim().replace(/\/+$/, '') ===
              activeBaseUrl.trim().replace(/\/+$/, '') &&
            prof.apiKey.trim() === activeApiKey.trim();
          const preset = findByokPreset(prof.provider, prof.baseUrl ?? '');
          const fp = buildConnectionFingerprint(
            prof.provider,
            prof.baseUrl ?? '',
            prof.apiKey,
          );
          const health = healthMap[fp];

          return (
            <div
              key={prof.id}
              data-testid={`connection-card-${prof.id}`}
              className={`px-3 py-2 flex items-center justify-between gap-2 border transition-colors ${
                isCurrent
                  ? 'bg-[#ECFDF5]/60 dark:bg-[#12261F]/60 border-[#047857]/40 dark:border-[#34D399]/40'
                  : 'bg-white dark:bg-[#202024] border-[#E4E4E2] dark:border-[#2C2C33]'
              }`}
            >
              <button
                type="button"
                onClick={() => onActivate(prof)}
                className="flex-1 min-w-0 text-right bg-transparent border-0 p-0 space-y-0.5"
              >
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-[11.5px] font-extrabold text-[#18181B] dark:text-white truncate">
                    {prof.label || preset?.shortLabel || prof.provider}
                  </span>
                  {isCurrent && (
                    <span className="text-[9px] font-bold px-1.5 py-0.5 bg-[#047857] dark:bg-[#34D399] text-white dark:text-[#06281E]">
                      نشط
                    </span>
                  )}
                  {renderHealthPill(health)}
                </div>
                <div className="flex flex-wrap items-center gap-2 text-[10px] text-[#71717A] dark:text-[#A1A1AA]">
                  <span dir="ltr" className="font-mono">
                    {maskApiKey(prof.apiKey)}
                  </span>
                  {prof.model && (
                    <>
                      <span>·</span>
                      <span dir="ltr" className="font-mono truncate max-w-[180px]">
                        {prof.model}
                      </span>
                    </>
                  )}
                </div>
              </button>

              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => onRetest(prof)}
                  title="إعادة فحص المفتاح"
                  aria-label={`فحص ${prof.label}`}
                  className="w-7 h-7 inline-flex items-center justify-center bg-[#EBEBEA] dark:bg-[#2E2E35] hover:bg-[#18181B] dark:hover:bg-white text-[#18181B] dark:text-white hover:text-white dark:hover:text-[#18181B] border-0 disabled:opacity-45"
                >
                  <RefreshCw className="w-3 h-3" />
                </button>
                <button
                  type="button"
                  onClick={() => onDelete(prof.id)}
                  title="حذف المفتاح"
                  aria-label={`حذف ${prof.label}`}
                  className="w-7 h-7 inline-flex items-center justify-center bg-[#EBEBEA] dark:bg-[#2E2E35] hover:bg-[#FEF2F2] dark:hover:bg-[#261618] text-[#71717A] hover:text-[#991B1B] dark:hover:text-[#FCA5A5] border-0"
                >
                  <Trash2 className="w-3 h-3" />
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
