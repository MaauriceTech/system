import 'dotenv/config';
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import type pg from 'pg';
import { createApp } from '../src/app.js';
import { createPool } from '../src/db/pool.js';
import type { AuthDeps, AuthUser, Role } from '../src/middleware/auth.js';
import { createErrandRouter } from '../src/routes/errands.js';
import { createProviderRouter } from '../src/routes/providers.js';
import { createTrustRouter } from '../src/routes/trust.js';
import type { ProofStorageAdapter } from '../src/services/errandService.js';
import { calculateExpressEligibility, removeVerification } from '../src/services/trustService.js';
import {
  validateReportErrandInput,
  validateSubmitRatingInput,
} from '../src/services/validation.js';
import { createTestUser, cleanupTestUsers } from './factories.js';

describe('Phase 6 pure unit rules: Express eligibility & trust validation', () => {
  it('evaluates Express eligibility at 4.0/5, 3.9/5, 4.9/4, adminVerified, upheld report override, and suspended status', () => {
    // 5 ratings averaging 4.0 -> eligible
    expect(
      calculateExpressEligibility({
        userStatus: 'active',
        expressOff: false,
        rating: 4.0,
        ratingCount: 5,
        adminVerified: false,
      }),
    ).toBe(true);

    // 5 ratings averaging 3.9 -> not eligible
    expect(
      calculateExpressEligibility({
        userStatus: 'active',
        expressOff: false,
        rating: 3.9,
        ratingCount: 5,
        adminVerified: false,
      }),
    ).toBe(false);

    // 4 ratings averaging 4.9 -> not eligible (fewer than 5 rated errands)
    expect(
      calculateExpressEligibility({
        userStatus: 'active',
        expressOff: false,
        rating: 4.9,
        ratingCount: 4,
        adminVerified: false,
      }),
    ).toBe(false);

    // Low-rated (2.5 across 1 rating) but adminVerified -> eligible
    expect(
      calculateExpressEligibility({
        userStatus: 'active',
        expressOff: false,
        rating: 2.5,
        ratingCount: 1,
        adminVerified: true,
      }),
    ).toBe(true);

    // Upheld report overrides both 4.8 rating and adminVerified permanently
    expect(
      calculateExpressEligibility({
        userStatus: 'active',
        expressOff: true,
        rating: 4.8,
        ratingCount: 12,
        adminVerified: true,
      }),
    ).toBe(false);

    // Suspended user is never eligible
    expect(
      calculateExpressEligibility({
        userStatus: 'suspended',
        expressOff: false,
        rating: 5.0,
        ratingCount: 10,
        adminVerified: true,
      }),
    ).toBe(false);
  });

  it('validates rating score (1..5 integer), comment (<=300 chars), and report reason (10..500 chars)', () => {
    expect(validateSubmitRatingInput({ score: 5, comment: '  Great service!  ' })).toEqual({
      score: 5,
      comment: 'Great service!',
    });
    expect(validateSubmitRatingInput({ score: 4, comment: '   ' })).toEqual({
      score: 4,
      comment: null,
    });

    expect(() => validateSubmitRatingInput({ score: 0 })).toThrowError();
    expect(() => validateSubmitRatingInput({ score: 6 })).toThrowError();
    expect(() => validateSubmitRatingInput({ score: 4.5 })).toThrowError();
    expect(() => validateSubmitRatingInput({ score: 5, comment: 'x'.repeat(301) })).toThrowError();

    expect(
      validateReportErrandInput({ reason: '  Provider arrived 3 hours late with wrong items.  ' }),
    ).toEqual({
      reason: 'Provider arrived 3 hours late with wrong items.',
    });
    expect(() => validateReportErrandInput({ reason: 'Too short' })).toThrowError();
    expect(() => validateReportErrandInput({ reason: 'x'.repeat(501) })).toThrowError();
  });
});

const hasDb = Boolean(process.env.DATABASE_URL);

describe.skipIf(!hasDb)(
  'Phase 6: Trust endpoints & 3 eligibility recompute call sites (T-6.1 to T-6.4)',
  () => {
    let pool: pg.Pool;
    let app: ReturnType<typeof createApp>;
    const createdUserIds: string[] = [];

    let adminUser: AuthUser;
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
    ): Promise<AuthUser> {
      const u = await createTestUser(pool, { role, label, phone, name: `Name ${label}` });
      createdUserIds.push(u.id);
      return { id: u.id, name: u.name, email: u.email, role: u.role, status: 'active' };
    }

    async function seedErrand(
      customerId: string,
      providerId: string,
      status:
        | 'pending'
        | 'accepted'
        | 'in_progress'
        | 'completed'
        | 'confirmed'
        | 'cancelled'
        | 'rejected',
    ): Promise<string> {
      const res = await pool.query<{ id: string }>(
        `insert into public.errands (
         customer_id, provider_id, service_type, area, urgency, description, status, service_fee
       )
       values ($1, $2, 'Shopping', 'Nyeri CBD', 'standard', $3, $4, 200)
       returning id`,
        [customerId, providerId, `Errand ${randomUUID()} for trust testing`, status],
      );
      return res.rows[0]!.id;
    }

    beforeAll(async () => {
      pool = createPool(process.env.DATABASE_URL!);
      adminUser = await seedUser('admin', 'p6adm');
      customer1Id = (await seedUser('customer', 'p6cust1')).id;
      customer2Id = (await seedUser('customer', 'p6cust2')).id;
      provider1Id = (await seedUser('provider', 'p6prov1', '+254716000001')).id;
      provider2Id = (await seedUser('provider', 'p6prov2', '+254716000002')).id;

      await pool.query(
        `insert into public.provider_profiles (
         user_id, service_type, area, price, express_fee,
         is_available, express_eligible, accepts_express, rating, rating_count, completed_count
       )
       values
         ($1, 'Shopping', 'Nyeri CBD', 200, 300, true, false, false, 0, 0, 6),
         ($2, 'Delivery', 'Othaya', 180, 260, true, false, false, 3.5, 2, 2)`,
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
          a.use('/api', createErrandRouter(pool, authDeps, noopStorage));
          a.use('/api', createTrustRouter(pool, authDeps));
        },
      });
    });

    afterAll(async () => {
      await cleanupTestUsers(pool, createdUserIds);
      await pool.end();
    });

    it('T-6.1 & T-6.3 (Call site 1): ratings earn eligibility at 5x4.0, block duplicate ratings, and drop eligibility + acceptsExpress when average falls below 4.0', async () => {
      // Cannot rate a 'completed' (unconfirmed) errand -> 409 INVALID_TRANSITION
      const completedErrandId = await seedErrand(customer1Id, provider1Id, 'completed');
      const unconfirmedRate = await request(app)
        .post(`/api/errands/${completedErrandId}/rating`)
        .set('Authorization', `Bearer ${customer1Id}`)
        .send({ score: 5, comment: 'Too early' });
      expect(unconfirmedRate.status).toBe(409);
      expect(unconfirmedRate.body.error.code).toBe('INVALID_TRANSITION');

      // Seed 6 confirmed errands for provider1
      const confirmedIds: string[] = [];
      for (let i = 0; i < 6; i += 1) {
        confirmedIds.push(await seedErrand(customer1Id, provider1Id, 'confirmed'));
      }

      // Another customer (customer2) cannot rate customer1's errand -> 403 FORBIDDEN
      const wrongCustRate = await request(app)
        .post(`/api/errands/${confirmedIds[0]!}/rating`)
        .set('Authorization', `Bearer ${customer2Id}`)
        .send({ score: 5 });
      expect(wrongCustRate.status).toBe(403);
      expect(wrongCustRate.body.error.code).toBe('FORBIDDEN');

      // Submit 4 ratings of score 4 -> average 4.0, count 4 -> still NOT eligible (needs 5)
      for (let i = 0; i < 4; i += 1) {
        const r = await request(app)
          .post(`/api/errands/${confirmedIds[i]!}/rating`)
          .set('Authorization', `Bearer ${customer1Id}`)
          .send({ score: 4, comment: `Good errand #${i + 1}` });
        expect(r.status).toBe(201);
      }

      const profAt4 = await request(app)
        .get('/api/provider/profile')
        .set('Authorization', `Bearer ${provider1Id}`);
      expect(profAt4.body).toMatchObject({
        rating: 4.0,
        ratingCount: 4,
        expressEligible: false,
        acceptsExpress: false,
      });

      // Submit 5th rating of score 4 -> average 4.0, count 5 -> Call site 1 sets expressEligible = true!
      const rate5 = await request(app)
        .post(`/api/errands/${confirmedIds[4]!}/rating`)
        .set('Authorization', `Bearer ${customer1Id}`)
        .send({ score: 4, comment: 'Fifth rating!' });
      expect(rate5.status).toBe(201);
      expect(rate5.body).toMatchObject({
        errandId: confirmedIds[4],
        customerId: customer1Id,
        providerId: provider1Id,
        score: 4,
        comment: 'Fifth rating!',
      });

      // Duplicate rating on the same errand -> 409 INVALID_TRANSITION
      const dupRate = await request(app)
        .post(`/api/errands/${confirmedIds[4]!}/rating`)
        .set('Authorization', `Bearer ${customer1Id}`)
        .send({ score: 5 });
      expect(dupRate.status).toBe(409);
      expect(dupRate.body.error.code).toBe('INVALID_TRANSITION');

      // Provider1 is now eligible and turns on acceptsExpress = true
      const toggleOn = await request(app)
        .patch('/api/provider/express')
        .set('Authorization', `Bearer ${provider1Id}`)
        .send({ acceptsExpress: true });
      expect(toggleOn.status).toBe(200);
      expect(toggleOn.body).toMatchObject({
        rating: 4.0,
        ratingCount: 5,
        expressEligible: true,
        acceptsExpress: true,
      });

      // Submit 6th rating of score 3 -> average becomes round(23/6, 1) = 3.8 (< 4.0)
      // Call site 1 sets expressEligible = false AND automatically resets acceptsExpress = false!
      const rate6 = await request(app)
        .post(`/api/errands/${confirmedIds[5]!}/rating`)
        .set('Authorization', `Bearer ${customer1Id}`)
        .send({ score: 3, comment: 'Slightly delayed' });
      expect(rate6.status).toBe(201);

      const profAt6 = await request(app)
        .get('/api/provider/profile')
        .set('Authorization', `Bearer ${provider1Id}`);
      expect(profAt6.body).toMatchObject({
        rating: 3.8,
        ratingCount: 6,
        expressEligible: false,
        acceptsExpress: false,
      });
    });

    it('T-6.4 & T-6.3 (Call site 3): verification request, admin decline/approve, and removeVerification service function', async () => {
      // Provider2 (not eligible) requests Express verification -> 200 OK
      const reqVer1 = await request(app)
        .post('/api/provider/verification-request')
        .set('Authorization', `Bearer ${provider2Id}`);
      expect(reqVer1.status).toBe(200);
      expect(reqVer1.body.verificationRequested).toBe(true);
      expect(reqVer1.body.verificationRequestedAt).toBeTruthy();

      // Second request while pending -> 409 INVALID_TRANSITION
      const dupVer = await request(app)
        .post('/api/provider/verification-request')
        .set('Authorization', `Bearer ${provider2Id}`);
      expect(dupVer.status).toBe(409);
      expect(dupVer.body.error.code).toBe('INVALID_TRANSITION');

      // Admin lists verification requests -> sees provider2
      const listVer = await request(app)
        .get('/api/admin/verification-requests')
        .set('Authorization', `Bearer ${adminUser.id}`);
      expect(listVer.status).toBe(200);
      const p2Ver = listVer.body.find(
        (v: { providerUserId: string }) => v.providerUserId === provider2Id,
      );
      expect(p2Ver).toMatchObject({
        providerUserId: provider2Id,
        serviceType: 'Delivery',
        price: 180,
        expressFee: 260,
      });
      expect(p2Ver).toHaveProperty('phone');

      // Admin declines -> clears request, provider2 stays ineligible
      const declineRes = await request(app)
        .post(`/api/admin/verification-requests/${provider2Id}/review`)
        .set('Authorization', `Bearer ${adminUser.id}`)
        .send({ decision: 'decline' });
      expect(declineRes.status).toBe(200);
      expect(declineRes.body.providerUserId).toBe(provider2Id);

      // Reviewing again when no request is pending -> 409 INVALID_TRANSITION
      const reviewAgain = await request(app)
        .post(`/api/admin/verification-requests/${provider2Id}/review`)
        .set('Authorization', `Bearer ${adminUser.id}`)
        .send({ decision: 'approve' });
      expect(reviewAgain.status).toBe(409);
      expect(reviewAgain.body.error.code).toBe('INVALID_TRANSITION');

      // Provider2 requests verification again, and Admin approves -> Call site 3 sets adminVerified=true & expressEligible=true
      await request(app)
        .post('/api/provider/verification-request')
        .set('Authorization', `Bearer ${provider2Id}`);

      const approveRes = await request(app)
        .post(`/api/admin/verification-requests/${provider2Id}/review`)
        .set('Authorization', `Bearer ${adminUser.id}`)
        .send({ decision: 'approve' });
      expect(approveRes.status).toBe(200);

      // Provider2 is now eligible and enables acceptsExpress = true
      const expressOn = await request(app)
        .patch('/api/provider/express')
        .set('Authorization', `Bearer ${provider2Id}`)
        .send({ acceptsExpress: true });
      expect(expressOn.status).toBe(200);
      expect(expressOn.body).toMatchObject({
        adminVerified: true,
        verificationRequested: false,
        expressEligible: true,
        acceptsExpress: true,
      });

      // Eligible provider cannot request verification -> 409 INVALID_TRANSITION
      const alreadyElig = await request(app)
        .post('/api/provider/verification-request')
        .set('Authorization', `Bearer ${provider2Id}`);
      expect(alreadyElig.status).toBe(409);
      expect(alreadyElig.body.error.code).toBe('INVALID_TRANSITION');

      // Call site 3 (removeVerification service function): removes admin_verified, recomputes eligibility to false, and resets acceptsExpress = false
      const afterRemove = await removeVerification(pool, adminUser, provider2Id);
      expect(afterRemove).toMatchObject({
        userId: provider2Id,
        adminVerified: false,
        expressEligible: false,
        acceptsExpress: false,
      });
    });

    it('T-6.2 & T-6.3 (Call site 2): reports lifecycle, open/dismissed have no effect, upheld report overrides verification & resets acceptsExpress', async () => {
      // Re-approve verification for provider2 and turn on acceptsExpress = true
      await request(app)
        .post('/api/provider/verification-request')
        .set('Authorization', `Bearer ${provider2Id}`);
      await request(app)
        .post(`/api/admin/verification-requests/${provider2Id}/review`)
        .set('Authorization', `Bearer ${adminUser.id}`)
        .send({ decision: 'approve' });
      await request(app)
        .patch('/api/provider/express')
        .set('Authorization', `Bearer ${provider2Id}`)
        .send({ acceptsExpress: true });

      // Reporting a 'pending' errand fails with 409 INVALID_TRANSITION
      const pendingErrandId = await seedErrand(customer1Id, provider2Id, 'pending');
      const repPending = await request(app)
        .post(`/api/errands/${pendingErrandId}/report`)
        .set('Authorization', `Bearer ${customer1Id}`)
        .send({ reason: 'Provider did not respond on time to this request.' });
      expect(repPending.status).toBe(409);
      expect(repPending.body.error.code).toBe('INVALID_TRANSITION');

      // Reports close 7 days after the errand is confirmed (fix I)
      const oldRes = await pool.query<{ id: string }>(
        `insert into public.errands (
           customer_id, provider_id, service_type, area, urgency, description, status, service_fee,
           created_at, updated_at
         )
         values ($1, $2, 'Shopping', 'Nyeri CBD', 'standard', 'Errand confirmed over a week ago', 'confirmed', 200,
                 now() - interval '9 days', now() - interval '8 days')
         returning id`,
        [customer1Id, provider2Id],
      );
      const oldConfirmed = oldRes.rows[0]!.id;
      const repOld = await request(app)
        .post(`/api/errands/${oldConfirmed}/report`)
        .set('Authorization', `Bearer ${customer1Id}`)
        .send({ reason: 'Reporting a problem long after the errand was confirmed.' });
      expect(repOld.status).toBe(409);
      expect(repOld.body.error.code).toBe('REPORT_WINDOW_CLOSED');
      const oldView = await request(app)
        .get(`/api/errands/${oldConfirmed}`)
        .set('Authorization', `Bearer ${customer1Id}`);
      expect(new Date(oldView.body.reportOpenUntil).getTime()).toBeLessThan(Date.now());

      // Create two accepted errands and submit reports on both
      const accepted1 = await seedErrand(customer1Id, provider2Id, 'accepted');
      const accepted2 = await seedErrand(customer1Id, provider2Id, 'in_progress');

      const rep1Res = await request(app)
        .post(`/api/errands/${accepted1}/report`)
        .set('Authorization', `Bearer ${customer1Id}`)
        .send({ reason: 'Minor misunderstanding about pickup location in Othaya.' });
      expect(rep1Res.status).toBe(201);
      const report1Id: string = rep1Res.body.id;

      const rep2Res = await request(app)
        .post(`/api/errands/${accepted2}/report`)
        .set('Authorization', `Bearer ${customer1Id}`)
        .send({ reason: 'Provider demanded extra cash above the agreed errand fee.' });
      expect(rep2Res.status).toBe(201);
      const report2Id: string = rep2Res.body.id;

      // Open reports have no effect on eligibility
      const profOpen = await request(app)
        .get('/api/provider/profile')
        .set('Authorization', `Bearer ${provider2Id}`);
      expect(profOpen.body.expressEligible).toBe(true);
      expect(profOpen.body.acceptsExpress).toBe(true);

      // Admin lists reports
      const listRep = await request(app)
        .get('/api/admin/reports')
        .set('Authorization', `Bearer ${adminUser.id}`);
      expect(listRep.status).toBe(200);
      const foundRep1 = listRep.body.find((r: { id: string }) => r.id === report1Id);
      expect(foundRep1).toMatchObject({
        id: report1Id,
        errandId: accepted1,
        reporterId: customer1Id,
        status: 'open',
        errand: { id: accepted1, serviceType: 'Shopping', area: 'Nyeri CBD' },
        provider: { userId: provider2Id, name: 'Name p6prov2' },
        reporter: { id: customer1Id, name: 'Name p6cust1' },
      });

      // Admin dismisses report1 -> status = 'dismissed', no effect on eligibility
      const dismissRes = await request(app)
        .post(`/api/admin/reports/${report1Id}/review`)
        .set('Authorization', `Bearer ${adminUser.id}`)
        .send({ decision: 'dismiss' });
      expect(dismissRes.status).toBe(200);
      expect(dismissRes.body.status).toBe('dismissed');
      expect(dismissRes.body.provider.expressEligible).toBe(true);

      // Second review of report1 -> 409 INVALID_TRANSITION
      const secondReview = await request(app)
        .post(`/api/admin/reports/${report1Id}/review`)
        .set('Authorization', `Bearer ${adminUser.id}`)
        .send({ decision: 'uphold' });
      expect(secondReview.status).toBe(409);
      expect(secondReview.body.error.code).toBe('INVALID_TRANSITION');

      // Strikes: provider2 already has 1 active strike, so upholding report2 (standard) is strike 2
      // -> Express off for 30 days (overrides adminVerified) AND acceptsExpress resets to false.
      await pool.query(
        `insert into public.strikes (provider_id, reason, created_at, expires_at)
         values ($1, 'Earlier upheld report', now() - interval '10 days', now() + interval '80 days')`,
        [provider2Id],
      );
      const upholdRes = await request(app)
        .post(`/api/admin/reports/${report2Id}/review`)
        .set('Authorization', `Bearer ${adminUser.id}`)
        .send({ decision: 'uphold' });
      expect(upholdRes.status).toBe(200);
      expect(upholdRes.body.status).toBe('upheld');
      expect(upholdRes.body.provider.expressEligible).toBe(false);

      const profAfterUphold = await request(app)
        .get('/api/provider/profile')
        .set('Authorization', `Bearer ${provider2Id}`);
      expect(profAfterUphold.body).toMatchObject({
        adminVerified: true,
        expressEligible: false,
        acceptsExpress: false,
      });

      // Fix E: an Express request sent before Express was lost can no longer be accepted,
      // and the customer can pick another runner straight away.
      const exp = await pool.query<{ id: string }>(
        `insert into public.errands (
           customer_id, provider_id, service_type, area, urgency, description, status, service_fee
         )
         values ($1, $2, 'Shopping', 'Nyeri CBD', 'express', 'Express errand sent before the report was upheld', 'pending', 300)
         returning id`,
        [customer1Id, provider2Id],
      );
      const expAccept = await request(app)
        .post(`/api/errands/${exp.rows[0]!.id}/status`)
        .set('Authorization', `Bearer ${provider2Id}`)
        .send({ action: 'accept' });
      expect(expAccept.status).toBe(409);
      expect(expAccept.body.error.code).toBe('NOT_ELIGIBLE_FOR_EXPRESS');
      const expView = await request(app)
        .get(`/api/errands/${exp.rows[0]!.id}`)
        .set('Authorization', `Bearer ${customer1Id}`);
      expect(expView.body.status).toBe('pending');
      expect(expView.body.providerPaused).toBe(true);
    });
  },
);
