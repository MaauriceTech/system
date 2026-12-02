import 'dotenv/config';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import type pg from 'pg';
import { createApp } from '../src/app.js';
import { createPool } from '../src/db/pool.js';
import { sanitizeLoggedUrl } from '../src/lib/logger.js';
import type { AuthDeps, AuthUser, Role } from '../src/middleware/auth.js';
import { createAdminUserRouter } from '../src/routes/adminUsers.js';
import { createCommissionRouter } from '../src/routes/commissions.js';
import { createErrandRouter } from '../src/routes/errands.js';
import { createNotificationRouter } from '../src/routes/notifications.js';
import { createProviderRouter } from '../src/routes/providers.js';
import { createStatsRouter } from '../src/routes/stats.js';
import { createTrustRouter } from '../src/routes/trust.js';
import { processDarajaCallback } from '../src/services/commissionService.js';
import {
  buildSyntheticCallbackBody,
  createDarajaService,
  type DarajaService,
} from '../src/services/darajaService.js';
import type { ProofStorageAdapter } from '../src/services/errandService.js';
import { createTestUser, cleanupTestUsers } from './factories.js';

describe('Phase 10 security unit checks: URL token sanitization & global rate limiter (T-10.1)', () => {
  it('redacts Daraja callback secret token and strips query parameters from logged URLs', () => {
    expect(sanitizeLoggedUrl('/api/daraja/callback/my-secret-token-123?foo=bar')).toBe(
      '/api/daraja/callback/[hidden]',
    );
    expect(sanitizeLoggedUrl('/api/providers?serviceType=Shopping&area=Nyeri%20CBD')).toBe(
      '/api/providers',
    );
  });

  it('enforces helmet headers, CORS origin restriction, and global rate limiting', async () => {
    const app = createApp({
      clientOrigin: 'http://localhost:5173',
      rateLimitMax: 3,
    });

    const r1 = await request(app).get('/api/health').set('Origin', 'http://localhost:5173');
    expect(r1.status).toBe(200);
    expect(r1.headers['x-content-type-options']).toBe('nosniff');
    expect(r1.headers['access-control-allow-origin']).toBe('http://localhost:5173');

    // Disallowed origin gets no access-control-allow-origin header
    const r2 = await request(app).get('/api/health').set('Origin', 'https://evil.example.com');
    expect(r2.status).toBe(200);
    expect(r2.headers['access-control-allow-origin']).toBeUndefined();

    const r3 = await request(app).get('/api/health');
    expect(r3.status).toBe(200);

    // 4th request exceeds rateLimitMax = 3 -> 429
    const r4 = await request(app).get('/api/health');
    expect(r4.status).toBe(429);
    expect(r4.body.error.code).toBe('VALIDATION_FAILED');
  });
});

const hasDb = Boolean(process.env.DATABASE_URL);

describe.skipIf(!hasDb)(
  'Phase 10: Concurrency guarantees & full authorization sweep (T-10.2)',
  () => {
    let pool: pg.Pool;
    let app: ReturnType<typeof createApp>;
    let darajaService: DarajaService;
    const callbackToken = 'p10-callback-secret';
    const createdUserIds: string[] = [];

    let adminId: string;
    let customer1Id: string;
    let customer2Id: string;
    let nonPartyCustomerId: string;
    let provider1Id: string;
    let nonPartyProviderId: string;

    const noopStorage: ProofStorageAdapter = {
      async uploadProof() {},
      async createSignedProofUrl(p) {
        return `https://signed.example.com/${p}`;
      },
    };

    async function seedUser(
      role: Role,
      label: string,
      phone: string | null = null,
    ): Promise<string> {
      const u = await createTestUser(pool, { role, label, phone, name: `Name ${label}` });
      createdUserIds.push(u.id);
      return u.id;
    }

    beforeAll(async () => {
      pool = createPool(process.env.DATABASE_URL!);
      adminId = await seedUser('admin', 'p10adm');
      customer1Id = await seedUser('customer', 'p10cust1');
      customer2Id = await seedUser('customer', 'p10cust2');
      nonPartyCustomerId = await seedUser('customer', 'p10cust3');
      provider1Id = await seedUser('provider', 'p10prov1', '+254719000001');
      nonPartyProviderId = await seedUser('provider', 'p10prov2', '+254719000002');

      await pool.query(
        `insert into public.provider_profiles (
           user_id, service_type, area, price, express_fee,
           is_available, express_eligible, accepts_express,
           commission_owed, commission_blocked, rating, rating_count, completed_count
         )
         values
           ($1, 'Shopping', 'Nyeri CBD', 300, 400, true, true, true, 200, false, 4.5, 6, 5),
           ($2, 'Delivery', 'Othaya', 250, 350, true, false, false, 0, false, 0, 0, 0)`,
        [provider1Id, nonPartyProviderId],
      );

      darajaService = createDarajaService({
        mode: 'mock',
        pool,
        initialMockDelayMs: 60_000,
        onCallback: async (body) => {
          await processDarajaCallback(pool, body, darajaService);
        },
      });

      const authDeps: AuthDeps = {
        verifyToken: async (token) => (createdUserIds.includes(token) ? token : null),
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
          a.use('/api', createProviderRouter(pool, authDeps));
          a.use('/api', createErrandRouter(pool, authDeps, noopStorage));
          a.use('/api', createNotificationRouter(pool, authDeps));
          a.use('/api', createTrustRouter(pool, authDeps));
          a.use('/api', createCommissionRouter(pool, authDeps, darajaService, callbackToken));
          a.use('/api', createStatsRouter(pool, authDeps, noopStorage));
        },
      });
    });

    afterAll(async () => {
      await cleanupTestUsers(pool, createdUserIds);
      await pool.end();
    });

    it('Concurrency 1: two simultaneous confirms of one completed errand confirm once and add commission once', async () => {
      const errandRes = await pool.query<{ id: string }>(
        `insert into public.errands (
           customer_id, provider_id, service_type, area, urgency,
           description, status, service_fee, completed_at
         )
         values ($1, $2, 'Shopping', 'Nyeri CBD', 'standard',
                 'Concurrent confirmation test errand', 'completed', 350, now())
         returning id`,
        [customer1Id, provider1Id],
      );
      const errandId = errandRes.rows[0]!.id;

      const beforeProf = await pool.query<{
        commission_owed: number;
        completed_count: number;
      }>(
        'select commission_owed, completed_count from public.provider_profiles where user_id = $1',
        [provider1Id],
      );

      // Fire two simultaneous confirm requests
      const [res1, res2] = await Promise.all([
        request(app)
          .post(`/api/errands/${errandId}/status`)
          .set('Authorization', `Bearer ${customer1Id}`)
          .send({ action: 'confirm' }),
        request(app)
          .post(`/api/errands/${errandId}/status`)
          .set('Authorization', `Bearer ${customer1Id}`)
          .send({ action: 'confirm' }),
      ]);

      const statuses = [res1.status, res2.status].sort();
      expect(statuses).toEqual([200, 409]);

      const afterProf = await pool.query<{
        commission_owed: number;
        completed_count: number;
      }>(
        'select commission_owed, completed_count from public.provider_profiles where user_id = $1',
        [provider1Id],
      );
      // Commission on 350 is 35 -> added ONCE, completed_count incremented ONCE
      expect(afterProf.rows[0]!.commission_owed).toBe(beforeProf.rows[0]!.commission_owed + 35);
      expect(afterProf.rows[0]!.completed_count).toBe(beforeProf.rows[0]!.completed_count + 1);

      const txCount = await pool.query<{ count: number }>(
        'select count(*)::int as count from public.transactions where errand_id = $1',
        [errandId],
      );
      expect(txCount.rows[0]!.count).toBe(1);
    });

    it('Concurrency 2: two customers selecting the same provider while they go unavailable serialize via row lock', async () => {
      // Mark provider unavailable while two customers attempt to create errands
      await request(app)
        .patch('/api/provider/availability')
        .set('Authorization', `Bearer ${provider1Id}`)
        .send({ isAvailable: false });

      const [c1Res, c2Res] = await Promise.all([
        request(app).post('/api/errands').set('Authorization', `Bearer ${customer1Id}`).send({
          providerId: provider1Id,
          serviceType: 'Shopping',
          area: 'Nyeri CBD',
          urgency: 'standard',
          description: 'Customer 1 selecting unavailable provider concurrently.',
        }),
        request(app).post('/api/errands').set('Authorization', `Bearer ${customer2Id}`).send({
          providerId: provider1Id,
          serviceType: 'Shopping',
          area: 'Nyeri CBD',
          urgency: 'standard',
          description: 'Customer 2 selecting unavailable provider concurrently.',
        }),
      ]);

      expect(c1Res.status).toBe(409);
      expect(c1Res.body.error.code).toBe('PROVIDER_NO_LONGER_AVAILABLE');
      expect(c2Res.status).toBe(409);
      expect(c2Res.body.error.code).toBe('PROVIDER_NO_LONGER_AVAILABLE');

      // Turn availability back on and verify both customers can create simultaneous requests safely
      await request(app)
        .patch('/api/provider/availability')
        .set('Authorization', `Bearer ${provider1Id}`)
        .send({ isAvailable: true });

      const [ok1, ok2] = await Promise.all([
        request(app).post('/api/errands').set('Authorization', `Bearer ${customer1Id}`).send({
          providerId: provider1Id,
          serviceType: 'Shopping',
          area: 'Nyeri CBD',
          urgency: 'standard',
          description: 'Customer 1 selecting available provider concurrently.',
        }),
        request(app).post('/api/errands').set('Authorization', `Bearer ${customer2Id}`).send({
          providerId: provider1Id,
          serviceType: 'Shopping',
          area: 'Nyeri CBD',
          urgency: 'standard',
          description: 'Customer 2 selecting available provider concurrently.',
        }),
      ]);
      expect(ok1.status).toBe(201);
      expect(ok2.status).toBe(201);
    });

    it('Concurrency 3: two simultaneous Daraja callbacks for the same payment reduce commission_owed only once', async () => {
      const payInit = await request(app)
        .post('/api/provider/commission/pay')
        .set('Authorization', `Bearer ${provider1Id}`)
        .send({ amount: 100 });
      expect(payInit.status).toBe(202);

      const payRow = await pool.query<{ checkout_request_id: string }>(
        'select checkout_request_id from public.commission_payments where id = $1',
        [payInit.body.payment.id],
      );
      const checkoutRequestId = payRow.rows[0]!.checkout_request_id;

      const beforeOwed = await pool.query<{ commission_owed: number }>(
        'select commission_owed from public.provider_profiles where user_id = $1',
        [provider1Id],
      );

      const payload = buildSyntheticCallbackBody({
        checkoutRequestId,
        merchantRequestId: 'mr_concurrent_test',
        amount: 100,
        phone: '+254719000001',
        outcome: 'success',
        mpesaReceipt: 'QJKCONC001',
      });

      const [cb1, cb2] = await Promise.all([
        request(app).post(`/api/daraja/callback/${callbackToken}`).send(payload),
        request(app).post(`/api/daraja/callback/${callbackToken}`).send(payload),
      ]);

      expect(cb1.status).toBe(200);
      expect(cb2.status).toBe(200);

      const afterOwed = await pool.query<{ commission_owed: number }>(
        'select commission_owed from public.provider_profiles where user_id = $1',
        [provider1Id],
      );
      expect(afterOwed.rows[0]!.commission_owed).toBe(beforeOwed.rows[0]!.commission_owed - 100);
    });

    it('Authorization sweep: enforces guest 401, role 403 matrix, NOT_FOUND for another user errand, and FORBIDDEN for chat', async () => {
      // Create an accepted errand between customer1 and provider1
      const errandRes = await pool.query<{ id: string }>(
        `insert into public.errands (
           customer_id, provider_id, service_type, area, urgency,
           description, status, service_fee
         )
         values ($1, $2, 'Shopping', 'Nyeri CBD', 'standard',
                 'Auth matrix test errand', 'accepted', 300)
         returning id`,
        [customer1Id, provider1Id],
      );
      const errandId = errandRes.rows[0]!.id;

      // 1. Guest gets 401 on protected routes
      expect((await request(app).get('/api/providers')).status).toBe(401);
      expect((await request(app).get('/api/provider/stats')).status).toBe(401);
      expect((await request(app).get('/api/admin/stats')).status).toBe(401);

      // 2. Customer gets 403 on provider and admin routes
      expect(
        (
          await request(app)
            .get('/api/provider/stats')
            .set('Authorization', `Bearer ${customer1Id}`)
        ).status,
      ).toBe(403);
      expect(
        (
          await request(app)
            .get('/api/provider/commission')
            .set('Authorization', `Bearer ${customer1Id}`)
        ).status,
      ).toBe(403);
      expect(
        (await request(app).get('/api/admin/stats').set('Authorization', `Bearer ${customer1Id}`))
          .status,
      ).toBe(403);
      expect(
        (await request(app).get('/api/admin/errands').set('Authorization', `Bearer ${customer1Id}`))
          .status,
      ).toBe(403);

      // 3. Provider gets 403 on customer and admin routes
      expect(
        (await request(app).get('/api/providers').set('Authorization', `Bearer ${provider1Id}`))
          .status,
      ).toBe(403);
      expect(
        (
          await request(app)
            .post('/api/matches')
            .set('Authorization', `Bearer ${provider1Id}`)
            .send({ serviceType: 'Shopping', area: 'Nyeri CBD', urgency: 'standard' })
        ).status,
      ).toBe(403);
      expect(
        (await request(app).get('/api/admin/users').set('Authorization', `Bearer ${provider1Id}`))
          .status,
      ).toBe(403);

      // 4. Another user's errand returns 404 NOT_FOUND on GET /api/errands/:id and status update
      expect(
        (
          await request(app)
            .get(`/api/errands/${errandId}`)
            .set('Authorization', `Bearer ${nonPartyCustomerId}`)
        ).status,
      ).toBe(404);
      expect(
        (
          await request(app)
            .get(`/api/errands/${errandId}`)
            .set('Authorization', `Bearer ${nonPartyProviderId}`)
        ).status,
      ).toBe(404);

      // Admin CAN read GET /api/errands/:id (200)
      expect(
        (
          await request(app)
            .get(`/api/errands/${errandId}`)
            .set('Authorization', `Bearer ${adminId}`)
        ).status,
      ).toBe(200);

      // 5. Chat messages return 403 FORBIDDEN for non-parties AND admins
      expect(
        (
          await request(app)
            .get(`/api/errands/${errandId}/messages`)
            .set('Authorization', `Bearer ${nonPartyCustomerId}`)
        ).status,
      ).toBe(403);
      expect(
        (
          await request(app)
            .get(`/api/errands/${errandId}/messages`)
            .set('Authorization', `Bearer ${adminId}`)
        ).status,
      ).toBe(403);
    });
  },
);
