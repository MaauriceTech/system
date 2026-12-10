import 'dotenv/config';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import type pg from 'pg';
import { createApp } from '../src/app.js';
import { createPool } from '../src/db/pool.js';
import type { AuthDeps, AuthUser, Role } from '../src/middleware/auth.js';
import { createCommissionRouter } from '../src/routes/commissions.js';
import {
  applyCommissionPaymentMath,
  processDarajaCallback,
} from '../src/services/commissionService.js';
import {
  buildDarajaPassword,
  buildSyntheticCallbackBody,
  createDarajaService,
  formatDarajaTimestamp,
  parseDarajaCallbackBody,
  resolveDarajaCallbackEndpoint,
  type DarajaService,
} from '../src/services/darajaService.js';
import { createTestUser, cleanupTestUsers } from './factories.js';

describe('Phase 7 pure unit rules: Daraja payload parsing & commission payment math', () => {
  it('reduces balance (never below 0) and updates commissionBlocked at threshold 500', () => {
    expect(applyCommissionPaymentMath(540, 100)).toEqual({
      newCommissionOwed: 440,
      commissionBlocked: false,
    });
    expect(applyCommissionPaymentMath(540, 40)).toEqual({
      newCommissionOwed: 500,
      commissionBlocked: true,
    });
    expect(applyCommissionPaymentMath(120, 200)).toEqual({
      newCommissionOwed: 0,
      commissionBlocked: false,
    });
  });

  it('builds and parses Daraja callbacks for ResultCode 0 (success), 1032 (cancelled), and 1037 (failed)', () => {
    const successBody = buildSyntheticCallbackBody({
      checkoutRequestId: 'ws_CO_1001',
      merchantRequestId: 'mr_1001',
      amount: 250,
      phone: '+254712345678',
      outcome: 'success',
      mpesaReceipt: 'QJK9988776',
    });
    expect(parseDarajaCallbackBody(successBody)).toEqual({
      checkoutRequestId: 'ws_CO_1001',
      merchantRequestId: 'mr_1001',
      resultCode: 0,
      resultDesc: 'The service request is processed successfully.',
      status: 'success',
      amount: 250,
      mpesaReceipt: 'QJK9988776',
    });

    const cancelledBody = buildSyntheticCallbackBody({
      checkoutRequestId: 'ws_CO_1002',
      merchantRequestId: 'mr_1002',
      amount: 250,
      phone: '+254712345678',
      outcome: 'cancelled',
    });
    expect(parseDarajaCallbackBody(cancelledBody)).toMatchObject({
      checkoutRequestId: 'ws_CO_1002',
      resultCode: 1032,
      status: 'cancelled',
      amount: null,
      mpesaReceipt: null,
    });

    const failedBody = buildSyntheticCallbackBody({
      checkoutRequestId: 'ws_CO_1003',
      merchantRequestId: 'mr_1003',
      amount: 250,
      phone: '+254712345678',
      outcome: 'failed',
    });
    expect(parseDarajaCallbackBody(failedBody)).toMatchObject({
      checkoutRequestId: 'ws_CO_1003',
      resultCode: 1037,
      status: 'failed',
      amount: null,
      mpesaReceipt: null,
    });

    const ts = formatDarajaTimestamp(new Date('2026-06-15T12:30:45.000Z'));
    expect(ts).toBe('20260615123045');
    expect(buildDarajaPassword('174379', 'passkey', ts)).toBe(
      Buffer.from('174379passkey20260615123045').toString('base64'),
    );
    expect(resolveDarajaCallbackEndpoint('https://demo.ngrok-free.app/', 'tok123')).toBe(
      'https://demo.ngrok-free.app/api/daraja/callback/tok123',
    );
  });
});

const hasDb = Boolean(process.env.DATABASE_URL);

describe.skipIf(!hasDb)(
  'Phase 7: Commission summary, STK Push, callback idempotency, blocking/unblocking, and admin overview (T-7.1 to T-7.4)',
  () => {
    let pool: pg.Pool;
    let app: ReturnType<typeof createApp>;
    let darajaService: DarajaService;
    const callbackToken = 'test-daraja-secret-token';
    const createdUserIds: string[] = [];

    let adminId: string;
    let customerId: string;
    let provider1Id: string;
    let provider2Id: string;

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
      adminId = await seedUser('admin', 'p7adm');
      customerId = await seedUser('customer', 'p7cust');
      provider1Id = await seedUser('provider', 'p7prov1', '+254717000001');
      provider2Id = await seedUser('provider', 'p7prov2', '+254717000002');

      // Seed provider1 with commission_owed = 540, commission_blocked = true, is_available = true
      // Seed provider2 with commission_owed = 120, commission_blocked = false
      await pool.query(
        `insert into public.provider_profiles (
           user_id, service_type, area, price, express_fee,
           is_available, express_eligible, accepts_express,
           commission_owed, commission_blocked, rating, rating_count, completed_count
         )
         values
           ($1, 'Shopping', 'Nyeri CBD', 250, 350, true, true, true, 540, true, 4.6, 6, 15),
           ($2, 'Delivery', 'Karatina', 200, null, true, false, false, 120, false, 4.0, 2, 4)`,
        [provider1Id, provider2Id],
      );

      // Use a long delay in tests so we can test pending state and fire callbacks deterministically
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
          a.use('/api', createCommissionRouter(pool, authDeps, darajaService, callbackToken));
        },
      });
    });

    afterAll(async () => {
      darajaService?.setMockOutcome('success');
      if (pool) {
        await cleanupTestUsers(pool, createdUserIds).catch(() => {});
        await pool.end().catch(() => {});
      }
    });

    it('T-7.1 & T-7.3: gets commission summary, rejects invalid amounts and second pending payment, and handles cancelled/failed callbacks without changing balance', async () => {
      // GET /api/provider/commission
      const summaryBefore = await request(app)
        .get('/api/provider/commission')
        .set('Authorization', `Bearer ${provider1Id}`);
      expect(summaryBefore.status).toBe(200);
      expect(summaryBefore.body).toEqual({
        commissionOwed: 540,
        commissionBlocked: true,
        blockThreshold: 500,
        payments: [],
        lastPayment: null,
        simulation: false,
      });

      // Paying more than balance -> 400 PAYMENT_EXCEEDS_BALANCE
      const exceedRes = await request(app)
        .post('/api/provider/commission/pay')
        .set('Authorization', `Bearer ${provider1Id}`)
        .send({ amount: 600 });
      expect(exceedRes.status).toBe(400);
      expect(exceedRes.body.error.code).toBe('PAYMENT_EXCEEDS_BALANCE');

      // Paying 0 -> 400 PAYMENT_EXCEEDS_BALANCE
      const zeroRes = await request(app)
        .post('/api/provider/commission/pay')
        .set('Authorization', `Bearer ${provider1Id}`)
        .send({ amount: 0 });
      expect(zeroRes.status).toBe(400);
      expect(zeroRes.body.error.code).toBe('PAYMENT_EXCEEDS_BALANCE');

      // Invalid custom phone -> 400 VALIDATION_FAILED
      const badPhoneRes = await request(app)
        .post('/api/provider/commission/pay')
        .set('Authorization', `Bearer ${provider1Id}`)
        .send({ amount: 100, phone: 'invalid-phone' });
      expect(badPhoneRes.status).toBe(400);
      expect(badPhoneRes.body.error.code).toBe('VALIDATION_FAILED');

      // Initiate payment of KES 100 -> 202 Accepted
      const pay1Res = await request(app)
        .post('/api/provider/commission/pay')
        .set('Authorization', `Bearer ${provider1Id}`)
        .send({ amount: 100 });
      expect(pay1Res.status).toBe(202);
      expect(pay1Res.body.payment).toMatchObject({
        providerId: provider1Id,
        amount: 100,
        phone: '+254717000001',
        status: 'pending',
        mpesaReceipt: null,
      });
      const payment1Id: string = pay1Res.body.payment.id;

      // Second payment while first is still pending -> 409 INVALID_TRANSITION ("A payment is already pending.")
      const secondPending = await request(app)
        .post('/api/provider/commission/pay')
        .set('Authorization', `Bearer ${provider1Id}`)
        .send({ amount: 50 });
      expect(secondPending.status).toBe(409);
      expect(secondPending.body.error.code).toBe('INVALID_TRANSITION');
      expect(secondPending.body.error.message).toBe('A payment is already pending.');

      // Callback with wrong token -> 404 NOT_FOUND
      const payRow1 = await pool.query<{
        checkout_request_id: string;
        merchant_request_id: string;
      }>(
        'select checkout_request_id, merchant_request_id from public.commission_payments where id = $1',
        [payment1Id],
      );
      const checkout1 = payRow1.rows[0]!.checkout_request_id;
      const merchant1 = payRow1.rows[0]!.merchant_request_id;

      const badTokenRes = await request(app)
        .post('/api/daraja/callback/wrong-token')
        .send(
          buildSyntheticCallbackBody({
            checkoutRequestId: checkout1,
            merchantRequestId: merchant1,
            amount: 100,
            phone: '+254717000001',
            outcome: 'cancelled',
          }),
        );
      expect(badTokenRes.status).toBe(404);

      // Callback with ResultCode 1032 (cancelled) -> marks payment 'cancelled', leaves balance at 540 and blocked=true
      const cancelCallbackRes = await request(app)
        .post(`/api/daraja/callback/${callbackToken}`)
        .send(
          buildSyntheticCallbackBody({
            checkoutRequestId: checkout1,
            merchantRequestId: merchant1,
            amount: 100,
            phone: '+254717000001',
            outcome: 'cancelled',
          }),
        );
      expect(cancelCallbackRes.status).toBe(200);

      const summaryAfterCancel = await request(app)
        .get('/api/provider/commission')
        .set('Authorization', `Bearer ${provider1Id}`);
      expect(summaryAfterCancel.body.commissionOwed).toBe(540);
      expect(summaryAfterCancel.body.commissionBlocked).toBe(true);
      expect(summaryAfterCancel.body.lastPayment?.status).toBe('cancelled');
    });

    it('T-7.3 & T-7.4: processes successful callback, unblocks provider below 500 without touching availability, is idempotent on duplicate callbacks, and serves admin commission list', async () => {
      // Provider1 initiates partial payment of KES 100 (540 -> 440)
      const pay2Res = await request(app)
        .post('/api/provider/commission/pay')
        .set('Authorization', `Bearer ${provider1Id}`)
        .send({ amount: 100 });
      expect(pay2Res.status).toBe(202);
      const payment2Id: string = pay2Res.body.payment.id;

      const payRow2 = await pool.query<{
        checkout_request_id: string;
        merchant_request_id: string;
      }>(
        'select checkout_request_id, merchant_request_id from public.commission_payments where id = $1',
        [payment2Id],
      );
      const checkout2 = payRow2.rows[0]!.checkout_request_id;
      const merchant2 = payRow2.rows[0]!.merchant_request_id;

      const successPayload = buildSyntheticCallbackBody({
        checkoutRequestId: checkout2,
        merchantRequestId: merchant2,
        amount: 100,
        phone: '+254717000001',
        outcome: 'success',
        mpesaReceipt: 'QJK7778889',
      });

      // Fire TWO simultaneous callbacks (concurrency & duplicate callback idempotency test)
      const [cb1, cb2] = await Promise.all([
        request(app).post(`/api/daraja/callback/${callbackToken}`).send(successPayload),
        request(app).post(`/api/daraja/callback/${callbackToken}`).send(successPayload),
      ]);
      expect(cb1.status).toBe(200);
      expect(cb2.status).toBe(200);

      // Fire a third duplicate callback sequentially
      const cb3 = await request(app)
        .post(`/api/daraja/callback/${callbackToken}`)
        .send(successPayload);
      expect(cb3.status).toBe(200);

      // Verify balance was reduced ONCE (540 - 100 = 440, NOT 340 or 240!), commissionBlocked cleared to false, and is_available unchanged
      const summaryAfterSuccess = await request(app)
        .get('/api/provider/commission')
        .set('Authorization', `Bearer ${provider1Id}`);
      expect(summaryAfterSuccess.status).toBe(200);
      expect(summaryAfterSuccess.body.commissionOwed).toBe(440);
      expect(summaryAfterSuccess.body.commissionBlocked).toBe(false);
      expect(summaryAfterSuccess.body.lastPayment).toMatchObject({
        id: payment2Id,
        amount: 100,
        status: 'success',
        mpesaReceipt: 'QJK7778889',
      });

      const profRow = await pool.query<{ is_available: boolean }>(
        'select is_available from public.provider_profiles where user_id = $1',
        [provider1Id],
      );
      expect(profRow.rows[0]?.is_available).toBe(true);

      // Admin commission overview: GET /api/admin/commission-payments
      const adminListRes = await request(app)
        .get('/api/admin/commission-payments')
        .set('Authorization', `Bearer ${adminId}`);
      expect(adminListRes.status).toBe(200);
      expect(Array.isArray(adminListRes.body.payments)).toBe(true);
      expect(Array.isArray(adminListRes.body.owing)).toBe(true);

      const p1Owing = adminListRes.body.owing.find(
        (o: { userId: string }) => o.userId === provider1Id,
      );
      expect(p1Owing).toMatchObject({
        userId: provider1Id,
        name: 'Name p7prov1',
        commissionOwed: 440,
        commissionBlocked: false,
      });
      const p1Pay = adminListRes.body.payments.find(
        (p: { id: string }) => p.id === payment2Id,
      );
      expect(p1Pay).toMatchObject({
        id: payment2Id,
        amount: 100,
        status: 'success',
        mpesaReceipt: 'QJK7778889',
      });
      expect(typeof p1Pay?.phone).toBe('string');
      expect(p1Pay).toHaveProperty('checkoutRequestId');

      // Customer cannot call GET /api/admin/commission-payments -> 403 FORBIDDEN
      const custForbidden = await request(app)
        .get('/api/admin/commission-payments')
        .set('Authorization', `Bearer ${customerId}`);
      expect(custForbidden.status).toBe(403);
    });

    it('Reference Backend behavior: POST /api/providers/:id/pay-commission and POST /api/daraja/callback', async () => {
      // 1. Mismatched :id -> 403 "Can only pay your own commission"
      const mismatchRes = await request(app)
        .post(`/api/providers/${provider1Id}/pay-commission`)
        .set('Authorization', `Bearer ${provider2Id}`);
      expect(mismatchRes.status).toBe(403);
      expect(mismatchRes.body.error.message).toBe('Can only pay your own commission');

      // 2. Provider2 pays commission (commission_owed = 120)
      const payRefRes = await request(app)
        .post(`/api/providers/${provider2Id}/pay-commission`)
        .set('Authorization', `Bearer ${provider2Id}`);
      expect(payRefRes.status).toBe(201);
      expect(payRefRes.body).toHaveProperty('payment');
      expect(payRefRes.body).toHaveProperty('daraja_response');
      expect(payRefRes.body.payment.amount).toBe(120);
      expect(payRefRes.body.payment.status).toBe('pending');

      const checkoutRef =
        payRefRes.body.payment.checkoutRequestId ||
        payRefRes.body.daraja_response?.CheckoutRequestID;

      // 3. Callback hits /api/daraja/callback (public, no token required in URL)
      const cbRefRes = await request(app)
        .post('/api/daraja/callback')
        .send({
          Body: {
            stkCallback: {
              MerchantRequestID: 'mr_ref_1',
              CheckoutRequestID: checkoutRef,
              ResultCode: 0,
              ResultDesc: 'The service request is processed successfully.',
              CallbackMetadata: {
                Item: [
                  { Name: 'Amount', Value: 120 },
                  { Name: 'MpesaReceiptNumber', Value: 'QJKREF0001' },
                ],
              },
            },
          },
        });
      expect(cbRefRes.status).toBe(200);
      expect(cbRefRes.body).toEqual({ ResultCode: 0, ResultDesc: 'Accepted' });

      // 4. Check provider2 profile has commission_owed = 0, is_available = true
      const p2Profile = await pool.query<{ commission_owed: number; is_available: boolean }>(
        'select commission_owed, is_available from public.provider_profiles where user_id = $1',
        [provider2Id],
      );
      expect(p2Profile.rows[0]?.commission_owed).toBe(0);
      expect(p2Profile.rows[0]?.is_available).toBe(true);

      // 5. Check notification created with kind 'payment_settled'
      const notifRes = await pool.query<{ kind: string; message: string }>(
        "select kind, message from public.notifications where user_id = $1 and kind = 'payment_settled'",
        [provider2Id],
      );
      expect(notifRes.rows.length).toBe(1);
      expect(notifRes.rows[0]?.message).toBe(
        'Your commission payment of KES 120 was successful. Your account is now active.',
      );

      // 6. Hardening: Replaying callback on finalized payment is a safe idempotent no-op (200 OK, no duplicate notification)
      const cbReplay = await request(app)
        .post('/api/daraja/callback')
        .send({
          Body: {
            stkCallback: {
              MerchantRequestID: 'mr_ref_1',
              CheckoutRequestID: checkoutRef,
              ResultCode: 0,
              ResultDesc: 'The service request is processed successfully.',
            },
          },
        });
      expect(cbReplay.status).toBe(200);
      expect(cbReplay.body).toEqual({ ResultCode: 0, ResultDesc: 'Accepted' });

      const notifRes2 = await pool.query<{ kind: string }>(
        "select kind from public.notifications where user_id = $1 and kind = 'payment_settled'",
        [provider2Id],
      );
      expect(notifRes2.rows.length).toBe(1);
    });
  },
);
