import { z } from 'zod';
import type pg from 'pg';
import {
  DEFAULT_LIST_LIMIT,
  MIN_RATED_ERRANDS,
  RATING_THRESHOLD,
  type Area,
  type ServiceType,
} from '../config/constants.js';
import { withTransaction } from '../db/pool.js';
import { clock } from '../lib/clock.js';
import { AppError, parseInput } from '../lib/errors.js';
import type { AuthUser } from '../middleware/auth.js';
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
  hasUpheldReport: boolean;
  rating: number;
  ratingCount: number;
  adminVerified: boolean;
}

/**
 * Pure calculation of Express eligibility (matches frontend src/services/rules/eligibility.ts).
 * expressEligible is true when:
 * 1. userStatus === 'active'
 * 2. !hasUpheldReport (upheld reports never expire and override verification)
 * 3. adminVerified || (rating >= 4.0 && ratingCount >= 5)
 */
export function calculateExpressEligibility(input: EligibilityInput): boolean {
  if (input.userStatus !== 'active') {
    return false;
  }
  if (input.hasUpheldReport) {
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
    has_upheld_report: boolean;
  }>(
    `select u.status as user_status,
            p.rating,
            p.rating_count,
            p.admin_verified,
            p.accepts_express,
            exists (
              select 1
              from public.reports rep
              join public.errands e on e.id = rep.errand_id
              where e.provider_id = p.user_id
                and rep.status = 'upheld'
            ) as has_upheld_report
     from public.provider_profiles p
     join public.users u on u.id = p.user_id
     where p.user_id = $1`,
    [providerUserId],
  );

  const row = res.rows[0];
  if (!row) {
    return null;
  }

  const expressEligible = calculateExpressEligibility({
    userStatus: row.user_status,
    hasUpheldReport: row.has_upheld_report,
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
 */
export async function reportErrand(
  pool: pg.Pool,
  caller: AuthUser,
  errandId: string,
  rawBody: unknown,
): Promise<ReportResponse> {
  if (caller.role !== 'customer') {
    throw new AppError('FORBIDDEN', 'Only customers can report an errand.');
  }

  const { reason } = validateReportErrandInput(rawBody);

  if (!uuidSchema.safeParse(errandId).success) {
    throw new AppError('NOT_FOUND', 'Errand not found.');
  }

  const errandRes = await pool.query<{
    id: string;
    customer_id: string;
    status: ErrandStatus;
  }>('select id, customer_id, status from public.errands where id = $1', [errandId]);

  const errand = errandRes.rows[0];
  if (!errand) {
    throw new AppError('NOT_FOUND', 'Errand not found.');
  }

  if (errand.customer_id !== caller.id) {
    throw new AppError('FORBIDDEN', 'You can only report errands you requested.');
  }

  const allowedStatuses: ErrandStatus[] = ['accepted', 'in_progress', 'completed', 'confirmed'];
  if (!allowedStatuses.includes(errand.status)) {
    throw new AppError(
      'INVALID_TRANSITION',
      'Problem reports can only be submitted once an errand is accepted and not cancelled or rejected.',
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
    `insert into public.reports (errand_id, reporter_id, reason, status, created_at)
     values ($1, $2, $3, 'open', $4)
     returning id, errand_id, reporter_id, reason, status, created_at, reviewed_at`,
    [errandId, caller.id, reason, nowIso],
  );

  const row = insertRes.rows[0]!;

  // Notify administrators of the new dispute report
  await pool.query(
    `insert into public.notifications (user_id, errand_id, kind, message, created_at)
     select id, $1, 'errand_reported', $2, $3
     from public.users
     where role = 'admin'`,
    [
      errandId,
      `New dispute reported on errand #${errandId.slice(0, 8)}: ${reason.slice(0, 60)}`,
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
}

const ADMIN_REPORT_SELECT_SQL = `
  select r.id, r.errand_id, r.reporter_id, r.reason, r.status, r.created_at, r.reviewed_at,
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
`;

function mapAdminReportRow(row: DbAdminReportRow): AdminReportResponse {
  return {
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

  return res.rows.map(mapAdminReportRow);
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
  if (caller.role !== 'customer') {
    throw new AppError('FORBIDDEN', 'Only customers can view their submitted errand reports.');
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

  return res.rows.map(mapAdminReportRow);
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

  const { decision } = validateReviewReportInput(rawBody);

  if (!uuidSchema.safeParse(reportId).success) {
    throw new AppError('NOT_FOUND', 'Report not found.');
  }

  const nowIso = clock.now().toISOString();

  await withTransaction(pool, async (client) => {
    const lockedRes = await client.query<{
      id: string;
      status: ReportStatus;
      errand_id: string;
    }>('select id, status, errand_id from public.reports where id = $1 for update', [reportId]);

    const report = lockedRes.rows[0];
    if (!report) {
      throw new AppError('NOT_FOUND', 'Report not found.');
    }

    if (report.status !== 'open') {
      throw new AppError('INVALID_TRANSITION', 'Report has already been reviewed.');
    }

    const nextStatus: ReportStatus = decision === 'uphold' ? 'upheld' : 'dismissed';
    await client.query(
      `update public.reports
       set status = $1,
           reviewed_at = $2,
           reviewed_by = $3
       where id = $4`,
      [nextStatus, nowIso, caller.id, reportId],
    );

    if (decision === 'uphold') {
      const errandRes = await client.query<{ provider_id: string }>(
        'select provider_id from public.errands where id = $1',
        [report.errand_id],
      );
      const providerId = errandRes.rows[0]?.provider_id;
      if (providerId) {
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
