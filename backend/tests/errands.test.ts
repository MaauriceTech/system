import 'dotenv/config';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import sharp from 'sharp';
import type pg from 'pg';
import { createApp } from '../src/app.js';
import { createPool } from '../src/db/pool.js';
import type { AuthDeps, AuthUser, Role } from '../src/middleware/auth.js';
import { createErrandRouter } from '../src/routes/errands.js';
import { createProviderRouter } from '../src/routes/providers.js';
import {
  calculateCommission,
  computeResponseWindow,
  getAllowedActions,
  shouldAutoConfirmAt,
  type ProofStorageAdapter,
} from '../src/services/errandService.js';
import { createTestUser, cleanupTestUsers } from './factories.js';

describe('Phase 4 pure unit rules: commission, response window, lifecycle, auto-confirm', () => {
  it('computes commission using integer half-up rounding (350->35/315, 225->23/202, 155->16/139, 175->18/157)', () => {
    expect(calculateCommission(350)).toEqual({ commissionAmount: 35, providerEarnings: 315 });
    expect(calculateCommission(225)).toEqual({ commissionAmount: 23, providerEarnings: 202 });
    expect(calculateCommission(155)).toEqual({ commissionAmount: 16, providerEarnings: 139 });
    expect(calculateCommission(175)).toEqual({ commissionAmount: 18, providerEarnings: 157 });
  });

  it('computes the reply window: Express 15m, Standard and Scheduled 1h30m', () => {
    const createdAt = new Date('2026-05-01T10:00:00.000Z');
    const at = (min: number) => new Date(createdAt.getTime() + min * 60_000);
    const unresp = (urgency: 'express' | 'standard' | 'scheduled', min: number) =>
      computeResponseWindow(createdAt, 'pending', urgency, at(min)).isUnresponsive;

    expect(unresp('express', 14)).toBe(false);
    expect(unresp('express', 15)).toBe(true);
    expect(unresp('standard', 89)).toBe(false);
    expect(unresp('standard', 90)).toBe(true);
    expect(unresp('scheduled', 89)).toBe(false);
    expect(unresp('scheduled', 90)).toBe(true);

    // Non-pending status is never unresponsive
    expect(computeResponseWindow(createdAt, 'accepted', 'express', at(120)).isUnresponsive).toBe(false);
  });

  it('evaluates auto-confirm grace period at 47h (false), 48h (true), and 49h (true)', () => {
    const completedAt = new Date('2026-05-01T10:00:00.000Z');
    expect(
      shouldAutoConfirmAt(
        'completed',
        completedAt,
        new Date(completedAt.getTime() + 47 * 3_600_000),
      ),
    ).toBe(false);
    expect(
      shouldAutoConfirmAt(
        'completed',
        completedAt,
        new Date(completedAt.getTime() + 48 * 3_600_000),
      ),
    ).toBe(true);
    expect(
      shouldAutoConfirmAt(
        'completed',
        completedAt,
        new Date(completedAt.getTime() + 49 * 3_600_000),
      ),
    ).toBe(true);
  });

  it('computes allowedActions for customer, provider, and admin across statuses', () => {
    const cust = { id: 'c1', role: 'customer' as const };
    const prov = { id: 'p1', role: 'provider' as const };
    const adm = { id: 'a1', role: 'admin' as const };

    expect(getAllowedActions('pending', 'c1', 'p1', cust)).toEqual(['cancel']);
    expect(getAllowedActions('pending', 'c1', 'p1', prov)).toEqual(['accept', 'reject']);
    expect(getAllowedActions('pending', 'c1', 'p1', adm)).toEqual([]);

    expect(getAllowedActions('accepted', 'c1', 'p1', cust)).toEqual(['cancel']);
    expect(getAllowedActions('accepted', 'c1', 'p1', prov)).toEqual(['handback', 'start']);

    expect(getAllowedActions('in_progress', 'c1', 'p1', cust)).toEqual([]);
    expect(getAllowedActions('in_progress', 'c1', 'p1', prov)).toEqual(['complete']);

    expect(getAllowedActions('completed', 'c1', 'p1', cust)).toEqual(['confirm']);
    expect(getAllowedActions('completed', 'c1', 'p1', prov)).toEqual([]);

    expect(getAllowedActions('confirmed', 'c1', 'p1', cust)).toEqual([]);
    expect(getAllowedActions('confirmed', 'c1', 'p1', prov)).toEqual([]);
  });
});

const hasDb = Boolean(process.env.DATABASE_URL);

describe.skipIf(!hasDb)('Phase 4: Errands endpoints (T-4.1 to T-4.5 DB integration)', () => {
  let pool: pg.Pool;
  let app: ReturnType<typeof createApp>;
  const createdUserIds: string[] = [];

  let adminId: string;
  let customer1Id: string;
  let customer2Id: string;
  let provider1Id: string;
  let provider2Id: string;

  const uploadedFiles = new Map<string, { buffer: Buffer; contentType: string }>();
  const mockStorage: ProofStorageAdapter = {
    async uploadProof(path, buffer, contentType) {
      uploadedFiles.set(path, { buffer, contentType });
    },
    async createSignedProofUrl(path) {
      if (!uploadedFiles.has(path)) return null;
      return `https://storage.test.local/proofs/${path}?token=signed`;
    },
  };

  async function seedUser(role: Role, label: string, phone: string | null = null): Promise<string> {
    const u = await createTestUser(pool, { role, label, phone, name: `Name ${label}` });
    createdUserIds.push(u.id);
    return u.id;
  }

  beforeAll(async () => {
    pool = createPool(process.env.DATABASE_URL!);
    adminId = await seedUser('admin', 'p4adm');
    customer1Id = await seedUser('customer', 'p4cust1');
    customer2Id = await seedUser('customer', 'p4cust2');
    provider1Id = await seedUser('provider', 'p4prov1', '+254710000001');
    provider2Id = await seedUser('provider', 'p4prov2', '+254710000002');

    // Create listings for provider1 and provider2
    await pool.query(
      `insert into public.provider_profiles (
         user_id, service_type, area, price, express_fee,
         is_available, express_eligible, accepts_express, rating, rating_count, completed_count
       )
       values
         ($1, 'Shopping', 'Nyeri CBD', 225, 350, true, true, true, 4.6, 6, 10),
         ($2, 'Shopping', 'Nyeri CBD', 200, 300, true, true, true, 4.4, 5, 8)`,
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
        a.use('/api', createProviderRouter(pool, authDeps));
        a.use('/api', createErrandRouter(pool, authDeps, mockStorage));
      },
    });
  });

  afterAll(async () => {
    await cleanupTestUsers(pool, createdUserIds);
    await pool.end();
  });

  it('T-4.1: validates input, guards duplicate pending requests, re-checks provider availability, and handles retry chains', async () => {
    // Scheduled errand less than 4h ahead -> 400 VALIDATION_FAILED (anything sooner is Express)
    const tooSoon = new Date(Date.now() + 3.5 * 3_600_000).toISOString();
    const badSched = await request(app)
      .post('/api/errands')
      .set('Authorization', `Bearer ${customer1Id}`)
      .send({
        providerId: provider1Id,
        serviceType: 'Shopping',
        area: 'Nyeri CBD',
        urgency: 'scheduled',
        scheduledFor: tooSoon,
        description: 'Buy groceries at Naivas Nyeri CBD',
      });
    expect(badSched.status).toBe(400);
    expect(badSched.body.error.code).toBe('VALIDATION_FAILED');

    // Create an Express errand with provider1 -> 201, serviceFee = 350
    const createRes = await request(app)
      .post('/api/errands')
      .set('Authorization', `Bearer ${customer1Id}`)
      .send({
        providerId: provider1Id,
        serviceType: 'Shopping',
        area: 'Nyeri CBD',
        urgency: 'express',
        description: 'Urgent shopping at Naivas supermarket',
      });
    expect(createRes.status).toBe(201);
    const firstErrandId: string = createRes.body.id;
    expect(createRes.body).toMatchObject({
      customerId: customer1Id,
      providerId: provider1Id,
      serviceType: 'Shopping',
      area: 'Nyeri CBD',
      urgency: 'express',
      status: 'pending',
      serviceFee: 350,
      isUnresponsive: false,
      chatOpen: false,
      canRate: false,
      allowedActions: ['cancel'],
    });

    // Second identical pending request -> 409 DUPLICATE_REQUEST
    const dupRes = await request(app)
      .post('/api/errands')
      .set('Authorization', `Bearer ${customer1Id}`)
      .send({
        providerId: provider1Id,
        serviceType: 'Shopping',
        area: 'Nyeri CBD',
        urgency: 'express',
        description: 'Urgent shopping at Naivas supermarket',
      });
    expect(dupRes.status).toBe(409);
    expect(dupRes.body.error.code).toBe('DUPLICATE_REQUEST');

    // Retrying while still within 30m Express response window -> 400 VALIDATION_FAILED
    const prematureRetry = await request(app)
      .post('/api/errands')
      .set('Authorization', `Bearer ${customer1Id}`)
      .send({
        providerId: provider2Id,
        serviceType: 'Shopping',
        area: 'Nyeri CBD',
        urgency: 'express',
        description: 'Urgent shopping at Naivas supermarket',
        retryOf: firstErrandId,
      });
    expect(prematureRetry.status).toBe(400);
    expect(prematureRetry.body.error.code).toBe('VALIDATION_FAILED');

    // Move errand created_at back 35 minutes -> firstErrand (Express, 15 min) becomes unresponsive
    await pool.query(
      "update public.errands set created_at = now() - interval '35 minutes' where id = $1",
      [firstErrandId],
    );

    const checkUnresp = await request(app)
      .get(`/api/errands/${firstErrandId}`)
      .set('Authorization', `Bearer ${customer1Id}`);
    expect(checkUnresp.status).toBe(200);
    expect(checkUnresp.body.isUnresponsive).toBe(true);

    // Retrying with the SAME provider1 (who did not respond) fails with 409 PROVIDER_NO_LONGER_AVAILABLE
    const retrySameProvider = await request(app)
      .post('/api/errands')
      .set('Authorization', `Bearer ${customer1Id}`)
      .send({
        providerId: provider1Id,
        serviceType: 'Shopping',
        area: 'Nyeri CBD',
        urgency: 'express',
        description: 'Urgent shopping at Naivas supermarket',
        retryOf: firstErrandId,
      });
    expect(retrySameProvider.status).toBe(409);
    expect(retrySameProvider.body.error.code).toBe('PROVIDER_NO_LONGER_AVAILABLE');

    // Retrying with provider2 succeeds, links retryOf, and cancels the unresponsive pending errand!
    const retryOk = await request(app)
      .post('/api/errands')
      .set('Authorization', `Bearer ${customer1Id}`)
      .send({
        providerId: provider2Id,
        serviceType: 'Shopping',
        area: 'Nyeri CBD',
        urgency: 'express',
        description: 'Urgent shopping at Naivas supermarket',
        retryOf: firstErrandId,
      });
    expect(retryOk.status).toBe(201);
    expect(retryOk.body.retryOf).toBe(firstErrandId);
    expect(retryOk.body.providerId).toBe(provider2Id);
    expect(retryOk.body.serviceFee).toBe(300);

    // Verify firstErrand was set to 'cancelled' in the same transaction
    const oldErrand = await request(app)
      .get(`/api/errands/${firstErrandId}`)
      .set('Authorization', `Bearer ${customer1Id}`);
    expect(oldErrand.status).toBe(200);
    expect(oldErrand.body.status).toBe('cancelled');
    expect(oldErrand.body.providerProfile).toMatchObject({
      userId: provider1Id,
      serviceType: 'Shopping',
      area: 'Nyeri CBD',
      price: 225,
      expressFee: 350,
      rating: 4.6,
      ratingCount: 6,
      completedCount: 10,
    });

    // Stale selection check: if provider2 toggles availability off, selecting them returns 409 PROVIDER_NO_LONGER_AVAILABLE
    await request(app)
      .patch('/api/provider/availability')
      .set('Authorization', `Bearer ${provider2Id}`)
      .send({ isAvailable: false });

    const staleRes = await request(app)
      .post('/api/errands')
      .set('Authorization', `Bearer ${customer1Id}`)
      .send({
        providerId: provider2Id,
        serviceType: 'Shopping',
        area: 'Nyeri CBD',
        urgency: 'standard',
        description: 'Another shopping request while provider unavailable',
      });
    expect(staleRes.status).toBe(409);
    expect(staleRes.body.error.code).toBe('PROVIDER_NO_LONGER_AVAILABLE');

    // Restore provider2 availability and re-enable Express before subsequent tests
    await request(app)
      .patch('/api/provider/availability')
      .set('Authorization', `Bearer ${provider2Id}`)
      .send({ isAvailable: true });
    await request(app)
      .patch('/api/provider/express')
      .set('Authorization', `Bearer ${provider2Id}`)
      .send({ acceptsExpress: true });
  });

  it('T-4.2 & T-4.3: enforces access control, reject notification, full lifecycle, proof upload (T-4.4), and threshold blocking', async () => {
    // Create an errand with provider1, then provider1 rejects it -> notification created, and retry leaves it 'rejected'
    const toRejectRes = await request(app)
      .post('/api/errands')
      .set('Authorization', `Bearer ${customer1Id}`)
      .send({
        providerId: provider1Id,
        serviceType: 'Shopping',
        area: 'Nyeri CBD',
        urgency: 'standard',
        description: 'Buy 2kg maize flour and milk from town',
      });
    expect(toRejectRes.status).toBe(201);
    const rejectedErrandId: string = toRejectRes.body.id;

    // Customer2 (non-party) gets 404 NOT_FOUND on GET and POST status
    const nonPartyGet = await request(app)
      .get(`/api/errands/${rejectedErrandId}`)
      .set('Authorization', `Bearer ${customer2Id}`);
    expect(nonPartyGet.status).toBe(404);
    expect(nonPartyGet.body.error.code).toBe('NOT_FOUND');

    const nonPartyStatus = await request(app)
      .post(`/api/errands/${rejectedErrandId}/status`)
      .set('Authorization', `Bearer ${customer2Id}`)
      .send({ action: 'cancel' });
    expect(nonPartyStatus.status).toBe(404);

    // Admin can GET any errand (read-only), with empty allowedActions
    const adminGet = await request(app)
      .get(`/api/errands/${rejectedErrandId}`)
      .set('Authorization', `Bearer ${adminId}`);
    expect(adminGet.status).toBe(200);
    expect(adminGet.body.allowedActions).toEqual([]);

    // Customer1 trying provider action 'accept' -> 403 FORBIDDEN
    const wrongRole = await request(app)
      .post(`/api/errands/${rejectedErrandId}/status`)
      .set('Authorization', `Bearer ${customer1Id}`)
      .send({ action: 'accept' });
    expect(wrongRole.status).toBe(403);
    expect(wrongRole.body.error.code).toBe('FORBIDDEN');

    // Provider1 rejects -> status = 'rejected' and creates request_rejected notification
    const rejectRes = await request(app)
      .post(`/api/errands/${rejectedErrandId}/status`)
      .set('Authorization', `Bearer ${provider1Id}`)
      .send({ action: 'reject' });
    expect(rejectRes.status).toBe(200);
    expect(rejectRes.body.status).toBe('rejected');

    const notifRes = await pool.query<{ kind: string; message: string }>(
      'select kind, message from public.notifications where user_id = $1 and errand_id = $2',
      [customer1Id, rejectedErrandId],
    );
    expect(notifRes.rows).toHaveLength(1);
    expect(notifRes.rows[0]?.kind).toBe('request_rejected');
    expect(notifRes.rows[0]?.message).toBe('Your errand request was not accepted by Name p4prov1.');

    // Retry from rejected errand with provider2 -> rejected errand stays 'rejected'
    const retryFromRejected = await request(app)
      .post('/api/errands')
      .set('Authorization', `Bearer ${customer1Id}`)
      .send({
        providerId: provider2Id,
        serviceType: 'Shopping',
        area: 'Nyeri CBD',
        urgency: 'express',
        description: 'Buy 2kg maize flour and milk from town',
        retryOf: rejectedErrandId,
      });
    expect(retryFromRejected.status).toBe(201);
    const activeErrandId: string = retryFromRejected.body.id;

    const verifyStillRejected = await request(app)
      .get(`/api/errands/${rejectedErrandId}`)
      .set('Authorization', `Bearer ${customer1Id}`);
    expect(verifyStillRejected.body.status).toBe('rejected');

    // Proof upload while still 'pending' -> 409 INVALID_TRANSITION
    const testPngLarge = await sharp({
      create: {
        width: 1400,
        height: 800,
        channels: 3,
        background: { r: 20, g: 120, b: 220 },
      },
    })
      .png()
      .toBuffer();

    const proofPending = await request(app)
      .post(`/api/errands/${activeErrandId}/proof`)
      .set('Authorization', `Bearer ${provider2Id}`)
      .attach('file', testPngLarge, { filename: 'proof.png', contentType: 'image/png' });
    expect(proofPending.status).toBe(409);
    expect(proofPending.body.error.code).toBe('INVALID_TRANSITION');

    // Provider2 accepts -> status = 'accepted', chatOpen = true
    const acceptRes = await request(app)
      .post(`/api/errands/${activeErrandId}/status`)
      .set('Authorization', `Bearer ${provider2Id}`)
      .send({ action: 'accept' });
    expect(acceptRes.status).toBe(200);
    expect(acceptRes.body.status).toBe('accepted');
    expect(acceptRes.body.chatOpen).toBe(true);
    // While the errand is live the customer can see the runner's phone number
    expect(acceptRes.body.provider.phone).toBe('+254710000002');

    // Provider2 starts -> status = 'in_progress'
    const startRes = await request(app)
      .post(`/api/errands/${activeErrandId}/status`)
      .set('Authorization', `Bearer ${provider2Id}`)
      .send({ action: 'start' });
    expect(startRes.status).toBe(200);
    expect(startRes.body.status).toBe('in_progress');

    // Customer cannot cancel once in_progress -> 409 INVALID_TRANSITION
    const cancelLate = await request(app)
      .post(`/api/errands/${activeErrandId}/status`)
      .set('Authorization', `Bearer ${customer1Id}`)
      .send({ action: 'cancel' });
    expect(cancelLate.status).toBe(409);
    expect(cancelLate.body.error.code).toBe('INVALID_TRANSITION');

    // Customer cannot upload proof -> 403 FORBIDDEN
    const custProof = await request(app)
      .post(`/api/errands/${activeErrandId}/proof`)
      .set('Authorization', `Bearer ${customer1Id}`)
      .attach('file', testPngLarge, { filename: 'proof.png', contentType: 'image/png' });
    expect(custProof.status).toBe(403);
    expect(custProof.body.error.code).toBe('FORBIDDEN');

    // Provider2 uploads proof while in_progress -> resized to <= 1000px and returns signed URL
    const proofOk = await request(app)
      .post(`/api/errands/${activeErrandId}/proof`)
      .set('Authorization', `Bearer ${provider2Id}`)
      .attach('file', testPngLarge, { filename: 'proof.png', contentType: 'image/png' });
    expect(proofOk.status).toBe(200);
    expect(proofOk.body.proofUrl).toContain(`${activeErrandId}/proof.png`);

    const stored = uploadedFiles.get(`${activeErrandId}/proof.png`);
    expect(stored).toBeDefined();
    const resizedMeta = await sharp(stored!.buffer).metadata();
    expect(resizedMeta.width).toBe(1000);

    // WebP is accepted too (same formats as profile photos) and stored as a resized JPEG
    const testWebp = await sharp({
      create: { width: 1400, height: 800, channels: 3, background: { r: 200, g: 60, b: 40 } },
    })
      .webp()
      .toBuffer();
    const proofWebp = await request(app)
      .post(`/api/errands/${activeErrandId}/proof`)
      .set('Authorization', `Bearer ${provider2Id}`)
      .attach('file', testWebp, { filename: 'proof.webp', contentType: 'image/webp' });
    expect(proofWebp.status).toBe(200);
    expect(proofWebp.body.proofUrl).toContain(`${activeErrandId}/proof.jpg`);
    const storedWebp = uploadedFiles.get(`${activeErrandId}/proof.jpg`);
    expect(storedWebp).toBeDefined();
    const webpMeta = await sharp(storedWebp!.buffer).metadata();
    expect(webpMeta.format).toBe('jpeg');
    expect(webpMeta.width).toBe(1000);

    // A file that claims to be WebP but isn't an image is still rejected
    const fakeWebp = await request(app)
      .post(`/api/errands/${activeErrandId}/proof`)
      .set('Authorization', `Bearer ${provider2Id}`)
      .attach('file', Buffer.from('not really an image'), {
        filename: 'x.webp',
        contentType: 'image/webp',
      });
    expect(fakeWebp.status).toBe(400);

    // Provider2 completes -> status = 'completed', completedAt set
    const completeRes = await request(app)
      .post(`/api/errands/${activeErrandId}/status`)
      .set('Authorization', `Bearer ${provider2Id}`)
      .send({ action: 'complete' });
    expect(completeRes.status).toBe(200);
    expect(completeRes.body.status).toBe('completed');
    expect(completeRes.body.completedAt).toBeTruthy();

    // Set provider2 commission_owed to 480 so confirming this KES 300 errand (+30 commission = 510) crosses 500 threshold
    await pool.query(
      'update public.provider_profiles set commission_owed = 480 where user_id = $1',
      [provider2Id],
    );

    // Customer1 confirms -> status = 'confirmed', commissionAmount = 30, canRate = true, provider2 blocked but still isAvailable = true
    const confirmRes = await request(app)
      .post(`/api/errands/${activeErrandId}/status`)
      .set('Authorization', `Bearer ${customer1Id}`)
      .send({ action: 'confirm' });
    expect(confirmRes.status).toBe(200);
    expect(confirmRes.body).toMatchObject({
      status: 'confirmed',
      serviceFee: 300,
      commissionAmount: 30,
      autoConfirmed: false,
      canRate: true,
      allowedActions: [],
    });
    // Once confirmed, phone numbers are hidden again from both parties (admins keep access)
    expect(confirmRes.body.provider.phone).toBeUndefined();
    const custAfterConfirm = await request(app)
      .get(`/api/errands/${activeErrandId}`)
      .set('Authorization', `Bearer ${customer1Id}`);
    expect(custAfterConfirm.body.provider.phone).toBeUndefined();
    const adminAfterConfirm = await request(app)
      .get(`/api/errands/${activeErrandId}`)
      .set('Authorization', `Bearer ${adminId}`);
    expect(adminAfterConfirm.body.provider.phone).toBe('+254710000002');

    const profAfter = await pool.query<{
      commission_owed: number;
      commission_blocked: boolean;
      is_available: boolean;
      completed_count: number;
    }>(
      'select commission_owed, commission_blocked, is_available, completed_count from public.provider_profiles where user_id = $1',
      [provider2Id],
    );
    expect(profAfter.rows[0]).toEqual({
      commission_owed: 510,
      commission_blocked: true,
      is_available: true, // availability is never changed by blocking
      completed_count: 9,
    });

    // Blocked provider2 (owes 510) cannot accept ANY new errand, even a request sent before the block,
    // but can still start and finish an errand accepted before the block.
    const seeded = await pool.query<{ id: string; status: string }>(
      `insert into public.errands (
         customer_id, provider_id, service_type, area, urgency, description, status, service_fee
       )
       values
         ($1, $2, 'Shopping', 'Nyeri CBD', 'standard', 'Pick up a parcel sent before the block', 'pending', 200),
         ($1, $2, 'Shopping', 'Nyeri CBD', 'standard', 'Errand accepted before the block was hit', 'accepted', 200)
       returning id, status`,
      [customer2Id, provider2Id],
    );
    const pendingId = seeded.rows.find((r) => r.status === 'pending')!.id;
    const acceptedId = seeded.rows.find((r) => r.status === 'accepted')!.id;

    const blockedAccept = await request(app)
      .post(`/api/errands/${pendingId}/status`)
      .set('Authorization', `Bearer ${provider2Id}`)
      .send({ action: 'accept' });
    expect(blockedAccept.status).toBe(409);
    expect(blockedAccept.body.error.code).toBe('COMMISSION_LIMIT_REACHED');
    const stillPending = await pool.query<{ status: string }>(
      'select status from public.errands where id = $1',
      [pendingId],
    );
    expect(stillPending.rows[0]!.status).toBe('pending');

    // The customer is told straight away that this runner can't take it, so they can pick another
    const customerView = await request(app)
      .get(`/api/errands/${pendingId}`)
      .set('Authorization', `Bearer ${customer2Id}`);
    expect(customerView.status).toBe(200);
    expect(customerView.body.providerPaused).toBe(true);
    expect(customerView.body.isUnresponsive).toBe(true);

    // Declining is still allowed so the customer can move on quickly
    const blockedReject = await request(app)
      .post(`/api/errands/${pendingId}/status`)
      .set('Authorization', `Bearer ${provider2Id}`)
      .send({ action: 'reject' });
    expect(blockedReject.status).toBe(200);

    const startOld = await request(app)
      .post(`/api/errands/${acceptedId}/status`)
      .set('Authorization', `Bearer ${provider2Id}`)
      .send({ action: 'start' });
    expect(startOld.status).toBe(200);
    expect(startOld.body.status).toBe('in_progress');
    const completeOld = await request(app)
      .post(`/api/errands/${acceptedId}/status`)
      .set('Authorization', `Bearer ${provider2Id}`)
      .send({ action: 'complete' });
    expect(completeOld.status).toBe(200);
    expect(completeOld.body.status).toBe('completed');

    // Requests time out: a Standard request older than 1 h 30 min can no longer be accepted
    const stale = await pool.query<{ id: string }>(
      `insert into public.errands (
         customer_id, provider_id, service_type, area, urgency, description, status, service_fee, created_at
       )
       values ($1, $2, 'Shopping', 'Nyeri CBD', 'standard', 'Request that nobody answered in time', 'pending', 200,
               now() - interval '3 hours')
       returning id`,
      [customer1Id, provider1Id],
    );
    const lateAccept = await request(app)
      .post(`/api/errands/${stale.rows[0]!.id}/status`)
      .set('Authorization', `Bearer ${provider1Id}`)
      .send({ action: 'accept' });
    expect(lateAccept.status).toBe(409);
    expect(lateAccept.body.error.code).toBe('REQUEST_EXPIRED');
  });

  it('T-4.5: lazy autoConfirmDue confirms completed errands after 48h (not at 47h) and is idempotent', async () => {
    // Create, accept, start, and complete an errand with provider1 (standard fee = 225 -> commission 23, earnings 202)
    const createRes = await request(app)
      .post('/api/errands')
      .set('Authorization', `Bearer ${customer1Id}`)
      .send({
        providerId: provider1Id,
        serviceType: 'Shopping',
        area: 'Nyeri CBD',
        urgency: 'standard',
        description: 'Deliver fresh vegetables from Karatina market stall',
      });
    expect(createRes.status).toBe(201);
    const errandId: string = createRes.body.id;

    await request(app)
      .post(`/api/errands/${errandId}/status`)
      .set('Authorization', `Bearer ${provider1Id}`)
      .send({ action: 'accept' });
    await request(app)
      .post(`/api/errands/${errandId}/status`)
      .set('Authorization', `Bearer ${provider1Id}`)
      .send({ action: 'start' });
    await request(app)
      .post(`/api/errands/${errandId}/status`)
      .set('Authorization', `Bearer ${provider1Id}`)
      .send({ action: 'complete' });

    // Move completed_at back 47 hours -> still 'completed'
    await pool.query(
      "update public.errands set completed_at = now() - interval '47 hours' where id = $1",
      [errandId],
    );
    const at47h = await request(app)
      .get(`/api/errands/${errandId}`)
      .set('Authorization', `Bearer ${customer1Id}`);
    expect(at47h.status).toBe(200);
    expect(at47h.body.status).toBe('completed');
    expect(at47h.body.autoConfirmed).toBe(false);

    // Move completed_at back 49 hours total -> lazy auto-confirm triggers on GET
    await pool.query(
      "update public.errands set completed_at = now() - interval '49 hours' where id = $1",
      [errandId],
    );
    const at49h = await request(app)
      .get(`/api/errands/${errandId}`)
      .set('Authorization', `Bearer ${customer1Id}`);
    expect(at49h.status).toBe(200);
    expect(at49h.body).toMatchObject({
      status: 'confirmed',
      serviceFee: 225,
      commissionAmount: 23,
      autoConfirmed: true,
      canRate: true,
    });

    // Subsequent GETs or listMyErrands do not duplicate the transaction or commission
    await request(app).get('/api/errands').set('Authorization', `Bearer ${customer1Id}`);

    const txRes = await pool.query<{
      service_fee: number;
      commission_amount: number;
      provider_earnings: number;
    }>(
      'select service_fee, commission_amount, provider_earnings from public.transactions where errand_id = $1',
      [errandId],
    );
    expect(txRes.rows).toHaveLength(1);
    expect(txRes.rows[0]).toEqual({
      service_fee: 225,
      commission_amount: 23,
      provider_earnings: 202,
    });
  });
});
