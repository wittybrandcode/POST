import React from 'react';
import { Camera, ExternalLink } from 'lucide-react';
import {
  type BackdropItem,
  getSafeExternalHttpsUrl,
} from '../../utils/studioBackdrop';

interface BackdropAttributionProps {
  backdrop: BackdropItem;
}

export const BackdropAttribution: React.FC<BackdropAttributionProps> = ({
  backdrop,
}) => {
  if (
    backdrop.kind !== 'photo' ||
    backdrop.sourceType === 'local' ||
    (!backdrop.photographer && !backdrop.pageUrl)
  ) {
    return null;
  }

  const safeHref = getSafeExternalHttpsUrl(backdrop.pageUrl);
  const fullTooltip = [
    backdrop.titleAr,
    backdrop.photographer ? `المصوّر: ${backdrop.photographer}` : null,
    backdrop.license ? `الترخيص: ${backdrop.license}` : null,
    backdrop.sourceLabel ? `المصدر: ${backdrop.sourceLabel}` : null,
  ]
    .filter(Boolean)
    .join(' — ');

  const content = (
    <>
      <Camera className="w-3 h-3 shrink-0 opacity-80" strokeWidth={2} aria-hidden="true" />
      <span dir="auto" className="truncate max-w-[190px] sm:max-w-[260px]">
        {backdrop.photographer || backdrop.titleAr}
      </span>
      {backdrop.sourceLabel && (
        <span className="shrink-0 opacity-75 font-mono text-[10px] border-s border-current/25 ps-1.5">
          {backdrop.sourceLabel}
        </span>
      )}
      {safeHref && (
        <ExternalLink
          className="w-2.5 h-2.5 shrink-0 opacity-75"
          strokeWidth={2}
          aria-hidden="true"
        />
      )}
    </>
  );

  const sharedClass =
    'fixed bottom-3 start-4 z-20 inline-flex items-center gap-1.5 max-w-[calc(100vw-32px)] px-2.5 py-1 rounded-none text-[10.5px] font-medium border bg-[#FFFFFF]/78 border-[#18181B]/14 text-[#27272A] hover:bg-[#FFFFFF]/95 hover:text-[#18181B] dark:bg-[#141418]/72 dark:border-white/14 dark:text-[#E4E4E7] dark:hover:bg-[#18181B]/92 dark:hover:text-white backdrop-blur-sm transition-colors';

  if (safeHref) {
    return (
      <a
        href={safeHref}
        target="_blank"
        rel="noopener noreferrer"
        data-testid="backdrop-attribution"
        title={fullTooltip}
        aria-label={`مصدر الصورة: ${fullTooltip}`}
        className={sharedClass}
      >
        {content}
      </a>
    );
  }

  return (
    <div
      data-testid="backdrop-attribution"
      title={fullTooltip}
      className={sharedClass}
    >
      {content}
    </div>
  );
};
