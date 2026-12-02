import 'dotenv/config';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import type pg from 'pg';
import { createApp } from '../src/app.js';
import { createPool, withTransaction } from '../src/db/pool.js';
import type { AuthDeps, AuthUser, Role } from '../src/middleware/auth.js';
import { createErrandRouter } from '../src/routes/errands.js';
import { createNotificationRouter } from '../src/routes/notifications.js';
import type { ProofStorageAdapter } from '../src/services/errandService.js';
import { runReminders } from '../src/services/notificationService.js';
import { validateSendMessageInput } from '../src/services/validation.js';
import { createTestUser, cleanupTestUsers } from './factories.js';

describe('Phase 5 unit validation: chat messages', () => {
  it('trims valid messages (1..1000 chars) and rejects empty or >1000 char messages', () => {
    expect(validateSendMessageInput({ text: '  Habari, niko karibu Naivas!  ' })).toEqual({
      text: 'Habari, niko karibu Naivas!',
    });

    expect(() => validateSendMessageInput({ text: '   ' })).toThrowError();
    expect(() => validateSendMessageInput({ text: 'x'.repeat(1001) })).toThrowError();
  });
});

const hasDb = Boolean(process.env.DATABASE_URL);

describe.skipIf(!hasDb)(
  'Phase 5: Chat messages, RLS, notifications, and run_reminders (T-5.1 to T-5.3)',
  () => {
    let pool: pg.Pool;
    let app: ReturnType<typeof createApp>;
    const createdUserIds: string[] = [];

    let adminId: string;
    let customer1Id: string;
    let customer2Id: string;
    let provider1Id: string;
    let provider2Id: string;

    const noopStorage: ProofStorageAdapter = {
      async uploadProof() {},
      async createSignedProofUrl() {
        return null;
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
      adminId = await seedUser('admin', 'p5adm');
      customer1Id = await seedUser('customer', 'p5cust1');
      customer2Id = await seedUser('customer', 'p5cust2');
      provider1Id = await seedUser('provider', 'p5prov1', '+254715000001');
      provider2Id = await seedUser('provider', 'p5prov2', '+254715000002');

      await pool.query(
        `insert into public.provider_profiles (
           user_id, service_type, area, price, express_fee,
           is_available, express_eligible, accepts_express, rating, rating_count, completed_count
         )
         values
           ($1, 'Delivery', 'Karatina', 250, 350, true, true, true, 4.7, 6, 10),
           ($2, 'Delivery', 'Karatina', 200, 300, true, false, false, 4.0, 2, 3)`,
        [provider1Id, provider2Id],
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
          a.use('/api', createErrandRouter(pool, authDeps, noopStorage));
          a.use('/api', createNotificationRouter(pool, authDeps));
        },
      });
    });

    afterAll(async () => {
      await cleanupTestUsers(pool, createdUserIds);
      await pool.end();
    });

    it('T-5.1: enforces chat open/closed rules, party-only access (FORBIDDEN for non-parties & admins), ordering, and RLS policies', async () => {
      // Create a pending errand between customer1 and provider1
      const createRes = await request(app)
        .post('/api/errands')
        .set('Authorization', `Bearer ${customer1Id}`)
        .send({
          providerId: provider1Id,
          serviceType: 'Delivery',
          area: 'Karatina',
          urgency: 'standard',
          description: 'Deliver parcel from Karatina stage to Ragati road',
        });
      expect(createRes.status).toBe(201);
      const errandId: string = createRes.body.id;

      // Sending while 'pending' -> 403 FORBIDDEN ("This chat is closed.")
      const closedPending = await request(app)
        .post(`/api/errands/${errandId}/messages`)
        .set('Authorization', `Bearer ${customer1Id}`)
        .send({ text: 'Are you on the way?' });
      expect(closedPending.status).toBe(403);
      expect(closedPending.body.error.code).toBe('FORBIDDEN');
      expect(closedPending.body.error.message).toBe('This chat is closed.');

      // Non-party customer2 gets 403 FORBIDDEN on both GET and POST
      const nonPartyGet = await request(app)
        .get(`/api/errands/${errandId}/messages`)
        .set('Authorization', `Bearer ${customer2Id}`);
      expect(nonPartyGet.status).toBe(403);
      expect(nonPartyGet.body.error.code).toBe('FORBIDDEN');

      const nonPartyPost = await request(app)
        .post(`/api/errands/${errandId}/messages`)
        .set('Authorization', `Bearer ${provider2Id}`)
        .send({ text: 'Hello' });
      expect(nonPartyPost.status).toBe(403);
      expect(nonPartyPost.body.error.code).toBe('FORBIDDEN');

      // Admin also gets 403 FORBIDDEN on both GET and POST for chat messages
      const adminGet = await request(app)
        .get(`/api/errands/${errandId}/messages`)
        .set('Authorization', `Bearer ${adminId}`);
      expect(adminGet.status).toBe(403);
      expect(adminGet.body.error.code).toBe('FORBIDDEN');

      const adminPost = await request(app)
        .post(`/api/errands/${errandId}/messages`)
        .set('Authorization', `Bearer ${adminId}`)
        .send({ text: 'Admin message' });
      expect(adminPost.status).toBe(403);
      expect(adminPost.body.error.code).toBe('FORBIDDEN');

      // Accept errand -> chat opens
      await request(app)
        .post(`/api/errands/${errandId}/status`)
        .set('Authorization', `Bearer ${provider1Id}`)
        .send({ action: 'accept' });

      // Customer1 sends first message
      const msg1Res = await request(app)
        .post(`/api/errands/${errandId}/messages`)
        .set('Authorization', `Bearer ${customer1Id}`)
        .send({ text: '  Hello, please pick the parcel at Shop 4.  ' });
      expect(msg1Res.status).toBe(201);
      expect(msg1Res.body).toMatchObject({
        errandId,
        senderId: customer1Id,
        senderName: 'Name p5cust1',
        text: 'Hello, please pick the parcel at Shop 4.',
      });

      // Provider1 sends second message
      const msg2Res = await request(app)
        .post(`/api/errands/${errandId}/messages`)
        .set('Authorization', `Bearer ${provider1Id}`)
        .send({ text: 'Sawa, I will be there in 10 minutes.' });
      expect(msg2Res.status).toBe(201);
      expect(msg2Res.body).toMatchObject({
        errandId,
        senderId: provider1Id,
        senderName: 'Name p5prov1',
        text: 'Sawa, I will be there in 10 minutes.',
      });

      // List messages -> oldest first
      const listRes = await request(app)
        .get(`/api/errands/${errandId}/messages`)
        .set('Authorization', `Bearer ${customer1Id}`);
      expect(listRes.status).toBe(200);
      expect(listRes.body).toHaveLength(2);
      expect(listRes.body[0].id).toBe(msg1Res.body.id);
      expect(listRes.body[1].id).toBe(msg2Res.body.id);

      // Verify RLS on public.messages as authenticated role:
      // 1) Customer1 (party, chat open) sees all 2 messages
      const rlsCust1 = await withTransaction(pool, async (client) => {
        await client.query(`set local role authenticated`);
        await client.query(`select set_config('request.jwt.claim.sub', $1, true)`, [customer1Id]);
        const r = await client.query('select id from public.messages where errand_id = $1', [
          errandId,
        ]);
        return r.rowCount;
      });
      expect(rlsCust1).toBe(2);

      // 2) Customer2 (non-party) sees 0 messages via RLS
      const rlsCust2 = await withTransaction(pool, async (client) => {
        await client.query(`set local role authenticated`);
        await client.query(`select set_config('request.jwt.claim.sub', $1, true)`, [customer2Id]);
        const r = await client.query('select id from public.messages where errand_id = $1', [
          errandId,
        ]);
        return r.rowCount;
      });
      expect(rlsCust2).toBe(0);

      // Cancel the errand -> chat closes ('cancelled')
      await request(app)
        .post(`/api/errands/${errandId}/status`)
        .set('Authorization', `Bearer ${customer1Id}`)
        .send({ action: 'cancel' });

      // Sending to a cancelled errand -> 403 FORBIDDEN ("This chat is closed.")
      const closedCancelled = await request(app)
        .post(`/api/errands/${errandId}/messages`)
        .set('Authorization', `Bearer ${provider1Id}`)
        .send({ text: 'Still coming?' });
      expect(closedCancelled.status).toBe(403);
      expect(closedCancelled.body.error.message).toBe('This chat is closed.');

      // 3) Once chat is closed ('cancelled'), even Customer1 sees 0 messages via direct RLS read
      const rlsClosed = await withTransaction(pool, async (client) => {
        await client.query(`set local role authenticated`);
        await client.query(`select set_config('request.jwt.claim.sub', $1, true)`, [customer1Id]);
        const r = await client.query('select id from public.messages where errand_id = $1', [
          errandId,
        ]);
        return r.rowCount;
      });
      expect(rlsClosed).toBe(0);

      // Errand lifecycle: completed keeps chat open, confirmed locks chat into read-only archive
      const err2Res = await request(app)
        .post('/api/errands')
        .set('Authorization', `Bearer ${customer1Id}`)
        .send({
          providerId: provider1Id,
          serviceType: 'Delivery',
          area: 'Karatina',
          urgency: 'standard',
          description: 'Package to verify completed and confirmed chat locking',
        });
      const err2Id: string = err2Res.body.id;

      await request(app)
        .post(`/api/errands/${err2Id}/status`)
        .set('Authorization', `Bearer ${provider1Id}`)
        .send({ action: 'accept' });
      await request(app)
        .post(`/api/errands/${err2Id}/status`)
        .set('Authorization', `Bearer ${provider1Id}`)
        .send({ action: 'start' });
      await request(app)
        .post(`/api/errands/${err2Id}/status`)
        .set('Authorization', `Bearer ${provider1Id}`)
        .send({ action: 'complete' });

      // While 'completed', chat remains open for coordination and questions
      const completedMsgRes = await request(app)
        .post(`/api/errands/${err2Id}/messages`)
        .set('Authorization', `Bearer ${customer1Id}`)
        .send({ text: 'Left at reception, right?' });
      expect(completedMsgRes.status).toBe(201);

      // Confirm errand -> chat locks for sending
      await request(app)
        .post(`/api/errands/${err2Id}/status`)
        .set('Authorization', `Bearer ${customer1Id}`)
        .send({ action: 'confirm' });

      const postConfirmRes = await request(app)
        .post(`/api/errands/${err2Id}/messages`)
        .set('Authorization', `Bearer ${customer1Id}`)
        .send({ text: 'Post-confirm message should be rejected' });
      expect(postConfirmRes.status).toBe(403);
      expect(postConfirmRes.body.error.message).toBe('This chat is closed.');

      // Reading past messages on confirmed errand still succeeds (read-only history)
      const listConfirmedRes = await request(app)
        .get(`/api/errands/${err2Id}/messages`)
        .set('Authorization', `Bearer ${customer1Id}`);
      expect(listConfirmedRes.status).toBe(200);
      expect(listConfirmedRes.body).toHaveLength(1);
    });

    it('T-5.2 & T-5.3: runs scheduled reminders idempotently at 24h and 1h, lists notifications, marks read, and enforces RLS', async () => {
      const baseNow = new Date('2026-06-15T09:00:00.000Z'); // 12:00 EAT
      const in26h = new Date(baseNow.getTime() + 26 * 3_600_000).toISOString();
      const in20h = new Date(baseNow.getTime() + 20 * 3_600_000).toISOString();
      const in50m = new Date(baseNow.getTime() + 50 * 60_000).toISOString();
      const past1h = new Date(baseNow.getTime() - 1 * 3_600_000).toISOString();

      // Seed 4 scheduled errands directly for customer1 & provider1:
      // 1) Accepted, 26h away (> 24h -> no reminder yet)
      // 2) Accepted, 20h away (<= 24h, > 1h -> 24h reminder only)
      // 3) Accepted, 50m away (<= 1h -> both 24h and 1h reminders)
      // 4) Pending (not accepted), 20h away (-> no reminder)
      // 5) Accepted, 1h in the past (-> no reminder)
      const seedRes = await pool.query<{ id: string }>(
        `insert into public.errands (
           customer_id, provider_id, service_type, area, urgency, scheduled_for,
           description, status, service_fee, created_at, updated_at
         )
         values
           ($1, $2, 'Delivery', 'Karatina', 'scheduled', $3, 'Scheduled errand 26h away', 'accepted', 250, $7, $7),
           ($1, $2, 'Delivery', 'Karatina', 'scheduled', $4, 'Scheduled errand 20h away', 'accepted', 250, $7, $7),
           ($1, $2, 'Shopping', 'Nyeri CBD', 'scheduled', $5, 'Scheduled errand 50m away', 'accepted', 250, $7, $7),
           ($1, $2, 'Delivery', 'Karatina', 'scheduled', $4, 'Pending scheduled errand 20h', 'pending', 250, $7, $7),
           ($1, $2, 'Delivery', 'Karatina', 'scheduled', $6, 'Past scheduled errand', 'accepted', 250, $7, $7)
         returning id`,
        [customer1Id, provider1Id, in26h, in20h, in50m, past1h, baseNow.toISOString()],
      );
      const errand26hId = seedRes.rows[0]!.id;
      const errand20hId = seedRes.rows[1]!.id;
      const errand50mId = seedRes.rows[2]!.id;

      // Run reminders at baseNow:
      // - errand20h gets scheduled_reminder_24h for customer1 & provider1 (2 rows)
      // - errand50m gets scheduled_reminder_24h AND scheduled_reminder_1h for customer1 & provider1 (4 rows)
      const insertedFirst = await runReminders(pool, baseNow);
      expect(insertedFirst).toBeGreaterThanOrEqual(6);

      // Running a second time at the exact same timestamp is idempotent (0 new rows for these errands)
      const insertedSecond = await runReminders(pool, baseNow);
      expect(insertedSecond).toBe(0);

      // Advance simulated time by 19 hours 15 mins so errand20h is now 45 mins away (<= 1h)
      // and errand26h is now 6h45m away (<= 24h)
      const laterNow = new Date(baseNow.getTime() + (19 * 60 + 15) * 60_000);
      await runReminders(pool, laterNow);

      // Fetch customer1's notifications via GET /api/notifications
      const custNotifsRes = await request(app)
        .get('/api/notifications')
        .set('Authorization', `Bearer ${customer1Id}`);
      expect(custNotifsRes.status).toBe(200);

      const custNotifs: Array<{
        id: string;
        userId: string;
        errandId: string;
        kind: string;
        message: string;
        readAt: string | null;
      }> = custNotifsRes.body;

      // Verify errand20h has exactly one 24h reminder and one 1h reminder for customer1
      const for20h = custNotifs.filter((n) => n.errandId === errand20hId);
      expect(for20h.map((n) => n.kind).sort()).toEqual([
        'scheduled_reminder_1h',
        'scheduled_reminder_24h',
      ]);
      expect(for20h[0]?.message).toMatch(
        /^Reminder: your Delivery errand in Karatina is scheduled for .+$/,
      );

      // Verify errand26h now has its 24h reminder
      const for26h = custNotifs.filter((n) => n.errandId === errand26hId);
      expect(for26h.map((n) => n.kind)).toEqual(['scheduled_reminder_24h']);

      // Verify errand50m has both 24h and 1h reminders
      const for50m = custNotifs.filter((n) => n.errandId === errand50mId);
      expect(for50m.map((n) => n.kind).sort()).toEqual([
        'scheduled_reminder_1h',
        'scheduled_reminder_24h',
      ]);

      // Mark one notification read via POST /api/notifications/:id/read
      const targetNotifId = for20h[0]!.id;
      const markReadRes = await request(app)
        .post(`/api/notifications/${targetNotifId}/read`)
        .set('Authorization', `Bearer ${customer1Id}`);
      expect(markReadRes.status).toBe(200);
      expect(markReadRes.body.id).toBe(targetNotifId);
      expect(markReadRes.body.readAt).toBeTruthy();

      // Another user (customer2) cannot mark customer1's notification read -> 404 NOT_FOUND
      const otherMarkRes = await request(app)
        .post(`/api/notifications/${targetNotifId}/read`)
        .set('Authorization', `Bearer ${customer2Id}`);
      expect(otherMarkRes.status).toBe(404);
      expect(otherMarkRes.body.error.code).toBe('NOT_FOUND');

      // Verify RLS on public.notifications: customer2 cannot read customer1's notifications
      const rlsNotifCust2 = await withTransaction(pool, async (client) => {
        await client.query(`set local role authenticated`);
        await client.query(`select set_config('request.jwt.claim.sub', $1, true)`, [customer2Id]);
        const r = await client.query('select id from public.notifications where user_id = $1', [
          customer1Id,
        ]);
        return r.rowCount;
      });
      expect(rlsNotifCust2).toBe(0);
    });
  },
);
