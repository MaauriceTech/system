import 'dotenv/config';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import type pg from 'pg';
import { createApp } from '../src/app.js';
import { createPool } from '../src/db/pool.js';
import type { AuthDeps, AuthUser } from '../src/middleware/auth.js';
import { createErrandRouter } from '../src/routes/errands.js';
import { createProviderRouter } from '../src/routes/providers.js';
import { createTrustRouter } from '../src/routes/trust.js';
import type { ProofStorageAdapter } from '../src/services/errandService.js';
import { createTestProfile, createTestUser, cleanupTestUsers } from './factories.js';
import { fmtDate } from '../src/services/strikeService.js';

describe.skipIf(!process.env.DATABASE_URL)('Provider strikes: warn first, punish later', () => {
  let pool: pg.Pool;
  let app: ReturnType<typeof createApp>;
  const ids: string[] = [];
  let customer: string;
  let runner: string;
  let runner2: string;
  let runner3: string;
  let admin: string;
  let seq = 0;

  const storage: ProofStorageAdapter = { async uploadProof() {}, async createSignedProofUrl() { return null; } };

  async function upheldReport(providerId: string, severity?: string) {
    const e = await pool.query<{ id: string }>(
      `insert into public.errands (customer_id, provider_id, service_type, area, urgency, description, status, service_fee, accepted_at)
       values ($1, $2, 'Shopping', 'Nyeri CBD', 'standard', $3, 'in_progress', 300, now())
       returning id`,
      [customer, providerId, `Strike test errand ${(seq += 1)}`],
    );
    const rep = await request(app)
      .post(`/api/errands/${e.rows[0]!.id}/report`)
      .set('Authorization', `Bearer ${customer}`)
      .send({ reason: 'Wrong items delivered and no refund offered.' });
    expect(rep.status).toBe(201);
    const rev = await request(app)
      .post(`/api/admin/reports/${rep.body.id}/review`)
      .set('Authorization', `Bearer ${admin}`)
      .send(severity ? { decision: 'uphold', severity } : { decision: 'uphold' });
    expect(rev.status).toBe(200);
    return rev.body;
  }

  const profile = async (id: string) =>
    (
      await pool.query<{ express_eligible: boolean; express_off_until: Date | null; strike_paused_until: Date | null }>(
        'select express_eligible, express_off_until, strike_paused_until from public.provider_profiles where user_id = $1',
        [id],
      )
    ).rows[0]!;

  beforeAll(async () => {
    pool = createPool(process.env.DATABASE_URL!);
    const make = async (role: 'customer' | 'provider' | 'admin', label: string) => {
      const u = await createTestUser(pool, { role, label, name: `Name ${label}` });
      ids.push(u.id);
      return u.id;
    };
    customer = await make('customer', 'stcust');
    runner = await make('provider', 'stprov1');
    runner2 = await make('provider', 'stprov2');
    runner3 = await make('provider', 'stprov3');
    admin = await make('admin', 'stadmin');
    await createTestProfile(pool, runner, { adminVerified: true, expressEligible: true, acceptsExpress: true });
    await createTestProfile(pool, runner2, { area: 'Othaya' });
    await createTestProfile(pool, runner3, { area: 'Karatina' });
    const authDeps: AuthDeps = {
      verifyToken: async (t) => (ids.includes(t) ? t : null),
      loadUser: async (id) =>
        (await pool.query<AuthUser>('select id, name, email, role, status from public.users where id = $1', [id])).rows[0] ?? null,
    };
    app = createApp({
      mountRoutes(a) {
        a.use('/api', createProviderRouter(pool, authDeps));
        a.use('/api', createErrandRouter(pool, authDeps, storage));
        a.use('/api', createTrustRouter(pool, authDeps));
      },
    });
  });

  afterAll(async () => {
    await pool.query('delete from public.notifications where user_id = any($1::uuid[])', [ids]);
    await cleanupTestUsers(pool, ids);
    await pool.end();
  });

  it('minor = warning only; 1 strike = warning, Express stays; 2 = Express off 30 days; 3 = hidden 7 days', async () => {
    await upheldReport(runner, 'minor');
    let mine = await request(app).get('/api/provider/strikes').set('Authorization', `Bearer ${runner}`);
    expect(mine.body).toMatchObject({ activeCount: 0, level: 0 });

    await upheldReport(runner); // default severity: standard
    mine = await request(app).get('/api/provider/strikes').set('Authorization', `Bearer ${runner}`);
    expect(mine.body).toMatchObject({ activeCount: 1, level: 1, expressOffUntil: null, pausedUntil: null });
    expect(mine.body.strikes[0].expiresAt).toBeTruthy();
    expect((await profile(runner)).express_eligible).toBe(true);

    await upheldReport(runner, 'standard');
    expect((await profile(runner)).express_eligible).toBe(false);
    mine = await request(app).get('/api/provider/strikes').set('Authorization', `Bearer ${runner}`);
    expect(mine.body.level).toBe(2);
    const offDays = (Date.parse(mine.body.expressOffUntil) - Date.now()) / 86_400_000;
    expect(Math.round(offDays)).toBe(30);
    // Asking an admin for Express can't lift strikes, so the request is refused.
    const ask = await request(app).post('/api/provider/verification-request').set('Authorization', `Bearer ${runner}`);
    expect(ask.status).toBe(409);
    expect(ask.body.error.message).toMatch(/because of your strikes/);

    await upheldReport(runner, 'standard');
    const p = await profile(runner);
    expect(p.strike_paused_until).not.toBeNull();
    const list = await request(app).get('/api/providers').query({ serviceType: 'Shopping', area: 'Nyeri CBD' }).set('Authorization', `Bearer ${customer}`);
    expect((list.body as { userId: string }[]).some((c) => c.userId === runner)).toBe(false);

    // Paused runner cannot accept new requests; accepted ones continue.
    const pend = await pool.query<{ id: string }>(
      `insert into public.errands (customer_id, provider_id, service_type, area, urgency, description, status, service_fee)
       values ($1, $2, 'Shopping', 'Nyeri CBD', 'standard', 'Pending while paused', 'pending', 300) returning id`,
      [customer, runner],
    );
    const acc = await request(app).post(`/api/errands/${pend.rows[0]!.id}/status`).set('Authorization', `Bearer ${runner}`).send({ action: 'accept' });
    expect(acc.status).toBe(409);
    expect(acc.body.error.code).toBe('LISTING_PAUSED');
    const view = await request(app).get(`/api/errands/${pend.rows[0]!.id}`).set('Authorization', `Bearer ${customer}`);
    expect(view.body.providerPaused).toBe(true);
  });

  it('admin can remove a strike: the pause lifts below 3, Express returns below 2', async () => {
    let s = await request(app).get(`/api/admin/providers/${runner}/strikes`).set('Authorization', `Bearer ${admin}`);
    expect(s.body.activeCount).toBe(3);
    const active = (s.body.strikes as { id: string; active: boolean }[]).filter((x) => x.active);
    s = await request(app).post(`/api/admin/strikes/${active[0]!.id}/remove`).set('Authorization', `Bearer ${admin}`);
    expect(s.body).toMatchObject({ activeCount: 2, pausedUntil: null });
    expect(s.body.expressOffUntil).not.toBeNull();
    s = await request(app).post(`/api/admin/strikes/${active[1]!.id}/remove`).set('Authorization', `Bearer ${admin}`);
    expect(s.body).toMatchObject({ activeCount: 1, expressOffUntil: null });
    expect((await profile(runner)).express_eligible).toBe(true);
    const forbidden = await request(app).post(`/api/admin/strikes/${active[2]!.id}/remove`).set('Authorization', `Bearer ${runner}`);
    expect(forbidden.status).toBe(403);
  });

  it('expired penalties end on their own; strikes older than 90 days stop counting', async () => {
    await pool.query(
      `insert into public.strikes (provider_id, reason, created_at, expires_at) values
         ($1, 'Old strike', now() - interval '100 days', now() - interval '10 days')`,
      [runner2],
    );
    await pool.query(
      `update public.provider_profiles set express_off_until = now() - interval '1 minute', strike_paused_until = now() - interval '1 minute' where user_id = $1`,
      [runner2],
    );
    await request(app).get('/api/errands').set('Authorization', `Bearer ${runner2}`);
    const p = await profile(runner2);
    expect(p.express_off_until).toBeNull();
    expect(p.strike_paused_until).toBeNull();
    const s = await request(app).get('/api/provider/strikes').set('Authorization', `Bearer ${runner2}`);
    expect(s.body.activeCount).toBe(0);
  });

  it('3 strikes: stays hidden after the 7 days until an admin clears the account', async () => {
    await upheldReport(runner3);
    await upheldReport(runner3);
    await upheldReport(runner3);
    const visible = async () => {
      const l = await request(app).get('/api/providers').query({ serviceType: 'Shopping', area: 'Karatina' }).set('Authorization', `Bearer ${customer}`);
      return (l.body as { userId: string }[]).some((c) => c.userId === runner3);
    };
    let s = await request(app).get('/api/provider/strikes').set('Authorization', `Bearer ${runner3}`);
    expect(s.body).toMatchObject({ level: 3, reviewPending: true, hidden: true });

    // A customer can't send a request straight to a hidden runner either.
    const direct = await request(app).post('/api/errands').set('Authorization', `Bearer ${customer}`).send({
      providerId: runner3, serviceType: 'Shopping', area: 'Karatina', urgency: 'standard', description: 'Buy maize flour at Karatina market',
    });
    expect(direct.status).toBe(409);

    // Day 7 passes with no review: still hidden, runner and admins are told.
    await pool.query(`update public.provider_profiles set strike_paused_until = now() - interval '1 minute' where user_id = $1`, [runner3]);
    await request(app).get('/api/errands').set('Authorization', `Bearer ${runner3}`); // runs the sweep
    s = await request(app).get('/api/provider/strikes').set('Authorization', `Bearer ${runner3}`);
    expect(s.body).toMatchObject({ pausedUntil: null, reviewPending: true, hidden: true });
    expect(await visible()).toBe(false);
    const n = await pool.query<{ message: string }>(`select message from public.notifications where user_id = $1 order by created_at desc, id desc limit 1`, [runner3]);
    expect(n.rows[0]!.message).toMatch(/7 days are over/);
    const pend = await pool.query<{ id: string }>(
      `insert into public.errands (customer_id, provider_id, service_type, area, urgency, description, status, service_fee)
       values ($1, $2, 'Shopping', 'Karatina', 'standard', 'Pending while waiting for review', 'pending', 300) returning id`,
      [customer, runner3],
    );
    const acc = await request(app).post(`/api/errands/${pend.rows[0]!.id}/status`).set('Authorization', `Bearer ${runner3}`).send({ action: 'accept' });
    expect(acc.status).toBe(409);
    expect(acc.body.error.message).toMatch(/reviewing your account/);

    // Only admins can clear; after day 7 the listing comes back straight away.
    expect((await request(app).post(`/api/admin/providers/${runner3}/strikes/clear`).set('Authorization', `Bearer ${runner3}`)).status).toBe(403);
    const cleared = await request(app).post(`/api/admin/providers/${runner3}/strikes/clear`).set('Authorization', `Bearer ${admin}`);
    expect(cleared.status).toBe(200);
    expect(cleared.body).toMatchObject({ reviewPending: false, hidden: false });
    expect(await visible()).toBe(true);
    expect((await request(app).post(`/api/admin/providers/${runner3}/strikes/clear`).set('Authorization', `Bearer ${admin}`)).status).toBe(409);
  });

  it('cleared during the 7 days: comes back when the pause ends; a 4th strike says "4 strikes", not "4 of 3"', async () => {
    await upheldReport(runner3); // 4th active strike: hidden again, new review needed
    const n = await pool.query<{ message: string }>(`select message from public.notifications where user_id = $1 and kind = 'strike_added' order by created_at desc, id desc limit 1`, [runner3]);
    expect(n.rows[0]!.message).toMatch(/^You now have 4 strikes/);
    expect(n.rows[0]!.message).not.toMatch(/4 of 3/);
    let s = await request(app).post(`/api/admin/providers/${runner3}/strikes/clear`).set('Authorization', `Bearer ${admin}`);
    expect(s.body).toMatchObject({ reviewPending: false, hidden: true });
    expect(s.body.pausedUntil).not.toBeNull();
    await pool.query(`update public.provider_profiles set strike_paused_until = now() - interval '1 minute' where user_id = $1`, [runner3]);
    await request(app).get('/api/errands').set('Authorization', `Bearer ${runner3}`);
    s = await request(app).get('/api/provider/strikes').set('Authorization', `Bearer ${runner3}`);
    expect(s.body).toMatchObject({ hidden: false, pausedUntil: null });
  });

  it('message dates use Nairobi time', () => {
    // 22:30 UTC on 1 Dec is 01:30 on 2 Dec in Nairobi.
    expect(fmtDate(new Date('2026-12-01T22:30:00Z'))).toBe('2 Dec');
  });

  it('severe = suspended straight away', async () => {
    await upheldReport(runner2, 'severe');
    const u = await pool.query<{ status: string }>('select status from public.users where id = $1', [runner2]);
    expect(u.rows[0]!.status).toBe('suspended');
  });
});
