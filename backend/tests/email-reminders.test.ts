import 'dotenv/config';
import { readFileSync } from 'node:fs';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import type pg from 'pg';
import { createApp } from '../src/app.js';
import { loadEnv } from '../src/config/env.js';
import { createPool } from '../src/db/pool.js';
import type { AuthUser } from '../src/middleware/auth.js';
import { createEmailRouter } from '../src/routes/emails.js';
import {
  buildEmail,
  createResendSender,
  newRequestMessage,
  sendPendingEmails,
  type EmailMessage,
  type SendResult,
} from '../src/services/emailService.js';
import { createErrand } from '../src/services/errandService.js';
import { runConductSweeps } from '../src/services/conductService.js';
import { createTestProfile, createTestUser, cleanupTestUsers } from './factories.js';

const migrationSql = readFileSync(
  new URL('../../supabase/migrations/0019_email_reminders.sql', import.meta.url),
  'utf8',
);

describe('Migration 0019: email reminders', () => {
  it('sends the queue once a minute through Supabase Cron, with the address and secret kept in Vault', () => {
    expect(migrationSql).toContain("'send-email-reminders-every-minute'");
    expect(migrationSql).toContain("'* * * * *'");
    expect(migrationSql).toContain("name = 'email_send_url'");
    expect(migrationSql).toContain("name = 'email_cron_secret'");
    expect(migrationSql).toContain("'x-cron-secret'");
    expect(migrationSql).toMatch(/cron\.unschedule\(jobid\) from cron\.job where jobname/);
    // Only calls the API when an email is waiting.
    expect(migrationSql).toMatch(/where exists \(select 1 from public\.email_outbox where status in \('pending', 'sending'\)\)/);
  });
});

describe('Email settings', () => {
  const base = {
    SUPABASE_URL: 'http://127.0.0.1:9',
    SUPABASE_ANON_KEY: 'x',
    SUPABASE_SERVICE_ROLE_KEY: 'x',
    DATABASE_URL: 'postgres://x',
    DARAJA_MODE: 'mock',
  };

  it('is off by default and uses the Resend test sender', () => {
    const env = loadEnv(base);
    expect(env.RESEND_API_KEY).toBeUndefined();
    expect(env.EMAIL_CRON_SECRET).toBeUndefined();
    expect(env.EMAIL_FROM).toBe('Nyeri Errands Connect <onboarding@resend.dev>');
  });

  it('rejects a short cron secret and a bad redirect address', () => {
    expect(() => loadEnv({ ...base, EMAIL_CRON_SECRET: 'short' })).toThrow(/EMAIL_CRON_SECRET/);
    expect(() => loadEnv({ ...base, EMAIL_REDIRECT_TO: 'not-an-email' })).toThrow(/EMAIL_REDIRECT_TO/);
  });
});

describe('Building and sending one email', () => {
  it('writes a friendly email and escapes HTML in the message', () => {
    const msg = buildEmail({
      kind: 'commission_reminder',
      message: 'You owe KES 250 <b>now</b>.',
      name: 'Grace Wanjiru',
      email: 'grace@example.com',
      appUrl: 'https://app.example.com/',
      outboxId: 'abc',
    });
    expect(msg.to).toBe('grace@example.com');
    expect(msg.subject).toBe('Commission reminder');
    expect(msg.text).toContain('Hi Grace,');
    expect(msg.text).toContain('Open Nyeri Errands Connect: https://app.example.com');
    expect(msg.html).toContain('KES 250 &lt;b&gt;now&lt;/b&gt;.');
    expect(msg.html).not.toContain('<b>now</b>');
    expect(msg.idempotencyKey).toBe('email-outbox-abc');
  });

  it('demo mode sends to one inbox and says who the email was for', () => {
    const msg = buildEmail({
      kind: 'scheduled_reminder_1h',
      message: 'Your errand starts soon.',
      name: 'Peter Kamau',
      email: 'peter@example.com',
      redirectTo: 'owner@example.com',
      outboxId: 'x1',
    });
    expect(msg.to).toBe('owner@example.com');
    expect(msg.subject).toBe('Scheduled errand in 1 hour (for Peter Kamau)');
    expect(msg.text).toContain('meant for Peter Kamau <peter@example.com>');
  });

  it('calls the Resend API with the key and an idempotency key, and sorts errors into retry or not', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ id: 're_1' }), { status: 200 }))
      .mockResolvedValueOnce(new Response('{"message":"testing emails only to your own email"}', { status: 403 }))
      .mockResolvedValueOnce(new Response('busy', { status: 429 }))
      .mockRejectedValueOnce(new Error('socket hang up'));
    const send = createResendSender('re_key', 'Sender <s@example.com>', fetchMock as unknown as typeof fetch);
    const msg: EmailMessage = { to: 'a@example.com', subject: 'S', text: 'T', html: '<p>T</p>', idempotencyKey: 'k1' };

    expect(await send(msg)).toEqual({ ok: true, id: 're_1' });
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toBe('https://api.resend.com/emails');
    expect(init.headers.Authorization).toBe('Bearer re_key');
    expect(init.headers['Idempotency-Key']).toBe('k1');
    expect(JSON.parse(init.body)).toMatchObject({ from: 'Sender <s@example.com>', to: ['a@example.com'] });

    expect(await send(msg)).toMatchObject({ ok: false, retry: false });
    expect(await send(msg)).toMatchObject({ ok: false, retry: true });
    expect(await send(msg)).toMatchObject({ ok: false, retry: true });
  });

  it('tells the runner how long they have to reply', () => {
    expect(newRequestMessage({ urgency: 'express', serviceType: 'Delivery', area: 'Karatina', replyMinutes: 15 })).toBe(
      'You have a new Express request: Delivery in Karatina. Accept or decline it within 15 minutes, or it will expire.',
    );
  });
});

const hasDb = Boolean(process.env.DATABASE_URL);

describe.skipIf(!hasDb)('Email outbox in the database', () => {
  let pool: pg.Pool;
  const createdUserIds: string[] = [];
  let customer: AuthUser;
  let providerId: string;

  beforeAll(async () => {
    pool = createPool(process.env.DATABASE_URL!);
    await pool.query(migrationSql);
    const c = await createTestUser(pool, { role: 'customer', label: 'mailcust' });
    const p = await createTestUser(pool, { role: 'provider', label: 'mailprov' });
    createdUserIds.push(c.id, p.id);
    customer = { id: c.id, name: c.name, email: c.email, role: 'customer', status: 'active' } as AuthUser;
    providerId = p.id;
    await createTestProfile(pool, p.id, { serviceType: 'Delivery', area: 'Karatina', price: 250 });
  });

  afterAll(async () => {
    await cleanupTestUsers(pool, createdUserIds);
    await pool.end();
  });

  async function outboxFor(userId: string) {
    const res = await pool.query<{ kind: string; status: string; errand_id: string | null; notification_id: string | null }>(
      `select kind, status, errand_id, notification_id from public.email_outbox where user_id = $1 order by created_at, kind`,
      [userId],
    );
    return res.rows;
  }

  async function clearOutbox() {
    await pool.query('delete from public.email_outbox where user_id = any($1::uuid[])', [createdUserIds]);
  }

  it('queues an email only for the chosen notification kinds, once each', async () => {
    await clearOutbox();
    await pool.query(
      `insert into public.notifications (user_id, kind, message) values
         ($1, 'commission_reminder', 'You owe KES 250 in commission.'),
         ($1, 'id_check_approved', 'Your ID check is approved.'),
         ($1, 'auto_offline', 'You were set offline.')`,
      [providerId],
    );
    const rows = await outboxFor(providerId);
    expect(rows.map((r) => r.kind).sort()).toEqual(['commission_reminder', 'id_check_approved']);
    expect(rows.every((r) => r.status === 'pending' && r.notification_id)).toBe(true);
  });

  it('queues the 24-hour and 1-hour reminder emails for customer and runner, without doubles', async () => {
    await clearOutbox();
    const in40m = new Date(Date.now() + 40 * 60_000).toISOString();
    const seeded = await pool.query<{ id: string }>(
      `insert into public.errands (customer_id, provider_id, service_type, area, urgency, scheduled_for,
         description, status, service_fee, accepted_at)
       values ($1, $2, 'Delivery', 'Karatina', 'scheduled', $3, 'Email reminder test 40m away', 'accepted', 250, now())
       returning id`,
      [customer.id, providerId, in40m],
    );
    await runConductSweeps(pool);
    await runConductSweeps(pool);
    for (const uid of [customer.id, providerId]) {
      const rows = (await outboxFor(uid)).filter((r) => r.errand_id === seeded.rows[0]!.id);
      expect(rows.map((r) => r.kind).sort()).toEqual(['scheduled_reminder_1h', 'scheduled_reminder_24h']);
    }
  });

  it('queues a "new request" email for the runner when a customer sends a request', async () => {
    await clearOutbox();
    const errand = await createErrand(pool, customer, {
      providerId,
      serviceType: 'Delivery',
      area: 'Karatina',
      urgency: 'standard',
      description: 'Email test: deliver a parcel to Ragati road',
    });
    const rows = await pool.query<{ kind: string; message: string }>(
      `select kind, message from public.email_outbox where user_id = $1 and errand_id = $2`,
      [providerId, errand.id],
    );
    expect(rows.rows).toEqual([
      {
        kind: 'new_request',
        message:
          'You have a new Standard request: Delivery in Karatina. Accept or decline it within 90 minutes, or it will expire.',
      },
    ]);
  });

  it('sends waiting emails once, retries short outages, gives up on refusals and skips out-of-date ones', async () => {
    await clearOutbox();
    // A request that was already answered: its email is out of date.
    await pool.query(`update public.errands set status = 'rejected' where provider_id = $1 and status = 'pending'`, [
      providerId,
    ]);
    const ins = await pool.query<{ id: string }>(
      `insert into public.email_outbox (user_id, errand_id, kind, message)
       select $1, id, 'new_request', 'old request' from public.errands
       where provider_id = $1 and status = 'rejected' limit 1
       returning id`,
      [providerId],
    );
    expect(ins.rows).toHaveLength(1);
    await pool.query(
      `insert into public.email_outbox (user_id, kind, message, created_at) values
         ($1, 'id_check_approved', 'ok one', now() - interval '3 minutes'),
         ($1, 'id_check_reupload', 'busy one', now() - interval '2 minutes'),
         ($1, 'id_check_rejected', 'refused one', now() - interval '1 minute'),
         ($1, 'commission_reminder', 'too old', now() - interval '3 days')`,
      [providerId],
    );

    const outcomes: Record<string, SendResult> = {
      'ok one': { ok: true, id: 're_ok' },
      'busy one': { ok: false, retry: true, error: 'Resend 429' },
      'refused one': { ok: false, retry: false, error: 'Resend 403' },
    };
    const sent: EmailMessage[] = [];
    const sender = async (m: EmailMessage) => {
      sent.push(m);
      const key = Object.keys(outcomes).find((k) => m.text.includes(k))!;
      return outcomes[key]!;
    };

    const first = await sendPendingEmails(pool, { sender, redirectTo: 'owner@example.com', gapMs: 0, onlyUserIds: createdUserIds });
    expect(first).toEqual({ configured: true, sent: 1, failed: 1, retrying: 1, skipped: 2 });
    expect(sent.every((m) => m.to === 'owner@example.com')).toBe(true);

    const status = await pool.query<{ message: string; status: string; attempts: number }>(
      `select message, status, attempts from public.email_outbox where user_id = $1 order by message`,
      [providerId],
    );
    expect(status.rows).toEqual([
      { message: 'busy one', status: 'pending', attempts: 1 },
      { message: 'ok one', status: 'sent', attempts: 1 },
      { message: 'old request', status: 'skipped', attempts: 0 },
      { message: 'refused one', status: 'failed', attempts: 1 },
      { message: 'too old', status: 'skipped', attempts: 0 },
    ]);

    // Second run: only the busy one is tried again; the sent one is never sent twice.
    outcomes['busy one'] = { ok: true, id: 're_busy' };
    sent.length = 0;
    const second = await sendPendingEmails(pool, { sender, gapMs: 0, onlyUserIds: createdUserIds });
    expect(second).toMatchObject({ sent: 1, failed: 0, retrying: 0 });
    expect(sent.map((m) => m.text.includes('busy one'))).toEqual([true]);
  });

  it('keeps the queue when no Resend key is set', async () => {
    await clearOutbox();
    await pool.query(`insert into public.email_outbox (user_id, kind, message) values ($1, 'id_check_approved', 'hi')`, [
      providerId,
    ]);
    const res = await sendPendingEmails(pool, { sender: null });
    expect(res).toEqual({ configured: false, sent: 0, failed: 0, retrying: 0, skipped: 0 });
    expect((await outboxFor(providerId))[0]!.status).toBe('pending');
  });

  it('the send address needs the cron secret, and is off without one', async () => {
    const secret = 'a-very-long-test-cron-secret-123456';
    const sender = vi.fn(async (): Promise<SendResult> => ({ ok: true, id: 're_x' }));
    const app = createApp({
      mountRoutes(a) {
        a.use('/api', createEmailRouter(pool, secret, { sender, gapMs: 0, onlyUserIds: createdUserIds }));
      },
    });
    const off = createApp({
      mountRoutes(a) {
        a.use('/api', createEmailRouter(pool, undefined, { sender, gapMs: 0 }));
      },
    });

    expect((await request(off).post('/api/internal/send-emails').set('x-cron-secret', secret)).status).toBe(404);
    expect((await request(app).post('/api/internal/send-emails')).status).toBe(403);
    expect((await request(app).post('/api/internal/send-emails').set('x-cron-secret', 'wrong')).status).toBe(403);
    expect(sender).not.toHaveBeenCalled();

    const ok = await request(app).post('/api/internal/send-emails').set('x-cron-secret', secret);
    expect(ok.status).toBe(200);
    expect(ok.body).toMatchObject({ configured: true, sent: 1 });
  });
});
