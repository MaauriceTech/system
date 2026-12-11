import type pg from 'pg';
import {
  COMMISSION_BLOCK_THRESHOLD,
  COMMISSION_REMINDER_LEVELS,
  COMMISSION_REMINDER_REPEAT_DAYS,
  CUSTOMER_LADDER,
  FREE_CANCEL_MINUTES,
  FREE_HANDBACK_MINUTES,
  MISSED_EXPRESS_IN_A_ROW,
  MISSED_IN_A_ROW,
  SCHEDULED_FREE_BEFORE_START_HOURS,
  START_DEADLINE_MINUTES,
} from '../config/constants.js';
import { clock } from '../lib/clock.js';
import { AppError } from '../lib/errors.js';
import type { AuthUser } from '../middleware/auth.js';

/**
 * Conduct rules (fixes A, C, D, F, G, H, J):
 *  A  start deadline after accepting
 *  C  free / late hand-back by the provider
 *  D  closing errands when a user is suspended
 *  F  automatic offline after missed requests
 *  G  free / late cancel by the customer + the customer warning ladder
 *  J  commission reminders saved as notifications
 */

type Queryable = Pick<pg.Pool, 'query'>;
type Urgency = 'standard' | 'scheduled' | 'express';

const MIN = 60_000;
const HOUR = 3_600_000;
const DAY = 86_400_000;

function ms(d: Date | string | null | undefined): number | null {
  if (!d) return null;
  return d instanceof Date ? d.getTime() : new Date(d).getTime();
}

const fmtKes = (n: number) => `KES ${Math.round(n).toLocaleString('en-KE')}`;

/** A: when the provider must have tapped Start (null if the errand has no accept time). */
export function startDueAt(
  urgency: Urgency,
  acceptedAt: Date | string | null,
  scheduledFor: Date | string | null,
): Date | null {
  const acc = ms(acceptedAt);
  if (acc === null) return null;
  if (urgency === 'scheduled') {
    const start = ms(scheduledFor);
    if (start !== null) return new Date(start + START_DEADLINE_MINUTES.scheduledAfterStart * MIN);
  }
  const mins = urgency === 'express' ? START_DEADLINE_MINUTES.express : START_DEADLINE_MINUTES.standard;
  return new Date(acc + mins * MIN);
}

/** C: free hand-back within 10 min of accepting, or until 2 h before a Scheduled start. */
export function isFreeHandback(
  urgency: Urgency,
  acceptedAt: Date | string | null,
  scheduledFor: Date | string | null,
  now: Date,
): boolean {
  const acc = ms(acceptedAt);
  if (acc === null) return true; // accepted before this rule existed
  if (now.getTime() <= acc + FREE_HANDBACK_MINUTES * MIN) return true;
  const start = ms(scheduledFor);
  return (
    urgency === 'scheduled' &&
    start !== null &&
    now.getTime() <= start - SCHEDULED_FREE_BEFORE_START_HOURS * HOUR
  );
}

/** G: free cancel within 5 min (Express) / 10 min (Standard) of accepting, or 2 h before a Scheduled start. */
export function isFreeCancel(
  urgency: Urgency,
  acceptedAt: Date | string | null,
  scheduledFor: Date | string | null,
  now: Date,
): boolean {
  const acc = ms(acceptedAt);
  if (acc === null) return true;
  if (urgency === 'scheduled') {
    const start = ms(scheduledFor);
    return start === null || now.getTime() <= start - SCHEDULED_FREE_BEFORE_START_HOURS * HOUR;
  }
  const mins = urgency === 'express' ? FREE_CANCEL_MINUTES.express : FREE_CANCEL_MINUTES.standard;
  return now.getTime() <= acc + mins * MIN;
}

export async function notify(
  q: Queryable,
  userId: string,
  errandId: string | null,
  kind: string,
  message: string,
  nowIso: string,
): Promise<void> {
  await q.query(
    `insert into public.notifications (user_id, errand_id, kind, message, created_at)
     values ($1, $2, $3, $4, $5)
     on conflict on constraint notifications_unique do nothing`,
    [userId, errandId, kind, message, nowIso],
  );
}

async function notifyAdmins(q: Queryable, kind: string, message: string, nowIso: string): Promise<void> {
  await q.query(
    `insert into public.notifications (user_id, kind, message, created_at)
     select id, $1, $2, $3 from public.users where role = 'admin' and status = 'active'`,
    [kind, message, nowIso],
  );
}

/** Records one conduct event. Returns false if it was already recorded for this errand. */
export async function recordConduct(
  q: Queryable,
  userId: string,
  errandId: string | null,
  kind: 'late_start' | 'late_handback' | 'late_cancel' | 'missed_requests' | 'report_upheld',
  note: string | null,
  nowIso: string,
): Promise<boolean> {
  const res = await q.query(
    `insert into public.conduct_events (user_id, errand_id, kind, note, created_at)
     values ($1, $2, $3, $4, $5)
     on conflict (user_id, errand_id, kind) where errand_id is not null do nothing`,
    [userId, errandId, kind, note, nowIso],
  );
  return (res.rowCount ?? 0) > 0;
}

/**
 * G/H: customer ladder. Counts late cancels + upheld reports in the last 30 days:
 * 2 = friendly warning, 3 = no Express for 14 days, 5 = admin review.
 */
export async function applyCustomerLadder(
  q: Queryable,
  customerId: string,
  nowIso: string,
): Promise<number> {
  const now = new Date(nowIso);
  const since = new Date(now.getTime() - CUSTOMER_LADDER.windowDays * DAY).toISOString();
  const res = await q.query<{ n: string; name: string }>(
    `select count(*)::text as n, (select name from public.users where id = $1) as name
     from public.conduct_events
     where user_id = $1 and kind in ('late_cancel', 'report_upheld') and created_at >= $2`,
    [customerId, since],
  );
  const n = Number(res.rows[0]?.n ?? 0);
  const name = res.rows[0]?.name ?? 'A customer';

  if (n === CUSTOMER_LADDER.warnAt) {
    await notify(
      q,
      customerId,
      null,
      'conduct_warning',
      'Runners lose time when errands are cancelled late. Please cancel early when your plans change.',
      nowIso,
    );
  } else if (n === CUSTOMER_LADDER.expressBlockAt) {
    const until = new Date(now.getTime() + CUSTOMER_LADDER.expressBlockDays * DAY);
    await q.query('update public.users set express_blocked_until = $1 where id = $2', [
      until.toISOString(),
      customerId,
    ]);
    await notify(
      q,
      customerId,
      null,
      'conduct_warning',
      `You can't send Express requests for ${CUSTOMER_LADDER.expressBlockDays} days because of ${n} late cancellations in 30 days. Standard and Scheduled requests still work.`,
      nowIso,
    );
  } else if (n === CUSTOMER_LADDER.reviewAt) {
    await notifyAdmins(
      q,
      'conduct_review',
      `${name} has ${n} late cancellations or upheld reports in 30 days. Please review the account.`,
      nowIso,
    );
  }
  return n;
}

/** H: an upheld runner report for "Refused to pay" or "Abusive" goes straight to admin review. */
export async function flagCustomerForReview(
  q: Queryable,
  customerId: string,
  why: string,
  nowIso: string,
): Promise<void> {
  const res = await q.query<{ name: string }>('select name from public.users where id = $1', [
    customerId,
  ]);
  await notifyAdmins(
    q,
    'conduct_review',
    `${res.rows[0]?.name ?? 'A customer'}: upheld runner report (${why}). Please review the account.`,
    nowIso,
  );
}

function commissionMessage(owed: number): string {
  if (owed >= COMMISSION_BLOCK_THRESHOLD) {
    return `Your listing is paused: ${fmtKes(owed)} owed. Pay to accept new errands again.`;
  }
  if (owed >= 400) {
    return `${fmtKes(COMMISSION_BLOCK_THRESHOLD - owed)} to go before your listing pauses. Clear it now.`;
  }
  return `Halfway there: ${fmtKes(owed)} owed. Clear it anytime.`;
}

/** J: saves one reminder when a confirmation pushes the balance past 250, 400 or 500. */
export async function notifyCommissionCrossing(
  q: Queryable,
  providerId: string,
  before: number,
  after: number,
  nowIso: string,
): Promise<void> {
  const crossed = COMMISSION_REMINDER_LEVELS.filter((lvl) => before < lvl && after >= lvl);
  if (crossed.length === 0) return;
  await notify(q, providerId, null, 'commission_reminder', commissionMessage(after), nowIso);
}

/**
 * D: closes the live errands of a suspended user and tells the other side.
 * Provider: waiting requests close, accepted errands are cancelled, in-progress errands stay
 * open for the admin to follow up. Customer: waiting and accepted errands are cancelled.
 */
export async function closeErrandsForSuspension(
  q: Queryable,
  userId: string,
  role: 'customer' | 'provider',
  nowIso: string,
): Promise<{ closedRequests: number; cancelledAccepted: number; inProgress: number }> {
  if (role === 'provider') {
    const pend = await q.query<{ id: string; customer_id: string; name: string }>(
      `update public.errands e
       set status = 'rejected', ended_by = 'admin', ended_reason = 'suspended', updated_at = $2
       from public.users u
       where e.provider_id = $1 and e.status = 'pending' and u.id = e.provider_id
       returning e.id, e.customer_id, u.name`,
      [userId, nowIso],
    );
    for (const r of pend.rows) {
      await notify(
        q,
        r.customer_id,
        r.id,
        'runner_unavailable',
        `${r.name} is no longer available, so your request was closed. Choose another runner.`,
        nowIso,
      );
    }
    const acc = await q.query<{ id: string; customer_id: string; name: string }>(
      `update public.errands e
       set status = 'cancelled', ended_by = 'admin', ended_reason = 'suspended', updated_at = $2
       from public.users u
       where e.provider_id = $1 and e.status = 'accepted' and u.id = e.provider_id
       returning e.id, e.customer_id, u.name`,
      [userId, nowIso],
    );
    for (const r of acc.rows) {
      await notify(
        q,
        r.customer_id,
        r.id,
        'runner_unavailable',
        `${r.name} is no longer available, so this errand was cancelled. Choose another runner.`,
        nowIso,
      );
    }
    const prog = await q.query<{ n: string }>(
      `select count(*)::text as n from public.errands where provider_id = $1 and status = 'in_progress'`,
      [userId],
    );
    return {
      closedRequests: pend.rowCount ?? 0,
      cancelledAccepted: acc.rowCount ?? 0,
      inProgress: Number(prog.rows[0]?.n ?? 0),
    };
  }

  const res = await q.query<{ id: string; provider_id: string }>(
    `update public.errands
     set status = 'cancelled', ended_by = 'admin', ended_reason = 'customer_suspended', updated_at = $2
     where customer_id = $1 and status in ('pending', 'accepted')
     returning id, provider_id`,
    [userId, nowIso],
  );
  for (const r of res.rows) {
    await notify(
      q,
      r.provider_id,
      r.id,
      'errand_cancelled',
      'This errand was cancelled by the Nyeri team. You do not need to do it.',
      nowIso,
    );
  }
  const prog = await q.query<{ n: string }>(
    `select count(*)::text as n from public.errands where customer_id = $1 and status = 'in_progress'`,
    [userId],
  );
  return { closedRequests: 0, cancelledAccepted: res.rowCount ?? 0, inProgress: Number(prog.rows[0]?.n ?? 0) };
}

const START_DUE_SQL = `case
  when e.urgency = 'scheduled' and e.scheduled_for is not null
    then e.scheduled_for + interval '${START_DEADLINE_MINUTES.scheduledAfterStart} minutes'
  when e.urgency = 'express' then e.accepted_at + interval '${START_DEADLINE_MINUTES.express} minutes'
  else e.accepted_at + interval '${START_DEADLINE_MINUTES.standard} minutes'
end`;

// Halfway reminder. Scheduled errands already get 24 h and 1 h reminders, so theirs is at the start time.
const START_REMIND_SQL = `case
  when e.urgency = 'scheduled' and e.scheduled_for is not null then e.scheduled_for
  when e.urgency = 'express' then e.accepted_at + interval '${START_DEADLINE_MINUTES.express / 2} minutes'
  else e.accepted_at + interval '${START_DEADLINE_MINUTES.standard / 2} minutes'
end`;

let lastSweepMs = 0;

/**
 * Time-based conduct checks, run lazily (like auto-confirm) whenever errands are read:
 * A start reminders / late starts, F automatic offline, J repeated commission reminders.
 * Throttled to once every 20 s outside tests.
 */
export async function runConductSweeps(pool: Queryable): Promise<void> {
  const now = clock.now();
  if (process.env.NODE_ENV !== 'test' && now.getTime() - lastSweepMs < 20_000) return;
  lastSweepMs = now.getTime();
  const nowIso = now.toISOString();

  // Strikes: Express-off and 7-day pauses end on their own.
  const { expireStrikePenalties } = await import('./strikeService.js');
  const { recomputeEligibility } = await import('./trustService.js');
  await expireStrikePenalties(pool, recomputeEligibility);

  // Scheduled errands: 24-hour and 1-hour reminders. pg_cron also runs this every 15 minutes
  // on Supabase (migration 0018); calling it here covers databases without pg_cron.
  // Idempotent: notifications_unique stops duplicates.
  await pool.query('select public.run_reminders($1::timestamptz)', [nowIso]);

  // A1: remind the provider halfway to the start deadline.
  await pool.query(
    `insert into public.notifications (user_id, errand_id, kind, message, created_at)
     select e.provider_id, e.id, 'start_reminder',
            'Start the errand for ' || c.name || ' soon. They are expecting you.', $1
     from public.errands e
     join public.users c on c.id = e.customer_id
     where e.status = 'accepted' and e.accepted_at is not null
       and ${START_REMIND_SQL} <= $1 and ${START_DUE_SQL} > $1
     on conflict on constraint notifications_unique do nothing`,
    [nowIso],
  );

  // A2: past the deadline: record a late start and tell the customer what they can do.
  const late = await pool.query<{ id: string; provider_id: string; customer_id: string; name: string }>(
    `select e.id, e.provider_id, e.customer_id, p.name
     from public.errands e
     join public.users p on p.id = e.provider_id
     where e.status = 'accepted' and e.accepted_at is not null and ${START_DUE_SQL} <= $1
       and not exists (
         select 1 from public.conduct_events ce
         where ce.errand_id = e.id and ce.kind = 'late_start'
       )`,
    [nowIso],
  );
  for (const r of late.rows) {
    if (await recordConduct(pool, r.provider_id, r.id, 'late_start', null, nowIso)) {
      await notify(
        pool,
        r.customer_id,
        r.id,
        'start_overdue',
        `${r.name} hasn't started yet. You can keep waiting, message them, or cancel for free and find another runner.`,
        nowIso,
      );
    }
  }

  // F: providers whose last 3 answered-or-missed requests (or last 2 Express) all timed out.
  const missed = await pool.query<{ provider_id: string; n_all: number; n_express: number }>(
    `with last_off as (
       select user_id, max(created_at) as at
       from public.conduct_events where kind = 'missed_requests' group by user_id
     ),
     req as (
       select e.provider_id, e.urgency, e.created_at,
              (e.accepted_at is null and (
                 (e.status = 'pending' and e.created_at + case when e.urgency = 'express'
                    then interval '15 minutes' else interval '90 minutes' end <= $1)
                 or (e.status = 'cancelled' and e.ended_reason = 'timed_out')
              )) as missed,
              (e.accepted_at is not null or e.status in ('accepted', 'in_progress', 'completed', 'confirmed')
                 or (e.status = 'rejected' and coalesce(e.ended_by, 'provider') = 'provider')) as answered
       from public.errands e
       join public.provider_profiles p on p.user_id = e.provider_id
       left join last_off lo on lo.user_id = e.provider_id
       where p.is_available and not p.commission_blocked
         and e.created_at > $1::timestamptz - interval '30 days'
         and (lo.at is null or e.created_at > lo.at)
     ),
     decided as (
       select *, row_number() over (partition by provider_id order by created_at desc) as rn_all,
              row_number() over (partition by provider_id, (urgency = 'express') order by created_at desc) as rn_kind
       from req where missed or answered
     )
     select provider_id,
            count(*) filter (where rn_all <= ${MISSED_IN_A_ROW} and missed)::int as n_all,
            count(*) filter (where urgency = 'express' and rn_kind <= ${MISSED_EXPRESS_IN_A_ROW} and missed)::int as n_express
     from decided
     group by provider_id
     having count(*) filter (where rn_all <= ${MISSED_IN_A_ROW} and missed) >= ${MISSED_IN_A_ROW}
         or count(*) filter (where urgency = 'express' and rn_kind <= ${MISSED_EXPRESS_IN_A_ROW} and missed) >= ${MISSED_EXPRESS_IN_A_ROW}`,
    [nowIso],
  );
  for (const r of missed.rows) {
    const express = r.n_all < MISSED_IN_A_ROW;
    const what = express ? `${MISSED_EXPRESS_IN_A_ROW} Express requests` : `${MISSED_IN_A_ROW} requests`;
    await pool.query(
      'update public.provider_profiles set is_available = false, updated_at = $1 where user_id = $2',
      [nowIso, r.provider_id],
    );
    await recordConduct(pool, r.provider_id, null, 'missed_requests', what, nowIso);
    await notify(
      pool,
      r.provider_id,
      null,
      'auto_offline',
      `You missed ${what} in a row, so we set you offline. Switch back on when you're ready.`,
      nowIso,
    );
  }

  // J: repeat the commission reminder every 3 days while 400+ is owed.
  const since = new Date(now.getTime() - COMMISSION_REMINDER_REPEAT_DAYS * DAY).toISOString();
  const owing = await pool.query<{ user_id: string; commission_owed: number }>(
    `select p.user_id, p.commission_owed
     from public.provider_profiles p
     where p.commission_owed >= 400
       and not exists (
         select 1 from public.notifications n
         where n.user_id = p.user_id and n.kind = 'commission_reminder' and n.created_at > $1
       )`,
    [since],
  );
  for (const r of owing.rows) {
    await notify(pool, r.user_id, null, 'commission_reminder', commissionMessage(r.commission_owed), nowIso);
  }
}

export interface ResponseRate {
  /** Requests in the last 30 days that were answered (accepted or declined) in time. */
  answered: number;
  /** Requests in the last 30 days that were answered or timed out. */
  received: number;
  /** answered / received as a whole percentage, or null when there were no requests. */
  rate: number | null;
}

/** F: 30-day response rate per provider (shown on Performance to the runner and to admins). */
export async function responseRates(
  q: Queryable,
  nowIso: string,
  providerId?: string,
): Promise<Map<string, ResponseRate>> {
  const res = await q.query<{ provider_id: string; answered: number; received: number }>(
    `select e.provider_id,
            count(*) filter (where e.accepted_at is not null
              or e.status in ('accepted', 'in_progress', 'completed', 'confirmed')
              or (e.status = 'rejected' and coalesce(e.ended_by, 'provider') = 'provider'))::int as answered,
            count(*) filter (where e.accepted_at is not null
              or e.status in ('accepted', 'in_progress', 'completed', 'confirmed')
              or (e.status = 'rejected' and coalesce(e.ended_by, 'provider') = 'provider')
              or (e.status = 'cancelled' and e.ended_reason = 'timed_out')
              or (e.status = 'pending' and e.created_at + case when e.urgency = 'express'
                    then interval '15 minutes' else interval '90 minutes' end <= $1))::int as received
     from public.errands e
     where e.created_at > $1::timestamptz - interval '30 days'
       and ($2::uuid is null or e.provider_id = $2)
     group by e.provider_id`,
    [nowIso, providerId ?? null],
  );
  const out = new Map<string, ResponseRate>();
  for (const r of res.rows) {
    out.set(r.provider_id, {
      answered: r.answered,
      received: r.received,
      rate: r.received > 0 ? Math.round((r.answered / r.received) * 100) : null,
    });
  }
  return out;
}

/**
 * B (small version): POST /api/admin/errands/:id/cancel
 * An admin ends an accepted or in-progress errand after calling both sides. No commission is
 * charged (commission is only added when the customer confirms). Both sides are told, and the
 * customer can pick another runner.
 */
export async function adminCancelErrand(
  pool: Pick<pg.Pool, 'query'>,
  caller: AuthUser,
  errandId: string,
  rawBody: unknown,
): Promise<{ id: string; status: 'cancelled' }> {
  if (caller.role !== 'admin') throw new AppError('FORBIDDEN', 'Only admins can cancel errands.');
  if (!/^[0-9a-f-]{36}$/i.test(errandId)) throw new AppError('NOT_FOUND', 'Errand not found.');
  const body = (rawBody ?? {}) as { note?: unknown };
  const note = typeof body.note === 'string' ? body.note.trim().slice(0, 200) : '';
  const nowIso = clock.now().toISOString();

  const res = await pool.query<{ id: string; customer_id: string; provider_id: string }>(
    `update public.errands
     set status = 'cancelled', ended_by = 'admin', ended_reason = 'admin_cancelled', updated_at = $2
     where id = $1 and status in ('accepted', 'in_progress')
     returning id, customer_id, provider_id`,
    [errandId, nowIso],
  );
  const row = res.rows[0];
  if (!row) {
    const exists = await pool.query('select 1 from public.errands where id = $1', [errandId]);
    if (!exists.rowCount) throw new AppError('NOT_FOUND', 'Errand not found.');
    throw new AppError('INVALID_TRANSITION', 'Only accepted or in-progress errands can be cancelled here.');
  }
  const why = note ? ` Note from the team: ${note}` : '';
  await notify(pool, row.customer_id, row.id, 'errand_cancelled',
    `The Nyeri team cancelled this errand after checking with both sides. You can choose another runner.${why}`, nowIso);
  await notify(pool, row.provider_id, row.id, 'errand_cancelled',
    `The Nyeri team cancelled this errand. No commission is charged.${why}`, nowIso);
  // Close the urgent help ticket for this errand, if there is one.
  await pool.query(
    `update public.support_tickets set status = 'resolved', resolved_at = $2, resolved_by = $3, updated_at = $2
     where errand_id = $1 and urgent and status <> 'resolved'`,
    [row.id, nowIso, caller.id],
  );
  return { id: row.id, status: 'cancelled' };
}
