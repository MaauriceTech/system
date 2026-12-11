/**
 * NOT USED ANY MORE (kept for reference). Since migration 0018_schedule_reminders_cron.sql,
 * pg_cron calls `public.run_reminders(now())` directly inside the database every 15 minutes,
 * under the same job name, so this function does not need to be deployed. Do not run the
 * setup SQL below as well: it would replace the direct job with a call to this function.
 *
 * Supabase Scheduled Edge Function: scheduled-reminders (SPEC Section 8, T-5.3).
 *
 * Calls the PostgreSQL function `public.run_reminders(p_now timestamptz)` every 15 minutes
 * to create 24-hour and 1-hour reminder notifications for accepted scheduled errands.
 *
 * Official Supabase scheduling setup (Supabase Cron / pg_cron + pg_net + Supabase Vault):
 *
 *   -- 1. Store project URL and service role key in Supabase Vault (run once in SQL Editor):
 *   select vault.create_secret('https://<project-ref>.supabase.co', 'project_url');
 *   select vault.create_secret('<service-role-key>', 'service_role_key');
 *
 *   -- 2. Schedule the Edge Function every 15 minutes ('*\/15 * * * *'):
 *   select cron.schedule(
 *     'scheduled-reminders-every-15-minutes',
 *     '*\/15 * * * *',
 *     $$
 *     select net.http_post(
 *       url := (select decrypted_secret from vault.decrypted_secrets where name = 'project_url')
 *              || '/functions/v1/scheduled-reminders',
 *       headers := jsonb_build_object(
 *         'Content-Type', 'application/json',
 *         'Authorization', 'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'service_role_key')
 *       ),
 *       body := jsonb_build_object('time', now())
 *     ) as request_id;
 *     $$
 *   );
 */

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.103.3';

declare const Deno: {
  env: {
    get(key: string): string | undefined;
  };
  serve(handler: (req: Request) => Response | Promise<Response>): void;
};

Deno.serve(async (req: Request): Promise<Response> => {
  if (req.method !== 'POST' && req.method !== 'GET') {
    return new Response(JSON.stringify({ error: 'Method not allowed' }), {
      status: 405,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  const supabaseUrl = Deno.env.get('SUPABASE_URL');
  const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');

  if (!supabaseUrl || !serviceRoleKey) {
    return new Response(JSON.stringify({ error: 'Missing Supabase environment variables' }), {
      status: 500,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  let nowIso = new Date().toISOString();
  if (req.method === 'POST') {
    try {
      const body = (await req.json()) as { time?: string };
      if (body?.time && !Number.isNaN(new Date(body.time).getTime())) {
        nowIso = new Date(body.time).toISOString();
      }
    } catch {
      // Default to current UTC timestamp when body is empty
    }
  }

  const supabaseAdmin = createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const { data, error } = await supabaseAdmin.rpc('run_reminders', { p_now: nowIso });
  if (error) {
    return new Response(JSON.stringify({ error: error.message }), {
      status: 500,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  return new Response(
    JSON.stringify({
      ok: true,
      createdCount: typeof data === 'number' ? data : 0,
      now: nowIso,
    }),
    {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    },
  );
});
