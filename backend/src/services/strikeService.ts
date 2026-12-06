import { z } from 'zod';
import type pg from 'pg';
import {
  STRIKE_DAYS,
  STRIKE_EXPRESS_OFF_AT,
  STRIKE_EXPRESS_OFF_DAYS,
  STRIKE_PAUSE_AT,
  STRIKE_PAUSE_DAYS,
} from '../config/constants.js';
import { clock } from '../lib/clock.js';
import { AppError } from '../lib/errors.js';
import type { AuthUser } from '../middleware/auth.js';

/**
 * Provider strikes: warn first, punish later.
 * minor = warning only, standard = 1 strike (90 days), severe = suspended (handled by the caller).
 * Active strikes: 1 = warning, 2 = Express off 30 days, 3 = hidden 7 days + admin review.
 */

type Queryable = Pick<pg.Pool, 'query'>;
const DAY = 86_400_000;

export interface StrikeResponse {
  id: string;
  providerId: string;
  reportId: string | null;
  errandId: string | null;
  reason: string;
  createdAt: string;
  expiresAt: string;
  removedAt: string | null;
  active: boolean;
}

export interface StrikeSummary {
  activeCount: number;
  /** 0 all good, 1 warning, 2 Express off, 3 paused. */
  level: 0 | 1 | 2 | 3;
  expressOffUntil: string | null;
  pausedUntil: string | null;
  /** 3 strikes: hidden until an admin clears the account (even after the 7 days). */
  reviewPending: boolean;
  /** True while the runner is hidden (7-day pause or waiting for review). */
  hidden: boolean;
  strikes: StrikeResponse[];
}

const toIso = (d: Date | string | null) => (d ? new Date(d).toISOString() : null);

interface DbStrikeRow {
  id: string;
  provider_id: string;
  report_id: string | null;
  errand_id: string | null;
  reason: string;
  created_at: Date;
  expires_at: Date;
  removed_at: Date | null;
}

function mapStrike(r: DbStrikeRow, now: Date): StrikeResponse {
  return {
    id: r.id,
    providerId: r.provider_id,
    reportId: r.report_id,
    errandId: r.errand_id,
    reason: r.reason,
    createdAt: toIso(r.created_at)!,
    expiresAt: toIso(r.expires_at)!,
    removedAt: toIso(r.removed_at),
    active: !r.removed_at && new Date(r.expires_at).getTime() > now.getTime(),
  };
}

async function notify(q: Queryable, userId: string, kind: string, message: string, nowIso: string) {
  await q.query(
    `insert into public.notifications (user_id, kind, message, created_at) values ($1, $2, $3, $4)`,
    [userId, kind, message, nowIso],
  );
}

async function activeCount(q: Queryable, providerId: string, nowIso: string): Promise<number> {
  const res = await q.query<{ n: number }>(
    `select count(*)::int as n from public.strikes
     where provider_id = $1 and removed_at is null and expires_at > $2`,
    [providerId, nowIso],
  );
  return res.rows[0]?.n ?? 0;
}

/** Dates in messages use Nairobi time (a strike at 1 am Nairobi must not show yesterday's date). */
export const fmtDate = (d: Date) =>
  d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'Africa/Nairobi' });

/** SQL: the runner is hidden by strikes (7-day pause still running, or waiting for an admin review). */
export const STRIKE_HIDDEN_SQL = (alias: string) =>
  `(coalesce(${alias}.strike_paused_until > now(), false) or coalesce(${alias}.strike_review_required, false))`;

/** JS version of STRIKE_HIDDEN_SQL. */
export function isStrikeHidden(
  pausedUntil: Date | string | null | undefined,
  reviewRequired: boolean | null | undefined,
  now: Date = clock.now(),
): boolean {
  return Boolean(reviewRequired) || Boolean(pausedUntil && new Date(pausedUntil).getTime() > now.getTime());
}

/** Gives a provider one strike and applies the ladder. Returns the new active count. */
export async function addStrike(
  q: Queryable,
  input: { providerId: string; reportId: string | null; errandId: string | null; reason: string; adminId: string },
  recompute: (q: Queryable, providerId: string) => Promise<unknown>,
): Promise<number> {
  const now = clock.now();
  const nowIso = now.toISOString();
  const expires = new Date(now.getTime() + STRIKE_DAYS * DAY);
  await q.query(
    `insert into public.strikes (provider_id, report_id, errand_id, reason, created_by, created_at, expires_at)
     values ($1, $2, $3, $4, $5, $6, $7)
     on conflict (report_id) where report_id is not null do nothing`,
    [input.providerId, input.reportId, input.errandId, input.reason.slice(0, 300), input.adminId, nowIso, expires.toISOString()],
  );
  const n = await activeCount(q, input.providerId, nowIso);

  if (n >= STRIKE_PAUSE_AT) {
    const until = new Date(now.getTime() + STRIKE_PAUSE_DAYS * DAY);
    await q.query(
      `update public.provider_profiles
       set strike_paused_until = $1,
           strike_review_required = true,
           strike_reviewed_at = null,
           strike_reviewed_by = null,
           express_off_until = greatest(coalesce(express_off_until, $1), $1),
           updated_at = $2
       where user_id = $3`,
      [until.toISOString(), nowIso, input.providerId],
    );
    const head = n === STRIKE_PAUSE_AT ? 'Strike 3 of 3' : `You now have ${n} strikes`;
    await notify(q, input.providerId, 'strike_added',
      `${head}: your listing is hidden for at least 7 days (until ${fmtDate(until)}) and stays hidden until the Nyeri team has reviewed your account. Errands you already accepted continue normally. Reason: ${input.reason.slice(0, 120)}`, nowIso);
    const name = await q.query<{ name: string }>('select name from public.users where id = $1', [input.providerId]);
    await q.query(
      `insert into public.notifications (user_id, kind, message, created_at)
       select id, 'conduct_review', $1, $2 from public.users where role = 'admin' and status = 'active'`,
      [`${name.rows[0]?.name ?? 'A runner'} has ${n} strikes and is hidden. Review the account: the listing stays hidden until you clear it (earliest ${fmtDate(until)}).`, nowIso],
    );
  } else if (n >= STRIKE_EXPRESS_OFF_AT) {
    const until = new Date(now.getTime() + STRIKE_EXPRESS_OFF_DAYS * DAY);
    await q.query(
      `update public.provider_profiles set express_off_until = $1, updated_at = $2 where user_id = $3`,
      [until.toISOString(), nowIso, input.providerId],
    );
    await notify(q, input.providerId, 'strike_added',
      `Strike 2 of 3: Express is off until ${fmtDate(until)}. You're still listed for normal errands and Express comes back automatically. Reason: ${input.reason.slice(0, 120)}`, nowIso);
  } else {
    await notify(q, input.providerId, 'strike_added',
      `You have 1 strike (until ${fmtDate(expires)}). This is a warning only, nothing changes. Reason: ${input.reason.slice(0, 120)}`, nowIso);
  }
  await recompute(q, input.providerId);
  return n;
}

/** Minor report: a warning message only, no strike. */
export async function warnProvider(q: Queryable, providerId: string, reason: string): Promise<void> {
  await notify(q, providerId, 'conduct_warning',
    `A customer report about you was upheld as minor: ${reason.slice(0, 140)}. This is a warning only, no strike.`,
    clock.now().toISOString());
}

/** Clears Express-off and pauses whose time has passed, and re-checks Express (runs lazily). */
export async function expireStrikePenalties(
  q: Queryable,
  recompute: (q: Queryable, providerId: string) => Promise<unknown>,
): Promise<void> {
  const nowIso = clock.now().toISOString();
  // Pauses ending now: tell the runner whether they are back or still waiting for the review.
  const ending = await q.query<{ user_id: string; strike_review_required: boolean; name: string }>(
    `select pp.user_id, pp.strike_review_required, u.name
       from public.provider_profiles pp join public.users u on u.id = pp.user_id
      where pp.strike_paused_until <= $1`,
    [nowIso],
  );
  for (const r of ending.rows) {
    if (r.strike_review_required) {
      await notify(q, r.user_id, 'conduct_review',
        'Your 7 days are over. Your listing comes back as soon as the Nyeri team finishes reviewing your account.', nowIso);
      await q.query(
        `insert into public.notifications (user_id, kind, message, created_at)
         select id, 'conduct_review', $1, $2 from public.users where role = 'admin' and status = 'active'`,
        [`${r.name}'s 7-day strike pause is over. They stay hidden until you review and clear the account.`, nowIso],
      );
    } else {
      await notify(q, r.user_id, 'strike_removed', 'Your listing is visible to customers again. Welcome back.', nowIso);
    }
  }
  const res = await q.query<{ user_id: string }>(
    `update public.provider_profiles
     set express_off_until = case when express_off_until <= $1 then null else express_off_until end,
         strike_paused_until = case when strike_paused_until <= $1 then null else strike_paused_until end
     where express_off_until <= $1 or strike_paused_until <= $1
     returning user_id`,
    [nowIso],
  );
  for (const r of res.rows) await recompute(q, r.user_id);
}

export async function getStrikeSummary(q: Queryable, providerId: string): Promise<StrikeSummary> {
  const now = clock.now();
  const [rows, prof] = await Promise.all([
    q.query<DbStrikeRow>(
      `select * from public.strikes where provider_id = $1 order by created_at desc limit 50`,
      [providerId],
    ),
    q.query<{ express_off_until: Date | null; strike_paused_until: Date | null; strike_review_required: boolean }>(
      'select express_off_until, strike_paused_until, strike_review_required from public.provider_profiles where user_id = $1',
      [providerId],
    ),
  ]);
  const strikes = rows.rows.map((r) => mapStrike(r, now));
  const n = strikes.filter((s) => s.active).length;
  const p = prof.rows[0];
  const future = (d: Date | null | undefined) => (d && new Date(d).getTime() > now.getTime() ? toIso(d) : null);
  return {
    activeCount: n,
    level: Math.min(n, 3) as 0 | 1 | 2 | 3,
    expressOffUntil: future(p?.express_off_until),
    pausedUntil: future(p?.strike_paused_until),
    reviewPending: Boolean(p?.strike_review_required),
    hidden: isStrikeHidden(p?.strike_paused_until, p?.strike_review_required, now),
    strikes,
  };
}

const idSchema = z.string().uuid();

/** GET /api/provider/strikes (own) and GET /api/admin/providers/:id/strikes. */
export async function listStrikes(pool: pg.Pool, caller: AuthUser, providerId?: string): Promise<StrikeSummary> {
  const target = caller.role === 'admin' ? providerId : caller.id;
  if (caller.role !== 'admin' && caller.role !== 'provider') throw new AppError('FORBIDDEN', 'Not allowed.');
  if (!target || !idSchema.safeParse(target).success) throw new AppError('NOT_FOUND', 'Provider not found.');
  return getStrikeSummary(pool, target);
}

/**
 * POST /api/admin/strikes/:id/remove: an admin removes a strike given by mistake.
 * Penalties are re-checked: fewer than 3 active lifts the pause, fewer than 2 brings Express back.
 */
export async function removeStrike(
  pool: pg.Pool,
  caller: AuthUser,
  strikeId: string,
  recompute: (q: Queryable, providerId: string) => Promise<unknown>,
): Promise<StrikeSummary> {
  if (caller.role !== 'admin') throw new AppError('FORBIDDEN', 'Only admins can remove strikes.');
  if (!idSchema.safeParse(strikeId).success) throw new AppError('NOT_FOUND', 'Strike not found.');
  const nowIso = clock.now().toISOString();
  const res = await pool.query<{ provider_id: string }>(
    `update public.strikes set removed_at = $1, removed_by = $2
     where id = $3 and removed_at is null returning provider_id`,
    [nowIso, caller.id, strikeId],
  );
  const providerId = res.rows[0]?.provider_id;
  if (!providerId) throw new AppError('NOT_FOUND', 'Strike not found or already removed.');
  const n = await activeCount(pool, providerId, nowIso);
  await pool.query(
    `update public.provider_profiles
     set strike_paused_until = case when $1 < $2 then null else strike_paused_until end,
         strike_review_required = case when $1 < $2 then false else strike_review_required end,
         express_off_until = case when $1 < $3 then null else express_off_until end,
         updated_at = $4
     where user_id = $5`,
    [n, STRIKE_PAUSE_AT, STRIKE_EXPRESS_OFF_AT, nowIso, providerId],
  );
  await notify(pool, providerId, 'strike_removed',
    `A strike was removed from your account by the Nyeri team. You now have ${n} active strike${n === 1 ? '' : 's'}.`, nowIso);
  await recompute(pool, providerId);
  return getStrikeSummary(pool, providerId);
}

/**
 * POST /api/admin/providers/:id/strikes/clear: the admin has reviewed a runner with 3 strikes.
 * Cleared during the 7 days: the listing comes back when the pause ends. After: straight away.
 */
export async function clearStrikeReview(
  pool: pg.Pool,
  caller: AuthUser,
  providerId: string,
): Promise<StrikeSummary> {
  if (caller.role !== 'admin') throw new AppError('FORBIDDEN', 'Only admins can clear a strike review.');
  if (!idSchema.safeParse(providerId).success) throw new AppError('NOT_FOUND', 'Provider not found.');
  const now = clock.now();
  const nowIso = now.toISOString();
  const res = await pool.query<{ strike_paused_until: Date | null }>(
    `update public.provider_profiles
        set strike_review_required = false, strike_reviewed_at = $1, strike_reviewed_by = $2, updated_at = $1
      where user_id = $3 and strike_review_required = true
      returning strike_paused_until`,
    [nowIso, caller.id, providerId],
  );
  if (!res.rows[0]) throw new AppError('INVALID_TRANSITION', 'This runner is not waiting for a strike review.');
  const until = res.rows[0].strike_paused_until;
  const stillPaused = until && new Date(until).getTime() > now.getTime();
  await notify(pool, providerId, stillPaused ? 'conduct_review' : 'strike_removed',
    stillPaused
      ? `The Nyeri team has reviewed your account. Your listing comes back on ${fmtDate(new Date(until))}, when the 7-day pause ends.`
      : 'The Nyeri team has reviewed your account. Your listing is visible to customers again. Welcome back.',
    nowIso);
  return getStrikeSummary(pool, providerId);
}
