import React from 'react';
import {
  type BackdropItem,
  STUDIO_BACKDROPS,
  getSafeExternalHttpsUrl,
} from '../../utils/studioBackdrop';
import { PHOTO_BACKDROP_URLS } from './backdropMedia';
import { ProceduralBackdrop } from './ProceduralBackdrop';

interface StudioBackdropProps {
  backdrop: BackdropItem;
  isDark: boolean;
  overlayDim: number;
  blurPx: number;
}

function resolvePhotoUrl(item: BackdropItem): string | undefined {
  return (
    PHOTO_BACKDROP_URLS[item.id] ??
    getSafeExternalHttpsUrl(item.imageUrl) ??
    PHOTO_BACKDROP_URLS[STUDIO_BACKDROPS[0].id]
  );
}

const renderLayer = (
  item: BackdropItem,
  isDark: boolean,
  blurPx: number,
) => {
  if (item.kind === 'photo') {
    const url = resolvePhotoUrl(item);
    const hasBlur = blurPx > 0;
    return (
      <img
        src={url}
        alt=""
        decoding="async"
        referrerPolicy="no-referrer"
        onError={(e) => {
          const fallback = PHOTO_BACKDROP_URLS[STUDIO_BACKDROPS[0].id];
          if (fallback && e.currentTarget.src !== fallback) {
            e.currentTarget.src = fallback;
          }
        }}
        className="w-full h-full object-cover object-center select-none"
        style={{
          filter: hasBlur ? `blur(${blurPx}px)` : undefined,
          transform: hasBlur ? 'scale(1.06)' : 'scale(1.01)',
          transition: 'filter 320ms ease, transform 420ms ease',
        }}
      />
    );
  }

  if (item.kind === 'procedural' && item.proceduralVariant) {
    return (
      <ProceduralBackdrop variant={item.proceduralVariant} isDark={isDark} />
    );
  }

  const bg = isDark ? item.darkCss : item.lightCss;
  return (
    <div
      className="w-full h-full"
      style={{ background: bg ?? (isDark ? '#18181B' : '#F6F6F5') }}
    />
  );
};

export const StudioBackdrop: React.FC<StudioBackdropProps> = ({
  backdrop,
  isDark,
  overlayDim,
  blurPx,
}) => {
  const [currentItem, setCurrentItem] = React.useState<BackdropItem>(backdrop);
  const [previousItem, setPreviousItem] = React.useState<BackdropItem | null>(
    null,
  );
  const [transitioning, setTransitioning] = React.useState(false);

  React.useEffect(() => {
    if (backdrop.id === currentItem.id) {
      if (backdrop !== currentItem) {
        setCurrentItem(backdrop);
      }
      return;
    }

    let cancelled = false;
    let timerId: number | undefined;

    const commitSwap = () => {
      if (cancelled) return;
      const nextIsProc = backdrop.kind === 'procedural';
      const prevIsProc = currentItem.kind === 'procedural';
      if (nextIsProc || prevIsProc) {
        setPreviousItem(null);
      } else {
        setPreviousItem(currentItem);
      }
      setCurrentItem(backdrop);
      setTransitioning(true);
      timerId = window.setTimeout(() => {
        if (!cancelled) {
          setPreviousItem(null);
          setTransitioning(false);
        }
      }, 950);
    };

    if (backdrop.kind === 'photo') {
      const url = resolvePhotoUrl(backdrop);
      if (url) {
        const preloader = new Image();
        preloader.referrerPolicy = 'no-referrer';
        preloader.onload = commitSwap;
        preloader.onerror = commitSwap;
        preloader.src = url;
      } else {
        commitSwap();
      }
    } else {
      commitSwap();
    }

    return () => {
      cancelled = true;
      if (timerId !== undefined) window.clearTimeout(timerId);
    };
  }, [backdrop, currentItem]);

  const isPhoto = currentItem.kind === 'photo';
  const scrimAlpha = isPhoto
    ? Math.min(0.82, Math.max(0, overlayDim / 100))
    : Math.min(0.55, Math.max(0, (overlayDim * 0.35) / 100));

  const scrimBg = isDark
    ? `rgba(14, 15, 19, ${scrimAlpha.toFixed(2)})`
    : `rgba(246, 246, 245, ${scrimAlpha.toFixed(2)})`;

  const vignetteBg = isPhoto
    ? isDark
      ? 'radial-gradient(ellipse 85% 75% at 50% 48%, rgba(14,15,19,0.22) 0%, rgba(10,11,14,0.58) 100%)'
      : 'radial-gradient(ellipse 85% 75% at 50% 48%, rgba(246,246,245,0.28) 0%, rgba(235,235,232,0.56) 100%)'
    : undefined;

  return (
    <div
      data-testid="studio-backdrop"
      data-backdrop-id={currentItem.id}
      data-backdrop-kind={currentItem.kind}
      className="pointer-events-none absolute inset-0 z-0 overflow-hidden"
      aria-hidden="true"
    >
      {previousItem && (
        <div className="absolute inset-0">
          {renderLayer(previousItem, isDark, blurPx)}
        </div>
      )}

      <div
        key={currentItem.id}
        className={`absolute inset-0 ${transitioning ? 'post-bg-fade-in' : ''}`}
      >
        {renderLayer(currentItem, isDark, blurPx)}
      </div>

      {/* Measured theme-aware contrast scrim */}
      <div
        className="absolute inset-0 transition-colors duration-300"
        style={{ backgroundColor: scrimBg }}
      />

      {vignetteBg && (
        <div
          className="absolute inset-0"
          style={{ background: vignetteBg }}
        />
      )}
    </div>
  );
};
