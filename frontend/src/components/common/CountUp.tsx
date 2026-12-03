import React, { useEffect, useRef, useState } from 'react';
import {
  COUNT_UP_MS,
  easeOutCubic,
  formatCountable,
  motionAllowed,
  parseCountable,
  useRevealOnScroll,
} from './motion';

/**
 * Shows `text` (e.g. "1,284", "KES 2,384" or "4.8") and counts its number up the first time it
 * scrolls into view, like the public stats bar. When the number changes later (data arriving,
 * a new range), it counts from the old value to the new one. Screen readers always get the
 * final value; with reduced motion the text is shown as-is.
 */
export const CountUp: React.FC<{ text: string }> = ({ text }) => {
  const parsed = parseCountable(text);
  const [ref, revealed] = useRevealOnScroll<HTMLSpanElement>(0.4);
  const [shown, setShown] = useState<number | null>(() => (parsed && !revealed ? 0 : null));
  const lastValue = useRef(0);
  const target = parsed?.value;

  useEffect(() => {
    if (target === undefined || !motionAllowed()) {
      if (target !== undefined) lastValue.current = target;
      setShown(null);
      return;
    }
    if (!revealed) return; // stays at 0 until the tile scrolls into view
    const from = lastValue.current;
    if (from === target) {
      setShown(null);
      return;
    }
    let frame = 0;
    const start = performance.now();
    const step = (now: number) => {
      const p = Math.min((now - start) / COUNT_UP_MS, 1);
      if (p < 1) {
        setShown(from + (target - from) * easeOutCubic(p));
        frame = window.requestAnimationFrame(step);
      } else {
        lastValue.current = target;
        setShown(null);
      }
    };
    setShown(from);
    frame = window.requestAnimationFrame(step);
    return () => {
      window.cancelAnimationFrame(frame);
      lastValue.current = target;
    };
  }, [revealed, target]);

  if (!parsed || shown === null) return <span ref={ref}>{text}</span>;
  return (
    <span ref={ref} aria-label={text}>
      <span aria-hidden="true">
        {parsed.prefix}
        {formatCountable(shown, parsed)}
        {parsed.suffix}
      </span>
    </span>
  );
};
