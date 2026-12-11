import 'dotenv/config';
import { readFileSync } from 'node:fs';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type pg from 'pg';
import { createPool } from '../src/db/pool.js';
import { runConductSweeps } from '../src/services/conductService.js';
import { createTestUser, cleanupTestUsers } from './factories.js';

const migrationSql = readFileSync(
  new URL('../../supabase/migrations/0018_schedule_reminders_cron.sql', import.meta.url),
  'utf8',
);

describe('Migration 0018: Scheduled-errand reminders every 15 minutes (pg_cron)', () => {
  it('schedules public.run_reminders every 15 minutes under one replaceable job name', () => {
    expect(migrationSql).toContain("'scheduled-reminders-every-15-minutes'");
    expect(migrationSql).toContain("'*/15 * * * *'");
    expect(migrationSql).toContain("'select public.run_reminders(now());'");
    expect(migrationSql).toMatch(/cron\.unschedule\(jobid\) from cron\.job where jobname/);
    expect(migrationSql).toMatch(/pg_available_extensions where name = 'pg_cron'/);
  });
});

const hasDb = Boolean(process.env.DATABASE_URL);

describe.skipIf(!hasDb)('Scheduled-errand reminders also run with the lazy conduct checks', () => {
  let pool: pg.Pool;
  const createdUserIds: string[] = [];

  beforeAll(() => {
    pool = createPool(process.env.DATABASE_URL!);
  });

  afterAll(async () => {
    await cleanupTestUsers(pool, createdUserIds);
    await pool.end();
  });

  it('migration 0018 is safe to run where pg_cron is missing, and twice', async () => {
    await pool.query(migrationSql);
    await pool.query(migrationSql);
  });

  it('creates the 24-hour and 1-hour reminders once for customer and runner', async () => {
    const customer = await createTestUser(pool, { role: 'customer', label: 'remcust' });
    const provider = await createTestUser(pool, { role: 'provider', label: 'remprov' });
    createdUserIds.push(customer.id, provider.id);

    const now = Date.now();
    const in20h = new Date(now + 20 * 3_600_000).toISOString();
    const in40m = new Date(now + 40 * 60_000).toISOString();
    const in30h = new Date(now + 30 * 3_600_000).toISOString();
    const seeded = await pool.query<{ id: string }>(
      `insert into public.errands (customer_id, provider_id, service_type, area, urgency, scheduled_for,
         description, status, service_fee, accepted_at)
       values ($1, $2, 'Delivery', 'Karatina', 'scheduled', $3, 'Reminder test 20h away', 'accepted', 250, now()),
              ($1, $2, 'Shopping', 'Nyeri CBD', 'scheduled', $4, 'Reminder test 40m away', 'accepted', 250, now()),
              ($1, $2, 'Delivery', 'Karatina', 'scheduled', $5, 'Reminder test 30h away', 'accepted', 250, now())
       returning id`,
      [customer.id, provider.id, in20h, in40m, in30h],
    );
    const [id20h, id40m, id30h] = seeded.rows.map((r) => r.id);

    await runConductSweeps(pool);
    await runConductSweeps(pool);

    const rows = await pool.query<{ errand_id: string; user_id: string; kind: string }>(
      `select errand_id, user_id, kind from public.notifications
       where errand_id = any($1::uuid[]) and kind like 'scheduled_reminder%'
       order by errand_id, kind, user_id`,
      [[id20h, id40m, id30h]],
    );
    const got = rows.rows.map((r) => `${r.errand_id}|${r.kind}|${r.user_id}`).sort();
    const expected = [
      `${id20h}|scheduled_reminder_24h|${customer.id}`,
      `${id20h}|scheduled_reminder_24h|${provider.id}`,
      `${id40m}|scheduled_reminder_1h|${customer.id}`,
      `${id40m}|scheduled_reminder_1h|${provider.id}`,
      `${id40m}|scheduled_reminder_24h|${customer.id}`,
      `${id40m}|scheduled_reminder_24h|${provider.id}`,
    ].sort();
    // Exactly once each (run twice), and nothing yet for the errand 30 hours away.
    expect(got).toEqual(expected);
  });
});
