import { Cloud, CloudOff, Loader2, LogOut, RefreshCw, ShieldCheck } from 'lucide-react';
import { useFirebaseAuth } from './FirebaseProvider';
import { isDesktopRuntime } from '../utils/apiBase';
import type { CloudSyncState } from '../hooks/useCloudArchiveSync';

interface CloudSyncControlProps {
  syncState: CloudSyncState;
  lastSyncedAt: number | null;
  syncError: string | null;
  onSyncNow: () => void;
}

export function CloudSyncControl({
  syncState,
  lastSyncedAt,
  syncError,
  onSyncNow,
}: CloudSyncControlProps) {
  const { user, authReady, authError, signOutUser } = useFirebaseAuth();

  if (isDesktopRuntime() || !authReady || !user) {
    return (
      <div
        dir="rtl"
        data-testid="cloud-sync-control"
        className="px-2.5 py-1.5 bg-[#ECFDF5] dark:bg-[#12261F] border border-[#A7F3D0] dark:border-[#1E4738]"
      >
        <div
          data-testid="local-only-badge"
          className="flex items-center justify-between gap-2 text-[10px] font-bold text-[#065F46] dark:text-[#A7F3D0]"
        >
          <span className="inline-flex items-center gap-1.5 min-w-0">
            <ShieldCheck className="w-3.5 h-3.5 text-[#047857] dark:text-[#34D399] shrink-0" />
            <span className="truncate">وضع محلي كامل · محفوظ على جهازك</span>
          </span>
          <CloudOff className="w-3 h-3 text-[#047857] dark:text-[#34D399] shrink-0 opacity-80" />
        </div>
      </div>
    );
  }

  const statusText =
    syncState === 'syncing'
      ? 'جارٍ المزامنة…'
      : syncState === 'connecting'
        ? 'جارٍ الاتصال…'
        : syncState === 'error'
          ? 'تعذرت المزامنة'
          : lastSyncedAt
            ? 'مزامَن سحابياً'
            : 'جاهز للمزامنة';

  return (
    <div
      dir="rtl"
      data-testid="cloud-sync-control"
      className="px-2.5 py-2 bg-[#F6F6F5] dark:bg-[#18181B] border-t border-[#E4E4E2] dark:border-[#2A2A32] space-y-1.5"
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 min-w-0">
          {syncState === 'syncing' || syncState === 'connecting' ? (
            <Loader2 className="w-3.5 h-3.5 animate-spin text-[#52525B] dark:text-[#A1A1AA] shrink-0" />
          ) : (
            <Cloud
              className={`w-3.5 h-3.5 shrink-0 ${
                syncState === 'error'
                  ? 'text-[#DC2626] dark:text-[#F87171]'
                  : lastSyncedAt
                    ? 'text-[#047857] dark:text-[#34D399]'
                    : 'text-[#18181B] dark:text-white'
              }`}
            />
          )}
          <div className="min-w-0">
            <div className="text-[10.5px] font-bold text-[#18181B] dark:text-white truncate">
              {user.displayName || user.email || 'حساب Google'}
            </div>
            <div
              data-testid="cloud-sync-status"
              className={`text-[9.5px] font-semibold truncate ${
                syncState === 'error'
                  ? 'text-[#991B1B] dark:text-[#FCA5A5]'
                  : 'text-[#52525B] dark:text-[#A1A1AA]'
              }`}
            >
              {statusText}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-0.5 shrink-0">
          <button
            type="button"
            data-testid="cloud-sync-now-btn"
            disabled={syncState === 'syncing'}
            onClick={onSyncNow}
            aria-label="مزامنة الأرشيف الآن"
            title="مزامنة الأرشيف الآن"
            className="post-press w-6 h-6 inline-flex items-center justify-center bg-[#FFFFFF] dark:bg-[#27272C] hover:bg-[#18181B] dark:hover:bg-white text-[#18181B] dark:text-white hover:text-white dark:hover:text-[#18181B] disabled:opacity-45 border-0 rounded-none transition-colors"
          >
            <RefreshCw
              className={`w-3 h-3 ${syncState === 'syncing' ? 'animate-spin' : ''}`}
            />
          </button>
          <button
            type="button"
            data-testid="cloud-signout-btn"
            onClick={() => void signOutUser()}
            aria-label="تسجيل الخروج"
            title="تسجيل الخروج"
            className="post-press w-6 h-6 inline-flex items-center justify-center bg-[#FFFFFF] dark:bg-[#27272C] hover:bg-[#18181B] dark:hover:bg-white text-[#18181B] dark:text-white hover:text-white dark:hover:text-[#18181B] border-0 rounded-none transition-colors"
          >
            <LogOut className="w-3 h-3" />
          </button>
        </div>
      </div>

      {(syncError || authError) && (
        <div className="text-[10px] text-[#991B1B] dark:text-[#FCA5A5] leading-snug">
          {syncError ?? authError}
        </div>
      )}
    </div>
  );
}
