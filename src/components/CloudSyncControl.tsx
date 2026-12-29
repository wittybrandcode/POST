import React from 'react';
import { Check, Cloud, CloudOff, Copy, ExternalLink, Loader2, LogIn, LogOut, RefreshCw } from 'lucide-react';
import { useFirebaseAuth } from './FirebaseProvider';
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
  const {
    user,
    authReady,
    signingIn,
    desktopAuthPending,
    desktopAuthUrl,
    authError,
    signInWithGoogle,
    reopenDesktopAuthBrowser,
    cancelDesktopSignIn,
    signOutUser,
  } = useFirebaseAuth();
  const [copiedLink, setCopiedLink] = React.useState(false);

  if (!authReady) {
    return null;
  }

  const handleCopyAuthUrl = () => {
    if (!desktopAuthUrl || !navigator.clipboard?.writeText) return;
    void navigator.clipboard
      .writeText(desktopAuthUrl)
      .then(() => {
        setCopiedLink(true);
        window.setTimeout(() => setCopiedLink(false), 1800);
      })
      .catch(() => {
        // Ignore clipboard denial inside sandboxed contexts
      });
  };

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
      {!user ? (
        <div className="space-y-1.5">
          <div className="flex items-center justify-between gap-2 text-[10.5px] font-bold text-[#52525B] dark:text-[#A1A1AA]">
            <span className="inline-flex items-center gap-1.5">
              <CloudOff className="w-3.5 h-3.5 shrink-0" />
              <span>الأرشيف محلي فقط</span>
            </span>
          </div>
          <button
            type="button"
            data-testid="cloud-signin-btn"
            disabled={signingIn}
            onClick={() => void signInWithGoogle()}
            className="post-press w-full h-7 inline-flex items-center justify-center gap-1.5 text-[11px] font-bold bg-[#18181B] dark:bg-white text-white dark:text-[#18181B] hover:bg-[#3F3F46] dark:hover:bg-[#E4E4E7] disabled:opacity-50 border-0 rounded-none transition-colors"
          >
            {signingIn ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
            ) : (
              <LogIn className="w-3.5 h-3.5 shrink-0" />
            )}
            <span>
              {desktopAuthPending
                ? 'أكمل الدخول من المتصفح…'
                : 'دخول بحساب Google للمزامنة'}
            </span>
          </button>
          {desktopAuthPending && (
            <div className="space-y-1">
              {desktopAuthUrl && (
                <div className="grid grid-cols-2 gap-1">
                  <button
                    type="button"
                    data-testid="cloud-signin-reopen-btn"
                    onClick={() => void reopenDesktopAuthBrowser()}
                    className="post-press h-6 px-1.5 inline-flex items-center justify-center gap-1 text-[9.5px] font-bold bg-[#FFFFFF] dark:bg-[#27272C] hover:bg-[#EBEBEA] dark:hover:bg-[#313138] text-[#18181B] dark:text-white border border-[#E4E4E2] dark:border-[#3A3A44] rounded-none"
                  >
                    <ExternalLink className="w-2.5 h-2.5 shrink-0" />
                    <span>إعادة فتح المتصفح</span>
                  </button>
                  <button
                    type="button"
                    data-testid="cloud-signin-copy-btn"
                    onClick={handleCopyAuthUrl}
                    className="post-press h-6 px-1.5 inline-flex items-center justify-center gap-1 text-[9.5px] font-bold bg-[#FFFFFF] dark:bg-[#27272C] hover:bg-[#EBEBEA] dark:hover:bg-[#313138] text-[#18181B] dark:text-white border border-[#E4E4E2] dark:border-[#3A3A44] rounded-none"
                  >
                    {copiedLink ? (
                      <Check className="w-2.5 h-2.5 text-[#047857] dark:text-[#34D399] shrink-0" />
                    ) : (
                      <Copy className="w-2.5 h-2.5 shrink-0" />
                    )}
                    <span>{copiedLink ? 'تم النسخ' : 'نسخ الرابط'}</span>
                  </button>
                </div>
              )}
              <button
                type="button"
                data-testid="cloud-signin-cancel-btn"
                onClick={cancelDesktopSignIn}
                className="w-full text-[10px] font-bold text-[#52525B] dark:text-[#A1A1AA] hover:text-[#18181B] dark:hover:text-white underline underline-offset-2 text-center"
              >
                إلغاء انتظار المتصفح
              </button>
            </div>
          )}
          {authError && (
            <div className="text-[10px] text-[#991B1B] dark:text-[#FCA5A5] leading-snug">
              {authError}
            </div>
          )}
        </div>
      ) : (
        <div className="space-y-1.5">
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
      )}
    </div>
  );
}
