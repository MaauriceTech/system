import 'dotenv/config';
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import type pg from 'pg';
import { createApp } from '../src/app.js';
import { createPool } from '../src/db/pool.js';
import type { AuthDeps, AuthUser } from '../src/middleware/auth.js';
import { createAdminUserRouter } from '../src/routes/adminUsers.js';
import { createTestUser, createTestProfile, cleanupTestUsers } from './factories.js';

const hasDb = Boolean(process.env.DATABASE_URL);

describe.skipIf(!hasDb)('admin users & suspension (T-2.2)', () => {
  let pool: pg.Pool;
  let app: ReturnType<typeof createApp>;
  const createdIds: string[] = [];

  let admin1Id: string;
  let admin2Id: string;
  let customerId: string;
  let providerId: string;

  beforeAll(async () => {
    pool = createPool(process.env.DATABASE_URL!);
    const a1 = await createTestUser(pool, { role: 'admin', label: 'admin1' });
    admin1Id = a1.id;
    createdIds.push(a1.id);

    const a2 = await createTestUser(pool, { role: 'admin', label: 'admin2' });
    admin2Id = a2.id;
    createdIds.push(a2.id);

    const c1 = await createTestUser(pool, { role: 'customer', label: 'cust1' });
    customerId = c1.id;
    createdIds.push(c1.id);

    const p1 = await createTestUser(pool, { role: 'provider', label: 'prov1', phone: '+254712345678' });
    providerId = p1.id;
    createdIds.push(p1.id);

    const authDeps: AuthDeps = {
      verifyToken: async (token) => (createdIds.includes(token) ? token : null),
      loadUser: async (id) => {
        const res = await pool.query<AuthUser>(
          'select id, name, email, role, status from public.users where id = $1',
          [id],
        );
        return res.rows[0] ?? null;
      },
    };

    app = createApp({
      mountRoutes(a) {
        a.use('/api', createAdminUserRouter(pool, authDeps));
      },
    });
  });

  afterAll(async () => {
    await cleanupTestUsers(pool, createdIds);
    await pool.end();
  });

  it('enforces authorization matrix: guest 401, customer/provider 403, admin 200', async () => {
    const guest = await request(app).get('/api/admin/users');
    expect(guest.status).toBe(401);
    expect(guest.body.error.code).toBe('UNAUTHENTICATED');

    const cust = await request(app)
      .get('/api/admin/users')
      .set('Authorization', `Bearer ${customerId}`);
    expect(cust.status).toBe(403);
    expect(cust.body.error.code).toBe('FORBIDDEN');

    const prov = await request(app)
      .get('/api/admin/users')
      .set('Authorization', `Bearer ${providerId}`);
    expect(prov.status).toBe(403);
    expect(prov.body.error.code).toBe('FORBIDDEN');

    const adm = await request(app)
      .get('/api/admin/users')
      .set('Authorization', `Bearer ${admin1Id}`);
    expect(adm.status).toBe(200);
    expect(Array.isArray(adm.body)).toBe(true);
    const found = adm.body.find((u: { id: string }) => u.id === providerId);
    expect(found).toMatchObject({
      id: providerId,
      phone: '+254712345678',
      role: 'provider',
      status: 'active',
    });
    expect(found.createdAt).toEqual(expect.any(String));
  });

  it('tells the admin where each runner stands: ID check, listing and strike pause', async () => {
    // A runner who signed up and is still waiting for the ID check (no listing yet).
    const waiting = await createTestUser(pool, { role: 'provider', label: 'idwait', idCheck: 'none' });
    createdIds.push(waiting.id);
    await pool.query(
      `insert into public.provider_id_checks
         (user_id, status, legacy, id_type, id_number, front_path, back_path, selfie_path, submitted_at)
       values ($1, 'pending', false, 'national_id', 'AB123456', 'f', 'b', 's', now())`,
      [waiting.id],
    );
    // A listed runner hidden by strikes until next week.
    const paused = await createTestUser(pool, { role: 'provider', label: 'paused' });
    createdIds.push(paused.id);
    await createTestProfile(pool, paused.id, { isAvailable: true });
    await pool.query(
      `update public.provider_profiles set strike_paused_until = now() + interval '7 days' where user_id = $1`,
      [paused.id],
    );
    // A listed runner in good standing.
    const fine = await createTestUser(pool, { role: 'provider', label: 'fine' });
    createdIds.push(fine.id);
    await createTestProfile(pool, fine.id, { isAvailable: true });

    const res = await request(app)
      .get('/api/admin/users')
      .set('Authorization', `Bearer ${admin1Id}`);
    expect(res.status).toBe(200);
    const byId = (id: string) => res.body.find((u: { id: string }) => u.id === id);

    expect(byId(waiting.id)).toMatchObject({ hasListing: false, idCheck: 'pending', providerProfile: null });
    expect(byId(paused.id)).toMatchObject({
      hasListing: true,
      idCheck: 'approved',
      providerProfile: { isAvailable: true, strikePaused: true },
    });
    expect(byId(fine.id).providerProfile.strikePaused).toBe(false);
    expect(byId(customerId).idCheck).toBeUndefined();
  });

  it('suspends and reactivates a user, and blocks suspended callers immediately', async () => {
    const suspendRes = await request(app)
      .patch(`/api/admin/users/${customerId}/status`)
      .set('Authorization', `Bearer ${admin1Id}`)
      .send({ status: 'suspended' });

    expect(suspendRes.status).toBe(200);
    expect(suspendRes.body).toMatchObject({
      id: customerId,
      status: 'suspended',
    });

    // Suspended user's token stops working immediately with ACCOUNT_SUSPENDED
    const blockedCall = await request(app)
      .get('/api/admin/users')
      .set('Authorization', `Bearer ${customerId}`);
    expect(blockedCall.status).toBe(403);
    expect(blockedCall.body.error.code).toBe('ACCOUNT_SUSPENDED');

    // Reactivate
    const activateRes = await request(app)
      .patch(`/api/admin/users/${customerId}/status`)
      .set('Authorization', `Bearer ${admin1Id}`)
      .send({ status: 'active' });

    expect(activateRes.status).toBe(200);
    expect(activateRes.body.status).toBe('active');
  });

  it('forbids an admin from suspending themselves or another admin (403 FORBIDDEN)', async () => {
    const selfRes = await request(app)
      .patch(`/api/admin/users/${admin1Id}/status`)
      .set('Authorization', `Bearer ${admin1Id}`)
      .send({ status: 'suspended' });
    expect(selfRes.status).toBe(403);
    expect(selfRes.body.error.code).toBe('FORBIDDEN');

    const otherAdminRes = await request(app)
      .patch(`/api/admin/users/${admin2Id}/status`)
      .set('Authorization', `Bearer ${admin1Id}`)
      .send({ status: 'suspended' });
    expect(otherAdminRes.status).toBe(403);
    expect(otherAdminRes.body.error.code).toBe('FORBIDDEN');
  });

  it('returns 404 NOT_FOUND for unknown user and 400 VALIDATION_FAILED for bad status', async () => {
    const unknownId = randomUUID();
    const notFound = await request(app)
      .patch(`/api/admin/users/${unknownId}/status`)
      .set('Authorization', `Bearer ${admin1Id}`)
      .send({ status: 'suspended' });
    expect(notFound.status).toBe(404);
    expect(notFound.body.error.code).toBe('NOT_FOUND');

    const badStatus = await request(app)
      .patch(`/api/admin/users/${customerId}/status`)
      .set('Authorization', `Bearer ${admin1Id}`)
      .send({ status: 'banned' });
    expect(badStatus.status).toBe(400);
    expect(badStatus.body.error.code).toBe('VALIDATION_FAILED');
    expect(badStatus.body.error.fields.status).toBeDefined();
  });
});
