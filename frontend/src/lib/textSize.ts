import { useSyncExternalStore } from 'react';

/* Text size choice shared by the workspaces and the public pages. One saved choice per
   device, like the font. The CSS build step (scripts/postcss-text-scale.js) makes every
   text size follow --ts, which index.css sets from html[data-text-size]. Only the words
   grow; spacing and layout stay the same. */
export const TEXT_SIZE_KEY = 'nyeri-text-size';
export const TEXT_SIZES = [
  { id: 'normal', name: 'Normal', scale: 1, note: 'Default size' },
  { id: 'large', name: 'Large', scale: 1.15, note: 'A little bigger' },
  { id: 'xl', name: 'Extra large', scale: 1.3, note: 'Easiest to read' },
] as const;
export type TextSizeId = (typeof TEXT_SIZES)[number]['id'];
export const DEFAULT_TEXT_SIZE: TextSizeId = 'normal';

export function readTextSize(): TextSizeId {
  try {
    const fromUrl = new URLSearchParams(window.location.search).get('text');
    const saved = fromUrl || localStorage.getItem(TEXT_SIZE_KEY);
    const hit = TEXT_SIZES.find((s) => s.id === saved);
    if (hit) return hit.id;
  } catch {
    // ignore storage access issues
  }
  return DEFAULT_TEXT_SIZE;
}

export function applyTextSize(id: TextSizeId): void {
  const root = document.documentElement;
  if (id === DEFAULT_TEXT_SIZE) delete root.dataset.textSize;
  else root.dataset.textSize = id;
}

export function saveTextSize(id: TextSizeId): void {
  try {
    localStorage.setItem(TEXT_SIZE_KEY, id);
  } catch {
    // ignore storage access issues
  }
}

/** For text sizes set in code (inline styles), which the CSS build step can't reach. */
export function scaledPx(px: number): string {
  return `calc(${px}px * var(--ts, 1))`;
}

const scaleOf = (): number => {
  const id = typeof document === 'undefined' ? undefined : document.documentElement.dataset.textSize;
  return TEXT_SIZES.find((t) => t.id === id)?.scale ?? 1;
};

function subscribe(onChange: () => void): () => void {
  if (typeof MutationObserver === 'undefined') return () => {};
  const obs = new MutationObserver(onChange);
  obs.observe(document.documentElement, { attributes: true, attributeFilter: ['data-text-size'] });
  return () => obs.disconnect();
}

/** Current text size as a number (1, 1.15 or 1.3). Charts use it so their labels are
 *  measured at the real size and never overlap. Updates when the user changes it. */
export function useTextScale(): number {
  return useSyncExternalStore(subscribe, scaleOf, () => 1);
}
