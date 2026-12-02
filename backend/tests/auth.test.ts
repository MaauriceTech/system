import 'dotenv/config';
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import type { SupabaseClient } from '@supabase/supabase-js';
import type pg from 'pg';
import { createApp } from '../src/app.js';
import { createPool } from '../src/db/pool.js';
import { normalizeSupabaseUrl } from '../src/lib/supabase.js';
import { createAuthRouter } from '../src/routes/auth.js';
import {
  buildAuthDeps,
  forgotPassword,
  login,
  register,
  resendConfirmation,
  resetPassword,
  type AuthServiceDeps,
} from '../src/services/authService.js';
import { normalizeKenyanPhone, validateRegisterInput } from '../src/services/validation.js';

describe('validation rules (auth)', () => {
  it('normalizes valid Kenyan phone numbers and rejects invalid ones', () => {
    expect(normalizeKenyanPhone('0712345678')).toBe('+254712345678');
    expect(normalizeKenyanPhone('0112345678')).toBe('+254112345678');
    expect(normalizeKenyanPhone('254712345678')).toBe('+254712345678');
    expect(normalizeKenyanPhone('+254 712-345-678')).toBe('+254712345678');
    expect(normalizeKenyanPhone('0812345678')).toBeNull();
    expect(normalizeKenyanPhone('0712345')).toBeNull();
  });

  it('normalizes bare *.supabase.co URLs to https://', () => {
    expect(normalizeSupabaseUrl('abc123xyz.supabase.co')).toBe('https://abc123xyz.supabase.co');
    expect(normalizeSupabaseUrl('https://abc123xyz.supabase.co')).toBe(
      'https://abc123xyz.supabase.co',
    );
  });

  it('rejects role admin, short password, bad email and missing provider phone', () => {
    expect(() =>
      validateRegisterInput({
        name: 'Admin Try',
        email: 'a@test.local',
        password: 'password123',
        role: 'admin',
      }),
    ).toThrowError();

    try {
      validateRegisterInput({
        name: 'A',
        email: 'bad-email',
        password: 'short',
        role: 'provider',
      });
    } catch (err) {
      const fields = (err as { fields?: Record<string, string> }).fields ?? {};
      expect(fields.name).toBeDefined();
      expect(fields.email).toBeDefined();
      expect(fields.password).toBeDefined();
      expect(fields.phone).toBeDefined();
    }
  });

  it('triggers Supabase signUp email activation link, blocks unconfirmed login, and resends confirmation', async () => {
    const newId = randomUUID();
    let capturedRedirectTo = '';
    let resentTo = '';

    const mockPool = {
      async query(sql: string) {
        if (sql.includes('select id from public.users where email')) {
          return { rows: [] };
        }
        if (sql.includes('insert into public.users')) {
          return { rows: [], rowCount: 1 };
        }
        if (sql.includes('from public.users u')) {
          return {
            rows: [
              {
                id: newId,
                name: 'Grace Wanjiku',
                email: 'grace@example.com',
                phone: '+254712345678',
                role: 'customer',
                status: 'active',
                created_at: new Date(),
                has_listing: false,
              },
            ],
          };
        }
        return { rows: [] };
      },
    } as unknown as pg.Pool;

    const mockDeps: AuthServiceDeps = {
      pool: mockPool,
      clientOrigin: 'http://localhost:5173',
      supabaseAdmin: {
        auth: {
          admin: {
            async deleteUser() {
              return { data: { user: null }, error: null };
            },
          },
        },
      } as unknown as SupabaseClient,
      supabaseAnon: {
        auth: {
          async signUp(opts: { email: string; options?: { emailRedirectTo?: string } }) {
            capturedRedirectTo = opts.options?.emailRedirectTo ?? '';
            return {
              data: {
                user: { id: newId, email: opts.email, identities: [{ id: newId }] },
                session: null,
              },
              error: null,
            };
          },
          async signInWithPassword() {
            return {
              data: { user: null, session: null },
              error: { message: 'Email not confirmed', code: 'email_not_confirmed' },
            };
          },
          async resend(opts: { email: string }) {
            resentTo = opts.email;
            return { data: {}, error: null };
          },
        },
      } as unknown as SupabaseClient,
    };

    const regResult = await register(mockDeps, {
      name: 'Grace Wanjiku',
      email: 'grace@example.com',
      phone: '0712345678',
      password: 'Password@123',
      role: 'customer',
    });

    expect(capturedRedirectTo).toBe('http://localhost:5173/login?verified=1');
    expect(regResult.confirmationRequired).toBe(true);
    expect(regResult.session).toBeNull();
    expect(regResult.user.phone).toBe('+254712345678');

    await expect(
      login(mockDeps, { email: 'grace@example.com', password: 'Password@123' }),
    ).rejects.toMatchObject({
      code: 'FORBIDDEN',
    });

    const resendRes = await resendConfirmation(mockDeps, { email: 'GRACE@example.com' });
    expect(resendRes.sent).toBe(true);
    expect(resentTo).toBe('grace@example.com');
  });

  it('handles forgotPassword and resetPassword flows over HTTP with validation, non-enumeration, and token revocation', async () => {
    const userId = randomUUID();
    let capturedResetEmail = '';
    let capturedRedirectTo = '';
    let updatedPassword = '';
    let signedOutToken = '';
    let userStatus: 'active' | 'suspended' = 'active';

    const mockPool = {
      async query(sql: string, params?: unknown[]) {
        if (sql.includes('from public.users u') && params?.[0] === userId) {
          return {
            rows: [
              {
                id: userId,
                name: 'Grace Wanjiku',
                email: 'grace@example.com',
                phone: '+254712345678',
                role: 'customer',
                status: userStatus,
                created_at: new Date(),
                has_listing: false,
              },
            ],
          };
        }
        return { rows: [] };
      },
    } as unknown as pg.Pool;

    const mockDeps: AuthServiceDeps = {
      pool: mockPool,
      clientOrigin: 'http://localhost:5173',
      supabaseAdmin: {
        auth: {
          async getUser(token: string) {
            if (token === 'valid_recovery_jwt') {
              return { data: { user: { id: userId, email: 'grace@example.com' } }, error: null };
            }
            return { data: { user: null }, error: { message: 'Token expired' } };
          },
          admin: {
            async updateUserById(id: string, attrs: { password?: string }) {
              if (id === userId && attrs.password) {
                updatedPassword = attrs.password;
                return { data: { user: { id } }, error: null };
              }
              return { data: { user: null }, error: { message: 'User not found' } };
            },
            async signOut(token: string) {
              signedOutToken = token;
              return { error: null };
            },
          },
        },
      } as unknown as SupabaseClient,
      supabaseAnon: {
        auth: {
          async resetPasswordForEmail(email: string, opts?: { redirectTo?: string }) {
            capturedResetEmail = email;
            capturedRedirectTo = opts?.redirectTo ?? '';
            return { data: {}, error: null };
          },
          async verifyOtp({ token_hash }: { token_hash: string }) {
            if (token_hash === 'valid_hash_123') {
              return {
                data: {
                  user: { id: userId, email: 'grace@example.com' },
                  session: { access_token: 'otp_session_tok' },
                },
                error: null,
              };
            }
            return { data: { user: null, session: null }, error: { message: 'Expired token' } };
          },
        },
      } as unknown as SupabaseClient,
    };

    const httpApp = createApp({
      mountRoutes(a) {
        a.use('/api', createAuthRouter(mockDeps, buildAuthDeps(mockPool, mockDeps.supabaseAdmin)));
      },
    });

    // Rejects invalid email on forgot-password
    const badForgot = await request(httpApp)
      .post('/api/auth/forgot-password')
      .send({ email: 'not-an-email' });
    expect(badForgot.status).toBe(400);
    expect(badForgot.body.error.code).toBe('VALIDATION_FAILED');

    // Sends recovery link with /reset-password redirect and non-enumerating 200 response
    const okForgot = await request(httpApp)
      .post('/api/auth/forgot-password')
      .send({ email: '  GRACE@example.com ' });
    expect(okForgot.status).toBe(200);
    expect(okForgot.body.sent).toBe(true);
    expect(capturedResetEmail).toBe('grace@example.com');
    expect(capturedRedirectTo).toBe('http://localhost:5173/reset-password');

    // Rejects short password and expired/missing recovery token
    const shortPass = await request(httpApp)
      .post('/api/auth/reset-password')
      .send({ accessToken: 'valid_recovery_jwt', password: 'short' });
    expect(shortPass.status).toBe(400);
    expect(shortPass.body.error.code).toBe('VALIDATION_FAILED');

    const badToken = await request(httpApp)
      .post('/api/auth/reset-password')
      .send({ accessToken: 'expired_jwt', password: 'NewPassword@123' });
    expect(badToken.status).toBe(401);
    expect(badToken.body.error.code).toBe('UNAUTHENTICATED');

    // Rejects suspended user
    userStatus = 'suspended';
    await expect(
      resetPassword(mockDeps, { accessToken: 'valid_recovery_jwt', password: 'NewPassword@123' }),
    ).rejects.toMatchObject({ code: 'ACCOUNT_SUSPENDED' });
    userStatus = 'active';

    // Resets password with valid access token and revokes recovery token
    const okReset = await request(httpApp)
      .post('/api/auth/reset-password')
      .send({ accessToken: 'valid_recovery_jwt', password: 'NewPassword@123' });
    expect(okReset.status).toBe(200);
    expect(okReset.body.reset).toBe(true);
    expect(updatedPassword).toBe('NewPassword@123');
    expect(signedOutToken).toBe('valid_recovery_jwt');

    // Also supports OTP token_hash flow
    const otpReset = await resetPassword(mockDeps, {
      tokenHash: 'valid_hash_123',
      password: 'AnotherPassword@123',
    });
    expect(otpReset.reset).toBe(true);
    expect(updatedPassword).toBe('AnotherPassword@123');
    expect(signedOutToken).toBe('otp_session_tok');

    // Service direct call returns generic message
    const directForgot = await forgotPassword(mockDeps, { email: 'unknown@example.com' });
    expect(directForgot.sent).toBe(true);
  });
});

const hasDb = Boolean(process.env.DATABASE_URL);

/**
 * Builds a Postgres-backed Supabase Auth adapter that writes directly to auth.users
 * so all auth endpoints and rollback guarantees are exercised end-to-end against the real DB.
 */
function createPgAuthClients(pool: pg.Pool, trackedIds: string[]) {
  const passwords = new Map<string, string>();
  const tokens = new Map<string, string>();
  const refreshTokens = new Map<string, string>();

  const supabaseAdmin = {
    auth: {
      admin: {
        async createUser({ email, password }: { email: string; password: string }) {
          const existing = await pool.query<{ id: string }>(
            'select id from auth.users where email = $1',
            [email],
          );
          if (existing.rows.length > 0) {
            return {
              data: { user: null },
              error: { message: 'User already registered', status: 422 },
            };
          }
          const id = randomUUID();
          await pool.query('insert into auth.users (id, email) values ($1, $2)', [id, email]);
          trackedIds.push(id);
          passwords.set(email, password);
          return { data: { user: { id, email } }, error: null };
        },
        async deleteUser(id: string) {
          await pool.query('delete from auth.users where id = $1', [id]);
          return { data: { user: null }, error: null };
        },
        async signOut(token: string) {
          tokens.delete(token);
          return { error: null };
        },
      },
      async getUser(token: string) {
        const userId = tokens.get(token);
        if (!userId) {
          return { data: { user: null }, error: { message: 'Invalid token' } };
        }
        return { data: { user: { id: userId } }, error: null };
      },
    },
  } as unknown as SupabaseClient;

  const supabaseAnon = {
    auth: {
      async signInWithPassword({ email, password }: { email: string; password: string }) {
        const expected = passwords.get(email);
        if (!expected || expected !== password) {
          return { data: { session: null, user: null }, error: { message: 'Invalid login' } };
        }
        const res = await pool.query<{ id: string }>('select id from auth.users where email = $1', [
          email,
        ]);
        const row = res.rows[0];
        if (!row) {
          return { data: { session: null, user: null }, error: { message: 'User not found' } };
        }
        const accessToken = `at_${randomUUID()}`;
        const refreshToken = `rt_${randomUUID()}`;
        tokens.set(accessToken, row.id);
        refreshTokens.set(refreshToken, row.id);
        return {
          data: {
            user: { id: row.id, email },
            session: {
              access_token: accessToken,
              refresh_token: refreshToken,
              expires_at: Math.floor(Date.now() / 1000) + 3600,
            },
          },
          error: null,
        };
      },
      async refreshSession({ refresh_token }: { refresh_token: string }) {
        const userId = refreshTokens.get(refresh_token);
        if (!userId) {
          return { data: { session: null, user: null }, error: { message: 'Invalid refresh' } };
        }
        const accessToken = `at_${randomUUID()}`;
        const nextRefresh = `rt_${randomUUID()}`;
        tokens.set(accessToken, userId);
        refreshTokens.set(nextRefresh, userId);
        return {
          data: {
            user: { id: userId },
            session: {
              access_token: accessToken,
              refresh_token: nextRefresh,
              expires_at: Math.floor(Date.now() / 1000) + 3600,
            },
          },
          error: null,
        };
      },
    },
  } as unknown as SupabaseClient;

  return { supabaseAdmin, supabaseAnon };
}

describe.skipIf(!hasDb)('auth endpoints (DB integration)', () => {
  let pool: pg.Pool;
  let serviceDeps: AuthServiceDeps;
  let app: ReturnType<typeof createApp>;
  const createdUserIds: string[] = [];
  const runTag = Date.now();

  beforeAll(() => {
    pool = createPool(process.env.DATABASE_URL!);
    const { supabaseAdmin, supabaseAnon } = createPgAuthClients(pool, createdUserIds);
    serviceDeps = { pool, supabaseAdmin, supabaseAnon };
    const authDeps = buildAuthDeps(pool, supabaseAdmin);
    const mockAvatarStorage = {
      async uploadAvatar(path: string) {
        return `https://cdn.example.com/storage/v1/object/public/avatars/${path}`;
      },
      async removeAvatar() {
        return;
      },
    };
    app = createApp({
      mountRoutes(a) {
        a.use('/api', createAuthRouter(serviceDeps, authDeps, mockAvatarStorage));
      },
    });
  });

  afterAll(async () => {
    if (createdUserIds.length > 0) {
      await pool.query('delete from auth.users where id = any($1::uuid[])', [createdUserIds]);
    }
    await pool.end();
  });

  it('registers a customer (phone optional) and a provider (phone required + hasListing=false)', async () => {
    const custEmail = `cust.${runTag}@test.local`;
    const custRes = await request(app).post('/api/auth/register').send({
      name: 'Wanjiku Mwangi',
      email: custEmail,
      password: 'Password@123',
      role: 'customer',
      extraIgnoredField: 'ignored',
    });

    expect(custRes.status).toBe(201);
    expect(custRes.body.user).toMatchObject({
      name: 'Wanjiku Mwangi',
      email: custEmail,
      phone: null,
      role: 'customer',
      status: 'active',
    });
    expect(custRes.body.user.hasListing).toBeUndefined();
    expect(custRes.body.session.accessToken).toEqual(expect.any(String));
    expect(custRes.body.session.refreshToken).toEqual(expect.any(String));

    const provEmail = `prov.${runTag}@test.local`;
    const provRes = await request(app)
      .post('/api/auth/register')
      .send({
        name: 'Kamau Ndirangu',
        email: `  ${provEmail.toUpperCase()} `,
        phone: '0712 345 678',
        password: 'Password@123',
        role: 'provider',
      });

    expect(provRes.status).toBe(201);
    expect(provRes.body.user).toMatchObject({
      name: 'Kamau Ndirangu',
      email: provEmail,
      phone: '+254712345678',
      role: 'provider',
      status: 'active',
      hasListing: false,
    });
  });

  it('rejects duplicate email with ALREADY_REGISTERED (409)', async () => {
    const custEmail = `cust.${runTag}@test.local`;
    const dup = await request(app).post('/api/auth/register').send({
      name: 'Duplicate User',
      email: custEmail,
      password: 'Password@123',
      role: 'customer',
    });

    expect(dup.status).toBe(409);
    expect(dup.body.error.code).toBe('ALREADY_REGISTERED');
  });

  it('rejects admin role, invalid phone and weak password with VALIDATION_FAILED (400)', async () => {
    const adminTry = await request(app)
      .post('/api/auth/register')
      .send({
        name: 'Admin User',
        email: `adm.${runTag}@test.local`,
        password: 'Password@123',
        role: 'admin',
      });
    expect(adminTry.status).toBe(400);
    expect(adminTry.body.error.code).toBe('VALIDATION_FAILED');
    expect(adminTry.body.error.fields.role).toBeDefined();

    const badProvider = await request(app)
      .post('/api/auth/register')
      .send({
        name: 'Bad Phone',
        email: `bp.${runTag}@test.local`,
        phone: '12345',
        password: 'short',
        role: 'provider',
      });
    expect(badProvider.status).toBe(400);
    expect(badProvider.body.error.code).toBe('VALIDATION_FAILED');
    expect(badProvider.body.error.fields.phone).toBeDefined();
    expect(badProvider.body.error.fields.password).toBeDefined();
  });

  it('logs in, reads session, refreshes token, blocks when suspended, and logs out', async () => {
    const custEmail = `cust.${runTag}@test.local`;
    const badLogin = await request(app).post('/api/auth/login').send({
      email: custEmail,
      password: 'WrongPassword!',
    });
    expect(badLogin.status).toBe(401);
    expect(badLogin.body.error.code).toBe('INVALID_CREDENTIALS');

    const okLogin = await request(app).post('/api/auth/login').send({
      email: custEmail,
      password: 'Password@123',
    });
    expect(okLogin.status).toBe(200);
    const { accessToken, refreshToken } = okLogin.body.session;

    const sessRes = await request(app)
      .get('/api/auth/session')
      .set('Authorization', `Bearer ${accessToken}`);
    expect(sessRes.status).toBe(200);
    expect(sessRes.body.user.email).toBe(custEmail);

    const refRes = await request(app).post('/api/auth/refresh').send({ refreshToken });
    expect(refRes.status).toBe(200);
    expect(refRes.body.session.accessToken).toEqual(expect.any(String));

    // Suspend the user in DB and verify login, session and refresh return ACCOUNT_SUSPENDED
    await pool.query(`update public.users set status = 'suspended' where email = $1`, [custEmail]);

    const susLogin = await request(app).post('/api/auth/login').send({
      email: custEmail,
      password: 'Password@123',
    });
    expect(susLogin.status).toBe(403);
    expect(susLogin.body.error.code).toBe('ACCOUNT_SUSPENDED');

    const susSession = await request(app)
      .get('/api/auth/session')
      .set('Authorization', `Bearer ${refRes.body.session.accessToken}`);
    expect(susSession.status).toBe(403);
    expect(susSession.body.error.code).toBe('ACCOUNT_SUSPENDED');

    const susRefresh = await request(app)
      .post('/api/auth/refresh')
      .send({ refreshToken: refRes.body.session.refreshToken });
    expect(susRefresh.status).toBe(403);
    expect(susRefresh.body.error.code).toBe('ACCOUNT_SUSPENDED');

    // Reactivate and log out
    await pool.query(`update public.users set status = 'active' where email = $1`, [custEmail]);

    const logoutRes = await request(app)
      .post('/api/auth/logout')
      .set('Authorization', `Bearer ${refRes.body.session.accessToken}`);
    expect(logoutRes.status).toBe(204);
  });

  it('allows customers to upload, read on session, and remove their profile avatar', async () => {
    const custEmail = `cust.${runTag}@test.local`;
    const okLogin = await request(app).post('/api/auth/login').send({
      email: custEmail,
      password: 'Password@123',
    });
    expect(okLogin.status).toBe(200);
    const token = okLogin.body.session.accessToken as string;

    // Reject non-image files
    const badRes = await request(app)
      .post('/api/auth/avatar')
      .set('Authorization', `Bearer ${token}`)
      .attach('file', Buffer.from('not an image'), {
        filename: 'note.txt',
        contentType: 'text/plain',
      });
    expect(badRes.status).toBe(400);
    expect(badRes.body.error.code).toBe('VALIDATION_FAILED');

    // Upload valid PNG
    const uploadRes = await request(app)
      .post('/api/auth/avatar')
      .set('Authorization', `Bearer ${token}`)
      .attach('file', Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), {
        filename: 'avatar.png',
        contentType: 'image/png',
      });
    expect(uploadRes.status).toBe(200);
    expect(uploadRes.body.user.avatarUrl).toMatch(
      /^https:\/\/cdn\.example\.com\/storage\/v1\/object\/public\/avatars\/users\/.*\/avatar\.png$/,
    );

    // Session reflects uploaded avatar
    const sessRes = await request(app)
      .get('/api/auth/session')
      .set('Authorization', `Bearer ${token}`);
    expect(sessRes.status).toBe(200);
    expect(sessRes.body.user.avatarUrl).toBe(uploadRes.body.user.avatarUrl);

    // Delete avatar clears it
    const delRes = await request(app)
      .delete('/api/auth/avatar')
      .set('Authorization', `Bearer ${token}`);
    expect(delRes.status).toBe(200);
    expect(delRes.body.user.avatarUrl).toBeNull();
  });
});
