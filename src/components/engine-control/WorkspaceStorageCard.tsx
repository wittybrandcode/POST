import React from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Database,
  Download,
  FolderOpen,
  HardDrive,
  Loader2,
  RefreshCw,
  Save,
  ShieldCheck,
  Upload,
  XCircle,
} from 'lucide-react';
import { useSessions } from '../../context/SessionsContext';
import type { UnifiedWorkspacePayload } from '../../utils/workspace-storage';

type PendingStorageDialog =
  | 'switch_to_file'
  | 'switch_to_browser'
  | 'conflict'
  | null;

function formatBytesAr(bytes: number | null): string | null {
  if (bytes === null || !Number.isFinite(bytes) || bytes < 0) return null;
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function formatTimeAr(ts: number | null): string {
  if (!ts) return 'لم يُحفظ بعد';
  try {
    return new Date(ts).toLocaleTimeString('ar', {
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return '';
  }
}

export function WorkspaceStorageCard() {
  const { workspaceStorage, sessions, customComplianceProfiles } = useSessions();
  const status = workspaceStorage.status;
  const isLocalFile = status.kind === 'web_file' || status.kind === 'tauri_file';
  const directSupported = workspaceStorage.isDirectFileSupported;

  const [busy, setBusy] = React.useState(false);
  const [dialog, setDialog] = React.useState<PendingStorageDialog>(null);
  const [feedback, setFeedback] = React.useState<{
    ok: boolean;
    message: string;
  } | null>(null);
  const importInputRef = React.useRef<HTMLInputElement>(null);

  React.useEffect(() => {
    if (status.conflict && dialog !== 'conflict') {
      setDialog('conflict');
    }
  }, [status.conflict, dialog]);

  const handleCreateAndMigrate = async () => {
    setDialog(null);
    setFeedback(null);
    setBusy(true);
    try {
      const res = await workspaceStorage.switchToLocalFile('create', true);
      if (res.cancelled) return;
      setFeedback(
        res.ok
          ? {
              ok: true,
              message: `تم ربط الملف المحلي ونقل ${sessions.length} جلسة${
                customComplianceProfiles.length > 0
                  ? ` و${customComplianceProfiles.length} ملف امتثال مخصّص`
                  : ''
              } بنجاح (دون أي مفاتيح API).`,
            }
          : {
              ok: false,
              message: res.errorAr || 'تعذر إنشاء الملف المحلي.',
            },
      );
    } finally {
      setBusy(false);
    }
  };

  const handleOpenExistingFile = async () => {
    setDialog(null);
    setFeedback(null);
    setBusy(true);
    try {
      const res = await workspaceStorage.switchToLocalFile('open', false);
      if (res.cancelled) return;
      setFeedback(
        res.ok
          ? {
              ok: true,
              message: 'تم فتح ملف العمل المحلي والتحقق من سلامة البيانات (SHA-256).',
            }
          : {
              ok: false,
              message: res.errorAr || 'تعذر فتح الملف المحلي.',
            },
      );
    } finally {
      setBusy(false);
    }
  };

  const handleConfirmSwitchToBrowser = async () => {
    setDialog(null);
    setFeedback(null);
    setBusy(true);
    try {
      await workspaceStorage.switchToBrowser();
      setFeedback({
        ok: true,
        message: 'تمت العودة إلى تخزين المتصفح (IndexedDB). بقي ملفك المحلي محفوظاً على القرص.',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleSaveNow = async () => {
    setFeedback(null);
    setBusy(true);
    try {
      const res = await workspaceStorage.saveNow();
      if (res.conflict) {
        setDialog('conflict');
        return;
      }
      setFeedback(
        res.ok
          ? {
              ok: true,
              message: isLocalFile
                ? 'تم حفظ أحدث التعديلات داخل ملف العمل المحلي.'
                : 'تم حفظ الجلسات داخل ذاكرة المتصفح (IndexedDB).',
            }
          : {
              ok: false,
              message: res.errorAr || 'تعذر حفظ مساحة العمل.',
            },
      );
    } finally {
      setBusy(false);
    }
  };

  const handleExportSnapshot = async () => {
    setFeedback(null);
    setBusy(true);
    try {
      const res = await workspaceStorage.exportSnapshotBackup();
      setFeedback(
        res.ok
          ? {
              ok: true,
              message: 'تم تنزيل نسخة احتياطية موقّعة بـ SHA-256 ومنزوعة الأسرار.',
            }
          : {
              ok: false,
              message: res.errorAr || 'تعذر تصدير النسخة الاحتياطية.',
            },
      );
    } finally {
      setBusy(false);
    }
  };

  const handleRequestPermission = async () => {
    setFeedback(null);
    setBusy(true);
    try {
      const granted = await workspaceStorage.requestPermission();
      setFeedback(
        granted
          ? { ok: true, message: 'تم تجديد إذن الوصول للملف المحلي بنجاح.' }
          : { ok: false, message: 'لم يُمنح إذن الوصول إلى الملف.' },
      );
    } finally {
      setBusy(false);
    }
  };

  const handleResolveConflict = async (
    choice: 'merge' | 'use_disk' | 'overwrite_disk',
  ) => {
    setDialog(null);
    setFeedback(null);
    setBusy(true);
    try {
      const res = await workspaceStorage.resolveConflict(choice);
      setFeedback(
        res.ok
          ? {
              ok: true,
              message:
                choice === 'merge'
                  ? 'تم دمج تعديلات الجهاز والقرص بأمان دون فقدان أي جلسة.'
                  : choice === 'use_disk'
                    ? 'تم اعتماد نسخة القرص وإعادة تحميل مساحة العمل.'
                    : 'تم إنشاء نسخة احتياطية فورية ثم تحديث الملف بالنسخة الحالية.',
            }
          : {
              ok: false,
              message: res.errorAr || 'تعذر حل التعارض.',
            },
      );
    } finally {
      setBusy(false);
    }
  };

  const handleFallbackImportFile = async (
    e: React.ChangeEvent<HTMLInputElement>,
  ) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setFeedback(null);
    setBusy(true);
    try {
      const text = await file.text();
      const parsed:
        | { ok: true; payload: UnifiedWorkspacePayload }
        | { ok: false; errorAr: string } =
        await workspaceStorage.importRawWorkspaceJson(text);
      if (!parsed.ok) {
        setFeedback({
          ok: false,
          message: 'errorAr' in parsed ? parsed.errorAr : 'الملف غير صالح.',
        });
        return;
      }
      workspaceStorage.applyLoadedWorkspace(parsed.payload);
      setFeedback({
        ok: true,
        message: `تم استيراد ${parsed.payload.sessions.length} جلسة والتحقق من سلامتها.`,
      });
    } finally {
      setBusy(false);
    }
  };

  const sizeLabel = formatBytesAr(status.lastSizeBytes);

  return (
    <div
      data-testid="workspace-storage-card"
      className="p-3 bg-white dark:bg-[#202024] border border-[#E4E4E2] dark:border-[#2C2C33] space-y-2.5"
    >
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-start gap-2 min-w-0">
          {isLocalFile ? (
            <HardDrive className="w-4 h-4 text-[#F40009] shrink-0 mt-0.5" />
          ) : (
            <Database className="w-4 h-4 text-[#18181B] dark:text-white shrink-0 mt-0.5" />
          )}
          <div className="min-w-0">
            <div className="text-[11.5px] font-extrabold text-[#18181B] dark:text-white">
              وجهة حفظ الجلسات والأرشيف
            </div>
            <div className="text-[10.5px] text-[#52525B] dark:text-[#A1A1AA]">
              اختر الحفظ داخل المتصفح أو ربط ملف محلي موقّع على جهازك (
              <span dir="ltr" className="font-mono whitespace-nowrap">
                *.post.json
              </span>
              ) بلا مفاتيح API.
            </div>
          </div>
        </div>
      </div>

      {/* Mode segmented switcher */}
      <div
        role="radiogroup"
        aria-label="اختيار مكان حفظ الجلسات"
        className="grid grid-cols-2 gap-1 p-0.5 bg-[#EBEBEA] dark:bg-[#18181B] border border-[#D4D4D2] dark:border-[#2C2C33]"
      >
        <button
          type="button"
          role="radio"
          aria-checked={!isLocalFile}
          data-testid="storage-mode-browser-btn"
          disabled={busy}
          onClick={() => {
            if (isLocalFile) {
              setDialog('switch_to_browser');
            }
          }}
          className={`post-press h-8 px-2 inline-flex items-center justify-center gap-1.5 text-[10.5px] font-bold border-0 whitespace-nowrap focus-visible:outline-2 focus-visible:outline-[#F40009] ${
            !isLocalFile
              ? 'bg-[#18181B] dark:bg-white text-white dark:text-[#18181B]'
              : 'bg-transparent text-[#52525B] dark:text-[#A1A1AA] hover:text-[#18181B] dark:hover:text-white'
          }`}
        >
          <Database className="w-3 h-3 shrink-0" />
          <span>حفظ في المتصفح</span>
        </button>

        <button
          type="button"
          role="radio"
          aria-checked={isLocalFile}
          data-testid="storage-mode-file-btn"
          disabled={busy}
          onClick={() => {
            if (!isLocalFile) {
              setDialog('switch_to_file');
            }
          }}
          className={`post-press h-8 px-2 inline-flex items-center justify-center gap-1.5 text-[10.5px] font-bold border-0 whitespace-nowrap focus-visible:outline-2 focus-visible:outline-[#F40009] ${
            isLocalFile
              ? 'bg-[#18181B] dark:bg-white text-white dark:text-[#18181B]'
              : 'bg-transparent text-[#52525B] dark:text-[#A1A1AA] hover:text-[#18181B] dark:hover:text-white'
          }`}
        >
          <HardDrive className="w-3 h-3 shrink-0" />
          <span>حفظ في ملف محلي</span>
        </button>
      </div>

      {/* Current destination summary */}
      <div className="px-2.5 py-2 bg-[#F6F6F5] dark:bg-[#18181B] border border-[#E4E4E2] dark:border-[#2C2C33] text-[10.5px] space-y-1">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="font-bold text-[#18181B] dark:text-white truncate">
            {isLocalFile
              ? status.fileName || 'ملف محلي غير مرتبط بعد'
              : status.labelAr}
          </span>
          <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-[#52525B] dark:text-[#A1A1AA] tabular-nums">
            <ShieldCheck className="w-3 h-3 text-[#047857] dark:text-[#34D399]" />
            <span>SHA-256 منزوع الأسرار</span>
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[10px] text-[#52525B] dark:text-[#A1A1AA] tabular-nums">
          <span>الجلسات: {sessions.length}</span>
          <span>·</span>
          <span>آخر حفظ: {formatTimeAr(status.lastSavedAt)}</span>
          {sizeLabel && (
            <>
              <span>·</span>
              <span dir="ltr" className="font-mono">
                {sizeLabel}
              </span>
            </>
          )}
          {status.dirty && !status.saving && (
            <>
              <span>·</span>
              <span className="font-bold text-[#B45309] dark:text-[#FBBF24]">
                تعديلات بانتظار الحفظ
              </span>
            </>
          )}
          {status.saving && (
            <>
              <span>·</span>
              <span className="inline-flex items-center gap-1 font-bold text-[#18181B] dark:text-white">
                <Loader2 className="w-2.5 h-2.5 animate-spin" />
                جارٍ الحفظ...
              </span>
            </>
          )}
        </div>
      </div>

      {/* Permission re-auth banner when browser restarts */}
      {isLocalFile && status.permissionState === 'prompt' && (
        <div className="p-2 bg-[#FFFBEB] dark:bg-[#261F12] border border-[#FDE68A] dark:border-[#4D3D1C] flex flex-wrap items-center justify-between gap-2">
          <span className="text-[10.5px] font-semibold text-[#92400E] dark:text-[#FDE68A]">
            يحتاج المتصفح لتأكيد إذن القراءة والكتابة لملف العمل بعد إعادة التحميل.
          </span>
          <button
            type="button"
            disabled={busy}
            onClick={() => void handleRequestPermission()}
            className="h-7 px-2.5 text-[10.5px] font-bold bg-[#18181B] dark:bg-white text-white dark:text-[#18181B] border-0"
          >
            إعادة تأكيد الإذن
          </button>
        </div>
      )}

      {/* Action buttons */}
      <div className="flex flex-wrap items-center gap-1.5">
        <button
          type="button"
          data-testid="storage-save-now-btn"
          disabled={busy}
          onClick={() => void handleSaveNow()}
          className="post-press h-7 px-2.5 inline-flex items-center gap-1.5 bg-[#18181B] dark:bg-white text-white dark:text-[#18181B] text-[10.5px] font-bold border-0 disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-[#F40009]"
        >
          {busy ? (
            <Loader2 className="w-3 h-3 animate-spin" />
          ) : (
            <Save className="w-3 h-3" />
          )}
          <span>حفظ الآن</span>
        </button>

        <button
          type="button"
          data-testid="storage-backup-btn"
          disabled={busy}
          onClick={() => void handleExportSnapshot()}
          className="post-press h-7 px-2.5 inline-flex items-center gap-1.5 bg-[#EBEBEA] dark:bg-[#313138] text-[#18181B] dark:text-white text-[10.5px] font-bold border-0 disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-[#F40009]"
        >
          <Download className="w-3 h-3" />
          <span>إنشاء نسخة احتياطية</span>
        </button>

        {directSupported ? (
          <button
            type="button"
            data-testid="storage-open-file-btn"
            disabled={busy}
            onClick={() => void handleOpenExistingFile()}
            className="post-press h-7 px-2.5 inline-flex items-center gap-1.5 bg-[#EBEBEA] dark:bg-[#313138] text-[#18181B] dark:text-white text-[10.5px] font-bold border-0 disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-[#F40009]"
          >
            <FolderOpen className="w-3 h-3" />
            <span>فتح ملف موجود</span>
          </button>
        ) : (
          <button
            type="button"
            data-testid="storage-import-json-btn"
            disabled={busy}
            onClick={() => importInputRef.current?.click()}
            className="post-press h-7 px-2.5 inline-flex items-center gap-1.5 bg-[#EBEBEA] dark:bg-[#313138] text-[#18181B] dark:text-white text-[10.5px] font-bold border-0 disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-[#F40009]"
          >
            <Upload className="w-3 h-3" />
            <span>استيراد ملف JSON</span>
          </button>
        )}

        {isLocalFile && (
          <button
            type="button"
            disabled={busy}
            onClick={() => setDialog('switch_to_browser')}
            className="post-press h-7 px-2 inline-flex items-center gap-1 bg-transparent text-[#52525B] dark:text-[#A1A1AA] hover:text-[#18181B] dark:hover:text-white underline text-[10.5px] font-bold border-0"
          >
            <RefreshCw className="w-3 h-3" />
            <span>العودة للمتصفح</span>
          </button>
        )}

        <input
          ref={importInputRef}
          type="file"
          accept=".json,.post.json,application/json"
          className="hidden"
          onChange={(e) => void handleFallbackImportFile(e)}
        />
      </div>

      {!directSupported && (
        <p className="text-[10px] leading-snug text-[#52525B] dark:text-[#A1A1AA]">
          ملاحظة: الكتابة المباشرة للملف متاحة في Chrome وEdge وتطبيق سطح المكتب
          (Tauri). يمكنك حالياً التصدير والاستيراد اليدوي بصيغة{' '}
          <span dir="ltr" className="font-mono">
            .post.json
          </span>
          .
        </p>
      )}

      {/* Inline confirmation dialogs (zero window.alert / window.confirm) */}
      {dialog === 'switch_to_file' && (
        <div
          role="alertdialog"
          data-testid="storage-switch-file-dialog"
          className="p-2.5 bg-[#FFFBEB] dark:bg-[#261F12] border border-[#FDE68A] dark:border-[#4D3D1C] space-y-2"
        >
          <p className="text-[11px] font-bold text-[#92400E] dark:text-[#FDE68A]">
            {directSupported
              ? 'اختر إنشاء ملف عمل جديد ونقل جلساتك الحالية إليه، أو فتح ملف عمل محفوظ مسبقاً.'
              : 'متصفحك لا يدعم الكتابة المباشرة للملفات. يمكنك إنشاء نسخة احتياطية الآن بصيغة .post.json أو استيراد ملف محفوظ.'}
          </p>
          <div className="flex flex-wrap items-center gap-1.5">
            {directSupported ? (
              <>
                <button
                  type="button"
                  data-testid="storage-migrate-confirm-btn"
                  disabled={busy}
                  onClick={() => void handleCreateAndMigrate()}
                  className="h-7 px-3 text-[10.5px] font-bold bg-[#18181B] dark:bg-white text-white dark:text-[#18181B] border-0"
                >
                  نقل الجلسات الحالية إلى الملف
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleOpenExistingFile()}
                  className="h-7 px-3 text-[10.5px] font-bold bg-[#EBEBEA] dark:bg-[#313138] text-[#18181B] dark:text-white border-0"
                >
                  فتح ملف آخر
                </button>
              </>
            ) : (
              <button
                type="button"
                disabled={busy}
                onClick={() => {
                  setDialog(null);
                  void handleExportSnapshot();
                }}
                className="h-7 px-3 text-[10.5px] font-bold bg-[#18181B] dark:bg-white text-white dark:text-[#18181B] border-0"
              >
                تنزيل .post.json الآن
              </button>
            )}
            <button
              type="button"
              onClick={() => setDialog(null)}
              className="h-7 px-3 text-[10.5px] font-bold bg-transparent text-[#52525B] dark:text-[#D4D4D8] border border-[#D4D4D2] dark:border-[#3F3F46]"
            >
              إلغاء
            </button>
          </div>
        </div>
      )}

      {dialog === 'switch_to_browser' && (
        <div
          role="alertdialog"
          data-testid="storage-switch-browser-dialog"
          className="p-2.5 bg-[#FFFBEB] dark:bg-[#261F12] border border-[#FDE68A] dark:border-[#4D3D1C] space-y-2"
        >
          <p className="text-[11px] font-bold text-[#92400E] dark:text-[#FDE68A]">
            هل تؤكد العودة إلى تخزين المتصفح (IndexedDB)؟ سيبقى ملفك المحلي على
            القرص كما هو ولن يُحذف.
          </p>
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              data-testid="storage-browser-confirm-btn"
              disabled={busy}
              onClick={() => void handleConfirmSwitchToBrowser()}
              className="h-7 px-3 text-[10.5px] font-bold bg-[#18181B] dark:bg-white text-white dark:text-[#18181B] border-0"
            >
              تأكيد العودة للمتصفح
            </button>
            <button
              type="button"
              onClick={() => setDialog(null)}
              className="h-7 px-3 text-[10.5px] font-bold bg-[#EBEBEA] dark:bg-[#313138] text-[#18181B] dark:text-white border-0"
            >
              إلغاء
            </button>
          </div>
        </div>
      )}

      {dialog === 'conflict' && status.conflict && (
        <div
          role="alertdialog"
          data-testid="storage-conflict-dialog"
          className="p-2.5 bg-[#FEF2F2] dark:bg-[#261618] border border-[#FECACA] dark:border-[#522328] space-y-2"
        >
          <div className="flex items-start gap-1.5 text-[11px] font-bold text-[#991B1B] dark:text-[#FCA5A5]">
            <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
            <span>{status.conflict.reasonAr}</span>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleResolveConflict('merge')}
              className="h-7 px-3 text-[10.5px] font-bold bg-[#18181B] dark:bg-white text-white dark:text-[#18181B] border-0"
            >
              دمج التعديلات
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleResolveConflict('use_disk')}
              className="h-7 px-3 text-[10.5px] font-bold bg-[#EBEBEA] dark:bg-[#313138] text-[#18181B] dark:text-white border-0"
            >
              اعتماد نسخة القرص
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleResolveConflict('overwrite_disk')}
              className="h-7 px-3 text-[10.5px] font-bold bg-[#991B1B] text-white border-0"
            >
              استبدال بالنسخة الحالية
            </button>
          </div>
        </div>
      )}

      {(feedback || status.errorAr) && (
        <div
          className={`px-2.5 py-1.5 text-[10.5px] flex items-center gap-1.5 border ${
            feedback?.ok
              ? 'bg-[#ECFDF5] dark:bg-[#12261F] text-[#047857] dark:text-[#34D399] border-[#A7F3D0] dark:border-[#1E4738]'
              : 'bg-[#FEF2F2] dark:bg-[#261618] text-[#991B1B] dark:text-[#FCA5A5] border-[#FECACA] dark:border-[#522328]'
          }`}
        >
          {feedback?.ok ? (
            <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
          ) : (
            <XCircle className="w-3.5 h-3.5 shrink-0" />
          )}
          <span>{feedback?.message ?? status.errorAr}</span>
        </div>
      )}
    </div>
  );
}
