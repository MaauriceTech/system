import { useMemo } from 'react';
import { useTextScale } from '../../lib/textSize';
/**
 * Visual tokens for the Recharts dashboards.
 *
 * Every colour is a CSS custom property from workspaces/workspace.css, so the charts
 * follow whichever workspace theme the user picked. All series are tones (lighter/deeper
 * shades) of the theme's single colour - no fixed green/amber/red - so nothing clashes.
 */
import type { ErrandStatus, StatusGroup } from '../../types';

export const CHART_COLORS = {
  accent: 'var(--chart)',
  accentDeep: 'var(--chart-2)',
  // Tonal steps of the theme colour (generated per theme): 1 = faintest … 5 = palest tint.
  tone1: 'var(--ch-s1)',
  tone2: 'var(--ch-s2)',
  muted: 'var(--muted-2)',
  grid: 'var(--line-soft)',
  axis: 'var(--chart-label)',
  ink: 'var(--ink)',
  surface: 'var(--surface-raised)',
} as const;

export const STATUS_META: Record<ErrandStatus, { label: string; color: string }> = {
  pending: { label: 'New request', color: 'var(--ch-s1)' },
  accepted: { label: 'Accepted', color: 'var(--ch-s2)' },
  in_progress: { label: 'In progress', color: 'var(--ch-s3)' },
  completed: { label: 'Awaiting confirm', color: 'var(--ch-s5)' },
  confirmed: { label: 'Confirmed', color: 'var(--ch-s4)' },
  rejected: { label: 'Declined', color: 'var(--ch-neutral)' },
  cancelled: { label: 'Cancelled', color: 'var(--muted-2)' },
};

export const GROUP_META: Record<StatusGroup, { label: string; hint: string; color: string }> = {
  done: { label: 'Confirmed', hint: 'Confirmed by the customer', color: 'var(--chart)' },
  open: {
    label: 'Open',
    hint: 'New, accepted, in progress or awaiting confirmation',
    color: 'var(--ch-s1)',
  },
  closed: {
    label: 'Declined / cancelled',
    hint: 'Ended without a confirmed job',
    color: 'var(--ch-neutral)',
  },
};

export const GROUP_ORDER: StatusGroup[] = ['done', 'open', 'closed'];

export const AXIS_TICK = { fontSize: 11, fill: CHART_COLORS.axis, fontWeight: 500 } as const;

/** Chart text that follows the Text size setting: `tick` for axes, `fs(n)` for other labels. */
export function useChartText() {
  const scale = useTextScale();
  return useMemo(
    () => ({
      tick: { ...AXIS_TICK, fontSize: 11 * scale },
      fs: (px: number) => Math.round(px * scale * 10) / 10,
    }),
    [scale],
  );
}

const intFmt = new Intl.NumberFormat('en-KE', { maximumFractionDigits: 0 });
const compactFmt = new Intl.NumberFormat('en-KE', {
  notation: 'compact',
  maximumFractionDigits: 1,
});

export const formatInt = (v: number): string => intFmt.format(Math.round(Number(v) || 0));
export const formatKes = (v: number): string => `KES ${intFmt.format(Math.round(Number(v) || 0))}`;
export const formatKesCompact = (v: number): string =>
  Math.abs(v) >= 10_000 ? compactFmt.format(v) : intFmt.format(Math.round(v));
export const formatRating = (v: number | null | undefined): string =>
  v == null || Number.isNaN(v) ? '–' : (Math.round(v * 10) / 10).toFixed(1);
export const pct = (part: number, total: number): number =>
  total ? Math.round((part / total) * 100) : 0;
export const plural = (n: number, one: string, many = `${one}s`): string =>
  `${formatInt(n)} ${n === 1 ? one : many}`;
