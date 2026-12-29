import React from 'react';
import {
  CheckCircle2,
  Cloud,
  CloudDownload,
  CloudUpload,
  Loader2,
  Trash2,
  XCircle,
} from 'lucide-react';
import { useFirebaseAuth } from '../FirebaseProvider';
import { isDesktopRuntime } from '../../utils/apiBase';
import {
  deleteDriveArchiveFile,
  findDriveArchiveFile,
  mergeSessionsByUpdatedAt,
  readDriveArchiveFile,
  uploadDriveArchiveFile,
  type DriveArchiveFileMeta,
  type SyncableSessionRecord,
} from '../../utils/driveAppDataSync';
import { loadStoredSessions, saveStoredSessions } from '../../utils/storage';
import {
  COMPLIANCE_PROFILES_UPDATED_EVENT,
  loadCustomComplianceProfiles,
  mergeCustomComplianceProfiles,
  sanitizeIncomingCustomProfiles,
  saveCustomComplianceProfiles,
} from '../../utils/complianceProfilesStorage';
import {
  drainOfflineQueue,
  enqueueQueueItem,
  loadOfflineQueue,
  saveOfflineQueue,
} from '../../utils/offlineQueue';
import { useOnlineStatus } from '../../hooks/useOnlineStatus';
import type { ChatSession } from '../../types/editorial';

type PendingDriveAction = 'upload' | 'delete' | null;

export function DriveSyncCard() {
  const {
    user,
    signingIn,
    driveAccessToken,
    signInWithGoogle,
    clearDriveToken,
  } = useFirebaseAuth();
  const [busy, setBusy] = React.useState(false);
  const [remoteMeta, setRemoteMeta] =
    React.useState<DriveArchiveFileMeta | null>(null);
  const [pendingAction, setPendingAction] =
    React.useState<PendingDriveAction>(null);
  const [status, setStatus] = React.useState<{
    ok: boolean;
    message: string;
  } | null>(null);
  const isOnline = useOnlineStatus();
  const [queuedCount, setQueuedCount] = React.useState(
    () => loadOfflineQueue().filter((q) => q.action === 'sync').length,
  );

  React.useEffect(() => {
    if (!isOnline || !driveAccessToken || busy) return;
    const queue = loadOfflineQueue();
    const pendingSyncs = queue.filter((q) => q.action === 'sync');
    if (pendingSyncs.length === 0) return;

    let cancelled = false;
    void drainOfflineQueue(pendingSyncs, async () => {
      const existing = await findDriveArchiveFile(driveAccessToken);
      const localSessions = loadStoredSessions() as unknown as SyncableSessionRecord[];
      const localProfiles = loadCustomComplianceProfiles();
      const saved = await uploadDriveArchiveFile(
        driveAccessToken,
        localSessions,
        existing?.id ?? null,
        fetch,
        localProfiles,
      );
      if (!cancelled) setRemoteMeta(saved);
    }).then(({ processedCount, remaining }) => {
      if (cancelled) return;
      const nonSyncItems = queue.filter((q) => q.action !== 'sync');
      saveOfflineQueue([...remaining, ...nonSyncItems]);
      setQueuedCount(remaining.length);
      if (processedCount > 0) {
        setStatus({
          ok: true,
          message: 'تمت مزامنة النسخة المؤجّلة تلقائياً بعد عودة الاتصال.',
        });
      }
    });
    return () => {
      cancelled = true;
    };
  }, [isOnline, driveAccessToken, busy]);

  const ensureToken = async (): Promise<string | null> => {
    if (driveAccessToken) return driveAccessToken;
    const token = await signInWithGoogle();
    if (!token) {
      setStatus({
        ok: false,
        message: 'يرجى منح إذن الوصول إلى مساحة التطبيق في Google Drive للمتابعة.',
      });
    }
    return token;
  };

  const handleAuthError = (err: unknown): boolean => {
    if (err instanceof Error && err.message === 'DRIVE_UNAUTHORIZED') {
      clearDriveToken();
      setStatus({
        ok: false,
        message: 'انتهت صلاحية الجلسة المؤقتة — اضغط ربط Google Drive لإعادة التأكيد.',
      });
      return true;
    }
    return false;
  };

  const handleCheckRemote = async () => {
    setStatus(null);
    const token = await ensureToken();
    if (!token) return;
    setBusy(true);
    try {
      const meta = await findDriveArchiveFile(token);
      setRemoteMeta(meta);
      setStatus({
        ok: true,
        message: meta
          ? `تم العثور على نسخة محفوظة (${new Date(meta.modifiedTime ?? Date.now()).toLocaleDateString('ar')}).`
          : 'لا توجد نسخة محفوظة في Google Drive بعد.',
      });
    } catch (err) {
      if (!handleAuthError(err)) {
        setStatus({
          ok: false,
          message: err instanceof Error ? err.message : 'تعذر الاتصال بـ Google Drive.',
        });
      }
    } finally {
      setBusy(false);
    }
  };

  const executeConfirmedUpload = async () => {
    setPendingAction(null);
    setStatus(null);
    const token = await ensureToken();
    if (!token) return;
    setBusy(true);
    try {
      const existing = remoteMeta ?? (await findDriveArchiveFile(token));
      const localSessions = loadStoredSessions() as unknown as SyncableSessionRecord[];
      const localProfiles = loadCustomComplianceProfiles();
      const saved = await uploadDriveArchiveFile(
        token,
        localSessions,
        existing?.id ?? null,
        fetch,
        localProfiles,
      );
      setRemoteMeta(saved);
      setStatus({
        ok: true,
        message: `تم حفظ ${localSessions.length} جلسة${
          localProfiles.length > 0 ? ` و${localProfiles.length} ملف امتثال مخصّص` : ''
        } في Google Drive (بلا مفاتيح API).`,
      });
    } catch (err) {
      if (!handleAuthError(err)) {
        if (!isOnline) {
          const nextQueue = enqueueQueueItem(loadOfflineQueue(), {
            id: `sync_${Date.now()}`,
            entityId: 'drive_archive',
            action: 'sync',
            payload: { requestedAt: Date.now() },
            createdAt: Date.now(),
          });
          saveOfflineQueue(nextQueue);
          setQueuedCount(nextQueue.filter((q) => q.action === 'sync').length);
          setStatus({
            ok: false,
            message: 'أنت غير متصل — تم وضع طلب المزامنة في قائمة الانتظار لإرساله تلقائياً فور عودة الإنترنت.',
          });
        } else {
          setStatus({
            ok: false,
            message: err instanceof Error ? err.message : 'تعذر رفع النسخة إلى Drive.',
          });
        }
      }
    } finally {
      setBusy(false);
    }
  };

  const handleRestoreAndMerge = async () => {
    setStatus(null);
    const token = await ensureToken();
    if (!token) return;
    setBusy(true);
    try {
      const meta = remoteMeta ?? (await findDriveArchiveFile(token));
      if (!meta) {
        setRemoteMeta(null);
        setStatus({ ok: false, message: 'لا توجد نسخة محفوظة في Google Drive لاستعادتها.' });
        return;
      }
      setRemoteMeta(meta);
      const envelope = await readDriveArchiveFile(token, meta.id);
      const localSessions = loadStoredSessions() as unknown as SyncableSessionRecord[];
      const merged = mergeSessionsByUpdatedAt(
        localSessions,
        envelope.payload.sessions,
      );
      saveStoredSessions(merged as unknown as ChatSession[]);
      const remoteProfiles = sanitizeIncomingCustomProfiles(
        envelope.payload.customComplianceProfiles,
      );
      let syncedProfilesNote = '';
      if (remoteProfiles.length > 0) {
        const mergedProfiles = mergeCustomComplianceProfiles(
          loadCustomComplianceProfiles(),
          remoteProfiles,
        );
        saveCustomComplianceProfiles(mergedProfiles);
        window.dispatchEvent(new CustomEvent(COMPLIANCE_PROFILES_UPDATED_EVENT));
        syncedProfilesNote = ` و${mergedProfiles.length} ملف امتثال مخصّص`;
      }
      setStatus({
        ok: true,
        message: `تم التحقق من السلامة ودمج ${merged.length} جلسة${syncedProfilesNote}. أعد تحديث الصفحة لعرض الأرشيف المحدّث.`,
      });
    } catch (err) {
      if (!handleAuthError(err)) {
        setStatus({
          ok: false,
          message: err instanceof Error ? err.message : 'تعذر استعادة الأرشيف من Drive.',
        });
      }
    } finally {
      setBusy(false);
    }
  };

  const executeConfirmedDelete = async () => {
    setPendingAction(null);
    setStatus(null);
    const token = await ensureToken();
    if (!token) return;
    setBusy(true);
    try {
      const meta = remoteMeta ?? (await findDriveArchiveFile(token));
      if (!meta) {
        setRemoteMeta(null);
        setStatus({ ok: true, message: 'لا توجد نسخة محفوظة لحذفها.' });
        return;
      }
      await deleteDriveArchiveFile(token, meta.id);
      setRemoteMeta(null);
      setStatus({
        ok: true,
        message: 'تم حذف نسخة الأرشيف من Google Drive مع بقاء بيانات جهازك كما هي.',
      });
    } catch (err) {
      if (!handleAuthError(err)) {
        setStatus({
          ok: false,
          message: err instanceof Error ? err.message : 'تعذر حذف نسخة Drive.',
        });
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      data-testid="drive-sync-card"
      className="p-3 bg-white dark:bg-[#202024] border border-[#E4E4E2] dark:border-[#2C2C33] space-y-2.5"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Cloud className="w-4 h-4 text-[#18181B] dark:text-white shrink-0" />
          <div>
            <div className="text-[11.5px] font-extrabold text-[#18181B] dark:text-white">
              مزامنة الأرشيف عبر Google Drive (اختياري)
            </div>
            <div className="text-[10.5px] text-[#52525B] dark:text-[#A1A1AA]">
              يُحفظ الأرشيف منزوع المفاتيح داخل مساحة التطبيق المخفية فقط، دون
              الاطلاع على أي ملفات شخصية أخرى.
            </div>
          </div>
        </div>

        {(queuedCount > 0 || (user && driveAccessToken)) && (
          <div className="flex items-center gap-2 text-[10.5px] font-bold">
            {queuedCount > 0 && (
              <span className="text-[#B45309] dark:text-[#FBBF24]">
                قيد الانتظار ({queuedCount})
              </span>
            )}
            {user && driveAccessToken && (
              <span className="text-[#047857] dark:text-[#34D399]">
                متصل: {user.email}
              </span>
            )}
          </div>
        )}
      </div>

      {!driveAccessToken ? (
        isDesktopRuntime() ? (
          <div
            data-testid="drive-desktop-note"
            className="px-2.5 py-2 bg-[#F6F6F5] dark:bg-[#18181B] border border-[#E4E4E2] dark:border-[#2C2C33] text-[10.5px] leading-relaxed text-[#52525B] dark:text-[#A1A1AA]"
          >
            ربط Google Drive عبر نافذة OAuth المنبثقة متاح من نسخة المتصفح، لأن
            WebView سطح المكتب يحظر نوافذ دخول Google. للمزامنة التلقائية في
            نسخة Windows احفظ ملف{' '}
            <span dir="ltr" className="font-mono font-bold text-[#18181B] dark:text-white">
              .post.json
            </span>{' '}
            من البطاقة أعلاه داخل مجلد Google Drive أو OneDrive على جهازك.
          </div>
        ) : (
        <button
          type="button"
          data-testid="drive-connect-btn"
          disabled={signingIn || busy}
          onClick={() => void handleCheckRemote()}
          className="post-press inline-flex items-center gap-2 h-8 px-3 bg-white dark:bg-[#18181B] border border-[#D4D4D2] dark:border-[#3F3F46] hover:bg-[#F6F6F5] dark:hover:bg-[#27272C] text-[11px] font-bold text-[#18181B] dark:text-white"
        >
          <svg
            width="14"
            height="14"
            viewBox="0 0 48 48"
            aria-hidden="true"
            className="shrink-0"
          >
            <path
              fill="#EA4335"
              d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
            />
            <path
              fill="#4285F4"
              d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
            />
            <path
              fill="#FBBC05"
              d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
            />
            <path
              fill="#34A853"
              d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
            />
          </svg>
          <span>{signingIn || busy ? 'جاري الربط...' : 'ربط Google Drive لمزامنة الأرشيف'}</span>
        </button>
        )
      ) : (
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            disabled={busy}
            onClick={() => setPendingAction('upload')}
            className="post-press h-7 px-2.5 inline-flex items-center gap-1.5 bg-[#18181B] dark:bg-white text-white dark:text-[#18181B] text-[10.5px] font-bold border-0 disabled:opacity-50"
          >
            {busy ? (
              <Loader2 className="w-3 h-3 animate-spin" />
            ) : (
              <CloudUpload className="w-3 h-3" />
            )}
            <span>رفع وحفظ في Drive</span>
          </button>

          <button
            type="button"
            disabled={busy}
            onClick={() => void handleRestoreAndMerge()}
            className="post-press h-7 px-2.5 inline-flex items-center gap-1.5 bg-[#EBEBEA] dark:bg-[#313138] text-[#18181B] dark:text-white text-[10.5px] font-bold border-0 disabled:opacity-50"
          >
            <CloudDownload className="w-3 h-3" />
            <span>استعادة ودمج</span>
          </button>

          {remoteMeta && (
            <button
              type="button"
              disabled={busy}
              onClick={() => setPendingAction('delete')}
              className="post-press h-7 px-2.5 inline-flex items-center gap-1 bg-transparent text-[#991B1B] dark:text-[#FCA5A5] hover:underline text-[10.5px] font-bold border-0"
            >
              <Trash2 className="w-3 h-3" />
              <span>حذف نسخة Drive</span>
            </button>
          )}
        </div>
      )}

      {/* Mandatory explicit user confirmation before overwriting or deleting Drive data */}
      {pendingAction && (
        <div
          role="alertdialog"
          data-testid="drive-confirm-dialog"
          className="p-2.5 bg-[#FFFBEB] dark:bg-[#261F12] border border-[#FDE68A] dark:border-[#4D3D1C] space-y-2"
        >
          <p className="text-[11px] font-bold text-[#92400E] dark:text-[#FDE68A]">
            {pendingAction === 'upload'
              ? remoteMeta
                ? 'هل تؤكد تحديث واستبدال نسخة الأرشيف الحالية في Google Drive بأرشيف هذا الجهاز؟ (لن تُرفع مفاتيح API).'
                : 'هل تؤكد إنشاء نسخة احتياطية لأرشيف هذا الجهاز داخل مساحة التطبيق في Google Drive؟ (لن تُرفع مفاتيح API).'
              : 'هل تؤكد حذف نسخة الأرشيف من Google Drive نهائياً؟ ستبقى مسوداتك المحلية على هذا الجهاز دون أي تغيير.'}
          </p>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              data-testid="drive-confirm-yes-btn"
              onClick={() =>
                void (pendingAction === 'upload'
                  ? executeConfirmedUpload()
                  : executeConfirmedDelete())
              }
              className={`h-7 px-3 text-[10.5px] font-bold text-white border-0 ${
                pendingAction === 'delete'
                  ? 'bg-[#991B1B] hover:bg-[#7F1D1D]'
                  : 'bg-[#18181B] hover:bg-[#313138]'
              }`}
            >
              {pendingAction === 'delete' ? 'تأكيد الحذف' : 'تأكيد الحفظ'}
            </button>
            <button
              type="button"
              onClick={() => setPendingAction(null)}
              className="h-7 px-3 text-[10.5px] font-bold bg-[#EBEBEA] dark:bg-[#313138] text-[#18181B] dark:text-white border-0"
            >
              إلغاء
            </button>
          </div>
        </div>
      )}

      {status && (
        <div
          className={`px-2.5 py-1.5 text-[10.5px] flex items-center gap-1.5 border ${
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
          <span>{status.message}</span>
        </div>
      )}
    </div>
  );
}
