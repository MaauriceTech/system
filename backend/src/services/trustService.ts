import { z } from 'zod';
import type pg from 'pg';
import {
  DEFAULT_LIST_LIMIT,
  MIN_RATED_ERRANDS,
  RATING_THRESHOLD,
  REPORT_REVIEW_HOURS,
  REPORT_WINDOW_DAYS,
  type Area,
  type ServiceType,
} from '../config/constants.js';
import { withTransaction } from '../db/pool.js';
import { clock } from '../lib/clock.js';
import { AppError, parseInput } from '../lib/errors.js';
import type { AuthUser } from '../middleware/auth.js';
import {
  applyCustomerLadder,
  closeErrandsForSuspension,
  flagCustomerForReview,
  recordConduct,
} from './conductService.js';
import { addStrike, warnProvider } from './strikeService.js';
import { autoConfirmDue, type ErrandStatus } from './errandService.js';
import {
  mapProviderProfileRow,
  type DbProviderProfileRow,
  type ProviderProfileResponse,
} from './providerService.js';
import {
  validateReportErrandInput,
  validateReviewReportInput,
  validateReviewVerificationInput,
  validateSubmitRatingInput,
} from './validation.js';

export interface RatingResponse {
  errandId: string;
  customerId: string;
  providerId: string;
  score: 1 | 2 | 3 | 4 | 5;
  comment: string | null;
  createdAt: string;
}

export type ReportStatus = 'open' | 'upheld' | 'dismissed';

export interface ReportResponse {
  id: string;
  errandId: string;
  reporterId: string;
  reason: string;
  status: ReportStatus;
  createdAt: string;
  reviewedAt: string | null;
}

export interface AdminReportResponse extends ReportResponse {
  errand: {
    id: string;
    serviceType: ServiceType;
    area: Area;
  };
  provider: {
    userId: string;
    name: string;
    rating: number;
    expressEligible: boolean;
  };
  reporter: {
    id: string;
    name: string;
  };
  /** H: who the report is about. Runner reports about customers carry a category. */
  againstRole: 'provider' | 'customer';
  category: string | null;
  customer: { id: string; name: string };
  /** Admin review target: 48 hours after the report was made. */
  reviewDueAt: string;
  /** How serious an upheld runner report was judged. Admin responses only (kept private from reporters). */
  severity?: 'minor' | 'standard' | 'severe' | null;
}

export interface VerificationRequestResponse {
  providerUserId: string;
  name: string;
  phone: string | null;
  serviceType: ServiceType;
  area: Area;
  price: number;
  expressFee: number | null;
  rating: number;
  ratingCount: number;
  completedCount: number;
  requestedAt: string | null;
}

export interface EligibilityInput {
  userStatus: 'active' | 'suspended';
  expressOff: boolean;
  rating: number;
  ratingCount: number;
  adminVerified: boolean;
}

/**
 * Pure calculation of Express eligibility (matches frontend src/services/rules/eligibility.ts).
 * expressEligible is true when:
 * 1. userStatus === 'active'
 * 2. !expressOff (2+ active strikes turn Express off for 30 days, overriding verification)
 * 3. adminVerified || (rating >= 4.0 && ratingCount >= 5)
 */
export function calculateExpressEligibility(input: EligibilityInput): boolean {
  if (input.userStatus !== 'active') {
    return false;
  }
  if (input.expressOff) {
    return false;
  }
  if (input.adminVerified) {
    return true;
  }
  return input.rating >= RATING_THRESHOLD && input.ratingCount >= MIN_RATED_ERRANDS;
}

/**
 * T-6.3: Recomputes Express eligibility for a provider and persists it.
 * If the provider loses eligibility, automatically resets accepts_express = false.
 *
 * Called in exactly three places (SPEC Section 8):
 * 1. After a new rating (submitRating)
 * 2. After an admin upholds a report (reviewReport)
 * 3. After an admin approves or removes verification (reviewVerification / removeVerification)
 */
export async function recomputeEligibility(
  queryable: Pick<pg.Pool, 'query'>,
  providerUserId: string,
): Promise<ProviderProfileResponse | null> {
  const res = await queryable.query<{
    user_status: 'active' | 'suspended';
    rating: string | number;
    rating_count: number;
    admin_verified: boolean;
    accepts_express: boolean;
    express_off: boolean;
  }>(
    `select u.status as user_status,
            p.rating,
            p.rating_count,
            p.admin_verified,
            p.accepts_express,
            (p.express_off_until is not null and p.express_off_until > $2) as express_off
     from public.provider_profiles p
     join public.users u on u.id = p.user_id
     where p.user_id = $1`,
    [providerUserId, clock.now().toISOString()],
  );

  const row = res.rows[0];
  if (!row) {
    return null;
  }

  const expressEligible = calculateExpressEligibility({
    userStatus: row.user_status,
    expressOff: row.express_off,
    rating: Number(row.rating),
    ratingCount: row.rating_count,
    adminVerified: row.admin_verified,
  });

  const nextAcceptsExpress = expressEligible ? row.accepts_express : false;
  const nowIso = clock.now().toISOString();

  const updated = await queryable.query<DbProviderProfileRow>(
    `update public.provider_profiles
     set express_eligible = $1,
         accepts_express = $2,
         updated_at = $3
     where user_id = $4
     returning *`,
    [expressEligible, nextAcceptsExpress, nowIso, providerUserId],
  );

  const updatedRow = updated.rows[0];
  return updatedRow ? mapProviderProfileRow(updatedRow) : null;
}

const uuidSchema = z.string().uuid();
const listQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(1000).optional(),
});

function toIso(d: Date | string | null): string | null {
  if (!d) return null;
  return d instanceof Date ? d.toISOString() : new Date(d).toISOString();
}

/**
 * T-6.1: POST /api/errands/:id/rating
 * Only the customer of a confirmed errand can rate it, once (a second try is INVALID_TRANSITION).
 * Recomputes the provider's rating (average, 1 decimal) and rating_count, and runs recomputeEligibility (Call site 1).
 */
export async function submitRating(
  pool: pg.Pool,
  caller: AuthUser,
  errandId: string,
  rawBody: unknown,
): Promise<RatingResponse> {
  if (caller.role !== 'customer') {
    throw new AppError('FORBIDDEN', 'Only customers can submit ratings.');
  }

  const { score, comment } = validateSubmitRatingInput(rawBody);

  if (!uuidSchema.safeParse(errandId).success) {
    throw new AppError('NOT_FOUND', 'Errand not found.');
  }

  await autoConfirmDue(pool);
  const nowIso = clock.now().toISOString();

  return withTransaction(pool, async (client) => {
    const errandRes = await client.query<{
      id: string;
      customer_id: string;
      provider_id: string;
      status: ErrandStatus;
    }>('select id, customer_id, provider_id, status from public.errands where id = $1 for update', [
      errandId,
    ]);

    const errand = errandRes.rows[0];
    if (!errand) {
      throw new AppError('NOT_FOUND', 'Errand not found.');
    }

    if (errand.customer_id !== caller.id) {
      throw new AppError(
        'FORBIDDEN',
        'Only the customer who ordered this errand can submit a rating.',
      );
    }

    if (errand.status !== 'confirmed') {
      throw new AppError(
        'INVALID_TRANSITION',
        'Ratings can only be submitted for confirmed errands.',
      );
    }

    const existing = await client.query<{ id: string }>(
      'select id from public.ratings where errand_id = $1',
      [errandId],
    );
    if (existing.rows.length > 0) {
      throw new AppError('INVALID_TRANSITION', 'This errand has already been rated.');
    }

    try {
      await client.query(
        `insert into public.ratings (errand_id, customer_id, provider_id, score, comment, created_at)
         values ($1, $2, $3, $4, $5, $6)`,
        [errandId, caller.id, errand.provider_id, score, comment, nowIso],
      );
    } catch (err) {
      if ((err as { code?: string }).code === '23505') {
        throw new AppError('INVALID_TRANSITION', 'This errand has already been rated.');
      }
      throw err;
    }

    // Recompute provider's rating (average, 1 decimal) and rating_count
    const aggRes = await client.query<{ avg_score: string | number; total_count: number }>(
      `select coalesce(round(avg(score)::numeric, 1), 0) as avg_score,
              count(*)::int as total_count
       from public.ratings
       where provider_id = $1`,
      [errand.provider_id],
    );
    const avgScore = Number(aggRes.rows[0]?.avg_score ?? 0);
    const totalCount = aggRes.rows[0]?.total_count ?? 0;

    await client.query(
      `update public.provider_profiles
       set rating = $1,
           rating_count = $2,
           updated_at = $3
       where user_id = $4`,
      [avgScore, totalCount, nowIso, errand.provider_id],
    );

    // Call site 1 of 3: recompute Express eligibility after a new rating
    await recomputeEligibility(client, errand.provider_id);

    return {
      errandId,
      customerId: caller.id,
      providerId: errand.provider_id,
      score,
      comment,
      createdAt: nowIso,
    };
  });
}

/**
 * T-6.2: POST /api/errands/:id/report
 * Customer can report a problem on their own errand once it is accepted or later
 * and not rejected or cancelled (otherwise INVALID_TRANSITION).
 * H: a provider can report the customer the same way (with a category), and also on an
 * errand they accepted and then handed back (e.g. the customer could not be reached).
 */
export async function reportErrand(
  pool: pg.Pool,
  caller: AuthUser,
  errandId: string,
  rawBody: unknown,
): Promise<ReportResponse> {
  if (caller.role !== 'customer' && caller.role !== 'provider') {
    throw new AppError('FORBIDDEN', 'Only the customer or the runner can report an errand.');
  }

  const { reason, category } = validateReportErrandInput(rawBody);
  const byProvider = caller.role === 'provider';
  if (byProvider && !category) {
    throw new AppError('VALIDATION_FAILED', 'Choose what went wrong.', { category: 'Choose a reason.' });
  }

  if (!uuidSchema.safeParse(errandId).success) {
    throw new AppError('NOT_FOUND', 'Errand not found.');
  }

  const errandRes = await pool.query<{
    id: string;
    customer_id: string;
    provider_id: string;
    status: ErrandStatus;
    updated_at: Date;
    accepted_at: Date | null;
    ended_by: string | null;
  }>(
    'select id, customer_id, provider_id, status, updated_at, accepted_at, ended_by from public.errands where id = $1',
    [errandId],
  );

  const errand = errandRes.rows[0];
  if (!errand) {
    throw new AppError('NOT_FOUND', 'Errand not found.');
  }

  if (!byProvider && errand.customer_id !== caller.id) {
    throw new AppError('FORBIDDEN', 'You can only report errands you requested.');
  }
  if (byProvider && errand.provider_id !== caller.id) {
    throw new AppError('FORBIDDEN', 'You can only report customers on your own errands.');
  }

  const allowedStatuses: ErrandStatus[] = ['accepted', 'in_progress', 'completed', 'confirmed'];
  const runnerHandedBack =
    byProvider && errand.status === 'cancelled' && errand.accepted_at !== null;
  if (!allowedStatuses.includes(errand.status) && !runnerHandedBack) {
    throw new AppError(
      'INVALID_TRANSITION',
      'Problem reports can only be submitted once an errand is accepted and not cancelled or rejected.',
    );
  }

  // Reports stay open for 7 days after the errand is confirmed (confirm is the last update).
  if (
    (errand.status === 'confirmed' || runnerHandedBack) &&
    clock.now().getTime() > new Date(errand.updated_at).getTime() + REPORT_WINDOW_DAYS * 86_400_000
  ) {
    throw new AppError(
      'REPORT_WINDOW_CLOSED',
      `Problems can be reported up to ${REPORT_WINDOW_DAYS} days after an errand is confirmed. Please contact support instead.`,
    );
  }

  const nowIso = clock.now().toISOString();
  const insertRes = await pool.query<{
    id: string;
    errand_id: string;
    reporter_id: string;
    reason: string;
    status: ReportStatus;
    created_at: Date | string;
    reviewed_at: Date | string | null;
  }>(
    `insert into public.reports (errand_id, reporter_id, reason, status, created_at, against_role, category)
     values ($1, $2, $3, 'open', $4, $5, $6)
     returning id, errand_id, reporter_id, reason, status, created_at, reviewed_at`,
    [errandId, caller.id, reason, nowIso, byProvider ? 'customer' : 'provider', category ?? null],
  );

  const row = insertRes.rows[0]!;

  // Notify administrators of the new dispute report. A second report on the same errand
  // (e.g. runner and customer both report) refreshes the admin's notice instead of failing.
  await pool.query(
    `insert into public.notifications (user_id, errand_id, kind, message, created_at)
     select id, $1, 'errand_reported', $2, $3
     from public.users
     where role = 'admin'
     on conflict on constraint notifications_unique
     do update set message = excluded.message, created_at = excluded.created_at, read_at = null`,
    [
      errandId,
      byProvider
        ? `Runner reported a customer on errand #${errandId.slice(0, 8)}: ${reason.slice(0, 60)}`
        : `New dispute reported on errand #${errandId.slice(0, 8)}: ${reason.slice(0, 60)}`,
      nowIso,
    ],
  );

  return {
    id: row.id,
    errandId: row.errand_id,
    reporterId: row.reporter_id,
    reason: row.reason,
    status: row.status,
    createdAt: toIso(row.created_at)!,
    reviewedAt: toIso(row.reviewed_at),
  };
}

interface DbAdminReportRow {
  id: string;
  errand_id: string;
  reporter_id: string;
  reason: string;
  status: ReportStatus;
  created_at: Date | string;
  reviewed_at: Date | string | null;
  service_type: ServiceType;
  area: Area;
  provider_user_id: string;
  provider_name: string;
  provider_rating: string | number;
  provider_express_eligible: boolean;
  reporter_name: string;
  against_role: 'provider' | 'customer';
  category: string | null;
  customer_id: string;
  customer_name: string;
  severity: 'minor' | 'standard' | 'severe' | null;
}

const ADMIN_REPORT_SELECT_SQL = `
  select r.id, r.errand_id, r.reporter_id, r.reason, r.status, r.created_at, r.reviewed_at,
         r.against_role, r.category, r.severity, e.customer_id, cu.name as customer_name,
         e.service_type, e.area,
         p.id as provider_user_id, p.name as provider_name,
         coalesce(pp.rating, 0) as provider_rating,
         coalesce(pp.express_eligible, false) as provider_express_eligible,
         rep.name as reporter_name
  from public.reports r
  join public.errands e on e.id = r.errand_id
  join public.users p on p.id = e.provider_id
  left join public.provider_profiles pp on pp.user_id = e.provider_id
  join public.users rep on rep.id = r.reporter_id
  join public.users cu on cu.id = e.customer_id
`;

function mapAdminReportRow(row: DbAdminReportRow, forAdmin = true): AdminReportResponse {
  return {
    ...(forAdmin ? { severity: row.severity ?? null } : {}),
    id: row.id,
    errandId: row.errand_id,
    reporterId: row.reporter_id,
    reason: row.reason,
    status: row.status,
    createdAt: toIso(row.created_at)!,
    reviewedAt: toIso(row.reviewed_at),
    errand: {
      id: row.errand_id,
      serviceType: row.service_type,
      area: row.area,
    },
    provider: {
      userId: row.provider_user_id,
      name: row.provider_name,
      rating: Number(row.provider_rating),
      expressEligible: row.provider_express_eligible,
    },
    reporter: {
      id: row.reporter_id,
      name: row.reporter_name,
    },
    againstRole: row.against_role ?? 'provider',
    category: row.category ?? null,
    customer: { id: row.customer_id, name: row.customer_name },
    reviewDueAt: new Date(new Date(row.created_at).getTime() + REPORT_REVIEW_HOURS * 3_600_000).toISOString(),
  };
}

/**
 * T-6.2: GET /api/admin/reports
 * Lists all reports with errand, provider, and reporter summaries, newest first.
 */
export async function listReports(
  pool: pg.Pool,
  caller: AuthUser,
  rawQuery: unknown = {},
): Promise<AdminReportResponse[]> {
  if (caller.role !== 'admin') {
    throw new AppError('FORBIDDEN', 'Only admins can list reports.');
  }

  const { limit } = parseInput(listQuerySchema, rawQuery ?? {});
  const maxRows = limit ?? DEFAULT_LIST_LIMIT;

  const res = await pool.query<DbAdminReportRow>(
    `${ADMIN_REPORT_SELECT_SQL}
     order by r.created_at desc, r.id desc
     limit $1`,
    [maxRows],
  );

  return res.rows.map((row) => mapAdminReportRow(row));
}

/**
 * GET /api/reports/mine
 * Allows a customer to view their own submitted errand incident reports.
 */
export async function listMyReports(
  pool: pg.Pool,
  caller: AuthUser,
  rawQuery: unknown = {},
): Promise<AdminReportResponse[]> {
  if (caller.role !== 'customer' && caller.role !== 'provider') {
    throw new AppError('FORBIDDEN', 'Only customers and runners can view their submitted reports.');
  }

  const { limit } = parseInput(listQuerySchema, rawQuery ?? {});
  const maxRows = limit ?? DEFAULT_LIST_LIMIT;

  const res = await pool.query<DbAdminReportRow>(
    `${ADMIN_REPORT_SELECT_SQL}
     where r.reporter_id = $1
     order by r.created_at desc, r.id desc
     limit $2`,
    [caller.id, maxRows],
  );

  // The reporter sees the outcome (upheld or dismissed) but not the penalty given.
  return res.rows.map((row) => mapAdminReportRow(row, false));
}

/**
 * T-6.2: POST /api/admin/reports/:id/review
 * Admin upholds or dismisses an open report (a second review is INVALID_TRANSITION).
 * Only an upheld report affects eligibility, and upholding runs recomputeEligibility (Call site 2).
 */
export async function reviewReport(
  pool: pg.Pool,
  caller: AuthUser,
  reportId: string,
  rawBody: unknown,
): Promise<AdminReportResponse> {
  if (caller.role !== 'admin') {
    throw new AppError('FORBIDDEN', 'Only admins can review reports.');
  }

  const { decision, severity: rawSeverity } = validateReviewReportInput(rawBody);
  const severity = rawSeverity ?? 'standard';

  if (!uuidSchema.safeParse(reportId).success) {
    throw new AppError('NOT_FOUND', 'Report not found.');
  }

  const nowIso = clock.now().toISOString();

  await withTransaction(pool, async (client) => {
    const lockedRes = await client.query<{
      id: string;
      status: ReportStatus;
      errand_id: string;
      against_role: 'provider' | 'customer';
      category: string | null;
    }>('select id, status, errand_id, against_role, category from public.reports where id = $1 for update', [
      reportId,
    ]);

    const report = lockedRes.rows[0];
    if (!report) {
      throw new AppError('NOT_FOUND', 'Report not found.');
    }

    if (report.status !== 'open') {
      throw new AppError('INVALID_TRANSITION', 'Report has already been reviewed.');
    }

    const nextStatus: ReportStatus = decision === 'uphold' ? 'upheld' : 'dismissed';
    const isProviderUphold = decision === 'uphold' && report.against_role !== 'customer';
    await client.query(
      `update public.reports
       set status = $1,
           reviewed_at = $2,
           reviewed_by = $3,
           severity = $5
       where id = $4`,
      [nextStatus, nowIso, caller.id, reportId, isProviderUphold ? severity : null],
    );

    // Tell the person who filed it. No errand link, so each report gets its own notice.
    const whoRes = await client.query<{ reporter_id: string; name: string | null }>(
      `select r.reporter_id,
              case when r.against_role = 'customer' then cu.name else pu.name end as name
       from public.reports r
       join public.errands e on e.id = r.errand_id
       join public.users cu on cu.id = e.customer_id
       left join public.users pu on pu.id = e.provider_id
       where r.id = $1`,
      [reportId],
    );
    const who = whoRes.rows[0];
    if (who) {
      const about = (who.name || '').trim().split(/\s+/)[0] || (report.against_role === 'customer' ? 'the customer' : 'your runner');
      await client.query(
        `insert into public.notifications (user_id, kind, message, created_at) values ($1, 'report_decided', $2, $3)`,
        [
          who.reporter_id,
          decision === 'uphold'
            ? `Your report about ${about} was reviewed and the team took action. Thank you for telling us.`
            : `Your report about ${about} was reviewed. The team didn't find enough to act on this time.`,
          nowIso,
        ],
      );
    }

    if (decision === 'uphold' && report.against_role === 'customer') {
      // H: an upheld runner report counts on the customer's ladder; serious ones go to admin review.
      const cRes = await client.query<{ customer_id: string }>(
        'select customer_id from public.errands where id = $1',
        [report.errand_id],
      );
      const customerId = cRes.rows[0]?.customer_id;
      if (customerId) {
        await recordConduct(client, customerId, report.errand_id, 'report_upheld', report.category, nowIso);
        await applyCustomerLadder(client, customerId, nowIso);
        if (report.category === 'refused_to_pay' || report.category === 'abusive' || report.category === 'unsafe_location') {
          await flagCustomerForReview(client, customerId, report.category.replace(/_/g, ' '), nowIso);
        }
      }
    } else if (decision === 'uphold') {
      const errandRes = await client.query<{ provider_id: string }>(
        'select provider_id from public.errands where id = $1',
        [report.errand_id],
      );
      const providerId = errandRes.rows[0]?.provider_id;
      if (providerId) {
        // Strikes: minor = warning only, standard = 1 strike, severe = suspended straight away.
        const repRes = await client.query<{ reason: string }>('select reason from public.reports where id = $1', [reportId]);
        const reason = repRes.rows[0]?.reason ?? 'Upheld customer report';
        if (severity === 'minor') {
          await warnProvider(client, providerId, reason);
        } else if (severity === 'standard') {
          await addStrike(
            client,
            { providerId, reportId, errandId: report.errand_id, reason, adminId: caller.id },
            recomputeEligibility,
          );
        } else {
          await client.query(`update public.users set status = 'suspended' where id = $1 and role = 'provider'`, [providerId]);
          await closeErrandsForSuspension(client, providerId, 'provider', nowIso);
        }
        // Call site 2 of 3: recompute Express eligibility after upholding a report
        await recomputeEligibility(client, providerId);
      }
    }
  });

  const updated = await pool.query<DbAdminReportRow>(`${ADMIN_REPORT_SELECT_SQL} where r.id = $1`, [
    reportId,
  ]);
  const row = updated.rows[0];
  if (!row) {
    throw new Error('Reviewed report could not be loaded.');
  }
  return mapAdminReportRow(row);
}

/**
 * T-6.4: POST /api/provider/verification-request
 * Works only for a provider who is not eligible and has no pending request (otherwise INVALID_TRANSITION).
 */
export async function requestVerification(
  pool: pg.Pool,
  caller: AuthUser,
): Promise<ProviderProfileResponse> {
  if (caller.role !== 'provider') {
    throw new AppError('FORBIDDEN', 'Only providers can request Express verification.');
  }

  const nowIso = clock.now().toISOString();

  return withTransaction(pool, async (client) => {
    const res = await client.query<DbProviderProfileRow>(
      'select * from public.provider_profiles where user_id = $1 for update',
      [caller.id],
    );
    const profile = res.rows[0];
    if (!profile) {
      throw new AppError('NOT_FOUND', 'Provider listing not found. Save a listing first.');
    }

    // Strikes: approval cannot lift Express-off, so don't let the request be sent.
    const offUntil = (profile as unknown as { express_off_until?: Date | string | null }).express_off_until;
    if (offUntil && new Date(offUntil).getTime() > clock.now().getTime()) {
      const day = new Date(offUntil).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'Africa/Nairobi' });
      throw new AppError(
        'INVALID_TRANSITION',
        `Express is off until ${day} because of your strikes. It comes back by itself on that date, so there is nothing to request.`,
      );
    }

    if (profile.express_eligible || profile.admin_verified) {
      throw new AppError('INVALID_TRANSITION', 'You are already eligible for Express errands.');
    }

    if (profile.verification_requested) {
      throw new AppError('INVALID_TRANSITION', 'A verification request is already pending.');
    }

    const updated = await client.query<DbProviderProfileRow>(
      `update public.provider_profiles
       set verification_requested = true,
           verification_requested_at = $1,
           updated_at = $1
       where user_id = $2
       returning *`,
      [nowIso, caller.id],
    );

    // Notify administrators of the new verification request
    await client.query(
      `insert into public.notifications (user_id, kind, message, created_at)
       select id, 'verification_requested', $1, $2
       from public.users
       where role = 'admin'`,
      [`Provider ${caller.email} submitted an Express verification request.`, nowIso],
    );

    return mapProviderProfileRow(updated.rows[0]!);
  });
}

interface DbVerificationRequestRow {
  user_id: string;
  name: string;
  phone: string | null;
  service_type: ServiceType;
  area: Area;
  price: number;
  express_fee: number | null;
  rating: string | number;
  rating_count: number;
  completed_count: number;
  verification_requested_at: Date | string | null;
}

function mapVerificationRequestRow(row: DbVerificationRequestRow): VerificationRequestResponse {
  return {
    providerUserId: row.user_id,
    name: row.name,
    phone: row.phone,
    serviceType: row.service_type,
    area: row.area,
    price: row.price,
    expressFee: row.express_fee,
    rating: Number(row.rating),
    ratingCount: row.rating_count,
    completedCount: row.completed_count,
    requestedAt: toIso(row.verification_requested_at),
  };
}

/**
 * T-6.4: GET /api/admin/verification-requests
 * Lists pending provider verification requests, newest first.
 */
export async function listVerificationRequests(
  pool: pg.Pool,
  caller: AuthUser,
  rawQuery: unknown = {},
): Promise<VerificationRequestResponse[]> {
  if (caller.role !== 'admin') {
    throw new AppError('FORBIDDEN', 'Only admins can list verification requests.');
  }

  const { limit } = parseInput(listQuerySchema, rawQuery ?? {});
  const maxRows = limit ?? DEFAULT_LIST_LIMIT;

  const res = await pool.query<DbVerificationRequestRow>(
    `select p.user_id, u.name, u.phone, p.service_type, p.area,
            p.price, p.express_fee, p.rating, p.rating_count, p.completed_count, p.verification_requested_at
     from public.provider_profiles p
     join public.users u on u.id = p.user_id
     where p.verification_requested = true
     order by p.verification_requested_at desc nulls last, p.user_id asc
     limit $1`,
    [maxRows],
  );

  return res.rows.map(mapVerificationRequestRow);
}

/**
 * T-6.4: POST /api/admin/verification-requests/:providerId/review
 * Admin approve sets admin_verified, clears the request, and runs recomputeEligibility (Call site 3).
 * Admin decline clears the request.
 */
export async function reviewVerification(
  pool: pg.Pool,
  caller: AuthUser,
  providerUserId: string,
  rawBody: unknown,
): Promise<VerificationRequestResponse> {
  if (caller.role !== 'admin') {
    throw new AppError('FORBIDDEN', 'Only admins can review verification requests.');
  }

  const { decision } = validateReviewVerificationInput(rawBody);

  if (!uuidSchema.safeParse(providerUserId).success) {
    throw new AppError('NOT_FOUND', 'Provider not found.');
  }

  const nowIso = clock.now().toISOString();

  return withTransaction(pool, async (client) => {
    const lockedRes = await client.query<DbProviderProfileRow & { name: string; phone: string | null }>(
      `select p.*, u.name, u.phone
       from public.provider_profiles p
       join public.users u on u.id = p.user_id
       where p.user_id = $1
       for update of p`,
      [providerUserId],
    );

    const row = lockedRes.rows[0];
    if (!row) {
      throw new AppError('NOT_FOUND', 'Provider not found.');
    }

    if (!row.verification_requested) {
      throw new AppError(
        'INVALID_TRANSITION',
        'No verification request pending for this provider.',
      );
    }

    const previousRequestedAt = toIso(row.verification_requested_at);

    await client.query(
      `update public.provider_profiles
       set verification_requested = false,
           verification_requested_at = null,
           admin_verified = case when $1::boolean then true else admin_verified end,
           updated_at = $2
       where user_id = $3`,
      [decision === 'approve', nowIso, providerUserId],
    );

    if (decision === 'approve') {
      // Call site 3 of 3: recompute Express eligibility after admin approves verification
      await recomputeEligibility(client, providerUserId);
    }

    return {
      providerUserId: row.user_id,
      name: row.name,
      phone: row.phone,
      serviceType: row.service_type,
      area: row.area,
      price: row.price,
      expressFee: row.express_fee,
      rating: Number(row.rating),
      ratingCount: row.rating_count,
      completedCount: row.completed_count,
      requestedAt: previousRequestedAt,
    };
  });
}

/**
 * T-6.3 & T-6.4: Service function to remove admin verification from a provider (no HTTP endpoint,
 * per SPEC Section 8: "Removing verification has a service function (so the third call site is
 * complete and tested) but no endpoint, because the frontend has no such button.").
 */
export async function removeVerification(
  pool: pg.Pool,
  caller: AuthUser,
  providerUserId: string,
): Promise<ProviderProfileResponse> {
  if (caller.role !== 'admin') {
    throw new AppError('FORBIDDEN', 'Only admins can remove verification.');
  }

  if (!uuidSchema.safeParse(providerUserId).success) {
    throw new AppError('NOT_FOUND', 'Provider not found.');
  }

  const nowIso = clock.now().toISOString();

  return withTransaction(pool, async (client) => {
    const upd = await client.query<DbProviderProfileRow>(
      `update public.provider_profiles
       set admin_verified = false,
           updated_at = $1
       where user_id = $2
       returning *`,
      [nowIso, providerUserId],
    );

    if (upd.rows.length === 0) {
      throw new AppError('NOT_FOUND', 'Provider not found.');
    }

    // Call site 3 of 3: recompute Express eligibility after admin removes verification
    const recomputed = await recomputeEligibility(client, providerUserId);
    if (!recomputed) {
      throw new AppError('NOT_FOUND', 'Provider not found.');
    }
    return recomputed;
  });
}
