import 'dotenv/config';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import type pg from 'pg';
import { createApp } from '../src/app.js';
import { createPool } from '../src/db/pool.js';
import type { AuthDeps, AuthUser } from '../src/middleware/auth.js';
import { createAdminUserRouter } from '../src/routes/adminUsers.js';
import { createErrandRouter } from '../src/routes/errands.js';
import { createTrustRouter } from '../src/routes/trust.js';
import { createSupportRouter } from '../src/routes/support.js';
import { isFreeCancel, isFreeHandback, startDueAt } from '../src/services/conductService.js';
import type { ProofStorageAdapter } from '../src/services/errandService.js';
import { createTestProfile, createTestUser, cleanupTestUsers } from './factories.js';

const MIN = 60_000;

describe('Conduct rules: pure timing helpers (A, C, G)', () => {
  const acc = new Date('2026-12-02T09:00:00Z');
  const at = (m: number) => new Date(acc.getTime() + m * MIN);

  it('A: start deadline is 20 min (Express), 30 min (Standard), 30 min after a Scheduled start', () => {
    expect(startDueAt('express', acc, null)!.toISOString()).toBe(at(20).toISOString());
    expect(startDueAt('standard', acc, null)!.toISOString()).toBe(at(30).toISOString());
    expect(startDueAt('scheduled', acc, at(300))!.toISOString()).toBe(at(330).toISOString());
    expect(startDueAt('standard', null, null)).toBeNull();
  });

  it('C: hand-back is free for 10 min, or until 2 h before a Scheduled start', () => {
    expect(isFreeHandback('standard', acc, null, at(10))).toBe(true);
    expect(isFreeHandback('standard', acc, null, at(11))).toBe(false);
    expect(isFreeHandback('scheduled', acc, at(300), at(180))).toBe(true);
    expect(isFreeHandback('scheduled', acc, at(300), at(181))).toBe(false);
  });

  it('G: cancel is free for 5 min (Express), 10 min (Standard), or until 2 h before a Scheduled start', () => {
    expect(isFreeCancel('express', acc, null, at(5))).toBe(true);
    expect(isFreeCancel('express', acc, null, at(6))).toBe(false);
    expect(isFreeCancel('standard', acc, null, at(10))).toBe(true);
    expect(isFreeCancel('standard', acc, null, at(11))).toBe(false);
    expect(isFreeCancel('scheduled', acc, at(300), at(200))).toBe(false);
    expect(isFreeCancel('scheduled', acc, at(300), at(180))).toBe(true);
  });
});

describe.skipIf(!process.env.DATABASE_URL)('Conduct rules over the API (A, C, D, F, G, H, J)', () => {
  let pool: pg.Pool;
  let app: ReturnType<typeof createApp>;
  const ids: string[] = [];
  let customer: string;
  let customer2: string;
  let runner: string;
  let runner2: string;
  let admin: string;

  let seq = 0;
  const ago = (mins: number) => new Date(Date.now() - mins * MIN).toISOString();

  async function errand(
    opts: {
      customerId?: string;
      providerId?: string;
      status?: string;
      urgency?: string;
      createdMinsAgo?: number;
      acceptedMinsAgo?: number | null;
      fee?: number;
    } = {},
  ): Promise<string> {
    const res = await pool.query<{ id: string }>(
      `insert into public.errands (
         customer_id, provider_id, service_type, area, urgency, description, status, service_fee,
         created_at, updated_at, accepted_at
       )
       values ($1, $2, 'Shopping', 'Nyeri CBD', $3, $8, $4, $5, $6, $6, $7)
       returning id`,
      [
        opts.customerId ?? customer,
        opts.providerId ?? runner,
        opts.urgency ?? 'standard',
        opts.status ?? 'accepted',
        opts.fee ?? 300,
        ago(opts.createdMinsAgo ?? 60),
        opts.acceptedMinsAgo === null ? null : ago(opts.acceptedMinsAgo ?? 2),
        `Conduct rule test errand ${(seq += 1)}`,
      ],
    );
    return res.rows[0]!.id;
  }

  const act = (userId: string, errandId: string, body: object) =>
    request(app).post(`/api/errands/${errandId}/status`).set('Authorization', `Bearer ${userId}`).send(body);

  const notes = async (userId: string, kind: string) =>
    (
      await pool.query<{ message: string; errand_id: string | null }>(
        'select message, errand_id from public.notifications where user_id = $1 and kind = $2 order by created_at',
        [userId, kind],
      )
    ).rows;

  const conduct = async (userId: string, kind: string) =>
    Number(
      (
        await pool.query<{ n: string }>(
          'select count(*)::text as n from public.conduct_events where user_id = $1 and kind = $2',
          [userId, kind],
        )
      ).rows[0]!.n,
    );

  beforeAll(async () => {
    pool = createPool(process.env.DATABASE_URL!);
    const make = async (role: 'customer' | 'provider' | 'admin', label: string) => {
      const u = await createTestUser(pool, { role, label, name: `Name ${label}` });
      ids.push(u.id);
      return u.id;
    };
    customer = await make('customer', 'cdcust1');
    customer2 = await make('customer', 'cdcust2');
    runner = await make('provider', 'cdprov1');
    runner2 = await make('provider', 'cdprov2');
    admin = await make('admin', 'cdadmin');
    await createTestProfile(pool, runner);
    await createTestProfile(pool, runner2, { area: 'Othaya' });

    const authDeps: AuthDeps = {
      verifyToken: async (token) => (ids.includes(token) ? token : null),
      loadUser: async (id) =>
        (
          await pool.query<AuthUser>('select id, name, email, role, status from public.users where id = $1', [id])
        ).rows[0] ?? null,
    };
    const noopStorage: ProofStorageAdapter = {
      async uploadProof() {},
      async createSignedProofUrl() {
        return null;
      },
    };
    app = createApp({
      mountRoutes(a) {
        a.use('/api', createErrandRouter(pool, authDeps, noopStorage));
        a.use('/api', createTrustRouter(pool, authDeps));
        a.use('/api', createAdminUserRouter(pool, authDeps));
        a.use('/api', createSupportRouter(pool, authDeps));
      },
    });
  });

  afterAll(async () => {
    await pool.query('delete from public.support_tickets where requester_id = any($1::uuid[])', [ids]);
    await pool.query('delete from public.notifications where user_id = any($1::uuid[])', [ids]);
    await cleanupTestUsers(pool, ids);
    await pool.end();
  });

  it('A: accept stamps accepted_at; a late start is flagged to the customer and recorded once', async () => {
    const fresh = await errand({ status: 'pending', createdMinsAgo: 5, acceptedMinsAgo: null });
    const accepted = await act(runner, fresh, { action: 'accept' });
    expect(accepted.status).toBe(200);
    expect(accepted.body.acceptedAt).toBeTruthy();
    expect(accepted.body.startOverdue).toBe(false);
    expect(accepted.body.allowedActions).toEqual(['handback', 'start']);

    const late = await errand({ acceptedMinsAgo: 31 });
    const view = await request(app).get(`/api/errands/${late}`).set('Authorization', `Bearer ${customer}`);
    expect(view.body.startOverdue).toBe(true);
    expect(view.body.cancelIsFree).toBe(true);
    expect((await notes(customer, 'start_overdue')).some((n) => n.errand_id === late)).toBe(true);
    await request(app).get(`/api/errands/${late}`).set('Authorization', `Bearer ${customer}`);
    expect(await conduct(runner, 'late_start')).toBe(1);

    // Halfway reminder for the runner (Standard: 15 min after accepting)
    const half = await errand({ acceptedMinsAgo: 16 });
    await request(app).get(`/api/errands/${half}`).set('Authorization', `Bearer ${runner}`);
    expect((await notes(runner, 'start_reminder')).some((n) => n.errand_id === half)).toBe(true);

    // Customer cancels because the runner is late: free, not recorded against the customer
    const cancel = await act(customer, late, { action: 'cancel' });
    expect(cancel.status).toBe(200);
    expect(cancel.body.endedReason).toBe('runner_late');
    expect(await conduct(customer, 'late_cancel')).toBe(0);
  });

  it('C: free hand-back within 10 min, recorded after; customer told and can pick another runner', async () => {
    const e1 = await errand({ acceptedMinsAgo: 3 });
    const noReason = await act(runner, e1, { action: 'handback' });
    expect(noReason.status).toBe(400);

    const free = await act(runner, e1, { action: 'handback', reason: 'emergency' });
    expect(free.status).toBe(200);
    expect(free.body).toMatchObject({ status: 'cancelled', endedBy: 'provider', endedReason: 'emergency' });
    expect(await conduct(runner, 'late_handback')).toBe(0);
    expect((await notes(customer, 'errand_handed_back')).at(-1)?.message).toContain('an emergency');

    const e2 = await errand({ acceptedMinsAgo: 25 });
    expect((await act(runner, e2, { action: 'handback', reason: 'item_unavailable' })).status).toBe(200);
    expect(await conduct(runner, 'late_handback')).toBe(1);

    // Not allowed after Start
    const e3 = await errand({ status: 'in_progress', acceptedMinsAgo: 20 });
    expect((await act(runner, e3, { action: 'handback', reason: 'other' })).status).toBe(409);
  });

  it('G: late cancels need a reason and count; 3 in 30 days blocks Express for 14 days', async () => {
    const e1 = await errand({ customerId: customer2, acceptedMinsAgo: 2 });
    expect((await act(customer2, e1, { action: 'cancel' })).status).toBe(200); // free window
    expect(await conduct(customer2, 'late_cancel')).toBe(0);

    for (let i = 0; i < 3; i += 1) {
      const e = await errand({ customerId: customer2, acceptedMinsAgo: 12 });
      if (i === 0) {
        const missing = await act(customer2, e, { action: 'cancel' });
        expect(missing.status).toBe(400);
      }
      const ok = await act(customer2, e, { action: 'cancel', reason: 'changed_mind' });
      expect(ok.status).toBe(200);
    }
    expect(await conduct(customer2, 'late_cancel')).toBe(3);
    expect((await notes(customer2, 'conduct_warning')).length).toBe(2);
    expect((await notes(runner, 'errand_cancelled')).length).toBeGreaterThanOrEqual(3);

    const blocked = await request(app)
      .post('/api/errands')
      .set('Authorization', `Bearer ${customer2}`)
      .send({
        providerId: runner,
        serviceType: 'Shopping',
        area: 'Nyeri CBD',
        urgency: 'express',
        description: 'Express errand while blocked for late cancels',
      });
    expect(blocked.status).toBe(409);
    expect(blocked.body.error.code).toBe('EXPRESS_BLOCKED');
  });

  it('J: confirming past KES 250 saves one commission reminder in the bell', async () => {
    await pool.query('update public.provider_profiles set commission_owed = 230 where user_id = $1', [runner2]);
    const e = await errand({ providerId: runner2, status: 'completed', fee: 300 });
    expect((await act(customer, e, { action: 'confirm' })).status).toBe(200);
    const rem = await notes(runner2, 'commission_reminder');
    expect(rem).toHaveLength(1);
    expect(rem[0]!.message).toBe('Halfway there: KES 260 owed. Clear it anytime.');
    await pool.query('update public.provider_profiles set commission_owed = 0 where user_id = $1', [runner2]);
  });

  it('F: 3 requests in a row timing out sets the runner offline with a notice', async () => {
    await pool.query('update public.provider_profiles set is_available = true where user_id = $1', [runner2]);
    // One answered request in between breaks the run: 2 misses, answer, 1 miss = stays online.
    await pool.query('delete from public.errands where provider_id = $1', [runner2]);
    await errand({ providerId: runner2, status: 'pending', createdMinsAgo: 400, acceptedMinsAgo: null });
    await errand({ providerId: runner2, status: 'pending', createdMinsAgo: 390, acceptedMinsAgo: null });
    await errand({ providerId: runner2, status: 'rejected', createdMinsAgo: 380, acceptedMinsAgo: null });
    await errand({ providerId: runner2, status: 'pending', createdMinsAgo: 370, acceptedMinsAgo: null });
    await request(app).get('/api/errands').set('Authorization', `Bearer ${runner2}`);
    expect((await notes(runner2, 'auto_offline')).length).toBe(0);

    for (let i = 0; i < 3; i += 1) {
      await errand({ providerId: runner2, status: 'pending', createdMinsAgo: 200 + i, acceptedMinsAgo: null });
    }
    await request(app).get('/api/errands').set('Authorization', `Bearer ${runner2}`);
    const prof = await pool.query<{ is_available: boolean }>(
      'select is_available from public.provider_profiles where user_id = $1',
      [runner2],
    );
    expect(prof.rows[0]!.is_available).toBe(false);
    expect((await notes(runner2, 'auto_offline'))[0]?.message).toContain('missed 3 requests in a row');

    // Switching back on does not immediately switch them off again for the same old misses.
    await pool.query('update public.provider_profiles set is_available = true where user_id = $1', [runner2]);
    await request(app).get('/api/errands').set('Authorization', `Bearer ${runner2}`);
    const again = await pool.query<{ is_available: boolean }>(
      'select is_available from public.provider_profiles where user_id = $1',
      [runner2],
    );
    expect(again.rows[0]!.is_available).toBe(true);
  });

  it('H: a runner can report a customer; upholding counts for the customer, not the runner', async () => {
    const e = await errand({ status: 'in_progress', acceptedMinsAgo: 40 });
    const noCat = await request(app)
      .post(`/api/errands/${e}/report`)
      .set('Authorization', `Bearer ${runner}`)
      .send({ reason: 'Customer did not show up at the gate.' });
    expect(noCat.status).toBe(400);

    const rep = await request(app)
      .post(`/api/errands/${e}/report`)
      .set('Authorization', `Bearer ${runner}`)
      .send({ category: 'no_show', reason: 'Customer did not show up at the gate.' });
    expect(rep.status).toBe(201);

    const list = await request(app).get('/api/admin/reports').set('Authorization', `Bearer ${admin}`);
    const row = list.body.find((r: { id: string }) => r.id === rep.body.id);
    expect(row).toMatchObject({ againstRole: 'customer', category: 'no_show', customer: { id: customer } });
    expect(row.reviewDueAt).toBeTruthy();

    const up = await request(app)
      .post(`/api/admin/reports/${rep.body.id}/review`)
      .set('Authorization', `Bearer ${admin}`)
      .send({ decision: 'uphold' });
    expect(up.status).toBe(200);
    expect(await conduct(customer, 'report_upheld')).toBe(1);
    const upheldForRunner = await pool.query<{ n: string }>(
      `select count(*)::text as n from public.reports r join public.errands e on e.id = r.errand_id
       where e.provider_id = $1 and r.status = 'upheld' and r.against_role = 'provider'`,
      [runner],
    );
    expect(upheldForRunner.rows[0]!.n).toBe('0');
  });

  it('Incident reports: the person who filed sees their reports, and is told the outcome but not the penalty', async () => {
    const e = await errand({ status: 'in_progress', acceptedMinsAgo: 40 });
    const fromRunner = await request(app)
      .post(`/api/errands/${e}/report`)
      .set('Authorization', `Bearer ${runner}`)
      .send({ category: 'abusive', reason: 'Customer shouted at me at the gate.' });
    expect(fromRunner.status).toBe(201);
    const fromCustomer = await request(app)
      .post(`/api/errands/${e}/report`)
      .set('Authorization', `Bearer ${customer}`)
      .send({ reason: 'Runner threw the parcel on the ground.' });
    expect(fromCustomer.status).toBe(201);

    // Runners can list the reports they filed (and only those).
    const mine = await request(app).get('/api/reports/mine').set('Authorization', `Bearer ${runner}`);
    expect(mine.status).toBe(200);
    expect(mine.body.map((r: { id: string }) => r.id)).toContain(fromRunner.body.id);
    expect(mine.body.map((r: { id: string }) => r.id)).not.toContain(fromCustomer.body.id);

    await request(app).post(`/api/admin/reports/${fromRunner.body.id}/review`).set('Authorization', `Bearer ${admin}`).send({ decision: 'dismiss' });
    const up = await request(app)
      .post(`/api/admin/reports/${fromCustomer.body.id}/review`)
      .set('Authorization', `Bearer ${admin}`)
      .send({ decision: 'uphold', severity: 'minor' });
    expect(up.status).toBe(200);
    expect(up.body.severity).toBe('minor');

    const notes = await pool.query<{ user_id: string; message: string }>(
      `select user_id, message from public.notifications where kind = 'report_decided' and user_id = any($1) order by created_at`,
      [[runner, customer]],
    );
    const toRunner = notes.rows.filter((n) => n.user_id === runner).map((n) => n.message);
    const toCustomer = notes.rows.filter((n) => n.user_id === customer).map((n) => n.message);
    expect(toRunner.some((m) => /was reviewed\. The team didn't find enough/.test(m))).toBe(true);
    expect(toCustomer.some((m) => /was reviewed and the team took action/.test(m))).toBe(true);

    // The customer sees "upheld" on their own report, but not how it was punished.
    const custMine = await request(app).get('/api/reports/mine').set('Authorization', `Bearer ${customer}`);
    const own = custMine.body.find((r: { id: string }) => r.id === fromCustomer.body.id);
    expect(own.status).toBe('upheld');
    expect(own).not.toHaveProperty('severity');
  });

  it('B: Get help opens 3 h after Start, makes one urgent ticket, and admins can cancel with no commission', async () => {
    const early = await errand({ status: 'in_progress', acceptedMinsAgo: 70 });
    await pool.query("update public.errands set started_at = now() - interval '60 minutes' where id = $1", [early]);
    const v1 = await request(app).get(`/api/errands/${early}`).set('Authorization', `Bearer ${customer}`);
    expect(v1.body.canGetHelp).toBe(false);
    expect(v1.body.helpAvailableAt).toBeTruthy();
    const tooSoon = await request(app).post(`/api/errands/${early}/help`).set('Authorization', `Bearer ${customer}`).send({});
    expect(tooSoon.status).toBe(409);

    const stuck = await errand({ status: 'in_progress', acceptedMinsAgo: 200 });
    await pool.query("update public.errands set started_at = now() - interval '190 minutes' where id = $1", [stuck]);
    const v2 = await request(app).get(`/api/errands/${stuck}`).set('Authorization', `Bearer ${customer}`);
    expect(v2.body.canGetHelp).toBe(true);

    const help = await request(app)
      .post(`/api/errands/${stuck}/help`)
      .set('Authorization', `Bearer ${customer}`)
      .send({ note: 'No reply in chat for 2 hours.' });
    expect(help.status).toBe(201);
    expect(help.body).toMatchObject({ urgent: true, errandId: stuck, category: 'errand_issue', status: 'open' });
    const again = await request(app).post(`/api/errands/${stuck}/help`).set('Authorization', `Bearer ${customer}`).send({});
    expect(again.body.id).toBe(help.body.id);
    expect((await notes(runner, 'errand_help_requested')).some((n) => n.errand_id === stuck)).toBe(true);

    const list = await request(app).get('/api/support/tickets').set('Authorization', `Bearer ${admin}`);
    expect(list.body[0].urgent).toBe(true);

    const owedBefore = (
      await pool.query<{ commission_owed: number }>('select commission_owed from public.provider_profiles where user_id = $1', [runner])
    ).rows[0]!.commission_owed;
    const cancel = await request(app)
      .post(`/api/admin/errands/${stuck}/cancel`)
      .set('Authorization', `Bearer ${admin}`)
      .send({ note: 'Runner unreachable.' });
    expect(cancel.status).toBe(200);
    const after = await pool.query<{ status: string; ended_by: string; commission_owed: number; ticket: string }>(
      `select e.status, e.ended_by, p.commission_owed,
              (select status from public.support_tickets where id = $2) as ticket
       from public.errands e join public.provider_profiles p on p.user_id = e.provider_id where e.id = $1`,
      [stuck, help.body.id],
    );
    expect(after.rows[0]).toMatchObject({ status: 'cancelled', ended_by: 'admin', commission_owed: owedBefore, ticket: 'resolved' });
    const forbidden = await request(app).post(`/api/admin/errands/${early}/cancel`).set('Authorization', `Bearer ${customer}`).send({});
    expect(forbidden.status).toBe(403);
  });

  it('D: suspending a runner closes waiting requests, cancels accepted errands, keeps in-progress', async () => {
    const pend = await errand({ providerId: runner2, status: 'pending', createdMinsAgo: 5, acceptedMinsAgo: null });
    const acc = await errand({ providerId: runner2, acceptedMinsAgo: 3 });
    const prog = await errand({ providerId: runner2, status: 'in_progress', acceptedMinsAgo: 30 });

    const res = await request(app)
      .patch(`/api/admin/users/${runner2}/status`)
      .set('Authorization', `Bearer ${admin}`)
      .send({ status: 'suspended' });
    expect(res.status).toBe(200);

    const rows = await pool.query<{ id: string; status: string; ended_reason: string | null }>(
      'select id, status, ended_reason from public.errands where id = any($1::uuid[])',
      [[pend, acc, prog]],
    );
    const by = Object.fromEntries(rows.rows.map((r) => [r.id, r]));
    expect(by[pend]).toMatchObject({ status: 'rejected', ended_reason: 'suspended' });
    expect(by[acc]).toMatchObject({ status: 'cancelled', ended_reason: 'suspended' });
    expect(by[prog]!.status).toBe('in_progress');
    const told = (await notes(customer, 'runner_unavailable')).map((n) => n.errand_id);
    expect(told).toContain(pend);
    expect(told).toContain(acc);
    expect(told).not.toContain(prog);
  });
});
