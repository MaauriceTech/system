import 'dotenv/config';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import sharp from 'sharp';
import type pg from 'pg';
import { createApp } from '../src/app.js';
import { createPool } from '../src/db/pool.js';
import type { AuthDeps, AuthUser, Role } from '../src/middleware/auth.js';
import { createIdCheckRouter } from '../src/routes/idChecks.js';
import { createProviderRouter } from '../src/routes/providers.js';
import { getSession } from '../src/services/authService.js';
import type { IdDocStorageAdapter } from '../src/services/idCheckService.js';
import { cleanupTestUsers, createTestUser } from './factories.js';

/** In-memory stand-in for the private id-documents bucket. */
function memoryStorage() {
  const files = new Map<string, { buffer: Buffer; contentType: string }>();
  const adapter: IdDocStorageAdapter = {
    async upload(path, buffer, contentType) {
      files.set(path, { buffer, contentType });
    },
    async signedUrl(path) {
      return files.has(path) ? `https://signed.test/${path}?token=x` : null;
    },
    async remove(paths) {
      paths.forEach((p) => files.delete(p));
    },
  };
  return { files, adapter };
}

describe('Runner ID check', () => {
  let pool: pg.Pool;
  let app: ReturnType<typeof createApp>;
  const created: string[] = [];
  const store = memoryStorage();
  let adminId: string;
  let customerId: string;
  let oldRunnerId: string;
  let jpg: Buffer;
  let bigPng: Buffer;

  async function seed(role: Role, label: string, idCheck?: 'none' | 'approved'): Promise<string> {
    const u = await createTestUser(pool, { role, label, name: `Name ${label}`, idCheck });
    created.push(u.id);
    return u.id;
  }

  const listing = { serviceType: 'Shopping', area: 'Nyeri CBD', price: 300, expressFee: null, isAvailable: true };

  function sendId(
    userId: string,
    opts: { idType?: string; idNumber?: string; skip?: string[]; selfie?: Buffer; mime?: string } = {},
  ) {
    const req = request(app)
      .post('/api/provider/id-check')
      .set('Authorization', `Bearer ${userId}`)
      .field('idType', opts.idType ?? 'national_id')
      .field('idNumber', opts.idNumber ?? '32145678');
    const mime = opts.mime ?? 'image/jpeg';
    for (const slot of ['front', 'back', 'selfie']) {
      if (opts.skip?.includes(slot)) continue;
      const buf = slot === 'selfie' && opts.selfie ? opts.selfie : jpg;
      req.attach(slot, buf, { filename: `${slot}.jpg`, contentType: mime });
    }
    return req;
  }

  beforeAll(async () => {
    pool = createPool(process.env.DATABASE_URL!);
    adminId = await seed('admin', 'idadm');
    customerId = await seed('customer', 'idcust');
    oldRunnerId = await seed('provider', 'idold'); // existed before ID checks: approved
    jpg = await sharp({ create: { width: 2400, height: 1500, channels: 3, background: '#88aa88' } })
      .jpeg()
      .toBuffer();
    // Random noise PNG that is bigger than 5 MB.
    const noise = Buffer.alloc(1700 * 1700 * 3);
    for (let i = 0; i < noise.length; i++) noise[i] = (i * 2654435761) & 255;
    bigPng = await sharp(noise, { raw: { width: 1700, height: 1700, channels: 3 } })
      .png({ compressionLevel: 0 })
      .toBuffer();

    const authDeps: AuthDeps = {
      verifyToken: async (token) => (created.includes(token) ? token : null),
      loadUser: async (id) => {
        const res = await pool.query<AuthUser>('select id, name, email, role, status from public.users where id = $1', [
          id,
        ]);
        return res.rows[0] ?? null;
      },
    };
    app = createApp({
      mountRoutes(a) {
        a.use('/api', createIdCheckRouter(pool, authDeps, store.adapter));
        a.use('/api', createProviderRouter(pool, authDeps));
      },
    });
  });

  afterAll(async () => {
    await pool.query('delete from public.notifications where user_id = any($1::uuid[])', [created]);
    await cleanupTestUsers(pool, created);
    await pool.end();
  });

  it('existing runners count as approved and can still save their listing', async () => {
    const me = await request(app).get('/api/provider/id-check').set('Authorization', `Bearer ${oldRunnerId}`);
    expect(me.status).toBe(200);
    expect(me.body.status).toBe('approved');
    const save = await request(app)
      .put('/api/provider/listing')
      .set('Authorization', `Bearer ${oldRunnerId}`)
      .send(listing);
    expect(save.status).toBe(200);
  });

  it('a new runner starts at "none" and cannot set up a listing before approval', async () => {
    const runner = await seed('provider', 'idnew1', 'none');
    const me = await request(app).get('/api/provider/id-check').set('Authorization', `Bearer ${runner}`);
    expect(me.body).toMatchObject({ status: 'none', reason: null, submittedAt: null });
    const save = await request(app).put('/api/provider/listing').set('Authorization', `Bearer ${runner}`).send(listing);
    expect(save.status).toBe(403);
    expect(save.body.error.message).toMatch(/verify your ID/i);

    const session = await getSession({ pool } as never, runner);
    expect(session.user.idCheck).toBe('none');
  });

  it('only runners can send an ID, and only admins can list or review', async () => {
    const asCustomer = await sendId(customerId);
    expect(asCustomer.status).toBe(403);
    const runner = await seed('provider', 'idnew2', 'none');
    const list = await request(app).get('/api/admin/id-checks').set('Authorization', `Bearer ${runner}`);
    expect(list.status).toBe(403);
    const one = await request(app).get(`/api/admin/id-checks/${runner}`).set('Authorization', `Bearer ${runner}`);
    expect(one.status).toBe(403);
    const review = await request(app)
      .post(`/api/admin/id-checks/${runner}/review`)
      .set('Authorization', `Bearer ${runner}`)
      .send({ decision: 'approve' });
    expect(review.status).toBe(403);
  });

  it('validates the ID number per type and needs every photo (passport has no back photo)', async () => {
    const runner = await seed('provider', 'idval', 'none');
    const shortNum = await sendId(runner, { idNumber: '12345' });
    expect(shortNum.status).toBe(400);
    expect(shortNum.body.error.fields.idNumber).toMatch(/7 or 8 digits/);

    const badPassport = await sendId(runner, { idType: 'passport', idNumber: '12345678' });
    expect(badPassport.status).toBe(400);
    expect(badPassport.body.error.fields.idNumber).toMatch(/AK1234567/);

    const noBack = await sendId(runner, { skip: ['back'] });
    expect(noBack.status).toBe(400);
    expect(noBack.body.error.fields.back).toBeTruthy();

    const notImage = await sendId(runner, { selfie: Buffer.from('not an image at all'), mime: 'image/jpeg' });
    expect(notImage.status).toBe(400);
    expect(notImage.body.error.fields.selfie).toMatch(/Invalid image/);

    const pdf = await sendId(runner, { mime: 'application/pdf' });
    expect(pdf.status).toBe(400);

    const tooBig = await request(app)
      .post('/api/provider/id-check')
      .set('Authorization', `Bearer ${runner}`)
      .field('idType', 'national_id')
      .field('idNumber', '32145678')
      .attach('front', bigPng, { filename: 'front.png', contentType: 'image/png' });
    expect(bigPng.length).toBeGreaterThan(5 * 1024 * 1024);
    expect(tooBig.status).toBe(400);
    expect(tooBig.body.error.message).toMatch(/5 MB/);

    // Nothing was stored for any failed try.
    expect([...store.files.keys()].some((k) => k.startsWith(runner))).toBe(false);
    const me = await request(app).get('/api/provider/id-check').set('Authorization', `Bearer ${runner}`);
    expect(me.body.status).toBe('none');

    // Passport: front + selfie is enough; number is normalised to upper case.
    const passport = await sendId(runner, { idType: 'passport', idNumber: 'ak 1234567', skip: ['back'] });
    expect(passport.status).toBe(201);
    expect(passport.body).toMatchObject({ status: 'pending', idType: 'passport' });
    const row = await pool.query('select id_number, back_path from public.provider_id_checks where user_id = $1', [runner]);
    expect(row.rows[0]).toEqual({ id_number: 'AK1234567', back_path: null });
  });

  it('full flow: send -> admin sees photos -> re-upload with reason -> send again -> approve -> listing', async () => {
    const runner = await seed('provider', 'idflow', 'none');

    const sent = await sendId(runner, { idNumber: '3214 5678' });
    expect(sent.status).toBe(201);
    expect(sent.body).toMatchObject({ status: 'pending', idType: 'national_id', reason: null });

    // Photos are stored as JPEG, at most 1600px on the long side, in a private per-runner folder.
    const stored = [...store.files.entries()].filter(([k]) => k.startsWith(`${runner}/`));
    expect(stored.map(([k]) => k.split('/').pop()).sort()).toEqual(['back.jpg', 'front.jpg', 'selfie.jpg']);
    const meta = await sharp(stored[0]![1].buffer).metadata();
    expect(meta.format).toBe('jpeg');
    expect(Math.max(meta.width!, meta.height!)).toBe(1600);

    // Admins were notified.
    const notes = await pool.query(
      "select message from public.notifications where user_id = $1 and kind = 'id_check_submitted'",
      [adminId],
    );
    expect(notes.rows.some((r) => r.message.includes('Name idflow'))).toBe(true);

    // Cannot send twice while pending; still cannot list.
    const again = await sendId(runner);
    expect(again.status).toBe(409);
    const save1 = await request(app).put('/api/provider/listing').set('Authorization', `Bearer ${runner}`).send(listing);
    expect(save1.status).toBe(403);
    expect(save1.body.error.message).toMatch(/still being checked/);

    const list = await request(app).get('/api/admin/id-checks?q=idflow').set('Authorization', `Bearer ${adminId}`);
    expect(list.status).toBe(200);
    const row = list.body.items.find((r: { userId: string }) => r.userId === runner);
    // The list is light and private: last 4 digits only, no photos.
    expect(row).toMatchObject({ name: 'Name idflow', idType: 'national_id', idLast4: '5678', resubmitted: false, sameNumber: false });
    expect(row.idNumber).toBeUndefined();
    expect(row.photos).toBeUndefined();
    // Opening one runner gives the full number and short-lived photo links.
    const detail = await request(app).get(`/api/admin/id-checks/${runner}`).set('Authorization', `Bearer ${adminId}`);
    expect(detail.status).toBe(200);
    const mine = detail.body;
    expect(mine).toMatchObject({ name: 'Name idflow', idType: 'national_id', idNumber: '32145678', resubmitted: false });
    expect(mine.photos.front).toMatch(/^https:\/\/signed\.test\//);
    expect(mine.photos.back).toBeTruthy();
    expect(mine.photos.selfie).toBeTruthy();

    // Re-upload needs a reason.
    const noReason = await request(app)
      .post(`/api/admin/id-checks/${runner}/review`)
      .set('Authorization', `Bearer ${adminId}`)
      .send({ decision: 'reupload', reason: ' ' });
    expect(noReason.status).toBe(400);
    expect(noReason.body.error.fields.reason).toBeTruthy();

    const reupload = await request(app)
      .post(`/api/admin/id-checks/${runner}/review`)
      .set('Authorization', `Bearer ${adminId}`)
      .send({ decision: 'reupload', reason: 'The selfie is blurry. Please retake it in good light.' });
    expect(reupload.status).toBe(200);
    expect(reupload.body).toMatchObject({ status: 'reupload', reason: 'The selfie is blurry. Please retake it in good light.' });

    const me = await request(app).get('/api/provider/id-check').set('Authorization', `Bearer ${runner}`);
    expect(me.body).toMatchObject({ status: 'reupload', reason: expect.stringMatching(/blurry/) });
    const runnerNote = await pool.query(
      "select message from public.notifications where user_id = $1 and kind = 'id_check_reupload'",
      [runner],
    );
    expect(runnerNote.rows[0].message).toMatch(/blurry/);

    // Reviewing twice is refused.
    const twice = await request(app)
      .post(`/api/admin/id-checks/${runner}/review`)
      .set('Authorization', `Bearer ${adminId}`)
      .send({ decision: 'approve' });
    expect(twice.status).toBe(409);

    // Send again: old photos are removed, new ones stored; admin sees it as a second try.
    const firstPaths = stored.map(([k]) => k);
    const resend = await sendId(runner);
    expect(resend.status).toBe(201);
    expect(resend.body).toMatchObject({ status: 'pending', reason: null });
    expect(firstPaths.some((p) => store.files.has(p))).toBe(false);
    const list2 = await request(app).get('/api/admin/id-checks?q=idflow').set('Authorization', `Bearer ${adminId}`);
    const second = list2.body.items.find((r: { userId: string }) => r.userId === runner);
    expect(second).toMatchObject({ resubmitted: true, previousReason: expect.stringMatching(/blurry/) });

    const approve = await request(app)
      .post(`/api/admin/id-checks/${runner}/review`)
      .set('Authorization', `Bearer ${adminId}`)
      .send({ decision: 'approve' });
    expect(approve.status).toBe(200);
    expect(approve.body).toMatchObject({ status: 'approved', reason: null });

    // Once decided, the runner can no longer be opened for review.
    const gone = await request(app).get(`/api/admin/id-checks/${runner}`).set('Authorization', `Bearer ${adminId}`);
    expect(gone.status).toBe(409);

    const approvedNote = await pool.query(
      "select message from public.notifications where user_id = $1 and kind = 'id_check_approved'",
      [runner],
    );
    expect(approvedNote.rows[0].message).toMatch(/approved/i);

    const save2 = await request(app).put('/api/provider/listing').set('Authorization', `Bearer ${runner}`).send(listing);
    expect(save2.status).toBe(200);

    const session = await getSession({ pool } as never, runner);
    expect(session.user).toMatchObject({ idCheck: 'approved', hasListing: true });

    // Approved runners cannot send again.
    const after = await sendId(runner);
    expect(after.status).toBe(409);
  });

  it('flags the same ID number on another account and handles unknown runners', async () => {
    const a = await seed('provider', 'iddupa', 'none');
    const b = await seed('provider', 'iddupb', 'none');
    expect((await sendId(a, { idNumber: '11223344' })).status).toBe(201);
    expect((await sendId(b, { idNumber: '11223344' })).status).toBe(201);
    const list = await request(app).get('/api/admin/id-checks?q=iddup').set('Authorization', `Bearer ${adminId}`);
    const rowB = list.body.items.find((r: { userId: string }) => r.userId === b);
    expect(rowB.sameNumber).toBe(true);
    const detailB = await request(app).get(`/api/admin/id-checks/${b}`).set('Authorization', `Bearer ${adminId}`);
    expect(detailB.body.sameNumberOn).toEqual([{ userId: a, name: 'Name iddupa' }]);
    // The "Same ID number" filter finds both.
    const flagged = await request(app).get('/api/admin/id-checks?filter=flag&q=iddup').set('Authorization', `Bearer ${adminId}`);
    expect(flagged.body.items.map((r: { userId: string }) => r.userId).sort()).toEqual([a, b].sort());

    const missingDetail = await request(app)
      .get('/api/admin/id-checks/00000000-0000-4000-8000-000000000999')
      .set('Authorization', `Bearer ${adminId}`);
    expect(missingDetail.status).toBe(404);
    const badDetail = await request(app).get('/api/admin/id-checks/nope').set('Authorization', `Bearer ${adminId}`);
    expect(badDetail.status).toBe(404);

    const missing = await request(app)
      .post('/api/admin/id-checks/00000000-0000-4000-8000-000000000999/review')
      .set('Authorization', `Bearer ${adminId}`)
      .send({ decision: 'approve' });
    expect(missing.status).toBe(404);
    const bad = await request(app)
      .post('/api/admin/id-checks/not-a-uuid/review')
      .set('Authorization', `Bearer ${adminId}`)
      .send({ decision: 'approve' });
    expect(bad.status).toBe(404);
  });

  it('queue: 20 per page, oldest first, filters, search (name, phone, ID number) and counts', async () => {
    const q = (qs: string) => request(app).get(`/api/admin/id-checks?${qs}`).set('Authorization', `Bearer ${adminId}`);
    const before = (await q('pageSize=1')).body;

    // 23 runners send an ID; spread their send times over the last 3 days.
    const ids: string[] = [];
    for (let i = 0; i < 23; i++) {
      const r = await seed('provider', `idq${String(i).padStart(2, '0')}`, 'none');
      ids.push(r);
      expect((await sendId(r, { idNumber: String(40000000 + i) })).status).toBe(201);
      await pool.query(`update public.provider_id_checks set submitted_at = now() - ($2 || ' hours')::interval where user_id = $1`, [
        r,
        String(70 - i * 3), // idq00 is the oldest (70 h), idq22 the newest (4 h)
      ]);
    }
    await pool.query(`update public.users set phone = '+254711222333' where id = $1`, [ids[5]]);
    // One was sent back before and sent again.
    await pool.query(`update public.provider_id_checks set reason = 'Part of the ID is cut off.' where user_id = $1`, [ids[7]]);

    const p1 = (await q('q=idq')).body;
    expect(p1.pageSize).toBe(20);
    expect(p1.total).toBe(23);
    expect(p1.items).toHaveLength(20);
    expect(p1.items[0].name).toBe('Name idq00'); // oldest first
    expect(p1.items[19].name).toBe('Name idq19');
    const p2 = (await q('q=idq&page=2')).body;
    expect(p2.items.map((r: { name: string }) => r.name)).toEqual(['Name idq20', 'Name idq21', 'Name idq22']);
    const p3 = (await q('q=idq&page=3')).body;
    expect(p3).toMatchObject({ total: 23, items: [] });

    const newest = (await q('q=idq&sort=new&pageSize=2')).body;
    expect(newest.items.map((r: { name: string }) => r.name)).toEqual(['Name idq22', 'Name idq21']);

    // Waiting over 24 h: sent 70..25 h ago -> idq00..idq15 (16 runners).
    expect((await q('q=idq&filter=old&pageSize=50')).body.total).toBe(16);
    const again = (await q('q=idq&filter=again')).body;
    expect(again.items.map((r: { userId: string }) => r.userId)).toEqual([ids[7]]);
    expect(again.items[0]).toMatchObject({ resubmitted: true, previousReason: 'Part of the ID is cut off.' });

    // Search by phone (local 07.. form finds +2547..), by ID number, and by name.
    expect((await q('q=0711222333')).body.items.map((r: { userId: string }) => r.userId)).toEqual([ids[5]]);
    expect((await q('q=4000 0012')).body.items.map((r: { userId: string }) => r.userId)).toEqual([ids[12]]);
    expect((await q('q=NAME%20IDQ03')).body.items.map((r: { userId: string }) => r.userId)).toEqual([ids[3]]);
    // Wildcards in the search are taken literally.
    expect((await q('q=%25')).body.total).toBe(0);
    expect((await q('q=idq_0')).body.total).toBe(0);

    // Counts cover the whole queue and ignore the search.
    const now = (await q('q=nothing-matches')).body;
    expect(now.total).toBe(0);
    expect(now.counts.all).toBe(before.counts.all + 23);
    expect(now.counts.old).toBe(before.counts.old + 16);
    expect(now.counts.again).toBe(before.counts.again + 1);
    expect(Date.parse(now.oldestSubmittedAt)).toBeLessThanOrEqual(Date.now() - 69 * 3600_000);

    // Reviewing one adds to "reviewed today" and removes it from the queue.
    const ok = await request(app)
      .post(`/api/admin/id-checks/${ids[0]}/review`)
      .set('Authorization', `Bearer ${adminId}`)
      .send({ decision: 'approve' });
    expect(ok.status).toBe(200);
    const after = (await q('q=idq')).body;
    expect(after.total).toBe(22);
    expect(after.items[0].name).toBe('Name idq01');
    expect(after.reviewedToday).toBe(now.reviewedToday + 1);

    // Bad paging input is refused.
    expect((await q('pageSize=500')).status).toBe(400);
    expect((await q('page=0')).status).toBe(400);
    expect((await q('filter=weird')).status).toBe(400);
  });

  it('"Grace is reviewing this": opening a runner claims it for 2 minutes; others see who', async () => {
    const admin2 = await seed('admin', 'idadmin2');
    await pool.query(`update public.users set name = 'Grace Wanjiru' where id = $1`, [admin2]);
    const runner = await seed('provider', 'idclaim', 'none');
    expect((await sendId(runner, { idNumber: '55500011' })).status).toBe(201);
    const list = (who: string) =>
      request(app).get('/api/admin/id-checks?q=idclaim').set('Authorization', `Bearer ${who}`);

    // Grace opens it.
    const g = await request(app).get(`/api/admin/id-checks/${runner}`).set('Authorization', `Bearer ${admin2}`);
    expect(g.body.reviewingBy).toBeNull();
    // The other admin sees "Grace Wanjiru" in the list and in the panel; Grace does not see herself.
    expect((await list(adminId)).body.items[0].reviewingBy).toBe('Grace Wanjiru');
    expect((await list(admin2)).body.items[0].reviewingBy).toBeNull();
    const other = await request(app).get(`/api/admin/id-checks/${runner}`).set('Authorization', `Bearer ${adminId}`);
    expect(other.body.reviewingBy).toBe('Grace Wanjiru');

    // A claim older than 2 minutes has run out; the next admin to open it takes it over.
    await pool.query(`update public.provider_id_checks set reviewing_at = now() - interval '3 minutes' where user_id = $1`, [runner]);
    expect((await list(adminId)).body.items[0].reviewingBy).toBeNull();
    await request(app).get(`/api/admin/id-checks/${runner}`).set('Authorization', `Bearer ${adminId}`);
    expect((await list(admin2)).body.items[0].reviewingBy).toBe('Name idadm');

    // Closing the panel lets it go (only your own claim).
    expect((await request(app).delete(`/api/admin/id-checks/${runner}/claim`).set('Authorization', `Bearer ${admin2}`)).status).toBe(204);
    expect((await list(admin2)).body.items[0].reviewingBy).toBe('Name idadm');
    await request(app).delete(`/api/admin/id-checks/${runner}/claim`).set('Authorization', `Bearer ${adminId}`);
    expect((await list(admin2)).body.items[0].reviewingBy).toBeNull();

    // A decision clears any claim.
    await request(app).get(`/api/admin/id-checks/${runner}`).set('Authorization', `Bearer ${admin2}`);
    await request(app)
      .post(`/api/admin/id-checks/${runner}/review`)
      .set('Authorization', `Bearer ${adminId}`)
      .send({ decision: 'reupload', reason: 'The selfie is too dark.' });
    const row = await pool.query(`select reviewing_by from public.provider_id_checks where user_id = $1`, [runner]);
    expect(row.rows[0].reviewing_by).toBeNull();
  });

  it('two sends at the same moment: exactly one wins', async () => {
    const runner = await seed('provider', 'idrace', 'none');
    const [r1, r2] = await Promise.all([sendId(runner), sendId(runner)]);
    expect([r1.status, r2.status].sort()).toEqual([201, 409]);
    const rows = await pool.query('select count(*)::int as n from public.provider_id_checks where user_id = $1', [runner]);
    expect(rows.rows[0].n).toBe(1);
    // The loser's photos were cleaned up: only one set of 3 remains.
    expect([...store.files.keys()].filter((k) => k.startsWith(`${runner}/`)).length).toBe(3);
  });

  it('reject: needs a reason, locks the runner out, shows in Reviewed, and can be reopened', async () => {
    const runner = await seed('provider', 'idrej', 'none');
    expect((await sendId(runner, { idNumber: '30111222' })).status).toBe(201);

    const noReason = await request(app)
      .post(`/api/admin/id-checks/${runner}/review`)
      .set('Authorization', `Bearer ${adminId}`)
      .send({ decision: 'reject', reason: '' });
    expect(noReason.status).toBe(400);
    expect(noReason.body.error.fields.reason).toMatch(/not accepted/);

    // Reopen only works after a rejection.
    const earlyReopen = await request(app)
      .post(`/api/admin/id-checks/${runner}/review`)
      .set('Authorization', `Bearer ${adminId}`)
      .send({ decision: 'reopen', reason: 'Please try again.' });
    expect(earlyReopen.status).toBe(409);

    const reject = await request(app)
      .post(`/api/admin/id-checks/${runner}/review`)
      .set('Authorization', `Bearer ${adminId}`)
      .send({ decision: 'reject', reason: 'The ID photo belongs to someone else.' });
    expect(reject.status).toBe(200);
    expect(reject.body).toMatchObject({ status: 'rejected', reason: 'The ID photo belongs to someone else.' });

    const me = await request(app).get('/api/provider/id-check').set('Authorization', `Bearer ${runner}`);
    expect(me.body).toMatchObject({ status: 'rejected', reason: expect.stringMatching(/someone else/) });
    const note = await pool.query(
      "select message from public.notifications where user_id = $1 and kind = 'id_check_rejected'",
      [runner],
    );
    expect(note.rows[0].message).toMatch(/not accepted: The ID photo belongs to someone else/);
    expect((await sendId(runner)).status).toBe(409);
    const save = await request(app).put('/api/provider/listing').set('Authorization', `Bearer ${runner}`).send(listing);
    expect(save.status).toBe(403);
    expect(save.body.error.message).toMatch(/not accepted/);
    const session = await getSession({ pool } as never, runner);
    expect(session.user).toMatchObject({ idCheck: 'rejected' });

    // Reviewed list: filter + search; the full record keeps the photos and who decided.
    const reviewed = await request(app)
      .get('/api/admin/id-checks/reviewed?filter=rejected&q=idrej')
      .set('Authorization', `Bearer ${adminId}`);
    expect(reviewed.status).toBe(200);
    expect(reviewed.body.items).toHaveLength(1);
    expect(reviewed.body.items[0]).toMatchObject({
      userId: runner,
      status: 'rejected',
      legacy: false,
      idLast4: '1222',
      reason: 'The ID photo belongs to someone else.',
      reviewedBy: 'Name idadm',
    });
    expect(reviewed.body.items[0].idNumber).toBeUndefined();
    expect(reviewed.body.counts.rejected).toBeGreaterThanOrEqual(1);
    const byNumber = await request(app)
      .get('/api/admin/id-checks/reviewed?q=30111222')
      .set('Authorization', `Bearer ${adminId}`);
    expect(byNumber.body.items.map((r: { userId: string }) => r.userId)).toContain(runner);

    const record = await request(app).get(`/api/admin/id-checks/${runner}/record`).set('Authorization', `Bearer ${adminId}`);
    expect(record.status).toBe(200);
    expect(record.body).toMatchObject({ status: 'rejected', idNumber: '30111222', reviewedBy: 'Name idadm' });
    expect(record.body.photos.front).toMatch(/^https:\/\/signed\.test\//);
    // Opening a record does not claim it.
    const claim = await pool.query('select reviewing_by from public.provider_id_checks where user_id = $1', [runner]);
    expect(claim.rows[0].reviewing_by).toBeNull();

    // Admin changes their mind: the runner may send again.
    const reopen = await request(app)
      .post(`/api/admin/id-checks/${runner}/review`)
      .set('Authorization', `Bearer ${adminId}`)
      .send({ decision: 'reopen', reason: 'Send a clear photo of your own ID.' });
    expect(reopen.status).toBe(200);
    expect(reopen.body).toMatchObject({ status: 'reupload', reason: 'Send a clear photo of your own ID.' });
    expect((await sendId(runner)).status).toBe(201);
    // A waiting ID has no record view (it is in the queue instead).
    const waiting = await request(app).get(`/api/admin/id-checks/${runner}/record`).set('Authorization', `Bearer ${adminId}`);
    expect(waiting.status).toBe(409);
  });

  it('reviewed list: only admins, legacy runners marked, unknown records 404', async () => {
    const asCustomer = await request(app).get('/api/admin/id-checks/reviewed').set('Authorization', `Bearer ${customerId}`);
    expect(asCustomer.status).toBe(403);
    const legacy = await request(app)
      .get('/api/admin/id-checks/reviewed?filter=approved&q=idold')
      .set('Authorization', `Bearer ${adminId}`);
    expect(legacy.body.items[0]).toMatchObject({ userId: oldRunnerId, status: 'approved', legacy: true, reviewedBy: null });
    const rec = await request(app).get(`/api/admin/id-checks/${oldRunnerId}/record`).set('Authorization', `Bearer ${adminId}`);
    expect(rec.body).toMatchObject({ legacy: true, idNumber: null, photos: { front: null, back: null, selfie: null } });
    const missing = await request(app)
      .get('/api/admin/id-checks/00000000-0000-4000-8000-000000000000/record')
      .set('Authorization', `Bearer ${adminId}`);
    expect(missing.status).toBe(404);
    const bad = await request(app).get('/api/admin/id-checks/reviewed?filter=nope').set('Authorization', `Bearer ${adminId}`);
    expect(bad.status).toBe(400);
  });
});
