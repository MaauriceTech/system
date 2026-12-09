import { randomUUID } from 'node:crypto';
import type pg from 'pg';
import type { Role } from '../src/middleware/auth.js';

/**
 * Safety guard: test factories must never run against production.
 */
export function assertNotProduction(): void {
  if (process.env.NODE_ENV === 'production') {
    throw new Error('Test factories must NEVER run against production environments!');
  }
}

export interface CreateTestUserOptions {
  role: Role;
  label?: string;
  phone?: string | null;
  status?: 'active' | 'suspended';
  name?: string;
  /** Runners only. Defaults to an approved (legacy) ID check, like runners who existed before ID checks. */
  idCheck?: 'none' | 'approved';
}

export interface TestUserResult {
  id: string;
  email: string;
  name: string;
  role: Role;
  phone: string | null;
}

/**
 * Creates an isolated test user in auth.users and public.users.
 * Uses @test.local domain - NEVER @nyeri.test.
 */
export async function createTestUser(
  pool: pg.Pool,
  options: CreateTestUserOptions,
): Promise<TestUserResult> {
  assertNotProduction();
  const id = randomUUID();
  const tag = Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  const label = options.label || options.role;
  const email = `${label}.${tag}@test.local`;
  const name = options.name || `Test ${label}`;
  const status = options.status || 'active';
  const phone = options.phone ?? (options.role === 'provider' ? '+254712345678' : null);

  await pool.query('insert into auth.users (id, email) values ($1, $2)', [id, email]);
  await pool.query(
    `insert into public.users (id, name, email, phone, role, status)
     values ($1, $2, $3, $4, $5, $6)`,
    [id, name, email, phone, options.role, status],
  );
  if (options.role === 'provider' && (options.idCheck ?? 'approved') === 'approved') {
    await pool.query(
      `insert into public.provider_id_checks (user_id, status, legacy, reviewed_at)
       values ($1, 'approved', true, now())`,
      [id],
    );
  }

  return { id, email, name, role: options.role, phone };
}

export interface CreateTestProfileOptions {
  serviceType?: string;
  area?: string;
  price?: number;
  expressFee?: number | null;
  isAvailable?: boolean;
  expressEligible?: boolean;
  acceptsExpress?: boolean;
  rating?: number;
  ratingCount?: number;
  completedCount?: number;
  commissionOwed?: number;
  commissionBlocked?: boolean;
  adminVerified?: boolean;
  verificationRequested?: boolean;
}

/**
 * Inserts a provider profile for a given provider user.
 */
export async function createTestProfile(
  pool: pg.Pool,
  userId: string,
  overrides: CreateTestProfileOptions = {},
): Promise<void> {
  assertNotProduction();
  await pool.query(
    `insert into public.provider_profiles (
       user_id, service_type, area, price, express_fee, is_available,
       express_eligible, accepts_express, rating, rating_count, completed_count,
       commission_owed, commission_blocked, admin_verified, verification_requested
     ) values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15)`,
    [
      userId,
      overrides.serviceType ?? 'Shopping',
      overrides.area ?? 'Nyeri CBD',
      overrides.price ?? 300,
      overrides.expressFee ?? 450,
      overrides.isAvailable ?? true,
      overrides.expressEligible ?? false,
      overrides.acceptsExpress ?? false,
      overrides.rating ?? 0,
      overrides.ratingCount ?? 0,
      overrides.completedCount ?? 0,
      overrides.commissionOwed ?? 0,
      overrides.commissionBlocked ?? false,
      overrides.adminVerified ?? false,
      overrides.verificationRequested ?? false,
    ],
  );
}

/**
 * Safely cleans up test users and all cascading foreign keys.
 */
export async function cleanupTestUsers(pool: pg.Pool, userIds: string[]): Promise<void> {
  assertNotProduction();
  if (userIds.length === 0) return;
  await pool.query(
    'delete from public.commission_payments where provider_id = any($1::uuid[])',
    [userIds],
  );
  await pool.query(
    'delete from public.strikes where provider_id = any($1::uuid[]) or created_by = any($1::uuid[]) or removed_by = any($1::uuid[])',
    [userIds],
  );
  await pool.query(
    'delete from public.reports where reporter_id = any($1::uuid[]) or reviewed_by = any($1::uuid[])',
    [userIds],
  );
  await pool.query(
    'delete from public.errands where customer_id = any($1::uuid[]) or provider_id = any($1::uuid[])',
    [userIds],
  );
  await pool.query('delete from auth.users where id = any($1::uuid[])', [userIds]);
}
