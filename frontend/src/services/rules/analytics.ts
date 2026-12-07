/**
 * Pure analytics helpers shared by the admin and provider dashboards.
 *
 * They mirror the aggregation done by the backend (backend/src/services/statsService.ts)
 * so the in-browser test API and offline fallbacks produce the same shapes and numbers
 * as GET /api/admin/stats and GET /api/provider/stats.
 */
import { AREAS, SERVICE_TYPES } from '../../data/constants';
import type {
  Area,
  CommissionPayment,
  Errand,
  ErrandStatus,
  GroupedVolume,
  ProviderRatingRow,
  Rating,
  ServiceType,
  StatsRange,
  StatusGroup,
  Transaction,
  WeeklyCommissionPoint,
  WeeklyEarningsPoint,
  WeeklyRatingPoint,
  WeeklyVolumePoint,
} from '../../types';

const EAT_OFFSET_MS = 3 * 3_600_000;
const DAY_MS = 86_400_000;

export const STATS_RANGE_OPTIONS = [4, 8, 12, 26, 52] as const;
export const DEFAULT_STATS_WEEKS = 8;

export const ALL_ERRAND_STATUSES: readonly ErrandStatus[] = [
  'pending',
  'accepted',
  'in_progress',
  'completed',
  'confirmed',
  'rejected',
  'cancelled',
];

export function statusGroup(status: ErrandStatus): StatusGroup {
  if (status === 'confirmed') return 'done';
  if (status === 'rejected' || status === 'cancelled') return 'closed';
  return 'open';
}

/** Monday (YYYY-MM-DD) of the Africa/Nairobi week containing `date`. */
export function nairobiMonday(date: Date): string {
  const eat = new Date(date.getTime() + EAT_OFFSET_MS);
  const daysSinceMonday = (eat.getUTCDay() + 6) % 7;
  return new Date(
    Date.UTC(eat.getUTCFullYear(), eat.getUTCMonth(), eat.getUTCDate() - daysSinceMonday),
  )
    .toISOString()
    .slice(0, 10);
}

/** `count` Mondays ending with the current Nairobi week, oldest first. */
export function lastNWeekStarts(now: Date, count: number): string[] {
  const current = Date.parse(`${nairobiMonday(now)}T00:00:00Z`);
  return Array.from({ length: count }, (_, i) =>
    new Date(current - (count - 1 - i) * 7 * DAY_MS).toISOString().slice(0, 10),
  );
}

/** "16 Nov" style label for a Monday YYYY-MM-DD. */
export function weekLabel(weekStart?: string, fallback = ''): string {
  if (!weekStart) return fallback;
  const d = new Date(`${weekStart}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) return fallback || weekStart.slice(5);
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: 'UTC',
    day: 'numeric',
    month: 'short',
  }).format(d);
}

export function rangeOf(weekStarts: readonly string[]): StatsRange {
  return {
    weeks: weekStarts.length,
    from: weekStarts[0] ?? '',
    to: weekStarts[weekStarts.length - 1] ?? '',
  };
}

function sumByWeek(
  weekStarts: readonly string[],
  rows: readonly { at: string | null | undefined; value: number }[],
): Map<string, number> {
  const totals = new Map<string, number>(weekStarts.map((ws) => [ws, 0]));
  for (const row of rows) {
    if (!row.at) continue;
    const t = Date.parse(row.at);
    if (Number.isNaN(t)) continue;
    const ws = nairobiMonday(new Date(t));
    const cur = totals.get(ws);
    if (cur !== undefined) totals.set(ws, cur + (Number(row.value) || 0));
  }
  return totals;
}

export function countByStatus(
  errands: readonly Pick<Errand, 'status'>[],
): { status: ErrandStatus; count: number }[] {
  const map = new Map<ErrandStatus, number>();
  for (const e of errands) map.set(e.status, (map.get(e.status) ?? 0) + 1);
  return ALL_ERRAND_STATUSES.map((status) => ({ status, count: map.get(status) ?? 0 }));
}

function groupedBy<N extends string>(
  names: readonly N[],
  errands: readonly Pick<Errand, 'status'>[],
  keyOf: (e: Pick<Errand, 'status'>) => N,
): Map<N, { count: number; open: number; done: number; closed: number }> {
  const map = new Map(names.map((n) => [n, { count: 0, open: 0, done: 0, closed: 0 }]));
  for (const e of errands) {
    const bucket = map.get(keyOf(e));
    if (!bucket) continue;
    bucket.count += 1;
    bucket[statusGroup(e.status)] += 1;
  }
  return map;
}

export function errandsByService(
  errands: readonly Pick<Errand, 'status' | 'serviceType'>[],
): GroupedVolume<{ serviceType: ServiceType }>[] {
  const map = groupedBy(SERVICE_TYPES, errands, (e) => (e as Errand).serviceType);
  return SERVICE_TYPES.map((serviceType) => ({ serviceType, ...map.get(serviceType)! }));
}

export function errandsByArea(
  errands: readonly Pick<Errand, 'status' | 'area'>[],
): GroupedVolume<{ area: Area }>[] {
  const map = groupedBy(AREAS, errands, (e) => (e as Errand).area);
  return AREAS.map((area) => ({ area, ...map.get(area)! }));
}

export function ratingDistribution(
  ratings: readonly Pick<Rating, 'score'>[],
): { score: number; count: number }[] {
  const counts = [0, 0, 0, 0, 0];
  for (const r of ratings) if (r.score >= 1 && r.score <= 5) counts[r.score - 1] += 1;
  return counts.map((count, i) => ({ score: i + 1, count }));
}

export function weeklyVolume(
  weekStarts: readonly string[],
  errands: readonly Pick<Errand, 'status' | 'createdAt'>[],
): WeeklyVolumePoint[] {
  const map = new Map(
    weekStarts.map((ws) => [
      ws,
      { weekStart: ws, weekLabel: weekLabel(ws), count: 0, open: 0, done: 0, closed: 0 },
    ]),
  );
  for (const e of errands) {
    const bucket = map.get(nairobiMonday(new Date(e.createdAt)));
    if (!bucket) continue;
    bucket.count += 1;
    bucket[statusGroup(e.status)] += 1;
  }
  return weekStarts.map((ws) => map.get(ws)!);
}

export function weeklyRatings(
  weekStarts: readonly string[],
  ratings: readonly Pick<Rating, 'score' | 'createdAt'>[],
): WeeklyRatingPoint[] {
  const map = new Map(weekStarts.map((ws) => [ws, { total: 0, count: 0 }]));
  for (const r of ratings) {
    const bucket = map.get(nairobiMonday(new Date(r.createdAt)));
    if (!bucket) continue;
    bucket.total += r.score;
    bucket.count += 1;
  }
  return weekStarts.map((ws) => {
    const { total, count } = map.get(ws)!;
    return {
      weekStart: ws,
      weekLabel: weekLabel(ws),
      average: count ? Math.round((total / count) * 10) / 10 : null,
      count,
    };
  });
}

/** Commission accrued (transactions, or confirmed errands as a fallback) vs settled (successful payments). */
export function weeklyCommission(
  weekStarts: readonly string[],
  input: {
    transactions?: readonly Pick<Transaction, 'commissionAmount' | 'createdAt'>[];
    confirmedErrands?: readonly Pick<
      Errand,
      'serviceFee' | 'commissionAmount' | 'completedAt' | 'createdAt'
    >[];
    payments?: readonly Pick<
      CommissionPayment,
      'amount' | 'status' | 'createdAt' | 'completedAt'
    >[];
  },
): WeeklyCommissionPoint[] {
  const accrualRows = input.transactions?.length
    ? input.transactions.map((t) => ({ at: t.createdAt, value: t.commissionAmount }))
    : (input.confirmedErrands || []).map((e) => ({
        at: e.completedAt || e.createdAt,
        value: e.commissionAmount ?? Math.floor((e.serviceFee + 5) / 10),
      }));
  const accrued = sumByWeek(weekStarts, accrualRows);
  const settled = sumByWeek(
    weekStarts,
    (input.payments || [])
      .filter((p) => p.status === 'success')
      .map((p) => ({ at: p.completedAt || p.createdAt, value: p.amount })),
  );
  return weekStarts.map((ws) => ({
    weekStart: ws,
    weekLabel: weekLabel(ws),
    amount: accrued.get(ws) ?? 0,
    settled: settled.get(ws) ?? 0,
  }));
}

export function weeklyEarnings(
  weekStarts: readonly string[],
  confirmedErrands: readonly Pick<
    Errand,
    'serviceFee' | 'commissionAmount' | 'completedAt' | 'createdAt'
  >[],
): WeeklyEarningsPoint[] {
  const rows = confirmedErrands.map((e) => {
    const commission = e.commissionAmount ?? Math.floor((e.serviceFee + 5) / 10);
    return { at: e.completedAt || e.createdAt, gross: e.serviceFee, commission };
  });
  const gross = sumByWeek(
    weekStarts,
    rows.map((r) => ({ at: r.at, value: r.gross })),
  );
  const commission = sumByWeek(
    weekStarts,
    rows.map((r) => ({ at: r.at, value: r.commission })),
  );
  return weekStarts.map((ws) => {
    const g = gross.get(ws) ?? 0;
    const c = commission.get(ws) ?? 0;
    return { weekStart: ws, weekLabel: weekLabel(ws), gross: g, commission: c, net: g - c };
  });
}

/** Best-rated providers first, ties broken by number of ratings. */
export function rankProviders(rows: readonly ProviderRatingRow[], limit = 8): ProviderRatingRow[] {
  return [...rows]
    .filter((r) => r.ratingCount > 0)
    .sort(
      (a, b) =>
        b.rating - a.rating || b.ratingCount - a.ratingCount || a.name.localeCompare(b.name),
    )
    .slice(0, limit);
}

/** Weighted average from a 1..5 distribution, or null when there are no ratings. */
export function averageFromDistribution(
  dist: readonly { score: number; count: number }[],
): number | null {
  const total = dist.reduce((s, d) => s + d.count, 0);
  if (!total) return null;
  return Math.round((dist.reduce((s, d) => s + d.score * d.count, 0) / total) * 10) / 10;
}

/** Percent change between the latest week and the one before; null when not meaningful. */
/** Last 7 days vs the 7 days before. Rolling, so a half-finished calendar week never reads as a slump. */
export interface RollingPair {
  current: number;
  previous: number;
}

export function rolling7(now: Date, rows: readonly { at: string | Date | undefined; value: number }[]): RollingPair {
  const nowMs = now.getTime();
  let current = 0;
  let previous = 0;
  for (const row of rows) {
    if (!row.at) continue;
    const age = nowMs - new Date(row.at).getTime();
    if (!Number.isFinite(age) || age < 0) continue;
    if (age < 7 * DAY_MS) current += Number(row.value) || 0;
    else if (age < 14 * DAY_MS) previous += Number(row.value) || 0;
  }
  return { current, previous };
}

/** % change of a rolling pair; null when there is nothing to compare against. */
export function rollingChange(pair: RollingPair | undefined | null): number | null {
  if (!pair || !pair.previous) return null;
  return Math.round(((pair.current - pair.previous) / pair.previous) * 100);
}

export function weekOverWeek(values: readonly number[]): number | null {
  if (values.length < 2) return null;
  const cur = values[values.length - 1]!;
  const prev = values[values.length - 2]!;
  if (!prev) return null;
  return Math.round(((cur - prev) / prev) * 100);
}
