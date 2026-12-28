import React from 'react';

interface RollingNumberProps {
  value: number;
  durationMs?: number;
  className?: string;
  suffix?: string;
  prefix?: string;
}

/**
 * Tabular-nums counter that smoothly rolls from its previous value to the target
 * value on compositor-friendly frames. Snaps immediately when reduced motion is preferred.
 */
export function RollingNumber({
  value,
  durationMs = 520,
  className,
  suffix = '',
  prefix = '',
}: RollingNumberProps) {
  const [display, setDisplay] = React.useState<number>(value);
  const previousRef = React.useRef<number>(value);

  React.useEffect(() => {
    const from = previousRef.current;
    const to = value;
    previousRef.current = to;

    if (!Number.isFinite(from) || !Number.isFinite(to) || from === to) {
      setDisplay(to);
      return;
    }

    if (
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    ) {
      setDisplay(to);
      return;
    }

    let rafId = 0;
    const start = performance.now();

    const tick = (now: number) => {
      const elapsed = now - start;
      const t = Math.min(1, elapsed / durationMs);
      // Cubic ease-out for calm editorial settling
      const eased = 1 - Math.pow(1 - t, 3);
      setDisplay(Math.round(from + (to - from) * eased));
      if (t < 1) {
        rafId = window.requestAnimationFrame(tick);
      } else {
        setDisplay(to);
      }
    };

    rafId = window.requestAnimationFrame(tick);
    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, [value, durationMs]);

  return (
    <span className={`tabular-nums ${className ?? ''}`.trim()}>
      {prefix}
      {display}
      {suffix}
    </span>
  );
}
