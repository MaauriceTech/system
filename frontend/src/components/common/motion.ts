import { useEffect, useRef, useState } from 'react';

/**
 * Scroll-reveal motion for the dashboards, matching the public stats bar: things animate the
 * first time they scroll into view. Off when the browser has no IntersectionObserver (tests,
 * very old browsers) or the user asked for reduced motion; content is then shown immediately.
 */
export function motionAllowed(): boolean {
  if (typeof window === 'undefined' || typeof IntersectionObserver === 'undefined') return false;
  if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
    return false;
  }
  return true;
}

/** `revealed` turns true (once) when the element is at least `threshold` visible. */
export function useRevealOnScroll<T extends Element>(threshold = 0.25) {
  const ref = useRef<T>(null);
  const [revealed, setRevealed] = useState(() => !motionAllowed());

  useEffect(() => {
    if (revealed || !ref.current) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setRevealed(true);
          observer.disconnect();
        }
      },
      { threshold },
    );
    observer.observe(ref.current);
    return () => observer.disconnect();
  }, [revealed, threshold]);

  return [ref, revealed] as const;
}

/** Recharts series props: grow in when the chart mounts (ChartCard mounts it on reveal). */
export const SERIES_MOTION = motionAllowed()
  ? ({ isAnimationActive: true, animationDuration: 900, animationEasing: 'ease-out' } as const)
  : ({ isAnimationActive: false } as const);

/** Same cubic ease-out and duration as the public stats bar count-up. */
export const COUNT_UP_MS = 1100;
export const easeOutCubic = (p: number): number => 1 - Math.pow(1 - p, 3);

/**
 * Split a display value like "KES 2,384", "4.8", "92%" or "1,284 errands" into the number to
 * animate plus the text around it. Returns null when there is no number to count.
 */
export function parseCountable(
  text: string,
): { prefix: string; value: number; decimals: number; grouped: boolean; suffix: string } | null {
  const m = /^(\D*?)(-?\d[\d,]*(?:\.\d+)?)(.*)$/s.exec(text);
  if (!m) return null;
  const raw = m[2];
  const value = Number(raw.replace(/,/g, ''));
  if (!Number.isFinite(value)) return null;
  const decimals = raw.includes('.') ? raw.split('.')[1].length : 0;
  return { prefix: m[1], value, decimals, grouped: raw.includes(','), suffix: m[3] };
}

export function formatCountable(
  v: number,
  { decimals, grouped }: { decimals: number; grouped: boolean },
): string {
  return v.toLocaleString('en-US', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
    useGrouping: grouped,
  });
}
