import 'dotenv/config';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import type pg from 'pg';
import { createApp } from '../src/app.js';
import { createPool } from '../src/db/pool.js';
import type { AuthDeps, AuthUser, Role } from '../src/middleware/auth.js';
import { createProviderRouter } from '../src/routes/providers.js';
import { matchAndRankCandidates, type ProviderCandidate } from '../src/services/providerService.js';
import { validateListingInput } from '../src/services/validation.js';
import { createTestUser, cleanupTestUsers } from './factories.js';

describe('provider validation & pure 3-layer matching rules', () => {
  it('validates price bounds (50..5000), Express fee (>= price, <= 10000), and strips privileged fields', () => {
    const valid = validateListingInput({
      serviceType: 'Shopping',
      area: 'Nyeri CBD',
      price: 250,
      expressFee: 350,
      isAvailable: true,
      expressEligible: true,
      adminVerified: true,
    });
    expect(valid).toEqual({
      serviceType: 'Shopping',
      area: 'Nyeri CBD',
      price: 250,
      expressFee: 350,
      isAvailable: true,
    });
    expect('expressEligible' in valid).toBe(false);
    expect('adminVerified' in valid).toBe(false);

    // Express fee lower than price -> VALIDATION_FAILED
    expect(() =>
      validateListingInput({
        serviceType: 'Shopping',
        area: 'Nyeri CBD',
        price: 300,
        expressFee: 200,
        isAvailable: true,
      }),
    ).toThrowError();

    // Price out of range -> VALIDATION_FAILED
    expect(() =>
      validateListingInput({
        serviceType: 'Shopping',
        area: 'Nyeri CBD',
        price: 40,
        expressFee: null,
        isAvailable: true,
      }),
    ).toThrowError();
  });

  it('applies all 3 matching layers, fee calculation, and deterministic ranking', () => {
    const base: ProviderCandidate = {
      userId: '00000000-0000-4000-8000-000000000010',
      name: 'Provider A',
      userStatus: 'active',
      serviceType: 'Shopping',
      area: 'Nyeri CBD',
      price: 200,
      expressFee: 300,
      isAvailable: true,
      expressEligible: true,
      acceptsExpress: true,
      commissionBlocked: false,
      rating: 4.5,
      ratingCount: 6,
      completedCount: 10,
      adminVerified: false,
    };

    const candidates: ProviderCandidate[] = [
      // P1: eligible + acceptsExpress, rating 4.5, completed 10
      base,
      // P2: higher rating 4.8 -> should rank 1st
      {
        ...base,
        userId: '00000000-0000-4000-8000-000000000020',
        name: 'Provider B',
        rating: 4.8,
        completedCount: 5,
        expressFee: null, // Express fee falls back to price (200)
      },
      // P3: same rating 4.5 as P1, higher completedCount 15 -> ranks above P1
      {
        ...base,
        userId: '00000000-0000-4000-8000-000000000030',
        name: 'Provider C',
        rating: 4.5,
        completedCount: 15,
      },
      // P4: eligible but acceptsExpress = false (excluded in Express, included in Standard)
      {
        ...base,
        userId: '00000000-0000-4000-8000-000000000040',
        name: 'Provider D',
        expressEligible: true,
        acceptsExpress: false,
        rating: 4.9,
      },
      // P5: not eligible (excluded in Express, included in Standard)
      {
        ...base,
        userId: '00000000-0000-4000-8000-000000000050',
        name: 'Provider E',
        expressEligible: false,
        acceptsExpress: false,
        rating: 4.2,
      },
      // P6: commissionBlocked = true (never visible)
      {
        ...base,
        userId: '00000000-0000-4000-8000-000000000060',
        name: 'Blocked Provider',
        commissionBlocked: true,
        rating: 5.0,
      },
      // P7: unavailable (never visible)
      {
        ...base,
        userId: '00000000-0000-4000-8000-000000000070',
        name: 'Unavailable Provider',
        isAvailable: false,
        rating: 5.0,
      },
      // P8: suspended user (never visible)
      {
        ...base,
        userId: '00000000-0000-4000-8000-000000000080',
        name: 'Suspended Provider',
        userStatus: 'suspended',
        rating: 5.0,
      },
    ];

    // Express matching: only P2, P3, P1 pass Layers 1 & 2
    const expressCards = matchAndRankCandidates(candidates, {
      serviceType: 'Shopping',
      area: 'Nyeri CBD',
      urgency: 'express',
    });
    expect(expressCards.map((c) => c.name)).toEqual(['Provider B', 'Provider C', 'Provider A']);
    // Provider B has expressFee = null -> fee is price (200); Provider C has expressFee = 300 -> fee is 300
    expect(expressCards[0]?.fee).toBe(200);
    expect(expressCards[1]?.fee).toBe(300);
    // Never include phone or email
    expect('phone' in (expressCards[0] ?? {})).toBe(false);
    expect('email' in (expressCards[0] ?? {})).toBe(false);

    // Standard matching: skips Layers 1 & 2, so P4 and P5 are included; P6, P7, P8 still excluded
    const standardCards = matchAndRankCandidates(candidates, {
      serviceType: 'Shopping',
      area: 'Nyeri CBD',
      urgency: 'standard',
    });
    expect(standardCards.map((c) => c.name)).toEqual([
      'Provider D',
      'Provider B',
      'Provider C',
      'Provider A',
      'Provider E',
    ]);
    // For standard urgency, fee is always standard price (200)
    expect(standardCards.every((c) => c.fee === 200)).toBe(true);
  });
});

const hasDb = Boolean(process.env.DATABASE_URL);

describe.skipIf(!hasDb)('providers & matching endpoints (DB integration, T-3.1 to T-3.4)', () => {
  let pool: pg.Pool;
  let app: ReturnType<typeof createApp>;
  const createdUserIds: string[] = [];

  let adminId: string;
  let customerId: string;
  let provider1Id: string;
  let provider2Id: string;
  let provider3Id: string;

  async function seedUser(role: Role, label: string, phone: string | null = null): Promise<string> {
    const u = await createTestUser(pool, { role, label, phone, name: `Name ${label}` });
    createdUserIds.push(u.id);
    return u.id;
  }

  beforeAll(async () => {
    pool = createPool(process.env.DATABASE_URL!);
    adminId = await seedUser('admin', 'p3adm');
    customerId = await seedUser('customer', 'p3cust');
    provider1Id = await seedUser('provider', 'p3prov1', '+254711111111');
    provider2Id = await seedUser('provider', 'p3prov2', '+254722222222');
    provider3Id = await seedUser('provider', 'p3prov3', '+254733333333');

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
      },
    });
  });

  afterAll(async () => {
    await cleanupTestUsers(pool, createdUserIds);
    await pool.end();
  });

  it('T-3.1 & T-3.2: returns 404 before listing exists, saves listing, toggles availability & Express', async () => {
    // 404 before saving listing
    const beforeRes = await request(app)
      .get('/api/provider/profile')
      .set('Authorization', `Bearer ${provider1Id}`);
    expect(beforeRes.status).toBe(404);
    expect(beforeRes.body.error.code).toBe('NOT_FOUND');

    // Customer cannot call PUT /api/provider/listing
    const custForbidden = await request(app)
      .put('/api/provider/listing')
      .set('Authorization', `Bearer ${customerId}`)
      .send({
        serviceType: 'Queueing',
        area: 'Othaya',
        price: 200,
        expressFee: 300,
        isAvailable: true,
      });
    expect(custForbidden.status).toBe(403);
    expect(custForbidden.body.error.code).toBe('FORBIDDEN');

    // Save listing for provider1
    const saveRes = await request(app)
      .put('/api/provider/listing')
      .set('Authorization', `Bearer ${provider1Id}`)
      .send({
        serviceType: 'Queueing',
        area: 'Othaya',
        price: 200,
        expressFee: 300,
        isAvailable: true,
        expressEligible: true, // must be ignored!
        adminVerified: true, // must be ignored!
      });
    expect(saveRes.status).toBe(200);
    expect(saveRes.body).toMatchObject({
      userId: provider1Id,
      serviceType: 'Queueing',
      area: 'Othaya',
      price: 200,
      expressFee: 300,
      isAvailable: true,
      expressEligible: false,
      adminVerified: false,
      acceptsExpress: false,
    });

    // Toggling Express while not eligible fails with 409 NOT_ELIGIBLE_FOR_EXPRESS
    const notEligibleRes = await request(app)
      .patch('/api/provider/express')
      .set('Authorization', `Bearer ${provider1Id}`)
      .send({ acceptsExpress: true });
    expect(notEligibleRes.status).toBe(409);
    expect(notEligibleRes.body.error.code).toBe('NOT_ELIGIBLE_FOR_EXPRESS');

    // Mark provider1 eligible in DB and verify Express toggle works
    await pool.query(
      'update public.provider_profiles set express_eligible = true, rating = 4.6, rating_count = 5, completed_count = 6 where user_id = $1',
      [provider1Id],
    );

    const expressOnRes = await request(app)
      .patch('/api/provider/express')
      .set('Authorization', `Bearer ${provider1Id}`)
      .send({ acceptsExpress: true });
    expect(expressOnRes.status).toBe(200);
    expect(expressOnRes.body.acceptsExpress).toBe(true);

    // Toggle availability off -> Express automatically turns off and cannot be enabled while offline
    const availOff = await request(app)
      .patch('/api/provider/availability')
      .set('Authorization', `Bearer ${provider1Id}`)
      .send({ isAvailable: false });
    expect(availOff.status).toBe(200);
    expect(availOff.body.isAvailable).toBe(false);
    expect(availOff.body.acceptsExpress).toBe(false);

    const expressWhileOff = await request(app)
      .patch('/api/provider/express')
      .set('Authorization', `Bearer ${provider1Id}`)
      .send({ acceptsExpress: true });
    expect(expressWhileOff.status).toBe(409);
    expect(expressWhileOff.body.error.code).toBe('PROVIDER_NO_LONGER_AVAILABLE');

    const availOn = await request(app)
      .patch('/api/provider/availability')
      .set('Authorization', `Bearer ${provider1Id}`)
      .send({ isAvailable: true });
    expect(availOn.status).toBe(200);
    expect(availOn.body.isAvailable).toBe(true);
    expect(availOn.body.acceptsExpress).toBe(false);

    // Explicitly re-enable Express after coming back online
    const expressBackOn = await request(app)
      .patch('/api/provider/express')
      .set('Authorization', `Bearer ${provider1Id}`)
      .send({ acceptsExpress: true });
    expect(expressBackOn.status).toBe(200);
    expect(expressBackOn.body.acceptsExpress).toBe(true);
  });

  it('T-3.3 & T-3.4: lists, views detail (with visibility rule), and matches with retry chain exclusions', async () => {
    // Save listings for provider2 (eligible, higher rating 4.9) and provider3 (not eligible)
    await request(app)
      .put('/api/provider/listing')
      .set('Authorization', `Bearer ${provider2Id}`)
      .send({
        serviceType: 'Queueing',
        area: 'Othaya',
        price: 250,
        expressFee: 400,
        isAvailable: true,
      });
    await pool.query(
      'update public.provider_profiles set express_eligible = true, accepts_express = true, rating = 4.9, rating_count = 8, completed_count = 12 where user_id = $1',
      [provider2Id],
    );

    await request(app)
      .put('/api/provider/listing')
      .set('Authorization', `Bearer ${provider3Id}`)
      .send({
        serviceType: 'Queueing',
        area: 'Othaya',
        price: 180,
        expressFee: null,
        isAvailable: true,
      });

    // Browse with filters (customer)
    const listRes = await request(app)
      .get('/api/providers?serviceType=Queueing&area=Othaya')
      .set('Authorization', `Bearer ${customerId}`);
    expect(listRes.status).toBe(200);
    const ids = listRes.body.map((c: { userId: string }) => c.userId);
    expect(ids).toEqual([provider2Id, provider1Id, provider3Id]);
    expect(listRes.body[0].phone).toBeUndefined();

    // Match Express: only provider2 and provider1 appear, with Express fees (400 and 300)
    const matchExpress = await request(app)
      .post('/api/matches')
      .set('Authorization', `Bearer ${customerId}`)
      .send({
        serviceType: 'Queueing',
        area: 'Othaya',
        urgency: 'express',
      });
    expect(matchExpress.status).toBe(200);
    expect(matchExpress.body.map((c: { userId: string }) => c.userId)).toEqual([
      provider2Id,
      provider1Id,
    ]);
    expect(matchExpress.body[0].fee).toBe(400);
    expect(matchExpress.body[1].fee).toBe(300);

    // Seed a rejected errand with provider2, then match with retryOf -> provider2 is excluded!
    const errandRes = await pool.query<{ id: string }>(
      `insert into public.errands (
         customer_id, provider_id, service_type, area, urgency, description, status, service_fee
       )
       values ($1, $2, 'Queueing', 'Othaya', 'express', 'Queue at Huduma Centre for ID', 'rejected', 400)
       returning id`,
      [customerId, provider2Id],
    );
    const rejectedErrandId = errandRes.rows[0]!.id;

    const retryMatch = await request(app)
      .post('/api/matches')
      .set('Authorization', `Bearer ${customerId}`)
      .send({
        serviceType: 'Queueing',
        area: 'Othaya',
        urgency: 'express',
        retryOf: rejectedErrandId,
      });
    expect(retryMatch.status).toBe(200);
    expect(retryMatch.body.map((c: { userId: string }) => c.userId)).toEqual([provider1Id]);

    // Provider detail: visible provider returns 200 for customer; unavailable returns 404 for customer but 200 for admin
    const detailOk = await request(app)
      .get(`/api/providers/${provider1Id}`)
      .set('Authorization', `Bearer ${customerId}`);
    expect(detailOk.status).toBe(200);
    expect(detailOk.body).toMatchObject({
      userId: provider1Id,
      reviews: [],
    });

    await request(app)
      .patch('/api/provider/availability')
      .set('Authorization', `Bearer ${provider3Id}`)
      .send({ isAvailable: false });

    const custHidden = await request(app)
      .get(`/api/providers/${provider3Id}`)
      .set('Authorization', `Bearer ${customerId}`);
    expect(custHidden.status).toBe(404);
    expect(custHidden.body.error.code).toBe('NOT_FOUND');

    const adminCanRead = await request(app)
      .get(`/api/providers/${provider3Id}`)
      .set('Authorization', `Bearer ${adminId}`);
    expect(adminCanRead.status).toBe(200);
    expect(adminCanRead.body.userId).toBe(provider3Id);
  });

  it('uploads & removes provider avatars and persists customer saved providers', async () => {
    // Provider1 uploads a profile photo -> visible on /api/providers & /api/providers/:id
    const uploadRes = await request(app)
      .post('/api/provider/avatar')
      .set('Authorization', `Bearer ${provider1Id}`)
      .attach('file', Buffer.from([0xff, 0xd8, 0xff, 0xd9]), {
        filename: 'avatar.jpg',
        contentType: 'image/jpeg',
      });
    expect(uploadRes.status).toBe(200);
    expect(typeof uploadRes.body.avatarUrl).toBe('string');

    const detailWithAvatar = await request(app)
      .get(`/api/providers/${provider1Id}`)
      .set('Authorization', `Bearer ${customerId}`);
    expect(detailWithAvatar.status).toBe(200);
    expect(detailWithAvatar.body.avatarUrl).toBe(uploadRes.body.avatarUrl);

    // Provider1 removes avatar
    const delAvatarRes = await request(app)
      .delete('/api/provider/avatar')
      .set('Authorization', `Bearer ${provider1Id}`);
    expect(delAvatarRes.status).toBe(200);
    expect(delAvatarRes.body.avatarUrl).toBeNull();

    // Customer saves and unsaves providers across requests
    const initSaved = await request(app)
      .get('/api/saved-providers')
      .set('Authorization', `Bearer ${customerId}`);
    expect(initSaved.status).toBe(200);
    expect(initSaved.body.providerIds).toEqual([]);

    const save1 = await request(app)
      .post(`/api/saved-providers/${provider1Id}`)
      .set('Authorization', `Bearer ${customerId}`);
    expect(save1.status).toBe(200);
    expect(save1.body.providerIds).toEqual([provider1Id]);

    // Idempotent duplicate save
    const saveDup = await request(app)
      .post(`/api/saved-providers/${provider1Id}`)
      .set('Authorization', `Bearer ${customerId}`);
    expect(saveDup.status).toBe(200);
    expect(saveDup.body.providerIds).toEqual([provider1Id]);

    // Providers cannot call customer saved-providers endpoints -> 403 FORBIDDEN
    const provForbidden = await request(app)
      .get('/api/saved-providers')
      .set('Authorization', `Bearer ${provider1Id}`);
    expect(provForbidden.status).toBe(403);

    // Unsave provider
    const unsave1 = await request(app)
      .delete(`/api/saved-providers/${provider1Id}`)
      .set('Authorization', `Bearer ${customerId}`);
    expect(unsave1.status).toBe(200);
    expect(unsave1.body.providerIds).toEqual([]);
  });
});
