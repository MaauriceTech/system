import 'dotenv/config';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import type pg from 'pg';
import { createApp } from '../src/app.js';
import { createPool } from '../src/db/pool.js';
import type { AuthDeps, AuthUser, Role } from '../src/middleware/auth.js';
import { createStatsRouter } from '../src/routes/stats.js';
import { getLast8WeekStarts, getNairobiMondayDateString } from '../src/services/statsService.js';
import { createTestUser, cleanupTestUsers } from './factories.js';

describe('Phase 8 pure unit rules: Africa/Nairobi Monday week grouping', () => {
  it('computes Monday YYYY-MM-DD in Africa/Nairobi time across UTC midnight boundaries', () => {
    // 2026-11-16 00:30 EAT (Monday in Nairobi, Sunday 21:30 UTC) -> Monday 2026-11-16
    expect(getNairobiMondayDateString(new Date('2026-11-15T21:30:00.000Z'))).toBe('2026-11-16');

    // 2026-11-15 23:30 EAT (Sunday in Nairobi, Sunday 20:30 UTC) -> Monday 2026-11-09
    expect(getNairobiMondayDateString(new Date('2026-11-15T20:30:00.000Z'))).toBe('2026-11-09');
  });

  it('returns 8 consecutive Monday weekStarts ending with the current week', () => {
    const now = new Date('2026-11-18T09:00:00.000Z'); // Wednesday in week starting 2026-11-16
    const weeks = getLast8WeekStarts(now);
    expect(weeks).toEqual([
      '2026-09-28',
      '2026-10-05',
      '2026-10-12',
      '2026-10-19',
      '2026-10-26',
      '2026-11-02',
      '2026-11-09',
      '2026-11-16',
    ]);
  });
});

const hasDb = Boolean(process.env.DATABASE_URL);

describe.skipIf(!hasDb)(
  'Phase 8: Provider stats, admin stats, and admin errands list (T-8.1 & T-8.2)',
  () => {
    let pool: pg.Pool;
    let app: ReturnType<typeof createApp>;
    const createdUserIds: string[] = [];
    const runTag = Date.now();

    let adminId: string;
    let customerId: string;
    let provider1Id: string;
    let providerNoListingId: string;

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

      adminId = await seedUser('admin', 'p8adm');
      customerId = await seedUser('customer', 'p8cust');
      provider1Id = await seedUser('provider', 'p8prov1', '+254718000001');
      providerNoListingId = await seedUser('provider', 'p8provnolist', '+254718000002');

      await pool.query(
        `insert into public.provider_profiles (
           user_id, service_type, area, price, express_fee,
           is_available, express_eligible, accepts_express,
           commission_owed, commission_blocked, rating, rating_count, completed_count
         )
         values ($1, 'Shopping', 'Nyeri CBD', 300, 400, true, true, true, 65, false, 4.5, 2, 1)`,
        [provider1Id],
      );

      const now = new Date();
      const twoWeeksAgoIso = new Date(now.getTime() - 14 * 86_400_000).toISOString();
      const completed49hAgoIso = new Date(now.getTime() - 49 * 3_600_000).toISOString();
      const future24hIso = new Date(now.getTime() + 24 * 3_600_000).toISOString();
      const future48hIso = new Date(now.getTime() + 48 * 3_600_000).toISOString();
      const past2hIso = new Date(now.getTime() - 2 * 3_600_000).toISOString();

      // 1. Confirmed errand from 2 weeks ago (fee 350 -> commission 35, earnings 315)
      const confirmedErrandRes = await pool.query<{ id: string }>(
        `insert into public.errands (
           customer_id, provider_id, service_type, area, urgency,
           description, status, service_fee, commission_amount, completed_at, created_at, updated_at
         )
         values ($1, $2, 'Shopping', 'Nyeri CBD', 'standard',
                 'Confirmed shopping errand two weeks ago', 'confirmed', 350, 35, $3, $3, $3)
         returning id`,
        [customerId, provider1Id, twoWeeksAgoIso],
      );
      const confirmedErrandId = confirmedErrandRes.rows[0]!.id;

      await pool.query(
        `insert into public.transactions (errand_id, service_fee, commission_amount, provider_earnings, created_at)
         values ($1, 350, 35, 315, $2)`,
        [confirmedErrandId, twoWeeksAgoIso],
      );

      await pool.query(
        `insert into public.ratings (errand_id, customer_id, provider_id, score, comment, created_at)
         values ($1, $2, $3, 5, 'Great work!', $4)`,
        [confirmedErrandId, customerId, provider1Id, twoWeeksAgoIso],
      );

      // 2. Completed errand 49 hours ago -> should be auto-confirmed on stats read! (fee 225 -> commission 23, earnings 202)
      await pool.query(
        `insert into public.errands (
           customer_id, provider_id, service_type, area, urgency,
           description, status, service_fee, completed_at, created_at, updated_at
         )
         values ($1, $2, 'Shopping', 'Nyeri CBD', 'standard',
                 'Completed shopping errand 49h ago due for auto-confirm', 'completed', 225, $3, $3, $3)`,
        [customerId, provider1Id, completed49hAgoIso],
      );

      // 3. Two accepted scheduled errands in the future (48h and 24h ahead) + one in the past (2h ago)
      await pool.query(
        `insert into public.errands (
           customer_id, provider_id, service_type, area, urgency, scheduled_for,
           description, status, service_fee, created_at, updated_at
         )
         values
           ($1, $2, 'Shopping', 'Nyeri CBD', 'scheduled', $3, 'Scheduled errand 48h ahead', 'accepted', 300, $6, $6),
           ($1, $2, 'Delivery', 'Karatina', 'scheduled', $4, 'Scheduled errand 24h ahead', 'accepted', 300, $6, $6),
           ($1, $2, 'Queueing', 'Othaya', 'scheduled', $5, 'Past scheduled errand 2h ago', 'accepted', 300, $6, $6)`,
        [customerId, provider1Id, future48hIso, future24hIso, past2hIso, now.toISOString()],
      );

      // 4. One rejected errand and one pending errand (should NOT count in errandsPerWeek)
      await pool.query(
        `insert into public.errands (
           customer_id, provider_id, service_type, area, urgency,
           description, status, service_fee, created_at, updated_at
         )
         values
           ($1, $2, 'Shopping', 'Nyeri CBD', 'standard', 'Rejected errand request', 'rejected', 300, $3, $3),
           ($1, $2, 'Shopping', 'Nyeri CBD', 'standard', 'Pending errand request', 'pending', 300, $3, $3)`,
        [customerId, provider1Id, now.toISOString()],
      );

      // 5. One successful commission payment of KES 150
      await pool.query(
        `insert into public.commission_payments (
           provider_id, amount, phone, checkout_request_id, status, mpesa_receipt, created_at, completed_at
         )
         values ($1, 150, '+254718000001', $2, 'success', 'QJK881122', $3, $3)`,
        [provider1Id, `ws_CO_p8_${runTag}`, now.toISOString()],
      );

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
          a.use('/api', createStatsRouter(pool, authDeps));
        },
      });
    });

    afterAll(async () => {
      await cleanupTestUsers(pool, createdUserIds);
      await pool.end();
    });

    it('T-8.1: GET /api/provider/stats enforces role/profile checks, runs autoConfirmDue(), and returns 8 zero-filled weeks + upcoming commitments', async () => {
      const guestRes = await request(app).get('/api/provider/stats');
      expect(guestRes.status).toBe(401);

      const custRes = await request(app)
        .get('/api/provider/stats')
        .set('Authorization', `Bearer ${customerId}`);
      expect(custRes.status).toBe(403);

      const noListingRes = await request(app)
        .get('/api/provider/stats')
        .set('Authorization', `Bearer ${providerNoListingId}`);
      expect(noListingRes.status).toBe(404);
      expect(noListingRes.body.error.code).toBe('NOT_FOUND');

      const res = await request(app)
        .get('/api/provider/stats')
        .set('Authorization', `Bearer ${provider1Id}`);
      expect(res.status).toBe(200);

      // 8 zero-filled weeks for errandsPerWeek and netEarningsPerWeek
      expect(res.body.errandsPerWeek).toHaveLength(8);
      expect(res.body.netEarningsPerWeek).toHaveLength(8);
      for (const item of res.body.errandsPerWeek) {
        expect(item.weekStart).toMatch(/^\d{4}-\d{2}-\d{2}$/);
        expect(typeof item.count).toBe('number');
      }

      // Total accepted-or-later errands across the 8 weeks = 5
      // (1 confirmed 2w ago + 1 auto-confirmed 49h ago + 3 accepted scheduled; rejected & pending excluded)
      const totalAcceptedOrLater = (
        res.body.errandsPerWeek as { weekStart: string; count: number }[]
      ).reduce((sum, w) => sum + w.count, 0);
      expect(totalAcceptedOrLater).toBe(5);

      // Total net earnings across the 8 weeks = 315 (from 2w ago) + 202 (from 49h ago auto-confirmed!) = 517
      const totalNetEarnings = (
        res.body.netEarningsPerWeek as { weekStart: string; amount: number }[]
      ).reduce((sum, w) => sum + w.amount, 0);
      expect(totalNetEarnings).toBe(517);

      // Rating distribution for scores 1..5
      expect(res.body.ratingDistribution).toEqual([
        { score: 1, count: 0 },
        { score: 2, count: 0 },
        { score: 3, count: 0 },
        { score: 4, count: 0 },
        { score: 5, count: 1 },
      ]);

      // Upcoming commitments: only the 2 future accepted scheduled errands, sorted ascending by scheduledFor
      expect(res.body.upcomingCommitments).toHaveLength(2);
      expect(res.body.upcomingCommitments[0].area).toBe('Karatina'); // 24h ahead comes before 48h ahead
      expect(res.body.upcomingCommitments[1].area).toBe('Nyeri CBD');
      expect(res.body.upcomingCommitments[0].customerName).toBe('Name p8cust');
    });

    it('T-8.2: GET /api/admin/errands and GET /api/admin/stats return platform-wide errands and stats for admins only', async () => {
      const nonAdminErrands = await request(app)
        .get('/api/admin/errands')
        .set('Authorization', `Bearer ${provider1Id}`);
      expect(nonAdminErrands.status).toBe(403);

      const nonAdminStats = await request(app)
        .get('/api/admin/stats')
        .set('Authorization', `Bearer ${customerId}`);
      expect(nonAdminStats.status).toBe(403);

      // GET /api/admin/errands
      const errandsRes = await request(app)
        .get('/api/admin/errands')
        .set('Authorization', `Bearer ${adminId}`);
      expect(errandsRes.status).toBe(200);
      expect(Array.isArray(errandsRes.body)).toBe(true);
      expect(errandsRes.body.length).toBeGreaterThanOrEqual(7);
      expect(errandsRes.body[0]).toHaveProperty('isUnresponsive');
      expect(errandsRes.body[0]).toHaveProperty('allowedActions');
      expect(errandsRes.body[0].canRate).toBe(false);

      // GET /api/admin/stats
      const statsRes = await request(app)
        .get('/api/admin/stats')
        .set('Authorization', `Bearer ${adminId}`);
      expect(statsRes.status).toBe(200);

      expect(statsRes.body.totals.errands).toBeGreaterThanOrEqual(7);
      expect(statsRes.body.totals.providers).toBeGreaterThanOrEqual(1);
      expect(statsRes.body.totals.customers).toBeGreaterThanOrEqual(1);
      expect(statsRes.body.totals.commissionCollected).toBeGreaterThanOrEqual(150);
      // 65 initial + 23 from auto-confirmed 225 errand = 88
      expect(statsRes.body.totals.commissionOwed).toBeGreaterThanOrEqual(88);

      expect(statsRes.body.errandsByStatus).toHaveLength(7);
      expect(statsRes.body.errandsByServiceType).toHaveLength(4);
      expect(statsRes.body.errandsByArea).toHaveLength(6);

      const p1RatingEntry = (
        statsRes.body.providerRatings as {
          userId: string;
          name: string;
          rating: number;
          ratingCount: number;
        }[]
      ).find((r) => r.userId === provider1Id);
      expect(p1RatingEntry).toEqual({
        userId: provider1Id,
        name: 'Name p8prov1',
        rating: 4.5,
        ratingCount: 2,
      });

      expect(statsRes.body.commissionPerWeek).toHaveLength(8);
      const totalWeeklyComm = (
        statsRes.body.commissionPerWeek as { weekStart: string; amount: number }[]
      ).reduce((sum, w) => sum + w.amount, 0);
      // 35 (2w ago) + 23 (auto-confirmed 49h ago) = 58
      expect(totalWeeklyComm).toBeGreaterThanOrEqual(58);
    });
  },
);
