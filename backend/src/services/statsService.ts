import type pg from 'pg';
import { z } from 'zod';
import { AREAS, SERVICE_TYPES, type Area, type ServiceType } from '../config/constants.js';
import { clock } from '../lib/clock.js';
import { AppError, parseInput } from '../lib/errors.js';
import type { AuthUser } from '../middleware/auth.js';
import { responseRates, type ResponseRate } from './conductService.js';
import { autoConfirmDue, type ErrandStatus } from './errandService.js';

const EAT_OFFSET_MS = 3 * 3_600_000;
const DAY_MS = 86_400_000;

export const ALL_ERRAND_STATUSES: readonly ErrandStatus[] = [
  'pending',
  'accepted',
  'in_progress',
  'completed',
  'confirmed',
  'rejected',
  'cancelled',
];

/** Trend windows (in weeks) the dashboards may request. */
export const STATS_RANGE_WEEKS = [4, 8, 12, 26, 52] as const;
export type StatsRangeWeeks = (typeof STATS_RANGE_WEEKS)[number];
export const DEFAULT_STATS_WEEKS: StatsRangeWeeks = 8;

/**
 * Errand statuses collapsed into three outcome groups for stacked charts:
 * - open: still moving through the lifecycle (pending, accepted, in_progress, completed awaiting confirmation)
 * - done: confirmed by the customer (or auto-confirmed), commission accrued
 * - closed: ended without a confirmed job (rejected or cancelled)
 */
export type StatusGroup = 'open' | 'done' | 'closed';

export function statusGroup(status: ErrandStatus): StatusGroup {
  if (status === 'confirmed') return 'done';
  if (status === 'rejected' || status === 'cancelled') return 'closed';
  return 'open';
}

export interface StatsRange {
  weeks: number;
  /** First Monday (YYYY-MM-DD, Africa/Nairobi) in the window. */
  from: string;
  /** Last Monday (YYYY-MM-DD, Africa/Nairobi) in the window: the current week. */
  to: string;
}

export interface StatusCount {
  name: ErrandStatus;
  count: number;
}

export interface GroupedCount<N extends string> {
  name: N;
  count: number;
  open: number;
  done: number;
  closed: number;
}

export interface WeeklyVolume {
  weekStart: string;
  count: number;
  open: number;
  done: number;
  closed: number;
}

export interface WeeklyRating {
  weekStart: string;
  /** Mean score of ratings submitted that week, one decimal place; null when no ratings. */
  average: number | null;
  count: number;
}

export interface WeeklyCommission {
  weekStart: string;
  /** Commission accrued on errands confirmed that week (10% of the fee). */
  amount: number;
  /** Commission settled via successful M-Pesa payments that week. */
  settled: number;
}

export interface WeeklyEarnings {
  weekStart: string;
  gross: number;
  commission: number;
  net: number;
}

export interface ProviderStatsResponse {
  range: StatsRange;
  errandsPerWeek: { weekStart: string; count: number }[];
  ratingDistribution: { score: number; count: number }[];
  netEarningsPerWeek: { weekStart: string; amount: number }[];
  upcomingCommitments: {
    errandId: string;
    scheduledFor: string;
    serviceType: ServiceType;
    area: Area;
    customerName: string;
  }[];
  /** All-time count of this provider's errands per lifecycle status (all 7 statuses, zero-filled). */
  errandsByStatus: StatusCount[];
  /** All-time count of this provider's errands per area, split by outcome group. */
  errandsByArea: GroupedCount<Area>[];
  /** All-time count of this provider's errands per service type, split by outcome group. */
  errandsByServiceType: GroupedCount<ServiceType>[];
  /** Gross fees, commission accrued and net kept per week, by confirmation week. */
  earningsPerWeek: WeeklyEarnings[];
  /** Commission accrued vs. settled by this provider per week. */
  commissionPerWeek: WeeklyCommission[];
  ratingsPerWeek: WeeklyRating[];
  /** F: share of requests in the last 30 days answered before they timed out. */
  responseRate: ResponseRate;
  /** Last 7 days vs the 7 before: errands accepted (by creation) and net kept (by confirmation). */
  rolling7: { accepted: RollingPair; kept: RollingPair };
}

export interface AdminStatsResponse {
  range: StatsRange;
  totals: {
    errands: number;
    providers: number;
    customers: number;
    commissionCollected: number;
    commissionOwed: number;
  };
  errandsByStatus: StatusCount[];
  errandsByServiceType: GroupedCount<ServiceType>[];
  errandsByArea: GroupedCount<Area>[];
  providerRatings: {
    userId: string;
    name: string;
    rating: number;
    ratingCount: number;
    completedCount: number;
    serviceType: ServiceType;
    area: Area;
    /** F: 30-day response rate (null when they had no requests). */
    responseRate: number | null;
  }[];
  providerRatingDistribution: { score: number; count: number }[];
  commissionPerWeek: WeeklyCommission[];
  errandsPerWeek: WeeklyVolume[];
  ratingsPerWeek: WeeklyRating[];
  /** Last 7 days vs the 7 before: errands posted and commission accrued. */
  rolling7: { errands: RollingPair; commission: RollingPair };
}

const statsQuerySchema = z.object({
  weeks: z.coerce
    .number()
    .int()
    .refine((n) => (STATS_RANGE_WEEKS as readonly number[]).includes(n), {
      message: `Choose one of ${STATS_RANGE_WEEKS.join(', ')} weeks.`,
    })
    .optional(),
});

/** Parses `?weeks=` from the query string. Defaults to 8; anything outside STATS_RANGE_WEEKS is a 400. */
export function parseStatsWeeks(rawQuery: unknown): number {
  const { weeks } = parseInput(statsQuerySchema, rawQuery ?? {});
  return weeks ?? DEFAULT_STATS_WEEKS;
}

/**
 * Returns the Monday date string (YYYY-MM-DD) for the given timestamp in Africa/Nairobi time (UTC+3).
 */
export function getNairobiMondayDateString(date: Date): string {
  const eatDate = new Date(date.getTime() + EAT_OFFSET_MS);
  const daysSinceMonday = (eatDate.getUTCDay() + 6) % 7;
  const mondayUtc = new Date(
    Date.UTC(
      eatDate.getUTCFullYear(),
      eatDate.getUTCMonth(),
      eatDate.getUTCDate() - daysSinceMonday,
    ),
  );
  return mondayUtc.toISOString().slice(0, 10);
}

/**
 * Returns `count` Monday weekStart strings (YYYY-MM-DD in Africa/Nairobi time)
 * ending with the current week, ordered oldest to newest.
 */
export function getLastNWeekStarts(now: Date, count: number): string[] {
  const eatDate = new Date(now.getTime() + EAT_OFFSET_MS);
  const daysSinceMonday = (eatDate.getUTCDay() + 6) % 7;
  const currentMondayUtcMs = Date.UTC(
    eatDate.getUTCFullYear(),
    eatDate.getUTCMonth(),
    eatDate.getUTCDate() - daysSinceMonday,
  );

  const weeks: string[] = [];
  for (let i = count - 1; i >= 0; i -= 1) {
    const monday = new Date(currentMondayUtcMs - i * 7 * DAY_MS);
    weeks.push(monday.toISOString().slice(0, 10));
  }
  return weeks;
}

/**
 * Returns the 8 Monday weekStart strings covering the last 8 weeks including the current week.
 */
export function getLast8WeekStarts(now: Date): string[] {
  return getLastNWeekStarts(now, 8);
}

/** ISO timestamp for 00:00 Africa/Nairobi on the given Monday. */
function weekStartToIso(weekStart: string): string {
  return new Date(`${weekStart}T00:00:00+03:00`).toISOString();
}

function toIso(d: Date | string): string {
  return d instanceof Date ? d.toISOString() : new Date(d).toISOString();
}

/**
 * Sums `value` per Nairobi week. Rows outside the window are ignored. Zero-filled.
 */
/** Last 7 days vs the 7 days before (rolling, so a half-finished calendar week never reads as a slump). */
export interface RollingPair {
  current: number;
  previous: number;
}

export function rolling7(now: Date, rows: readonly { at: Date | string; value: number }[]): RollingPair {
  const DAY = 24 * 60 * 60 * 1000;
  const nowMs = now.getTime();
  let current = 0;
  let previous = 0;
  for (const row of rows) {
    const age = nowMs - new Date(row.at).getTime();
    if (age < 0) continue;
    if (age < 7 * DAY) current += Number(row.value) || 0;
    else if (age < 14 * DAY) previous += Number(row.value) || 0;
  }
  return { current, previous };
}

export function sumByWeek(
  weekStarts: readonly string[],
  rows: readonly { at: Date | string; value: number }[],
): Map<string, number> {
  const totals = new Map<string, number>(weekStarts.map((ws) => [ws, 0]));
  for (const row of rows) {
    const ws = getNairobiMondayDateString(new Date(row.at));
    const current = totals.get(ws);
    if (current !== undefined) totals.set(ws, current + (Number(row.value) || 0));
  }
  return totals;
}

/** Errands created per week, split by the outcome group of their current status. */
export function volumeByWeek(
  weekStarts: readonly string[],
  rows: readonly { at: Date | string; status: ErrandStatus }[],
): WeeklyVolume[] {
  const byWeek = new Map<string, WeeklyVolume>(
    weekStarts.map((weekStart) => [
      weekStart,
      { weekStart, count: 0, open: 0, done: 0, closed: 0 },
    ]),
  );
  for (const row of rows) {
    const bucket = byWeek.get(getNairobiMondayDateString(new Date(row.at)));
    if (!bucket) continue;
    bucket.count += 1;
    bucket[statusGroup(row.status)] += 1;
  }
  return weekStarts.map((ws) => byWeek.get(ws)!);
}

/** Mean rating per week (one decimal place) and the number of ratings behind it. */
export function ratingsByWeek(
  weekStarts: readonly string[],
  rows: readonly { at: Date | string; score: number }[],
): WeeklyRating[] {
  const sums = new Map<string, { total: number; count: number }>(
    weekStarts.map((ws) => [ws, { total: 0, count: 0 }]),
  );
  for (const row of rows) {
    const bucket = sums.get(getNairobiMondayDateString(new Date(row.at)));
    if (!bucket) continue;
    bucket.total += row.score;
    bucket.count += 1;
  }
  return weekStarts.map((weekStart) => {
    const { total, count } = sums.get(weekStart)!;
    return {
      weekStart,
      average: count ? Math.round((total / count) * 10) / 10 : null,
      count,
    };
  });
}

/** Zero-filled count per lifecycle status, in lifecycle order. */
export function countByStatus(
  rows: readonly { status: ErrandStatus; count: number }[],
): StatusCount[] {
  const map = new Map<ErrandStatus, number>();
  for (const row of rows) map.set(row.status, (map.get(row.status) ?? 0) + Number(row.count));
  return ALL_ERRAND_STATUSES.map((name) => ({ name, count: map.get(name) ?? 0 }));
}

/**
 * Zero-filled breakdown for a fixed list of names (service types or areas),
 * each split into open / done / closed outcome groups.
 */
export function groupedBreakdown<N extends string>(
  names: readonly N[],
  rows: readonly { key: N; status: ErrandStatus; count: number }[],
): GroupedCount<N>[] {
  const map = new Map<N, GroupedCount<N>>(
    names.map((name) => [name, { name, count: 0, open: 0, done: 0, closed: 0 }]),
  );
  for (const row of rows) {
    const bucket = map.get(row.key);
    if (!bucket) continue;
    const n = Number(row.count) || 0;
    bucket.count += n;
    bucket[statusGroup(row.status)] += n;
  }
  return names.map((name) => map.get(name)!);
}

/** Zero-filled 1..5 star distribution. */
export function ratingDistributionOf(
  rows: readonly { score: number; count: number }[],
): { score: number; count: number }[] {
  const map = new Map<number, number>();
  for (const row of rows) map.set(row.score, Number(row.count));
  return [1, 2, 3, 4, 5].map((score) => ({ score, count: map.get(score) ?? 0 }));
}

function buildRange(weekStarts: readonly string[]): StatsRange {
  return { weeks: weekStarts.length, from: weekStarts[0]!, to: weekStarts[weekStarts.length - 1]! };
}

/**
 * GET /api/provider/stats: returns provider analytics for the requested window (default 8 weeks,
 * Monday start EAT, zero-filled), rating distribution (scores 1..5), all-time breakdowns,
 * and upcoming scheduled commitments.
 * Runs autoConfirmDue() first.
 */
export async function getProviderStats(
  pool: pg.Pool,
  caller: AuthUser,
  rawQuery: unknown = {},
): Promise<ProviderStatsResponse> {
  if (caller.role !== 'provider') {
    throw new AppError('FORBIDDEN', 'Only providers can view provider stats.');
  }

  const weeks = parseStatsWeeks(rawQuery);

  await autoConfirmDue(pool);

  const profileRes = await pool.query<{ user_id: string }>(
    'select user_id from public.provider_profiles where user_id = $1',
    [caller.id],
  );
  if (profileRes.rows.length === 0) {
    throw new AppError('NOT_FOUND', 'Provider listing not found.');
  }

  const now = clock.now();
  const weekStarts = getLastNWeekStarts(now, weeks);
  const earliestStartIso = weekStartToIso(weekStarts[0]!);

  // 1. errandsPerWeek: errands for this provider with status accepted or later, by creation week
  const errandsRes = await pool.query<{ created_at: Date | string }>(
    `select created_at
     from public.errands
     where provider_id = $1
       and status in ('accepted', 'in_progress', 'completed', 'confirmed')
       and created_at >= $2`,
    [caller.id, earliestStartIso],
  );
  const errandCountsByWeek = sumByWeek(
    weekStarts,
    errandsRes.rows.map((r) => ({ at: r.created_at, value: 1 })),
  );
  const errandsPerWeek = weekStarts.map((weekStart) => ({
    weekStart,
    count: errandCountsByWeek.get(weekStart) ?? 0,
  }));

  // 2. ratingDistribution: scores 1 to 5
  const ratingsRes = await pool.query<{ score: number; count: number }>(
    `select score, count(*)::int as count
     from public.ratings
     where provider_id = $1
     group by score`,
    [caller.id],
  );
  const ratingDistribution = ratingDistributionOf(ratingsRes.rows);

  // 3. earnings per week: gross, commission and net from confirmed errands by confirmation week
  const earningsRes = await pool.query<{
    service_fee: number;
    commission_amount: number;
    provider_earnings: number;
    created_at: Date | string;
  }>(
    `select t.service_fee, t.commission_amount, t.provider_earnings, t.created_at
     from public.transactions t
     join public.errands e on e.id = t.errand_id
     where e.provider_id = $1
       and e.status = 'confirmed'
       and t.created_at >= $2`,
    [caller.id, earliestStartIso],
  );
  const grossByWeek = sumByWeek(
    weekStarts,
    earningsRes.rows.map((r) => ({ at: r.created_at, value: r.service_fee })),
  );
  const commissionByWeek = sumByWeek(
    weekStarts,
    earningsRes.rows.map((r) => ({ at: r.created_at, value: r.commission_amount })),
  );
  const netByWeek = sumByWeek(
    weekStarts,
    earningsRes.rows.map((r) => ({ at: r.created_at, value: r.provider_earnings })),
  );
  const earningsPerWeek = weekStarts.map((weekStart) => ({
    weekStart,
    gross: grossByWeek.get(weekStart) ?? 0,
    commission: commissionByWeek.get(weekStart) ?? 0,
    net: netByWeek.get(weekStart) ?? 0,
  }));
  const netEarningsPerWeek = earningsPerWeek.map(({ weekStart, net }) => ({
    weekStart,
    amount: net,
  }));

  // 4. commission settled by this provider per week (successful M-Pesa payments)
  const settledRes = await pool.query<{ amount: number; settled_at: Date | string }>(
    `select amount, coalesce(completed_at, created_at) as settled_at
     from public.commission_payments
     where provider_id = $1
       and status = 'success'
       and coalesce(completed_at, created_at) >= $2`,
    [caller.id, earliestStartIso],
  );
  const settledByWeek = sumByWeek(
    weekStarts,
    settledRes.rows.map((r) => ({ at: r.settled_at, value: r.amount })),
  );
  const commissionPerWeek = weekStarts.map((weekStart) => ({
    weekStart,
    amount: commissionByWeek.get(weekStart) ?? 0,
    settled: settledByWeek.get(weekStart) ?? 0,
  }));

  // 5. rating trend
  const ratingTrendRes = await pool.query<{ score: number; created_at: Date | string }>(
    `select score, created_at
     from public.ratings
     where provider_id = $1
       and created_at >= $2`,
    [caller.id, earliestStartIso],
  );
  const ratingsPerWeek = ratingsByWeek(
    weekStarts,
    ratingTrendRes.rows.map((r) => ({ at: r.created_at, score: r.score })),
  );

  // 6. all-time breakdowns for this provider: status, area, service type
  const breakdownRes = await pool.query<{
    status: ErrandStatus;
    area: Area;
    service_type: ServiceType;
    count: number;
  }>(
    `select status, area, service_type, count(*)::int as count
     from public.errands
     where provider_id = $1
     group by status, area, service_type`,
    [caller.id],
  );
  const errandsByStatus = countByStatus(breakdownRes.rows);
  const errandsByArea = groupedBreakdown(
    AREAS,
    breakdownRes.rows.map((r) => ({ key: r.area, status: r.status, count: r.count })),
  );
  const errandsByServiceType = groupedBreakdown(
    SERVICE_TYPES,
    breakdownRes.rows.map((r) => ({ key: r.service_type, status: r.status, count: r.count })),
  );

  // 7. upcomingCommitments: accepted scheduled errands with future scheduled_for in ascending order
  const commitmentsRes = await pool.query<{
    errand_id: string;
    scheduled_for: Date | string;
    service_type: ServiceType;
    area: Area;
    customer_name: string;
  }>(
    `select e.id as errand_id,
            e.scheduled_for,
            e.service_type,
            e.area,
            u.name as customer_name
     from public.errands e
     join public.users u on u.id = e.customer_id
     where e.provider_id = $1
       and e.status = 'accepted'
       and e.urgency = 'scheduled'
       and e.scheduled_for is not null
       and e.scheduled_for > $2
     order by e.scheduled_for asc, e.id asc`,
    [caller.id, now.toISOString()],
  );

  const upcomingCommitments = commitmentsRes.rows.map((row) => ({
    errandId: row.errand_id,
    scheduledFor: toIso(row.scheduled_for),
    serviceType: row.service_type,
    area: row.area,
    customerName: row.customer_name,
  }));

  return {
    range: buildRange(weekStarts),
    errandsPerWeek,
    ratingDistribution,
    netEarningsPerWeek,
    upcomingCommitments,
    errandsByStatus,
    errandsByArea,
    errandsByServiceType,
    earningsPerWeek,
    commissionPerWeek,
    ratingsPerWeek,
    rolling7: {
      accepted: rolling7(now, errandsRes.rows.map((r) => ({ at: r.created_at, value: 1 }))),
      kept: rolling7(now, earningsRes.rows.map((r) => ({ at: r.created_at, value: r.provider_earnings }))),
    },
    responseRate: (await responseRates(pool, now.toISOString(), caller.id)).get(caller.id) ?? {
      answered: 0,
      received: 0,
      rate: null,
    },
  };
}

/**
 * GET /api/admin/stats: returns platform totals, all-time breakdowns by status/serviceType/area
 * (service type and area split into open/done/closed), rated providers list, and weekly trends
 * (errand volume, commission accrued vs settled, average rating) over the requested window
 * (default 8 weeks, Monday start EAT, zero-filled).
 * Runs autoConfirmDue() first.
 */
export async function getAdminStats(
  pool: pg.Pool,
  caller: AuthUser,
  rawQuery: unknown = {},
): Promise<AdminStatsResponse> {
  if (caller.role !== 'admin') {
    throw new AppError('FORBIDDEN', 'Only admins can view admin stats.');
  }

  const weeks = parseStatsWeeks(rawQuery);

  await autoConfirmDue(pool);

  const now = clock.now();
  const weekStarts = getLastNWeekStarts(now, weeks);
  const earliestStartIso = weekStartToIso(weekStarts[0]!);

  // 1. Totals
  const totalsRes = await pool.query<{
    errands: number;
    providers: number;
    customers: number;
    commission_collected: number;
    commission_owed: number;
  }>(
    `select
       (select count(*)::int from public.errands) as errands,
       (select count(*)::int from public.provider_profiles) as providers,
       (select count(*)::int from public.users where role = 'customer') as customers,
       (select coalesce(sum(amount), 0)::int from public.commission_payments where status = 'success') as commission_collected,
       (select coalesce(sum(commission_owed), 0)::int from public.provider_profiles) as commission_owed`,
  );
  const totalsRow = totalsRes.rows[0]!;

  // 2-4. Errands by status, service type and area (one grouped scan)
  const breakdownRes = await pool.query<{
    status: ErrandStatus;
    service_type: ServiceType;
    area: Area;
    count: number;
  }>(
    `select status, service_type, area, count(*)::int as count
     from public.errands
     group by status, service_type, area`,
  );
  const errandsByStatus = countByStatus(breakdownRes.rows);
  const errandsByServiceType = groupedBreakdown(
    SERVICE_TYPES,
    breakdownRes.rows.map((r) => ({ key: r.service_type, status: r.status, count: r.count })),
  );
  const errandsByArea = groupedBreakdown(
    AREAS,
    breakdownRes.rows.map((r) => ({ key: r.area, status: r.status, count: r.count })),
  );

  // 5. Provider ratings (providers with at least one rating)
  const providerRatingsRes = await pool.query<{
    user_id: string;
    name: string;
    rating: string | number;
    rating_count: number;
    completed_count: number;
    service_type: ServiceType;
    area: Area;
  }>(
    `select p.user_id, u.name, p.rating, p.rating_count, p.completed_count, p.service_type, p.area
     from public.provider_profiles p
     join public.users u on u.id = p.user_id
     where p.rating_count >= 1
     order by p.rating desc, p.rating_count desc, p.user_id asc`,
  );
  const rates = await responseRates(pool, clock.now().toISOString());
  const providerRatings = providerRatingsRes.rows.map((row) => ({
    userId: row.user_id,
    name: row.name,
    rating: Number(row.rating),
    ratingCount: row.rating_count,
    completedCount: row.completed_count,
    serviceType: row.service_type,
    area: row.area,
    responseRate: rates.get(row.user_id)?.rate ?? null,
  }));

  // 5b. Individual rating distribution (1..5 stars across all confirmed ratings)
  const distRes = await pool.query<{ score: number; count: number }>(
    'select score, count(*)::int as count from public.ratings group by score',
  );
  const providerRatingDistribution = ratingDistributionOf(distRes.rows);

  // 6. Commission per week: accrued (confirmed errands, by confirmation week) vs settled (M-Pesa)
  const commRes = await pool.query<{
    commission_amount: number;
    created_at: Date | string;
  }>(
    `select t.commission_amount, t.created_at
     from public.transactions t
     join public.errands e on e.id = t.errand_id
     where e.status = 'confirmed'
       and t.created_at >= $1`,
    [earliestStartIso],
  );
  const accruedByWeek = sumByWeek(
    weekStarts,
    commRes.rows.map((r) => ({ at: r.created_at, value: r.commission_amount })),
  );

  const settledRes = await pool.query<{ amount: number; settled_at: Date | string }>(
    `select amount, coalesce(completed_at, created_at) as settled_at
     from public.commission_payments
     where status = 'success'
       and coalesce(completed_at, created_at) >= $1`,
    [earliestStartIso],
  );
  const settledByWeek = sumByWeek(
    weekStarts,
    settledRes.rows.map((r) => ({ at: r.settled_at, value: r.amount })),
  );

  const commissionPerWeek = weekStarts.map((weekStart) => ({
    weekStart,
    amount: accruedByWeek.get(weekStart) ?? 0,
    settled: settledByWeek.get(weekStart) ?? 0,
  }));

  // 7. Errand volume per week (by creation week), split by current outcome group
  const volumeRes = await pool.query<{ status: ErrandStatus; created_at: Date | string }>(
    `select status, created_at
     from public.errands
     where created_at >= $1`,
    [earliestStartIso],
  );
  const errandsPerWeek = volumeByWeek(
    weekStarts,
    volumeRes.rows.map((r) => ({ at: r.created_at, status: r.status })),
  );

  // 8. Platform-wide rating trend
  const ratingTrendRes = await pool.query<{ score: number; created_at: Date | string }>(
    `select score, created_at
     from public.ratings
     where created_at >= $1`,
    [earliestStartIso],
  );
  const ratingsPerWeek = ratingsByWeek(
    weekStarts,
    ratingTrendRes.rows.map((r) => ({ at: r.created_at, score: r.score })),
  );

  return {
    range: buildRange(weekStarts),
    totals: {
      errands: totalsRow.errands,
      providers: totalsRow.providers,
      customers: totalsRow.customers,
      commissionCollected: totalsRow.commission_collected,
      commissionOwed: totalsRow.commission_owed,
    },
    errandsByStatus,
    errandsByServiceType,
    errandsByArea,
    providerRatings,
    providerRatingDistribution,
    commissionPerWeek,
    errandsPerWeek,
    ratingsPerWeek,
    rolling7: {
      errands: rolling7(now, volumeRes.rows.map((r) => ({ at: r.created_at, value: 1 }))),
      commission: rolling7(now, commRes.rows.map((r) => ({ at: r.created_at, value: r.commission_amount }))),
    },
  };
}
