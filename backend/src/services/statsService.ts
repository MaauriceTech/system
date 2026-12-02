import type pg from 'pg';
import { AREAS, SERVICE_TYPES, type Area, type ServiceType } from '../config/constants.js';
import { clock } from '../lib/clock.js';
import { AppError } from '../lib/errors.js';
import type { AuthUser } from '../middleware/auth.js';
import { autoConfirmDue, type ErrandStatus } from './errandService.js';

const EAT_OFFSET_MS = 3 * 3_600_000;
const DAY_MS = 86_400_000;

const ALL_ERRAND_STATUSES: readonly ErrandStatus[] = [
  'pending',
  'accepted',
  'in_progress',
  'completed',
  'confirmed',
  'rejected',
  'cancelled',
];

export interface ProviderStatsResponse {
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
}

export interface AdminStatsResponse {
  totals: {
    errands: number;
    providers: number;
    customers: number;
    commissionCollected: number;
    commissionOwed: number;
  };
  errandsByStatus: { name: ErrandStatus; count: number }[];
  errandsByServiceType: { name: ServiceType; count: number }[];
  errandsByArea: { name: Area; count: number }[];
  providerRatings: {
    userId: string;
    name: string;
    rating: number;
    ratingCount: number;
  }[];
  providerRatingDistribution?: { score: number; count: number }[];
  commissionPerWeek: { weekStart: string; amount: number }[];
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
 * Returns the 8 Monday weekStart strings (YYYY-MM-DD in Africa/Nairobi time)
 * covering the last 8 weeks including the current week, ordered oldest to newest.
 */
export function getLast8WeekStarts(now: Date): string[] {
  const eatDate = new Date(now.getTime() + EAT_OFFSET_MS);
  const daysSinceMonday = (eatDate.getUTCDay() + 6) % 7;
  const currentMondayUtcMs = Date.UTC(
    eatDate.getUTCFullYear(),
    eatDate.getUTCMonth(),
    eatDate.getUTCDate() - daysSinceMonday,
  );

  const weeks: string[] = [];
  for (let i = 7; i >= 0; i -= 1) {
    const monday = new Date(currentMondayUtcMs - i * 7 * DAY_MS);
    weeks.push(monday.toISOString().slice(0, 10));
  }
  return weeks;
}

function toIso(d: Date | string): string {
  return d instanceof Date ? d.toISOString() : new Date(d).toISOString();
}

/**
 * GET /api/provider/stats: returns provider analytics for the last 8 weeks (Monday start EAT, zero-filled),
 * rating distribution (scores 1..5), and upcoming scheduled commitments.
 * Runs autoConfirmDue() first.
 */
export async function getProviderStats(
  pool: pg.Pool,
  caller: AuthUser,
): Promise<ProviderStatsResponse> {
  if (caller.role !== 'provider') {
    throw new AppError('FORBIDDEN', 'Only providers can view provider stats.');
  }

  await autoConfirmDue(pool);

  const profileRes = await pool.query<{ user_id: string }>(
    'select user_id from public.provider_profiles where user_id = $1',
    [caller.id],
  );
  if (profileRes.rows.length === 0) {
    throw new AppError('NOT_FOUND', 'Provider listing not found.');
  }

  const now = clock.now();
  const weekStarts = getLast8WeekStarts(now);
  const earliestStartIso = new Date(`${weekStarts[0]!}T00:00:00+03:00`).toISOString();

  // 1. errandsPerWeek: errands for this provider with status accepted or later, by creation week
  const errandsRes = await pool.query<{ created_at: Date | string }>(
    `select created_at
     from public.errands
     where provider_id = $1
       and status in ('accepted', 'in_progress', 'completed', 'confirmed')
       and created_at >= $2`,
    [caller.id, earliestStartIso],
  );

  const errandCountsByWeek = new Map<string, number>(weekStarts.map((ws) => [ws, 0]));
  for (const row of errandsRes.rows) {
    const ws = getNairobiMondayDateString(new Date(row.created_at));
    if (errandCountsByWeek.has(ws)) {
      errandCountsByWeek.set(ws, (errandCountsByWeek.get(ws) ?? 0) + 1);
    }
  }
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
  const ratingCounts = new Map<number, number>();
  for (const row of ratingsRes.rows) {
    ratingCounts.set(row.score, row.count);
  }
  const ratingDistribution = [1, 2, 3, 4, 5].map((score) => ({
    score,
    count: ratingCounts.get(score) ?? 0,
  }));

  // 3. netEarningsPerWeek: sum of provider_earnings from confirmed errands by confirmation week
  const earningsRes = await pool.query<{
    provider_earnings: number;
    created_at: Date | string;
  }>(
    `select t.provider_earnings, t.created_at
     from public.transactions t
     join public.errands e on e.id = t.errand_id
     where e.provider_id = $1
       and e.status = 'confirmed'
       and t.created_at >= $2`,
    [caller.id, earliestStartIso],
  );

  const earningsByWeek = new Map<string, number>(weekStarts.map((ws) => [ws, 0]));
  for (const row of earningsRes.rows) {
    const ws = getNairobiMondayDateString(new Date(row.created_at));
    if (earningsByWeek.has(ws)) {
      earningsByWeek.set(ws, (earningsByWeek.get(ws) ?? 0) + row.provider_earnings);
    }
  }
  const netEarningsPerWeek = weekStarts.map((weekStart) => ({
    weekStart,
    amount: earningsByWeek.get(weekStart) ?? 0,
  }));

  // 4. upcomingCommitments: accepted scheduled errands with future scheduled_for in ascending order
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
    errandsPerWeek,
    ratingDistribution,
    netEarningsPerWeek,
    upcomingCommitments,
  };
}

/**
 * GET /api/admin/stats: returns platform totals, breakdowns by status/serviceType/area,
 * rated providers list, and weekly commission over the last 8 weeks (Monday start EAT, zero-filled).
 * Runs autoConfirmDue() first.
 */
export async function getAdminStats(pool: pg.Pool, caller: AuthUser): Promise<AdminStatsResponse> {
  if (caller.role !== 'admin') {
    throw new AppError('FORBIDDEN', 'Only admins can view admin stats.');
  }

  await autoConfirmDue(pool);

  const now = clock.now();
  const weekStarts = getLast8WeekStarts(now);
  const earliestStartIso = new Date(`${weekStarts[0]!}T00:00:00+03:00`).toISOString();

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

  // 2. Errands by status
  const statusRes = await pool.query<{ status: ErrandStatus; count: number }>(
    'select status, count(*)::int as count from public.errands group by status',
  );
  const statusMap = new Map<ErrandStatus, number>();
  for (const row of statusRes.rows) {
    statusMap.set(row.status, row.count);
  }
  const errandsByStatus = ALL_ERRAND_STATUSES.map((name) => ({
    name,
    count: statusMap.get(name) ?? 0,
  }));

  // 3. Errands by service type
  const serviceRes = await pool.query<{ service_type: ServiceType; count: number }>(
    'select service_type, count(*)::int as count from public.errands group by service_type',
  );
  const serviceMap = new Map<ServiceType, number>();
  for (const row of serviceRes.rows) {
    serviceMap.set(row.service_type, row.count);
  }
  const errandsByServiceType = SERVICE_TYPES.map((name) => ({
    name,
    count: serviceMap.get(name) ?? 0,
  }));

  // 4. Errands by area
  const areaRes = await pool.query<{ area: Area; count: number }>(
    'select area, count(*)::int as count from public.errands group by area',
  );
  const areaMap = new Map<Area, number>();
  for (const row of areaRes.rows) {
    areaMap.set(row.area, row.count);
  }
  const errandsByArea = AREAS.map((name) => ({
    name,
    count: areaMap.get(name) ?? 0,
  }));

  // 5. Provider ratings (providers with at least one rating)
  const providerRatingsRes = await pool.query<{
    user_id: string;
    name: string;
    rating: string | number;
    rating_count: number;
  }>(
    `select p.user_id, u.name, p.rating, p.rating_count
     from public.provider_profiles p
     join public.users u on u.id = p.user_id
     where p.rating_count >= 1
     order by p.rating desc, p.rating_count desc, p.user_id asc`,
  );
  const providerRatings = providerRatingsRes.rows.map((row) => ({
    userId: row.user_id,
    name: row.name,
    rating: Number(row.rating),
    ratingCount: row.rating_count,
  }));

  // 5b. Individual rating distribution (1..5 stars across all confirmed ratings)
  const distRes = await pool.query<{ score: number; count: number }>(
    'select score, count(*)::int as count from public.ratings group by score',
  );
  const distMap = new Map<number, number>();
  for (const row of distRes.rows) {
    distMap.set(row.score, row.count);
  }
  const providerRatingDistribution = [1, 2, 3, 4, 5].map((score) => ({
    score,
    count: distMap.get(score) ?? 0,
  }));

  // 6. Commission per week (confirmed errands only, by confirmation week)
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

  const commByWeek = new Map<string, number>(weekStarts.map((ws) => [ws, 0]));
  for (const row of commRes.rows) {
    const ws = getNairobiMondayDateString(new Date(row.created_at));
    if (commByWeek.has(ws)) {
      commByWeek.set(ws, (commByWeek.get(ws) ?? 0) + row.commission_amount);
    }
  }
  const commissionPerWeek = weekStarts.map((weekStart) => ({
    weekStart,
    amount: commByWeek.get(weekStart) ?? 0,
  }));

  return {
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
  };
}
