import { z } from 'zod';
import type pg from 'pg';
import { DEFAULT_LIST_LIMIT } from '../config/constants.js';
import { AppError, parseInput } from '../lib/errors.js';
import { clock } from '../lib/clock.js';
import type { AuthUser, Role } from '../middleware/auth.js';
import {
  mapProviderProfileRow,
  type DbProviderProfileRow,
  type ProviderProfileResponse,
} from './providerService.js';
import { recomputeEligibility } from './trustService.js';
import { closeErrandsForSuspension } from './conductService.js';
import { isStrikeHidden } from './strikeService.js';
import { validateSetUserStatusInput } from './validation.js';

export interface AdminUserResponse {
  id: string;
  name: string;
  email: string;
  phone: string | null;
  role: Role;
  status: 'active' | 'suspended';
  avatarUrl?: string | null;
  createdAt: string;
  hasListing?: boolean;
  /** Runners only: where their ID check stands ('none' = not sent yet). Same field as /auth/me. */
  idCheck?: 'none' | 'pending' | 'approved' | 'reupload' | 'rejected';
  /** strikePaused: hidden from customers by strikes (3 strikes = 7 days, or waiting for admin review). */
  providerProfile?: (ProviderProfileResponse & { strikePaused: boolean }) | null;
}

interface DbAdminUserRow {
  id: string;
  name: string;
  email: string;
  phone: string | null;
  role: Role;
  status: 'active' | 'suspended';
  user_avatar_url?: string | null;
  created_at: Date | string;
  p_user_id?: string | null;
  service_type?: DbProviderProfileRow['service_type'];
  area?: DbProviderProfileRow['area'];
  price?: number;
  express_fee?: number | null;
  avatar_url?: string | null;
  is_available?: boolean;
  express_eligible?: boolean;
  admin_verified?: boolean;
  verification_requested?: boolean;
  verification_requested_at?: Date | string | null;
  accepts_express?: boolean;
  commission_owed?: number;
  commission_blocked?: boolean;
  rating?: string | number;
  rating_count?: number;
  completed_count?: number;
  strike_paused_until?: Date | string | null;
  strike_review_required?: boolean | null;
  id_check_status?: 'pending' | 'approved' | 'reupload' | 'rejected' | null;
}

function mapAdminUserRow(row: DbAdminUserRow): AdminUserResponse {
  const base: AdminUserResponse = {
    id: row.id,
    name: row.name,
    email: row.email,
    phone: row.phone,
    role: row.role,
    status: row.status,
    avatarUrl: row.user_avatar_url ?? row.avatar_url ?? null,
    createdAt:
      row.created_at instanceof Date
        ? row.created_at.toISOString()
        : new Date(row.created_at).toISOString(),
  };
  if (row.role === 'provider') {
    const hasListing = Boolean(row.p_user_id);
    base.hasListing = hasListing;
    base.idCheck = row.id_check_status ?? 'none';
    base.providerProfile = hasListing
      ? {
          ...mapProviderProfileRow({
            user_id: row.p_user_id!,
            service_type: row.service_type!,
            area: row.area!,
            price: row.price!,
            express_fee: row.express_fee ?? null,
            avatar_url: row.avatar_url ?? null,
            is_available: Boolean(row.is_available),
            express_eligible: Boolean(row.express_eligible),
            admin_verified: Boolean(row.admin_verified),
            verification_requested: Boolean(row.verification_requested),
            verification_requested_at: row.verification_requested_at ?? null,
            accepts_express: Boolean(row.accepts_express),
            commission_owed: row.commission_owed ?? 0,
            commission_blocked: Boolean(row.commission_blocked),
            rating: row.rating ?? 0,
            rating_count: row.rating_count ?? 0,
            completed_count: row.completed_count ?? 0,
          }),
          strikePaused: isStrikeHidden(row.strike_paused_until, row.strike_review_required),
        }
      : null;
  }
  return base;
}

const listQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(1000).optional(),
});

const uuidSchema = z.string().uuid();

function ensureAdmin(caller: AuthUser): void {
  if (caller.role !== 'admin') {
    throw new AppError('FORBIDDEN', 'This action is restricted to administrators.');
  }
}

/**
 * Lists all users for the admin dashboard.
 * Enforces admin role in the service layer.
 */
export async function listUsers(
  pool: pg.Pool,
  caller: AuthUser,
  rawQuery: unknown = {},
): Promise<AdminUserResponse[]> {
  ensureAdmin(caller);
  const { limit } = parseInput(listQuerySchema, rawQuery ?? {});
  const maxRows = limit ?? DEFAULT_LIST_LIMIT;

  const res = await pool.query<DbAdminUserRow>(
    `select u.id, u.name, u.email, u.phone, u.role, u.status, u.avatar_url as user_avatar_url, u.created_at,
            p.user_id as p_user_id, p.service_type, p.area, p.price, p.express_fee, p.avatar_url,
            p.is_available, p.express_eligible, p.admin_verified,
            p.verification_requested, p.verification_requested_at, p.accepts_express,
            p.commission_owed, p.commission_blocked, p.rating, p.rating_count, p.completed_count,
            p.strike_paused_until, p.strike_review_required, ic.status as id_check_status
     from public.users u
     left join public.provider_profiles p on p.user_id = u.id
     left join public.provider_id_checks ic on ic.user_id = u.id
     order by u.created_at asc, u.id asc
     limit $1`,
    [maxRows],
  );
  return res.rows.map(mapAdminUserRow);
}

/**
 * Updates a user's status ('active' or 'suspended').
 * An admin cannot suspend themselves or another admin (FORBIDDEN).
 */
export async function setUserStatus(
  pool: pg.Pool,
  caller: AuthUser,
  targetUserId: string,
  rawBody: unknown,
): Promise<AdminUserResponse> {
  ensureAdmin(caller);
  const { status } = validateSetUserStatusInput(rawBody);

  if (!uuidSchema.safeParse(targetUserId).success) {
    throw new AppError('NOT_FOUND', 'User not found.');
  }

  const existingRes = await pool.query<DbAdminUserRow>(
    `select id, name, email, phone, role, status, created_at
     from public.users
     where id = $1`,
    [targetUserId],
  );
  const target = existingRes.rows[0];
  if (!target) {
    throw new AppError('NOT_FOUND', 'User not found.');
  }

  if (target.id === caller.id || target.role === 'admin') {
    throw new AppError('FORBIDDEN', 'An admin cannot suspend themselves or another admin.');
  }

  const updatedRes = await pool.query<DbAdminUserRow>(
    `update public.users
     set status = $1
     where id = $2
     returning id, name, email, phone, role, status, avatar_url as user_avatar_url, created_at`,
    [status, targetUserId],
  );
  const updated = updatedRes.rows[0];
  if (!updated) {
    throw new AppError('NOT_FOUND', 'User not found.');
  }

  if (updated.role === 'provider') {
    await recomputeEligibility(pool, targetUserId);
  }

  // D: suspension takes effect straight away. Waiting requests close, accepted errands are
  // cancelled and the other side is told. In-progress errands stay open for the admin.
  if (status === 'suspended' && target.status !== 'suspended' && updated.role !== 'admin') {
    await closeErrandsForSuspension(
      pool,
      targetUserId,
      updated.role as 'customer' | 'provider',
      clock.now().toISOString(),
    );
  }

  return mapAdminUserRow(updated);
}
