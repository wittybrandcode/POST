import { useState } from 'react';
import { Download, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

export function PWAInstallButton() {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) return null;

  if (isInstallable) {
    return (
      <button
        type="button"
        data-testid="pwa-install-btn"
        onClick={() => void install()}
        className="post-press border-0 inline-flex items-center gap-1 h-7 px-2.5 text-[10.5px] font-bold bg-[#EBEBEA] dark:bg-[#313138] hover:bg-[#18181B] dark:hover:bg-white text-[#18181B] dark:text-white hover:text-white dark:hover:text-[#18181B] whitespace-nowrap shrink-0"
      >
        <Download className="w-3 h-3 shrink-0" />
        <span>تثبيت التطبيق</span>
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          type="button"
          data-testid="pwa-ios-install-btn"
          onClick={() => setShowIOSGuide(true)}
          className="post-press border-0 inline-flex items-center gap-1 h-7 px-2.5 text-[10.5px] font-bold bg-[#EBEBEA] dark:bg-[#313138] text-[#18181B] dark:text-white whitespace-nowrap shrink-0"
        >
          <Download className="w-3 h-3 shrink-0" />
          <span>تثبيت على iOS</span>
        </button>

        {showIOSGuide && (
          <div
            className="fixed inset-0 z-[60] flex items-center justify-center bg-black/60 p-4"
            onClick={() => setShowIOSGuide(false)}
          >
            <div
              dir="rtl"
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-sm bg-white dark:bg-[#202024] border border-[#E4E4E2] dark:border-[#2C2C33] p-4 space-y-3 shadow-xl"
            >
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-[13px] font-extrabold text-[#18181B] dark:text-white">
                  تثبيت POST على iPhone / iPad
                </h3>
                <button
                  type="button"
                  onClick={() => setShowIOSGuide(false)}
                  aria-label="إغلاق"
                  className="w-6 h-6 inline-flex items-center justify-center bg-[#EBEBEA] dark:bg-[#313138] border-0 text-[#18181B] dark:text-white"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
              <p className="text-[11.5px] leading-relaxed text-[#52525B] dark:text-[#D4D4D8]">
                1. اضغط على زر <strong>مشاركة (Share)</strong> في شريط Safari.
                <br />
                2. اختر <strong>إضافة إلى الشاشة الرئيسية</strong>.
              </p>
            </div>
          </div>
        )}
      </>
    );
  }

  return null;
}
