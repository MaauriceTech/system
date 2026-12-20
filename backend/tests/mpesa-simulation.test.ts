import 'dotenv/config';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import type pg from 'pg';
import { createApp } from '../src/app.js';
import { loadEnv } from '../src/config/env.js';
import { createPool } from '../src/db/pool.js';
import type { AuthDeps, AuthUser, Role } from '../src/middleware/auth.js';
import { createCommissionRouter } from '../src/routes/commissions.js';
import { processDarajaCallback } from '../src/services/commissionService.js';
import { createDarajaService, type DarajaService } from '../src/services/darajaService.js';
import { createTestUser, cleanupTestUsers } from './factories.js';

const baseEnv = {
  SUPABASE_URL: 'http://127.0.0.1:9',
  SUPABASE_ANON_KEY: 'x',
  SUPABASE_SERVICE_ROLE_KEY: 'x',
  DATABASE_URL: 'postgres://x',
};

describe('M-Pesa simulation switch (DARAJA_SIMULATION)', () => {
  it('is on by default outside tests, off in tests, and can be forced either way', () => {
    expect(loadEnv({ ...baseEnv, NODE_ENV: 'test' }).darajaSimulation).toBe(false);
    expect(loadEnv({ ...baseEnv, NODE_ENV: 'development', DARAJA_MODE: 'mock' }).darajaSimulation).toBe(true);
    expect(
      loadEnv({ ...baseEnv, NODE_ENV: 'test', DARAJA_SIMULATION: 'on' }).darajaSimulation,
    ).toBe(true);
    expect(
      loadEnv({ ...baseEnv, NODE_ENV: 'development', DARAJA_MODE: 'mock', DARAJA_SIMULATION: 'off' })
        .darajaSimulation,
    ).toBe(false);
  });
});

const hasDb = Boolean(process.env.DATABASE_URL);

describe.skipIf(!hasDb)('On-screen M-Pesa prompt simulation', () => {
  let pool: pg.Pool;
  const createdUserIds: string[] = [];
  let providerId: string;
  let otherProviderId: string;
  let customerId: string;

  function buildApp(service: DarajaService) {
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
    return createApp({
      mountRoutes(a) {
        a.use('/api', createCommissionRouter(pool, authDeps, service, 'tok'));
      },
    });
  }

  function makeService(opts: { simulation: boolean; sandboxDown?: boolean }): DarajaService {
    const svc: DarajaService = createDarajaService({
      mode: 'mock',
      pool,
      simulation: opts.simulation,
      onCallback: async (body) => {
        await processDarajaCallback(pool, body, svc);
      },
    });
    if (opts.sandboxDown) {
      return {
        ...svc,
        simulation: svc.simulation,
        initiateStkPush: async () => {
          throw new Error('Daraja OAuth failed with status 503');
        },
      };
    }
    return svc;
  }

  async function seed(role: Role, label: string, phone: string | null = null) {
    const u = await createTestUser(pool, { role, label, phone, name: `Name ${label}` });
    createdUserIds.push(u.id);
    return u.id;
  }

  async function setOwed(userId: string, owed: number, blocked: boolean) {
    await pool.query(
      `update public.provider_profiles set commission_owed = $2, commission_blocked = $3 where user_id = $1`,
      [userId, owed, blocked],
    );
    await pool.query(`delete from public.commission_payments where provider_id = $1`, [userId]);
  }

  beforeAll(async () => {
    pool = createPool(process.env.DATABASE_URL!);
    providerId = await seed('provider', 'simprov1', '+254718000001');
    otherProviderId = await seed('provider', 'simprov2', '+254718000002');
    customerId = await seed('customer', 'simcust');
    await pool.query(
      `insert into public.provider_profiles (
         user_id, service_type, area, price, is_available, commission_owed, commission_blocked
       ) values
         ($1, 'Shopping', 'Nyeri CBD', 250, false, 520, true),
         ($2, 'Delivery', 'Karatina', 200, true, 100, false)`,
      [providerId, otherProviderId],
    );
  });

  afterAll(async () => {
    if (pool) {
      await cleanupTestUsers(pool, createdUserIds).catch(() => {});
      await pool.end().catch(() => {});
    }
  });

  it('reports the switch on the summary and pay responses', async () => {
    await setOwed(providerId, 520, true);
    const app = buildApp(makeService({ simulation: true }));
    const summary = await request(app)
      .get('/api/provider/commission')
      .set('Authorization', `Bearer ${providerId}`);
    expect(summary.status).toBe(200);
    expect(summary.body.simulation).toBe(true);

    const pay = await request(app)
      .post('/api/provider/commission/pay')
      .set('Authorization', `Bearer ${providerId}`)
      .send({ phone: '0718000001' });
    expect(pay.status).toBe(202);
    expect(pay.body.simulation).toBe(true);
    expect(pay.body.payment.status).toBe('pending');
  });

  it('Send on the simulated prompt settles the balance through the real callback path', async () => {
    await setOwed(providerId, 520, true);
    const app = buildApp(makeService({ simulation: true }));
    const pay = await request(app)
      .post('/api/provider/commission/pay')
      .set('Authorization', `Bearer ${providerId}`)
      .send({ phone: '0718000001' });
    const paymentId = pay.body.payment.id as string;

    const sim = await request(app)
      .post(`/api/provider/commission/payments/${paymentId}/simulate`)
      .set('Authorization', `Bearer ${providerId}`)
      .send({ outcome: 'success' });
    expect(sim.status).toBe(200);
    expect(sim.body.payment.status).toBe('success');
    expect(sim.body.payment.mpesaReceipt).toMatch(/^[A-Z0-9]{10}$/);

    const prof = await pool.query<{ commission_owed: number; commission_blocked: boolean; is_available: boolean }>(
      'select commission_owed, commission_blocked, is_available from public.provider_profiles where user_id = $1',
      [providerId],
    );
    expect(prof.rows[0]).toEqual({ commission_owed: 0, commission_blocked: false, is_available: true });

    const row = await pool.query<{ result_code: number; result_desc: string }>(
      'select result_code, result_desc from public.commission_payments where id = $1',
      [paymentId],
    );
    expect(row.rows[0]?.result_code).toBe(0);
    expect(row.rows[0]?.result_desc).toContain('(sandbox simulation)');

    const notif = await pool.query(
      `select 1 from public.notifications where user_id = $1 and kind = 'payment_settled'`,
      [providerId],
    );
    expect(notif.rows.length).toBeGreaterThan(0);

    // Repeating it is a no-op that returns the settled payment (e.g. real sandbox callback came first).
    const again = await request(app)
      .post(`/api/provider/commission/payments/${paymentId}/simulate`)
      .set('Authorization', `Bearer ${providerId}`)
      .send({ outcome: 'cancelled' });
    expect(again.status).toBe(200);
    expect(again.body.payment.status).toBe('success');
  });

  it('Cancel on the simulated prompt records a cancelled payment and keeps the balance', async () => {
    await setOwed(providerId, 300, false);
    const app = buildApp(makeService({ simulation: true }));
    const pay = await request(app)
      .post('/api/provider/commission/pay')
      .set('Authorization', `Bearer ${providerId}`)
      .send({});
    const sim = await request(app)
      .post(`/api/provider/commission/payments/${pay.body.payment.id}/simulate`)
      .set('Authorization', `Bearer ${providerId}`)
      .send({ outcome: 'cancelled' });
    expect(sim.status).toBe(200);
    expect(sim.body.payment.status).toBe('cancelled');
    const prof = await pool.query<{ commission_owed: number }>(
      'select commission_owed from public.provider_profiles where user_id = $1',
      [providerId],
    );
    expect(prof.rows[0]?.commission_owed).toBe(300);

    // The runner is told in the app (not by email) that nothing was taken.
    const notif = await pool.query<{ message: string; id: string }>(
      `select id, message from public.notifications where user_id = $1 and kind = 'payment_failed'
       order by created_at desc limit 1`,
      [providerId],
    );
    expect(notif.rows[0]?.message).toBe(
      "Your M-Pesa payment of KES 300 didn't go through: it was cancelled on the phone. Nothing was taken. You still owe KES 300. Try again from Commission.",
    );
    const mailed = await pool
      .query('select 1 from public.email_outbox where notification_id = $1', [notif.rows[0]!.id])
      .catch(() => ({ rows: [] }));
    expect(mailed.rows.length).toBe(0);
  });

  it('a failed callback and an expired prompt both tell the runner, once each', async () => {
    await setOwed(providerId, 520, true);
    await pool.query(`delete from public.notifications where user_id = $1 and kind = 'payment_failed'`, [providerId]);
    const app = buildApp(makeService({ simulation: true }));
    const pay = await request(app).post('/api/provider/commission/pay').set('Authorization', `Bearer ${providerId}`).send({});
    const checkout = pay.body.payment.checkoutRequestId as string;
    const failedBody = { Body: { stkCallback: { CheckoutRequestID: checkout, ResultCode: 1, ResultDesc: 'The balance is insufficient' } } };
    await processDarajaCallback(pool, failedBody);
    await processDarajaCallback(pool, failedBody); // repeated callback: no second notice
    let rows = await pool.query<{ message: string }>(
      `select message from public.notifications where user_id = $1 and kind = 'payment_failed'`,
      [providerId],
    );
    expect(rows.rows.length).toBe(1);
    expect(rows.rows[0]?.message).toContain('M-Pesa could not complete it');
    expect(rows.rows[0]?.message).toContain('your listing stays paused until it is paid');

    // An unanswered prompt older than 2 minutes is expired the next time the runner opens Commission.
    const pay2 = await request(app).post('/api/provider/commission/pay').set('Authorization', `Bearer ${providerId}`).send({});
    await pool.query(`update public.commission_payments set created_at = now() - interval '10 minutes' where id = $1`, [pay2.body.payment.id]);
    await request(app).get('/api/provider/commission').set('Authorization', `Bearer ${providerId}`);
    await request(app).get('/api/provider/commission').set('Authorization', `Bearer ${providerId}`);
    rows = await pool.query<{ message: string }>(
      `select message from public.notifications where user_id = $1 and kind = 'payment_failed' order by created_at desc`,
      [providerId],
    );
    expect(rows.rows.length).toBe(2);
    expect(rows.rows[0]?.message).toContain('the M-Pesa prompt expired before it was answered');
  });

  it('still starts the payment when the Safaricom sandbox is unreachable', async () => {
    await setOwed(providerId, 200, false);
    const app = buildApp(makeService({ simulation: true, sandboxDown: true }));
    const pay = await request(app)
      .post('/api/provider/commission/pay')
      .set('Authorization', `Bearer ${providerId}`)
      .send({});
    expect(pay.status).toBe(202);
    expect(pay.body.payment.status).toBe('pending');
    expect(pay.body.payment.checkoutRequestId).toMatch(/^ws_CO_SIM_/);

    const sim = await request(app)
      .post(`/api/provider/commission/payments/${pay.body.payment.id}/simulate`)
      .set('Authorization', `Bearer ${providerId}`)
      .send({ outcome: 'success' });
    expect(sim.body.payment.status).toBe('success');
  });

  it('with the switch off: sandbox errors still fail the request and the simulate route is hidden', async () => {
    await setOwed(providerId, 200, false);
    const down = buildApp(makeService({ simulation: false, sandboxDown: true }));
    const pay = await request(down)
      .post('/api/provider/commission/pay')
      .set('Authorization', `Bearer ${providerId}`)
      .send({});
    expect(pay.status).toBe(500);
    const rows = await pool.query('select 1 from public.commission_payments where provider_id = $1', [providerId]);
    expect(rows.rows.length).toBe(0);

    const off = buildApp(makeService({ simulation: false }));
    const pay2 = await request(off)
      .post('/api/provider/commission/pay')
      .set('Authorization', `Bearer ${providerId}`)
      .send({});
    expect(pay2.status).toBe(202);
    const sim = await request(off)
      .post(`/api/provider/commission/payments/${pay2.body.payment.id}/simulate`)
      .set('Authorization', `Bearer ${providerId}`)
      .send({ outcome: 'success' });
    expect(sim.status).toBe(404);
  });

  it('guards: only the owner, only providers, valid outcome, and expired prompts', async () => {
    await setOwed(providerId, 250, false);
    await setOwed(otherProviderId, 100, false);
    const app = buildApp(makeService({ simulation: true }));
    const pay = await request(app)
      .post('/api/provider/commission/pay')
      .set('Authorization', `Bearer ${providerId}`)
      .send({});
    const url = `/api/provider/commission/payments/${pay.body.payment.id}/simulate`;

    const other = await request(app)
      .post(url)
      .set('Authorization', `Bearer ${otherProviderId}`)
      .send({ outcome: 'success' });
    expect(other.status).toBe(404);

    const cust = await request(app)
      .post(url)
      .set('Authorization', `Bearer ${customerId}`)
      .send({ outcome: 'success' });
    expect(cust.status).toBe(403);

    const bad = await request(app)
      .post(url)
      .set('Authorization', `Bearer ${providerId}`)
      .send({ outcome: 'paid' });
    expect(bad.status).toBe(400);

    const notUuid = await request(app)
      .post('/api/provider/commission/payments/not-a-uuid/simulate')
      .set('Authorization', `Bearer ${providerId}`)
      .send({ outcome: 'success' });
    expect(notUuid.status).toBe(404);

    // Age the prompt past the 2-minute window.
    await pool.query(
      `update public.commission_payments set created_at = now() - interval '3 minutes' where id = $1`,
      [pay.body.payment.id],
    );
    const expired = await request(app)
      .post(url)
      .set('Authorization', `Bearer ${providerId}`)
      .send({ outcome: 'success' });
    expect(expired.status).toBe(409);
    const st = await pool.query<{ status: string }>(
      'select status from public.commission_payments where id = $1',
      [pay.body.payment.id],
    );
    expect(st.rows[0]?.status).toBe('failed');
    const prof = await pool.query<{ commission_owed: number }>(
      'select commission_owed from public.provider_profiles where user_id = $1',
      [providerId],
    );
    expect(prof.rows[0]?.commission_owed).toBe(250);
  });
});
