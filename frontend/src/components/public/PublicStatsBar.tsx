import React, { useEffect, useRef, useState } from 'react';
import {
  AREAS,
  AUTO_CONFIRM_GRACE_HOURS,
  EXPRESS_RESPONSE_MINUTES,
  SERVICE_TYPES,
} from '../../data/constants';

interface StatItem {
  target: number;
  suffix: string;
  label: string;
}

const SPEED_AND_SAFETY_STATS: readonly StatItem[] = [
  { target: AREAS.length, suffix: '', label: 'Active Nyeri zones' },
  { target: SERVICE_TYPES.length, suffix: '', label: 'Core errand services' },
  { target: EXPRESS_RESPONSE_MINUTES, suffix: ' min', label: 'Express response window' },
  { target: AUTO_CONFIRM_GRACE_HOURS, suffix: ' hrs', label: 'Confirmation window' },
];

function supportsViewportCountUp(): boolean {
  if (typeof window === 'undefined' || typeof IntersectionObserver === 'undefined') {
    return false;
  }
  if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
    return false;
  }
  return true;
}

/**
 * Horizontal 4-column statistics strip below the landing hero featuring
 * defendable Speed & Safety metrics with an on-viewport cubic ease-out count-up.
 */
export const PublicStatsBar: React.FC = () => {
  const sectionRef = useRef<HTMLDivElement>(null);
  const [values, setValues] = useState<number[]>(() =>
    supportsViewportCountUp()
      ? SPEED_AND_SAFETY_STATS.map(() => 0)
      : SPEED_AND_SAFETY_STATS.map((item) => item.target),
  );

  useEffect(() => {
    if (!supportsViewportCountUp() || !sectionRef.current) {
      return;
    }

    let frameId: number | null = null;
    let hasTriggered = false;

    const startAnimation = () => {
      const durationMs = 1100;
      const startTime = performance.now();

      const step = (now: number) => {
        const progress = Math.min((now - startTime) / durationMs, 1);
        const eased = 1 - Math.pow(1 - progress, 3);

        setValues(SPEED_AND_SAFETY_STATS.map((item) => item.target * eased));

        if (progress < 1) {
          frameId = window.requestAnimationFrame(step);
        } else {
          setValues(SPEED_AND_SAFETY_STATS.map((item) => item.target));
        }
      };

      frameId = window.requestAnimationFrame(step);
    };

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting && !hasTriggered) {
            hasTriggered = true;
            observer.disconnect();
            startAnimation();
            break;
          }
        }
      },
      { threshold: 0.25 },
    );

    observer.observe(sectionRef.current);

    return () => {
      observer.disconnect();
      if (frameId !== null) {
        window.cancelAnimationFrame(frameId);
      }
    };
  }, []);

  return (
    <section
      aria-label="Platform speed and safety highlights"
      className="py-8 sm:py-10 lg:py-12"
    >
      <div className="max-w-7xl 2xl:max-w-[1400px] mx-auto px-4 sm:px-6 lg:px-10">
        <div
          ref={sectionRef}
          className="pub-stats-bar grid grid-cols-2 md:grid-cols-4"
        >
          {SPEED_AND_SAFETY_STATS.map((item, idx) => (
            <div
              key={item.label}
              aria-label={`${item.target}${item.suffix} ${item.label}`}
              className="pub-stats-cell py-6 px-4 sm:py-8 sm:px-5 text-center flex flex-col items-center justify-center"
            >
              <strong className="pub-stats-value font-bold tracking-[-0.03em] leading-[1.08] tabular-nums pub-ink text-[1.8rem] sm:text-[2.15rem] lg:text-[2.45rem]">
                {Math.round(values[idx])}
                {item.suffix}
              </strong>
              <span className="mt-2 text-[11px] font-bold uppercase tracking-[0.14em] pub-muted leading-snug">
                {item.label}
              </span>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
};
