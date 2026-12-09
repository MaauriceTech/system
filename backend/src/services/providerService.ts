import { z } from 'zod';
import type pg from 'pg';
import type { Area, ServiceType } from '../config/constants.js';
import {
  createSupabaseAvatarStorage,
  removeAvatarVariants,
  validateAndUploadAvatarFile,
  type AvatarStorageAdapter,
} from '../lib/avatar.js';
import { isStrikeHidden } from './strikeService.js';
import { clock } from '../lib/clock.js';
import { assertIdApproved } from './idCheckService.js';
import { AppError } from '../lib/errors.js';
import type { AuthUser } from '../middleware/auth.js';
import {
  validateAvailabilityInput,
  validateExpressToggleInput,
  validateListingInput,
  validateMatchProvidersInput,
  validateProviderFilters,
} from './validation.js';

export { createSupabaseAvatarStorage, type AvatarStorageAdapter };

export interface ProviderProfileResponse {
  userId: string;
  serviceType: ServiceType;
  area: Area;
  price: number;
  expressFee: number | null;
  avatarUrl: string | null;
  isAvailable: boolean;
  expressEligible: boolean;
  adminVerified: boolean;
  verificationRequested: boolean;
  verificationRequestedAt: string | null;
  acceptsExpress: boolean;
  commissionOwed: number;
  commissionBlocked: boolean;
  rating: number;
  ratingCount: number;
  completedCount: number;
}

export interface ProviderCardResponse {
  userId: string;
  name: string;
  serviceType: ServiceType;
  area: Area;
  price: number;
  expressFee: number | null;
  fee: number;
  avatarUrl?: string | null;
  isAvailable?: boolean;
  rating: number;
  ratingCount: number;
  completedCount: number;
  adminVerified: boolean;
  expressEligible: boolean;
  acceptsExpress: boolean;
}

export interface ProviderReviewItem {
  score: number;
  comment: string | null;
  customerName: string;
  createdAt: string;
}

export interface ProviderDetailResponse extends ProviderCardResponse {
  reviews: ProviderReviewItem[];
}

export interface ProviderCandidate {
  userId: string;
  name: string;
  userStatus: 'active' | 'suspended';
  serviceType: ServiceType;
  area: Area;
  price: number;
  expressFee: number | null;
  avatarUrl?: string | null;
  isAvailable: boolean;
  expressEligible: boolean;
  acceptsExpress: boolean;
  commissionBlocked: boolean;
  /** 3 active strikes: hidden from customers until this passes. */
  strikePaused?: boolean;
  rating: number;
  ratingCount: number;
  completedCount: number;
  adminVerified: boolean;
}

export interface DbProviderProfileRow {
  user_id: string;
  service_type: ServiceType;
  area: Area;
  price: number;
  express_fee: number | null;
  avatar_url?: string | null;
  is_available: boolean;
  express_eligible: boolean;
  admin_verified: boolean;
  verification_requested: boolean;
  verification_requested_at: Date | string | null;
  accepts_express: boolean;
  commission_owed: number;
  commission_blocked: boolean;
  strike_paused_until?: Date | string | null;
  strike_review_required?: boolean | null;
  rating: string | number;
  rating_count: number;
  completed_count: number;
}

interface DbProviderWithUserRow extends DbProviderProfileRow {
  name: string;
  user_status: 'active' | 'suspended';
  user_avatar_url?: string | null;
}

const uuidSchema = z.string().uuid();

export function mapProviderProfileRow(row: DbProviderProfileRow): ProviderProfileResponse {
  return {
    userId: row.user_id,
    serviceType: row.service_type,
    area: row.area,
    price: row.price,
    expressFee: row.express_fee,
    avatarUrl: row.avatar_url ?? null,
    isAvailable: row.is_available,
    expressEligible: row.express_eligible,
    adminVerified: row.admin_verified,
    verificationRequested: row.verification_requested,
    verificationRequestedAt: row.verification_requested_at
      ? row.verification_requested_at instanceof Date
        ? row.verification_requested_at.toISOString()
        : new Date(row.verification_requested_at).toISOString()
      : null,
    acceptsExpress: row.accepts_express,
    commissionOwed: row.commission_owed,
    commissionBlocked: row.commission_blocked,
    rating: Number(row.rating),
    ratingCount: row.rating_count,
    completedCount: row.completed_count,
  };
}

function rowToCandidate(row: DbProviderWithUserRow): ProviderCandidate {
  return {
    userId: row.user_id,
    name: row.name,
    userStatus: row.user_status,
    serviceType: row.service_type,
    area: row.area,
    price: row.price,
    expressFee: row.express_fee,
    avatarUrl: row.avatar_url ?? row.user_avatar_url ?? null,
    isAvailable: row.is_available,
    expressEligible: row.express_eligible,
    acceptsExpress: row.accepts_express,
    commissionBlocked: row.commission_blocked,
    strikePaused: Boolean(
      isStrikeHidden(row.strike_paused_until, row.strike_review_required),
    ),
    rating: Number(row.rating),
    ratingCount: row.rating_count,
    completedCount: row.completed_count,
    adminVerified: row.admin_verified,
  };
}

export function isCandidateVisible(c: ProviderCandidate): boolean {
  return c.userStatus === 'active' && c.isAvailable && !c.commissionBlocked && !c.strikePaused;
}

export function computeApplicableFee(
  price: number,
  expressFee: number | null,
  urgency: 'standard' | 'scheduled' | 'express',
): number {
  if (urgency === 'express') {
    return expressFee !== null ? expressFee : price;
  }
  return price;
}

export function candidateToCard(
  c: ProviderCandidate,
  urgency: 'standard' | 'scheduled' | 'express' = 'standard',
): ProviderCardResponse {
  return {
    userId: c.userId,
    name: c.name,
    serviceType: c.serviceType,
    area: c.area,
    price: c.price,
    expressFee: c.expressFee,
    fee: computeApplicableFee(c.price, c.expressFee, urgency),
    avatarUrl: c.avatarUrl ?? null,
    isAvailable: c.isAvailable,
    rating: c.rating,
    ratingCount: c.ratingCount,
    completedCount: c.completedCount,
    adminVerified: c.adminVerified,
    expressEligible: c.expressEligible,
    acceptsExpress: c.acceptsExpress,
  };
}

/**
 * Pure three-layer matching & ranking function (SPEC Section 8):
 * - Layer 1 (Express only): expressEligible === true
 * - Layer 2 (Express only): acceptsExpress === true
 * - Layer 3 (Always): same serviceType and area, visible (isAvailable && !commissionBlocked && user active),
 *   and not in excludedUserIds.
 * - Ranking: rating DESC, completedCount DESC, userId ASC (stable).
 */
export function matchAndRankCandidates(
  candidates: ProviderCandidate[],
  req: {
    serviceType?: ServiceType;
    area?: Area;
    urgency: 'standard' | 'scheduled' | 'express';
  },
  excludedUserIds: Set<string> = new Set(),
): ProviderCardResponse[] {
  const isExpress = req.urgency === 'express';

  const filtered = candidates.filter((c) => {
    if (excludedUserIds.has(c.userId)) return false;
    if (!isCandidateVisible(c)) return false;
    if (req.serviceType && c.serviceType !== req.serviceType) return false;
    if (req.area && c.area !== req.area) return false;

    if (isExpress) {
      if (!c.expressEligible) return false;
      if (!c.acceptsExpress) return false;
    }
    return true;
  });

  filtered.sort((a, b) => {
    if (b.rating !== a.rating) return b.rating - a.rating;
    if (b.completedCount !== a.completedCount) return b.completedCount - a.completedCount;
    return a.userId.localeCompare(b.userId);
  });

  return filtered.map((c) => candidateToCard(c, req.urgency));
}

/**
 * Walks the retry_of chain starting from retryOfId and returns the set of provider userIds
 * from chain errands whose status is rejected, pending, or cancelled.
 */
export async function getRetryExcludedProviders(
  queryable: Pick<pg.Pool, 'query'>,
  callerCustomerId: string,
  retryOfId: string,
): Promise<{
  headErrand: {
    id: string;
    customer_id: string;
    provider_id: string;
    status: string;
    urgency: 'standard' | 'scheduled' | 'express';
    created_at: Date | string;
    scheduled_for: Date | string | null;
  };
  excludedProviderIds: Set<string>;
}> {
  const res = await queryable.query<{
    id: string;
    customer_id: string;
    provider_id: string;
    retry_of: string | null;
    status: string;
    urgency: 'standard' | 'scheduled' | 'express';
    created_at: Date | string;
    scheduled_for: Date | string | null;
    depth: number;
  }>(
    `with recursive chain as (
       select id, customer_id, provider_id, retry_of, status, urgency, created_at, scheduled_for, 0 as depth
       from public.errands
       where id = $1
       union all
       select e.id, e.customer_id, e.provider_id, e.retry_of, e.status, e.urgency, e.created_at, e.scheduled_for, c.depth + 1
       from public.errands e
       join chain c on e.id = c.retry_of
       where c.depth < 50
     )
     select id, customer_id, provider_id, retry_of, status, urgency, created_at, scheduled_for, depth
     from chain
     order by depth asc`,
    [retryOfId],
  );

  const head = res.rows[0];
  if (!head || head.customer_id !== callerCustomerId) {
    throw new AppError('VALIDATION_FAILED', 'Invalid retry errand.', {
      retryOf: 'Retry errand must exist and belong to you.',
    });
  }

  const excludedProviderIds = new Set<string>();
  for (const row of res.rows) {
    if (row.status === 'rejected' || row.status === 'pending' || row.status === 'cancelled') {
      excludedProviderIds.add(row.provider_id);
    }
  }

  return { headErrand: head, excludedProviderIds };
}

function ensureRole(caller: AuthUser, allowed: AuthUser['role'][]): void {
  if (!allowed.includes(caller.role)) {
    throw new AppError('FORBIDDEN', 'You are not allowed to do that.');
  }
}

/** PUT /api/provider/listing: creates or updates the provider's listing. */
export async function saveListing(
  pool: pg.Pool,
  caller: AuthUser,
  rawInput: unknown,
): Promise<ProviderProfileResponse> {
  ensureRole(caller, ['provider']);
  const input = validateListingInput(rawInput);
  // New runners must have their ID approved before they can be listed (and so booked).
  await assertIdApproved(pool, caller.id);
  const nowIso = clock.now().toISOString();

  const res = await pool.query<DbProviderProfileRow>(
    `insert into public.provider_profiles (
       user_id, service_type, area, price, express_fee, is_available, created_at, updated_at
     )
     values ($1, $2, $3, $4, $5, $6, $7, $7)
     on conflict (user_id) do update
     set service_type = excluded.service_type,
         area = excluded.area,
         price = excluded.price,
         express_fee = excluded.express_fee,
         is_available = excluded.is_available,
         accepts_express = case when excluded.is_available = false then false else public.provider_profiles.accepts_express end,
         updated_at = excluded.updated_at
     returning *`,
    [
      caller.id,
      input.serviceType,
      input.area,
      input.price,
      input.expressFee,
      input.isAvailable,
      nowIso,
    ],
  );

  const row = res.rows[0];
  if (!row) {
    throw new Error('Failed to save provider listing.');
  }
  return mapProviderProfileRow(row);
}

/** GET /api/provider/profile: returns the caller's provider profile (404 if no listing yet). */
export async function getMyProfile(
  pool: pg.Pool,
  caller: AuthUser,
): Promise<ProviderProfileResponse> {
  ensureRole(caller, ['provider']);
  const res = await pool.query<DbProviderProfileRow>(
    'select * from public.provider_profiles where user_id = $1',
    [caller.id],
  );
  const row = res.rows[0];
  if (!row) {
    throw new AppError('NOT_FOUND', 'Provider profile not found.');
  }
  return mapProviderProfileRow(row);
}

/** PATCH /api/provider/availability: toggles manual availability. */
export async function setAvailability(
  pool: pg.Pool,
  caller: AuthUser,
  rawInput: unknown,
): Promise<ProviderProfileResponse> {
  ensureRole(caller, ['provider']);
  const { isAvailable } = validateAvailabilityInput(rawInput);
  const nowIso = clock.now().toISOString();

  const res = await pool.query<DbProviderProfileRow>(
    `update public.provider_profiles
     set is_available = $1,
         accepts_express = case when $1 = false then false else accepts_express end,
         updated_at = $2
     where user_id = $3
     returning *`,
    [isAvailable, nowIso, caller.id],
  );
  const row = res.rows[0];
  if (!row) {
    throw new AppError('NOT_FOUND', 'Provider profile not found.');
  }
  return mapProviderProfileRow(row);
}

/**
 * PATCH /api/provider/express: toggles acceptsExpress.
 * Turning it on while not express_eligible fails with 409 NOT_ELIGIBLE_FOR_EXPRESS.
 */
export async function setExpressToggle(
  pool: pg.Pool,
  caller: AuthUser,
  rawInput: unknown,
): Promise<ProviderProfileResponse> {
  ensureRole(caller, ['provider']);
  const { acceptsExpress } = validateExpressToggleInput(rawInput);

  const currentRes = await pool.query<DbProviderProfileRow>(
    'select * from public.provider_profiles where user_id = $1',
    [caller.id],
  );
  const current = currentRes.rows[0];
  if (!current) {
    throw new AppError('NOT_FOUND', 'Provider profile not found.');
  }

  if (acceptsExpress && !current.express_eligible) {
    throw new AppError(
      'NOT_ELIGIBLE_FOR_EXPRESS',
      'You are not currently eligible for Express errands.',
    );
  }

  if (acceptsExpress && !current.is_available) {
    throw new AppError(
      'PROVIDER_NO_LONGER_AVAILABLE',
      'Turn directory availability on before accepting Express requests.',
    );
  }

  const nowIso = clock.now().toISOString();
  const updatedRes = await pool.query<DbProviderProfileRow>(
    `update public.provider_profiles
     set accepts_express = $1, updated_at = $2
     where user_id = $3
     returning *`,
    [acceptsExpress, nowIso, caller.id],
  );
  const updated = updatedRes.rows[0];
  if (!updated) {
    throw new AppError('NOT_FOUND', 'Provider profile not found.');
  }
  return mapProviderProfileRow(updated);
}

/**
 * GET /api/providers?serviceType=&area=: lists visible providers for customers,
 * ranked by rating DESC, completed_count DESC, user_id ASC.
 */
export async function listProviders(
  pool: pg.Pool,
  caller: AuthUser,
  rawQuery: unknown = {},
): Promise<ProviderCardResponse[]> {
  ensureRole(caller, ['customer']);
  const filters = validateProviderFilters(rawQuery);

  const res = await pool.query<DbProviderWithUserRow>(
    `select p.*, u.name, u.status as user_status, u.avatar_url as user_avatar_url
     from public.provider_profiles p
     join public.users u on u.id = p.user_id
     where u.role = 'provider'`,
  );

  const candidates = res.rows.map(rowToCandidate);
  const cards = matchAndRankCandidates(candidates, {
    serviceType: filters.serviceType,
    area: filters.area,
    urgency: 'standard',
  });
  return cards.slice(0, filters.limit);
}

/**
 * GET /api/providers/:userId: returns ProviderDetail (card + reviews newest first).
 * For customers, a provider who is not visible returns 404 NOT_FOUND.
 * Admins can always read any provider who has a saved profile.
 */
export async function getProvider(
  pool: pg.Pool,
  caller: AuthUser,
  providerUserId: string,
): Promise<ProviderDetailResponse> {
  ensureRole(caller, ['customer', 'admin']);

  if (!uuidSchema.safeParse(providerUserId).success) {
    throw new AppError('NOT_FOUND', 'Provider not found.');
  }

  const res = await pool.query<DbProviderWithUserRow>(
    `select p.*, u.name, u.status as user_status, u.avatar_url as user_avatar_url
     from public.provider_profiles p
     join public.users u on u.id = p.user_id
     where p.user_id = $1 and u.role = 'provider'`,
    [providerUserId],
  );
  const row = res.rows[0];
  if (!row) {
    throw new AppError('NOT_FOUND', 'Provider not found.');
  }

  const candidate = rowToCandidate(row);
  if (caller.role === 'customer' && !isCandidateVisible(candidate)) {
    throw new AppError('NOT_FOUND', 'Provider not found.');
  }

  const reviewsRes = await pool.query<{
    score: number;
    comment: string | null;
    customer_name: string;
    created_at: Date | string;
  }>(
    `select r.score, r.comment, u.name as customer_name, r.created_at
     from public.ratings r
     join public.users u on u.id = r.customer_id
     where r.provider_id = $1
     order by r.created_at desc, r.id desc`,
    [providerUserId],
  );

  const reviews: ProviderReviewItem[] = reviewsRes.rows.map((r) => ({
    score: r.score,
    comment: r.comment,
    customerName: r.customer_name,
    createdAt:
      r.created_at instanceof Date
        ? r.created_at.toISOString()
        : new Date(r.created_at).toISOString(),
  }));

  return {
    ...candidateToCard(candidate, 'standard'),
    reviews,
  };
}

/**
 * POST /api/matches: runs the 3-layer matching algorithm and returns ranked ProviderCard[].
 * Saves nothing and never notifies anyone.
 */
export async function matchProviders(
  pool: pg.Pool,
  caller: AuthUser,
  rawInput: unknown,
): Promise<ProviderCardResponse[]> {
  ensureRole(caller, ['customer']);
  const input = validateMatchProvidersInput(rawInput);

  let excludedProviderIds = new Set<string>();
  if (input.retryOf) {
    const retryInfo = await getRetryExcludedProviders(pool, caller.id, input.retryOf);
    excludedProviderIds = retryInfo.excludedProviderIds;
  }

  const res = await pool.query<DbProviderWithUserRow>(
    `select p.*, u.name, u.status as user_status, u.avatar_url as user_avatar_url
     from public.provider_profiles p
     join public.users u on u.id = p.user_id
     where u.role = 'provider'
       and p.service_type = $1
       and p.area = $2`,
    [input.serviceType, input.area],
  );

  const candidates = res.rows.map(rowToCandidate);
  return matchAndRankCandidates(
    candidates,
    {
      serviceType: input.serviceType,
      area: input.area,
      urgency: input.urgency,
    },
    excludedProviderIds,
  );
}

/** POST /api/provider/avatar: uploads and saves the provider's profile photo. */
export async function updateMyAvatar(
  pool: pg.Pool,
  caller: AuthUser,
  file: { buffer: Buffer; mimetype: string; size: number } | undefined,
  avatarStorage?: AvatarStorageAdapter,
): Promise<ProviderProfileResponse> {
  ensureRole(caller, ['provider']);

  const existing = await pool.query<{ user_id: string }>(
    'select user_id from public.provider_profiles where user_id = $1',
    [caller.id],
  );
  if (!existing.rows[0]) {
    throw new AppError(
      'NOT_FOUND',
      'Save your listing details first before publishing a profile photo.',
    );
  }

  const avatarUrl = await validateAndUploadAvatarFile(
    file,
    `${caller.id}/avatar`,
    avatarStorage,
  );

  const nowIso = clock.now().toISOString();
  const updated = await pool.query<DbProviderProfileRow>(
    `update public.provider_profiles
     set avatar_url = $1, updated_at = $2
     where user_id = $3
     returning *`,
    [avatarUrl, nowIso, caller.id],
  );
  return mapProviderProfileRow(updated.rows[0]!);
}

/** DELETE /api/provider/avatar: removes the provider's profile photo. */
export async function deleteMyAvatar(
  pool: pg.Pool,
  caller: AuthUser,
  avatarStorage?: AvatarStorageAdapter,
): Promise<ProviderProfileResponse> {
  ensureRole(caller, ['provider']);
  await removeAvatarVariants(`${caller.id}/avatar`, avatarStorage);
  const nowIso = clock.now().toISOString();
  const updated = await pool.query<DbProviderProfileRow>(
    `update public.provider_profiles
     set avatar_url = null, updated_at = $1
     where user_id = $2
     returning *`,
    [nowIso, caller.id],
  );
  const row = updated.rows[0];
  if (!row) {
    throw new AppError('NOT_FOUND', 'Provider profile not found.');
  }
  return mapProviderProfileRow(row);
}

/** GET /api/saved-providers: returns the customer's saved provider IDs. */
export async function listSavedProviders(
  pool: pg.Pool,
  caller: AuthUser,
): Promise<{ providerIds: string[] }> {
  ensureRole(caller, ['customer']);
  const res = await pool.query<{ provider_id: string }>(
    `select provider_id
     from public.saved_providers
     where customer_id = $1
     order by created_at desc`,
    [caller.id],
  );
  return { providerIds: res.rows.map((r) => r.provider_id) };
}

/** POST /api/saved-providers/:providerId: bookmarks a provider for the customer. */
export async function saveProviderForCustomer(
  pool: pg.Pool,
  caller: AuthUser,
  providerUserId: string,
): Promise<{ saved: boolean; providerIds: string[] }> {
  ensureRole(caller, ['customer']);
  if (!uuidSchema.safeParse(providerUserId).success || providerUserId === caller.id) {
    throw new AppError('NOT_FOUND', 'Provider not found.');
  }
  const prov = await pool.query<{ id: string }>(
    `select id from public.users where id = $1 and role = 'provider'`,
    [providerUserId],
  );
  if (!prov.rows[0]) {
    throw new AppError('NOT_FOUND', 'Provider not found.');
  }
  await pool.query(
    `insert into public.saved_providers (customer_id, provider_id, created_at)
     values ($1, $2, $3)
     on conflict (customer_id, provider_id) do nothing`,
    [caller.id, providerUserId, clock.now().toISOString()],
  );
  const { providerIds } = await listSavedProviders(pool, caller);
  return { saved: true, providerIds };
}

/** DELETE /api/saved-providers/:providerId: removes a bookmarked provider. */
export async function unsaveProviderForCustomer(
  pool: pg.Pool,
  caller: AuthUser,
  providerUserId: string,
): Promise<{ saved: boolean; providerIds: string[] }> {
  ensureRole(caller, ['customer']);
  if (!uuidSchema.safeParse(providerUserId).success) {
    throw new AppError('NOT_FOUND', 'Provider not found.');
  }
  await pool.query(
    `delete from public.saved_providers
     where customer_id = $1 and provider_id = $2`,
    [caller.id, providerUserId],
  );
  const { providerIds } = await listSavedProviders(pool, caller);
  return { saved: false, providerIds };
}
