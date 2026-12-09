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

    const list = await request(app).get('/api/admin/id-checks').set('Authorization', `Bearer ${adminId}`);
    expect(list.status).toBe(200);
    const mine = list.body.find((r: { userId: string }) => r.userId === runner);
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
    const list2 = await request(app).get('/api/admin/id-checks').set('Authorization', `Bearer ${adminId}`);
    const second = list2.body.find((r: { userId: string }) => r.userId === runner);
    expect(second).toMatchObject({ resubmitted: true, previousReason: expect.stringMatching(/blurry/) });

    const approve = await request(app)
      .post(`/api/admin/id-checks/${runner}/review`)
      .set('Authorization', `Bearer ${adminId}`)
      .send({ decision: 'approve' });
    expect(approve.status).toBe(200);
    expect(approve.body).toMatchObject({ status: 'approved', reason: null });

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
    const list = await request(app).get('/api/admin/id-checks').set('Authorization', `Bearer ${adminId}`);
    const rowB = list.body.find((r: { userId: string }) => r.userId === b);
    expect(rowB.sameNumberOn).toEqual([{ userId: a, name: 'Name iddupa' }]);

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

  it('two sends at the same moment: exactly one wins', async () => {
    const runner = await seed('provider', 'idrace', 'none');
    const [r1, r2] = await Promise.all([sendId(runner), sendId(runner)]);
    expect([r1.status, r2.status].sort()).toEqual([201, 409]);
    const rows = await pool.query('select count(*)::int as n from public.provider_id_checks where user_id = $1', [runner]);
    expect(rows.rows[0].n).toBe(1);
    // The loser's photos were cleaned up: only one set of 3 remains.
    expect([...store.files.keys()].filter((k) => k.startsWith(`${runner}/`)).length).toBe(3);
  });
});
