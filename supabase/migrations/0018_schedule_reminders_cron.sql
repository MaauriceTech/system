-- 0018: run the Scheduled-errand reminders every 15 minutes inside the database.
-- public.run_reminders (0003) creates the 24-hour and 1-hour reminders for customer and
-- provider. It is idempotent (notifications_unique), so running it often is safe.
-- Uses pg_cron (Supabase Cron) to call the SQL function directly: no Edge Function,
-- HTTP call or stored key is needed. Where pg_cron is not available (plain local
-- PostgreSQL) this migration does nothing; the API also runs the same function lazily.
-- Undo: select cron.unschedule('scheduled-reminders-every-15-minutes');

do $migration$
begin
  if not exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    raise notice 'pg_cron not available: reminders are not scheduled in this database';
    return;
  end if;

  create extension if not exists pg_cron;

  -- Re-running the migration replaces the job instead of adding a second one.
  perform cron.unschedule(jobid) from cron.job where jobname = 'scheduled-reminders-every-15-minutes';

  perform cron.schedule(
    'scheduled-reminders-every-15-minutes',
    '*/15 * * * *',
    'select public.run_reminders(now());'
  );
end
$migration$;
