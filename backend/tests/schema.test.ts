import 'dotenv/config';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import pg from 'pg';

// Runs only when DATABASE_URL is available (backend/.env) and the migrations are applied.
const hasDb = Boolean(process.env.DATABASE_URL);

describe.skipIf(!hasDb)('database schema', () => {
  let client: pg.Client;

  beforeAll(async () => {
    const url = process.env.DATABASE_URL!;
    const isLocal = url.includes('localhost') || url.includes('127.0.0.1');
    client = new pg.Client({
      connectionString: url,
      ssl: isLocal ? false : { rejectUnauthorized: false },
    });
    await client.connect();
  });

  afterAll(async () => {
    await client.end();
  });

  const tables = [
    'ref_service_types',
    'ref_areas',
    'users',
    'provider_profiles',
    'errands',
    'messages',
    'ratings',
    'transactions',
    'reports',
    'commission_payments',
    'notifications',
    'saved_providers',
    'support_tickets',
    'support_messages',
    'email_outbox',
  ];

  it('has every table with row-level security on', async () => {
    const res = await client.query<{ relname: string; relrowsecurity: boolean }>(
      `select c.relname, c.relrowsecurity from pg_class c
       join pg_namespace n on n.oid = c.relnamespace
       where n.nspname = 'public' and c.relname = any($1)`,
      [tables],
    );
    expect(res.rows.map((r) => r.relname).sort()).toEqual([...tables].sort());
    expect(res.rows.every((r) => r.relrowsecurity)).toBe(true);
  });

  it('has only select policies for clients (no insert, update or delete)', async () => {
    const res = await client.query<{ cmd: string }>(
      `select cmd from pg_policies where schemaname = 'public'`,
    );
    expect(res.rows.length).toBeGreaterThan(0);
    expect(res.rows.every((r) => r.cmd === 'SELECT')).toBe(true);
  });

  it('has the exact service types and areas', async () => {
    const s = await client.query<{ name: string }>('select name from public.ref_service_types');
    const a = await client.query<{ name: string }>('select name from public.ref_areas');
    expect(s.rows.map((r) => r.name).sort()).toEqual(
      ['Delivery', 'Document collection', 'Queueing', 'Shopping'].sort(),
    );
    expect(a.rows.map((r) => r.name).sort()).toEqual(
      ['Karatina', 'Kamakwa', 'Mukurweini', 'Nyeri CBD', 'Othaya', 'Ruringu'].sort(),
    );
  });

  it('publishes messages and notifications to Realtime', async () => {
    const res = await client.query<{ tablename: string }>(
      `select tablename from pg_publication_tables
       where pubname = 'supabase_realtime' and schemaname = 'public'`,
    );
    const names = res.rows.map((r) => r.tablename);
    expect(names).toContain('messages');
    expect(names).toContain('notifications');
  });

  it('has a private proofs bucket', async () => {
    const res = await client.query<{ public: boolean }>(
      `select public from storage.buckets where id = 'proofs'`,
    );
    expect(res.rows).toEqual([{ public: false }]);
  });

  it('keeps the chat helper out of the API-exposed public schema (0014)', async () => {
    const fn = await client.query<{ nspname: string }>(
      `select n.nspname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
       where p.proname = 'chat_open_for_caller'`,
    );
    expect(fn.rows).toEqual([{ nspname: 'private' }]);
    const pol = await client.query<{ qual: string }>(
      `select qual from pg_policies
       where tablename = 'messages' and policyname = 'messages_select_parties_when_open'`,
    );
    expect(pol.rows[0]?.qual).toMatch(/private\.chat_open_for_caller/);
    const priv = await client.query<{ anon_exec: boolean; auth_exec: boolean }>(
      `select has_function_privilege('anon', 'private.chat_open_for_caller(uuid)', 'execute') as anon_exec,
              has_function_privilege('authenticated', 'private.chat_open_for_caller(uuid)', 'execute') as auth_exec`,
    );
    expect(priv.rows[0]).toEqual({ anon_exec: false, auth_exec: true });
  });

  it('lets only the two parties read chat messages, and only while the chat is open', async () => {
    const [cust, prov, outsider] = [
      '00000000-0000-4000-8000-000000001401',
      '00000000-0000-4000-8000-000000001402',
      '00000000-0000-4000-8000-000000001403',
    ];
    let errandId = '';
    const visibleTo = async (uid: string): Promise<number> => {
      await client.query('savepoint as_user');
      await client.query('set local role authenticated');
      await client.query(`select set_config('request.jwt.claim.sub', $1, true)`, [uid]);
      const r = await client.query<{ n: number }>(
        `select count(*)::int as n from public.messages where errand_id = $1`,
        [errandId],
      );
      await client.query('rollback to savepoint as_user');
      return r.rows[0]!.n;
    };
    await client.query('begin');
    try {
      for (const [id, role, tag] of [
        [cust, 'customer', 'c'],
        [prov, 'provider', 'p'],
        [outsider, 'customer', 'o'],
      ] as const) {
        await client.query(`insert into auth.users (id, email) values ($1, $2)`, [
          id,
          `chat-rls-${tag}@test.local`,
        ]);
        await client.query(
          `insert into public.users (id, name, email, role, phone)
           values ($1, 'Chat Test', $2, $3, '+254700001400')`,
          [id, `chat-rls-${tag}@test.local`, role],
        );
      }
      const e = await client.query<{ id: string }>(
        `insert into public.errands (customer_id, provider_id, service_type, area, urgency, description, status, service_fee)
         values ($1, $2, 'Delivery', 'Nyeri CBD', 'standard', 'Chat policy test errand', 'accepted', 250)
         returning id`,
        [cust, prov],
      );
      errandId = e.rows[0]!.id;
      await client.query(
        `insert into public.messages (errand_id, sender_id, text) values ($1, $2, 'Habari')`,
        [errandId, cust],
      );

      expect(await visibleTo(cust)).toBe(1);
      expect(await visibleTo(prov)).toBe(1);
      expect(await visibleTo(outsider)).toBe(0);

      await client.query(`update public.errands set status = 'cancelled' where id = $1`, [
        errandId,
      ]);
      expect(await visibleTo(cust)).toBe(0);
    } finally {
      await client.query('rollback');
    }
  });

  it('refuses to change a role, and the other checks hold', async () => {
    await client.query('begin');
    try {
      const id = '00000000-0000-4000-8000-000000000001';
      await client.query(
        `insert into auth.users (id, email) values ($1, 'schema-test@test.local')`,
        [id],
      );
      await client.query(
        `insert into public.users (id, name, email, role) values ($1, 'Schema Test', 'schema-test@test.local', 'customer')`,
        [id],
      );

      await client.query('savepoint s1');
      await expect(
        client.query(`update public.users set role = 'admin' where id = $1`, [id]),
      ).rejects.toThrow(/cannot be changed/);
      await client.query('rollback to savepoint s1');

      await client.query('savepoint s2');
      await expect(
        client.query(
          `insert into public.provider_profiles (user_id, service_type, area, price, express_fee)
           values ($1, 'Shopping', 'Nyeri CBD', 200, 100)`,
          [id],
        ),
      ).rejects.toThrow(/express_fee_range/);
      await client.query('rollback to savepoint s2');
    } finally {
      await client.query('rollback');
    }
  });
});
