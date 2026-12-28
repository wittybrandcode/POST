import React from 'react';
import {
  BookmarkCheck,
  Download,
  ExternalLink,
  Trash2,
  Upload,
} from 'lucide-react';
import { useLivingFactLedger } from '../../hooks/useLivingFactLedger';
import { getLedgerFreshnessStatus } from '../../utils/livingFactLedger';

export function SidebarFactLedgerCard() {
  const { entries, removeEntry, exportLedgerJson, importLedgerJson } =
    useLivingFactLedger();
  const fileRef = React.useRef<HTMLInputElement | null>(null);
  const [status, setStatus] = React.useState<{
    ok: boolean;
    messageAr: string;
  } | null>(null);

  const freshCount = entries.filter(
    (e) => getLedgerFreshnessStatus(e) !== 'expired',
  ).length;
  const expiredCount = entries.length - freshCount;

  return (
    <section
      data-testid="sidebar-fact-ledger-card"
      className="rounded-none bg-[#FFFFFF] dark:bg-[#27272C]"
    >
      <header className="px-2.5 py-1.5 bg-[#E4E4E2] dark:bg-[#2E2E35] flex items-center justify-between text-[11px] font-bold">
        <span className="flex items-center gap-1.5">
          <BookmarkCheck className="w-3 h-3 text-[#F40009]" />
          <span>سجل الحقائق المعتمدة</span>
        </span>
        <span
          dir="ltr"
          className="font-mono text-[9.5px] text-[#52525B] dark:text-[#A1A1AA] tabular-nums"
        >
          {freshCount}/{entries.length}
        </span>
      </header>

      <div className="p-2 space-y-2 text-[10.5px]">
        {entries.length === 0 ? (
          <p className="text-[10px] text-[#52525B] dark:text-[#A1A1AA] leading-relaxed">
            احفظ أي رقم موثّق بضغطة واحدة من لوحة «مؤكّد باقتباس» داخل المقال لتذكيرك به تلقائياً وكشف تقادمه في الجلسات القادمة.
          </p>
        ) : (
          <>
            <div className="flex items-center gap-1.5 text-[9.5px] font-semibold">
              <span className="px-1.5 py-0.5 bg-[#ECFDF5] dark:bg-[#12261F] text-[#047857] dark:text-[#34D399]">
                سارية: {freshCount}
              </span>
              {expiredCount > 0 && (
                <span className="px-1.5 py-0.5 bg-[#FEF2F2] dark:bg-[#261618] text-[#B91C1C] dark:text-[#FCA5A5]">
                  تحتاج تحديث: {expiredCount}
                </span>
              )}
            </div>

            <div className="space-y-1 max-h-44 overflow-y-auto">
              {entries.slice(0, 12).map((entry) => {
                const freshness = getLedgerFreshnessStatus(entry);
                const badgeClass =
                  freshness === 'expired'
                    ? 'bg-[#FEF2F2] dark:bg-[#33181A] text-[#B91C1C] dark:text-[#FCA5A5]'
                    : freshness === 'expiring_soon'
                      ? 'bg-[#FFFBEB] dark:bg-[#261F12] text-[#B45309] dark:text-[#FBBF24]'
                      : 'bg-[#ECFDF5] dark:bg-[#12261F] text-[#047857] dark:text-[#34D399]';
                const badgeLabel =
                  freshness === 'expired'
                    ? 'منتهية'
                    : freshness === 'expiring_soon'
                      ? 'قريبة الانتهاء'
                      : 'سارية';

                return (
                  <div
                    key={entry.id}
                    className="p-1.5 bg-[#F6F6F5] dark:bg-[#18181B] border border-[#E4E4E2] dark:border-[#2E2E35] space-y-1"
                  >
                    <div className="flex items-center justify-between gap-1">
                      <span className="font-mono font-extrabold text-[#18181B] dark:text-white">
                        {entry.normalizedValue}
                      </span>
                      <div className="flex items-center gap-1">
                        <span className={`px-1 py-px text-[9px] font-bold ${badgeClass}`}>
                          {badgeLabel}
                        </span>
                        <button
                          type="button"
                          onClick={() => void removeEntry(entry.id)}
                          aria-label={`حذف الحقيقة ${entry.normalizedValue}`}
                          className="post-press p-0.5 text-[#71717A] hover:text-[#B91C1C] bg-transparent border-0"
                        >
                          <Trash2 className="w-2.5 h-2.5" />
                        </button>
                      </div>
                    </div>
                    <p className="text-[9.5px] text-[#3F3F46] dark:text-[#D4D4D8] line-clamp-2 leading-snug">
                      {entry.claimText}
                    </p>
                    <div className="flex items-center justify-between gap-1 text-[9px] text-[#71717A] dark:text-[#A1A1AA]">
                      <span className="truncate">{entry.sourceTitle}</span>
                      {entry.sourceUrl && (
                        <a
                          href={entry.sourceUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center text-[#F40009] shrink-0"
                          aria-label="فتح مصدر الحقيقة"
                        >
                          <ExternalLink className="w-2.5 h-2.5" />
                        </a>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </>
        )}

        <div className="flex flex-wrap items-center gap-1 pt-0.5">
          <button
            type="button"
            data-testid="export-fact-ledger-btn"
            disabled={entries.length === 0}
            onClick={() => void exportLedgerJson()}
            className="post-press flex-1 inline-flex items-center justify-center gap-1 h-6 px-2 text-[10px] font-bold bg-[#18181B] dark:bg-white text-white dark:text-[#18181B] disabled:opacity-45 border-0 rounded-none whitespace-nowrap"
          >
            <Download className="w-2.5 h-2.5" />
            <span>تصدير JSON</span>
          </button>
          <input
            ref={fileRef}
            type="file"
            accept=".json,application/json"
            data-testid="import-fact-ledger-input"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (!file) return;
              const reader = new FileReader();
              reader.onload = () => {
                const raw = typeof reader.result === 'string' ? reader.result : '';
                void importLedgerJson(raw).then((res) => setStatus(res));
              };
              reader.readAsText(file);
              e.target.value = '';
            }}
          />
          <button
            type="button"
            data-testid="import-fact-ledger-btn"
            onClick={() => fileRef.current?.click()}
            className="post-press inline-flex items-center justify-center gap-1 h-6 px-2 text-[10px] font-bold bg-[#EBEBEA] dark:bg-[#313138] hover:bg-[#18181B] dark:hover:bg-white text-[#18181B] dark:text-white hover:text-white dark:hover:text-[#18181B] border-0 rounded-none whitespace-nowrap"
          >
            <Upload className="w-2.5 h-2.5" />
            <span>استيراد</span>
          </button>
        </div>

        {status && (
          <div
            data-testid="fact-ledger-status"
            className={`px-2 py-1 text-[9.5px] font-semibold border ${
              status.ok
                ? 'bg-[#ECFDF5] dark:bg-[#12261F] border-[#A7F3D0] dark:border-[#1F4D3C] text-[#047857] dark:text-[#34D399]'
                : 'bg-[#FEF2F2] dark:bg-[#261618] border-[#FECACA] dark:border-[#522328] text-[#991B1B] dark:text-[#FCA5A5]'
            }`}
          >
            {status.messageAr}
          </div>
        )}
      </div>
    </section>
  );
}
