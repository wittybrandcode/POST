import React from 'react';
import type { ProceduralVariant } from '../../utils/studioBackdrop';
import {
  type CanvasEngineVariant,
  createCanvasEngine,
} from './canvasEngines';
import { ProceduralPreviewCanvas } from './ProceduralPreviewCanvas';

interface ProceduralBackdropProps {
  variant: ProceduralVariant;
  isDark: boolean;
  preview?: boolean;
}

function usePrefersReducedMotion(): boolean {
  const [reduced, setReduced] = React.useState(() =>
    typeof window !== 'undefined' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches,
  );
  React.useEffect(() => {
    if (typeof window === 'undefined') return;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const onChange = (e: MediaQueryListEvent) => setReduced(e.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);
  return reduced;
}

const EditorialCanvas2D: React.FC<{
  variant: CanvasEngineVariant;
  isDark: boolean;
  reducedMotion: boolean;
}> = ({ variant, isDark, reducedMotion }) => {
  const canvasRef = React.useRef<HTMLCanvasElement | null>(null);
  const darkRef = React.useRef(isDark);
  darkRef.current = isDark;

  React.useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let rafId = 0;
    let disposed = false;
    let hidden = document.hidden;
    const startTime = performance.now();

    let width = Math.max(1, canvas.clientWidth || window.innerWidth);
    let height = Math.max(1, canvas.clientHeight || window.innerHeight);
    let targetMx = 0.5;
    let targetMy = 0.5;
    let mx = 0.5;
    let my = 0.5;

    const engine = createCanvasEngine(variant, width, height);

    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      width = Math.max(1, Math.floor(rect.width));
      height = Math.max(1, Math.floor(rect.height));
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      engine.resize(width, height);
    };

    let lastDraw = 0;
    const minFrameMs = 33;

    const drawFrame = (now: number) => {
      mx += (targetMx - mx) * 0.08;
      my += (targetMy - my) * 0.08;
      engine.step(ctx, {
        width,
        height,
        mouseX: mx,
        mouseY: my,
        isDark: darkRef.current,
        time: (now - startTime) * 0.001,
      });
      lastDraw = now;
    };

    const loop = (now: number) => {
      if (disposed) return;
      if (!hidden && now - lastDraw >= minFrameMs) {
        drawFrame(now);
      }
      if (!reducedMotion) {
        rafId = window.requestAnimationFrame(loop);
      }
    };

    const onPointerMove = (e: PointerEvent) => {
      if (window.innerWidth > 0 && window.innerHeight > 0) {
        targetMx = Math.min(1, Math.max(0, e.clientX / window.innerWidth));
        targetMy = Math.min(1, Math.max(0, e.clientY / window.innerHeight));
      }
    };

    const onVisibility = () => {
      hidden = document.hidden;
    };

    const ro = new ResizeObserver(() => {
      resize();
      if (reducedMotion) {
        drawFrame(performance.now());
      }
    });

    resize();
    ro.observe(canvas);
    window.addEventListener('pointermove', onPointerMove, { passive: true });
    document.addEventListener('visibilitychange', onVisibility);
    loop(startTime);

    return () => {
      disposed = true;
      window.cancelAnimationFrame(rafId);
      ro.disconnect();
      window.removeEventListener('pointermove', onPointerMove);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [variant, reducedMotion]);

  // Repaint promptly when theme flips in reduced-motion mode
  React.useEffect(() => {
    if (!reducedMotion) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const w = Math.max(1, canvas.clientWidth);
    const h = Math.max(1, canvas.clientHeight);
    const engine = createCanvasEngine(variant, w, h);
    engine.step(ctx, {
      width: w,
      height: h,
      mouseX: 0.5,
      mouseY: 0.5,
      isDark,
      time: 0,
    });
  }, [isDark, reducedMotion, variant]);

  return (
    <canvas
      ref={canvasRef}
      className="w-full h-full block"
      aria-hidden="true"
    />
  );
};

export const ProceduralBackdrop: React.FC<ProceduralBackdropProps> = ({
  variant,
  isDark,
  preview = false,
}) => {
  const reducedMotion = usePrefersReducedMotion();

  if (preview) {
    return <ProceduralPreviewCanvas variant={variant} isDark={isDark} />;
  }

  return (
    <EditorialCanvas2D
      key={variant}
      variant={variant}
      isDark={isDark}
      reducedMotion={reducedMotion}
    />
  );
};
