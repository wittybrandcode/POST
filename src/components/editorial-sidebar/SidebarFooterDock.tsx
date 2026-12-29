import React from 'react';
import {
  ArrowDownToLine,
  BookOpen,
  ChevronLeft,
  Database,
  ExternalLink,
  HardDrive,
  SlidersHorizontal,
} from 'lucide-react';
import { APP_REPO_SLUG, APP_REPO_URL } from '../../constants/version';
import { useAppUpdater } from '../../hooks/useAppUpdater';
import { isDesktopRuntime } from '../../utils/apiBase';
import { openExternalSafeUrl } from '../../utils/desktopGoogleAuth';
import { CloudSyncControl } from '../CloudSyncControl';
import type { CloudSyncState } from '../../hooks/useCloudArchiveSync';
import type { WorkspaceStorageKind } from '../../utils/workspace-storage';

interface SidebarFooterDockProps {
  activeEngineSummary?: string;
  activeRulesCount: number;
  totalRulesCount: number;
  storageKind?: WorkspaceStorageKind;
  storageFileName?: string | null;
  storageDirty?: boolean;
  storageHasConflict?: boolean;
  cloudSyncState: CloudSyncState;
  cloudLastSyncedAt: number | null;
  cloudSyncError: string | null;
  onCloudSyncNow?: () => void;
  onOpenStorageSettings?: () => void;
  onOpenEngineControl: () => void;
  onOpenRules: () => void;
  onCloseMobile: () => void;
}

export function SidebarFooterDock({
  activeEngineSummary,
  activeRulesCount,
  totalRulesCount,
  storageKind = 'browser',
  storageFileName,
  storageDirty = false,
  storageHasConflict = false,
  cloudSyncState,
  cloudLastSyncedAt,
  cloudSyncError,
  onCloudSyncNow,
  onOpenStorageSettings,
  onOpenEngineControl,
  onOpenRules,
  onCloseMobile,
}: SidebarFooterDockProps) {
  const { state: updaterState, checkForUpdates, openPrompt } = useAppUpdater();
  const isLocalFile = storageKind === 'web_file' || storageKind === 'tauri_file';
  const badgeText = isLocalFile
    ? storageFileName
      ? `ملف: ${storageFileName}`
      : 'ملف محلي'
    : 'التخزين: المتصفح';

  const handleOpenRepo = (e: React.MouseEvent<HTMLAnchorElement>) => {
    if (!isDesktopRuntime()) return;
    e.preventDefault();
    void openExternalSafeUrl(APP_REPO_URL);
  };

  const handleVersionClick = () => {
    openPrompt();
    if (updaterState.status === 'idle') {
      void checkForUpdates({ silent: false });
    }
    onCloseMobile();
  };

  return (
    <div className="p-2 bg-[#E4E4E2] dark:bg-[#1B1B1E] space-y-1 shrink-0">
      {onCloudSyncNow && (
        <CloudSyncControl
          syncState={cloudSyncState}
          lastSyncedAt={cloudLastSyncedAt}
          syncError={cloudSyncError}
          onSyncNow={onCloudSyncNow}
        />
      )}
      {onOpenStorageSettings && (
        <button
          type="button"
          data-testid="sidebar-storage-badge"
          onClick={() => {
            onOpenStorageSettings();
            onCloseMobile();
          }}
          title="تبديل وجهة حفظ الجلسات (المتصفح أو ملف محلي)"
          className="w-full text-right px-2.5 py-1 bg-[#FFFFFF] dark:bg-[#27272C] hover:bg-[#F6F6F5] dark:hover:bg-[#313138] border-0 rounded-none transition-colors flex items-center justify-between gap-2 group focus-visible:outline-2 focus-visible:outline-[#F40009]"
        >
          <span className="inline-flex items-center gap-1.5 min-w-0">
            {isLocalFile ? (
              <HardDrive className="w-3 h-3 text-[#F40009] shrink-0" />
            ) : (
              <Database className="w-3 h-3 text-[#52525B] dark:text-[#A1A1AA] shrink-0" />
            )}
            <span className="text-[10px] font-bold text-[#18181B] dark:text-white truncate">
              {badgeText}
            </span>
          </span>
          <span className="inline-flex items-center gap-1 shrink-0">
            {(storageHasConflict || storageDirty) && (
              <span
                aria-hidden="true"
                className={`w-1.5 h-1.5 rounded-full ${
                  storageHasConflict ? 'bg-[#991B1B]' : 'bg-[#B45309]'
                }`}
              />
            )}
            <ChevronLeft className="w-3 h-3 text-[#71717A] dark:text-[#A1A1AA] group-hover:text-[#18181B] dark:group-hover:text-white transition-colors" />
          </span>
        </button>
      )}
      <button
        type="button"
        data-testid="open-engine-control-btn"
        onClick={() => {
          onOpenEngineControl();
          onCloseMobile();
        }}
        className="w-full text-right px-2.5 py-1.5 bg-[#FFFFFF] dark:bg-[#27272C] hover:bg-[#F6F6F5] dark:hover:bg-[#313138] border-0 rounded-none transition-colors flex items-center justify-between gap-2 group"
      >
        <div className="flex items-center gap-2 min-w-0">
          <SlidersHorizontal className="w-3 h-3 text-[#18181B] dark:text-white shrink-0" />
          <div className="min-w-0">
            <div className="text-[10.5px] font-bold text-[#18181B] dark:text-white truncate">
              لوحة التحكم والمحرك
            </div>
            <div
              className="text-[9.5px] font-mono text-[#52525B] dark:text-[#A1A1AA] truncate"
              dir="ltr"
            >
              {activeEngineSummary || 'Google Gemini · auto'}
            </div>
          </div>
        </div>
        <ChevronLeft className="w-3 h-3 text-[#71717A] dark:text-[#A1A1AA] group-hover:text-[#18181B] dark:group-hover:text-white transition-colors shrink-0" />
      </button>

      <button
        type="button"
        onClick={() => {
          onOpenRules();
          onCloseMobile();
        }}
        className="w-full text-right px-2.5 py-1.5 bg-[#FFFFFF] dark:bg-[#27272C] hover:bg-[#F6F6F5] dark:hover:bg-[#313138] border-0 rounded-none transition-colors flex items-center justify-between gap-2 group"
      >
        <div className="flex items-center gap-2 min-w-0">
          <BookOpen className="w-3 h-3 text-[#52525B] dark:text-[#D4D4D8] shrink-0" />
          <div className="min-w-0">
            <div className="text-[10.5px] font-bold text-[#18181B] dark:text-white truncate">
              الدستور التحريري المعتمد
            </div>
            <div className="text-[9.5px] text-[#52525B] dark:text-[#A1A1AA] tabular-nums">
              {activeRulesCount} من {totalRulesCount} وثيقة مفعّلة
            </div>
          </div>
        </div>
        <ChevronLeft className="w-3 h-3 text-[#71717A] dark:text-[#A1A1AA] group-hover:text-[#18181B] dark:group-hover:text-white transition-colors shrink-0" />
      </button>

      {/* Bottom repository link, version number & update indicator */}
      <div
        data-testid="sidebar-app-footer"
        className="pt-1 mt-0.5 border-t border-[#D4D4D0] dark:border-[#2C2C33] px-1 flex items-center justify-between gap-1.5 text-[9.5px]"
      >
        <a
          href={APP_REPO_URL}
          target="_blank"
          rel="noopener noreferrer"
          data-testid="sidebar-repo-link"
          onClick={handleOpenRepo}
          title="فتح المستودع الرسمي على GitHub"
          className="inline-flex items-center gap-1 min-w-0 font-mono font-semibold text-[#52525B] dark:text-[#A1A1AA] hover:text-[#18181B] dark:hover:text-white transition-colors"
        >
          <ExternalLink className="w-2.5 h-2.5 shrink-0" />
          <span dir="ltr" className="truncate">
            {APP_REPO_SLUG}
          </span>
        </a>

        <div className="flex items-center gap-1 shrink-0">
          {updaterState.availableUpdate ? (
            <button
              type="button"
              data-testid="sidebar-update-badge"
              onClick={handleVersionClick}
              title={`يتوفر إصدار جديد v${updaterState.availableUpdate.version}`}
              className="post-press px-1.5 py-0.5 inline-flex items-center gap-1 bg-[#F40009] hover:bg-[#D60008] text-white text-[9px] font-bold border-0 rounded-none whitespace-nowrap"
            >
              <ArrowDownToLine className="w-2.5 h-2.5 shrink-0" />
              <span>تحديث متاح</span>
            </button>
          ) : null}

          <button
            type="button"
            data-testid="sidebar-version-btn"
            onClick={handleVersionClick}
            title="عرض رقم النسخة والتحقق من التحديثات"
            className="font-mono font-bold text-[#52525B] dark:text-[#A1A1AA] hover:text-[#18181B] dark:hover:text-white bg-transparent border-0 p-0 cursor-pointer tabular-nums transition-colors"
            dir="ltr"
          >
            v{updaterState.currentVersion}
            {updaterState.buildNumber > 0 ? ` · #${updaterState.buildNumber}` : ''}
          </button>
        </div>
      </div>
    </div>
  );
}
