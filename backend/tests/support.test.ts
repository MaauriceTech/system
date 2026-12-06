import 'dotenv/config';
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import type pg from 'pg';
import { createApp } from '../src/app.js';
import { createPool } from '../src/db/pool.js';
import type { AuthDeps, AuthUser, Role } from '../src/middleware/auth.js';
import { createNotificationRouter } from '../src/routes/notifications.js';
import { createSupportRouter } from '../src/routes/support.js';
import { createTrustRouter } from '../src/routes/trust.js';
import { cleanupTestUsers, createTestProfile, createTestUser } from './factories.js';

const hasDb = Boolean(process.env.DATABASE_URL);

describe.skipIf(!hasDb)('Support tickets & reporter visibility', () => {
  let pool: pg.Pool;
  let app: ReturnType<typeof createApp>;
  const createdUserIds: string[] = [];

  let adminId: string;
  let customer1Id: string;
  let customer2Id: string;
  let providerId: string;
  let sharedErrandId: string;
  let otherErrandId: string;

  async function seedUser(role: Role, label: string, phone: string | null = null): Promise<string> {
    const u = await createTestUser(pool, { role, label, phone, name: `Name ${label}` });
    createdUserIds.push(u.id);
    return u.id;
  }

  beforeAll(async () => {
    pool = createPool(process.env.DATABASE_URL!);
    adminId = await seedUser('admin', 'sup_adm');
    customer1Id = await seedUser('customer', 'sup_cust1', '+254719000001');
    customer2Id = await seedUser('customer', 'sup_cust2', '+254719000002');
    providerId = await seedUser('provider', 'sup_prov', '+254719000003');
    await createTestProfile(pool, providerId);

    const e1 = await pool.query<{ id: string }>(
      `insert into public.errands (customer_id, provider_id, service_type, area, urgency, description, status, service_fee)
       values ($1, $2, 'Shopping', 'Nyeri CBD', 'standard', 'Shared errand for support linkage', 'accepted', 300)
       returning id`,
      [customer1Id, providerId],
    );
    sharedErrandId = e1.rows[0]!.id;

    const e2 = await pool.query<{ id: string }>(
      `insert into public.errands (customer_id, provider_id, service_type, area, urgency, description, status, service_fee)
       values ($1, $2, 'Delivery', 'Karatina', 'standard', 'Other customer errand', 'in_progress', 250)
       returning id`,
      [customer2Id, providerId],
    );
    otherErrandId = e2.rows[0]!.id;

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
        a.use('/api', createSupportRouter(pool, authDeps));
        a.use('/api', createTrustRouter(pool, authDeps));
        a.use('/api', createNotificationRouter(pool, authDeps));
      },
    });
  });

  afterAll(async () => {
    await cleanupTestUsers(pool, createdUserIds);
    await pool.end();
  });

  it('allows customers and providers to create support tickets, blocks cross-user access, supports admin replies/resolution, and lets customers list own reports', async () => {
    // 1. Customer cannot link an errand belonging to another customer -> 403
    const badLink = await request(app)
      .post('/api/support/tickets')
      .set('Authorization', `Bearer ${customer1Id}`)
      .send({
        category: 'errand_issue',
        subject: 'Linking wrong errand',
        description: 'Trying to link an errand I am not part of.',
        errandId: otherErrandId,
      });
    expect(badLink.status).toBe(403);

    // 2. Customer creates a general/errand support ticket
    const custCreate = await request(app)
      .post('/api/support/tickets')
      .set('Authorization', `Bearer ${customer1Id}`)
      .send({
        category: 'errand_issue',
        subject: 'Receipt mismatch on CBD shopping',
        description: 'The provider forgot to leave the pharmacy receipt inside the bag.',
        errandId: sharedErrandId,
      });
    expect(custCreate.status).toBe(201);
    expect(custCreate.body.requesterRole).toBe('customer');
    expect(custCreate.body.errandId).toBe(sharedErrandId);
    expect(custCreate.body.status).toBe('open');
    const custTicketId: string = custCreate.body.id;

    // 3. Provider creates a support ticket (M-Pesa / commission issue without errand)
    const provCreate = await request(app)
      .post('/api/support/tickets')
      .set('Authorization', `Bearer ${providerId}`)
      .send({
        category: 'payment_commission',
        subject: 'STK push timed out during settlement',
        description: 'I approved the prompt on my phone but balance is still showing owed.',
      });
    expect(provCreate.status).toBe(201);
    expect(provCreate.body.requesterRole).toBe('provider');
    expect(provCreate.body.errandId).toBeNull();
    const provTicketId: string = provCreate.body.id;

    // 4. Isolation: provider cannot view customer ticket, customer2 cannot view customer1 ticket
    const crossRead1 = await request(app)
      .get(`/api/support/tickets/${custTicketId}`)
      .set('Authorization', `Bearer ${providerId}`);
    expect(crossRead1.status).toBe(403);

    const crossRead2 = await request(app)
      .get(`/api/support/tickets/${custTicketId}`)
      .set('Authorization', `Bearer ${customer2Id}`);
    expect(crossRead2.status).toBe(403);

    // 5. Role listing scoping
    const provList = await request(app)
      .get('/api/support/tickets')
      .set('Authorization', `Bearer ${providerId}`);
    expect(provList.status).toBe(200);
    expect(provList.body.some((t: { id: string }) => t.id === provTicketId)).toBe(true);
    expect(provList.body.some((t: { id: string }) => t.id === custTicketId)).toBe(false);

    // 6. Admin sees both tickets and replies to provider ticket (auto-sets in_progress)
    const adminList = await request(app)
      .get('/api/support/tickets')
      .set('Authorization', `Bearer ${adminId}`);
    expect(adminList.status).toBe(200);
    expect(adminList.body.some((t: { id: string }) => t.id === custTicketId)).toBe(true);
    expect(adminList.body.some((t: { id: string }) => t.id === provTicketId)).toBe(true);

    const adminReply = await request(app)
      .post(`/api/support/tickets/${provTicketId}/messages`)
      .set('Authorization', `Bearer ${adminId}`)
      .send({ message: 'Checked Daraja logs — timeout reversed automatically. Try again now.' });
    expect(adminReply.status).toBe(201);
    expect(adminReply.body.status).toBe('in_progress');
    expect(adminReply.body.messages).toHaveLength(1);
    expect(adminReply.body.messages[0].senderRole).toBe('admin');

    // Provider sees notification & replies back
    const provNotifs = await request(app)
      .get('/api/notifications')
      .set('Authorization', `Bearer ${providerId}`);
    expect(provNotifs.status).toBe(200);
    expect(
      provNotifs.body.some(
        (n: { kind: string }) => n.kind === 'support_ticket_reply',
      ),
    ).toBe(true);

    const provReply = await request(app)
      .post(`/api/support/tickets/${provTicketId}/messages`)
      .set('Authorization', `Bearer ${providerId}`)
      .send({ message: 'Thanks, M-Pesa settlement just went through cleanly.' });
    expect(provReply.status).toBe(201);
    expect(provReply.body.messages).toHaveLength(2);

    // Non-admin cannot set status directly to in_progress -> 403
    const badStatus = await request(app)
      .patch(`/api/support/tickets/${provTicketId}/status`)
      .set('Authorization', `Bearer ${providerId}`)
      .send({ status: 'in_progress' });
    expect(badStatus.status).toBe(403);

    // Admin resolves ticket -> further replies rejected with 409 until reopened
    const resolved = await request(app)
      .patch(`/api/support/tickets/${provTicketId}/status`)
      .set('Authorization', `Bearer ${adminId}`)
      .send({ status: 'resolved' });
    expect(resolved.status).toBe(200);
    expect(resolved.body.status).toBe('resolved');

    const replyClosed = await request(app)
      .post(`/api/support/tickets/${provTicketId}/messages`)
      .set('Authorization', `Bearer ${providerId}`)
      .send({ message: 'Should fail while resolved' });
    expect(replyClosed.status).toBe(409);

    // 7. Customer files incident report and sees it on GET /api/reports/mine
    const repRes = await request(app)
      .post(`/api/errands/${sharedErrandId}/report`)
      .set('Authorization', `Bearer ${customer1Id}`)
      .send({ reason: 'Item missing from sealed bag at handover point.' });
    expect(repRes.status).toBe(201);

    const myReports = await request(app)
      .get('/api/reports/mine')
      .set('Authorization', `Bearer ${customer1Id}`);
    expect(myReports.status).toBe(200);
    expect(myReports.body.some((r: { id: string }) => r.id === repRes.body.id)).toBe(true);

    const provReportsDenied = await request(app)
      .get('/api/reports/mine')
      .set('Authorization', `Bearer ${providerId}`);
    // Runners can report customers (fix H), so they see their own reports only, not the customer's.
    expect(provReportsDenied.status).toBe(200);
    expect(provReportsDenied.body.some((r: { id: string }) => r.id === repRes.body.id)).toBe(false);

    // Unknown ticket -> 404
    const missing = await request(app)
      .get(`/api/support/tickets/${randomUUID()}`)
      .set('Authorization', `Bearer ${adminId}`);
    expect(missing.status).toBe(404);
  });
});
