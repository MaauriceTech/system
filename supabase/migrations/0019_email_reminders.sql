-- 0019: email reminders.
-- Some in-app notifications are also sent by email (through Resend, by the API):
--   * new request for a runner                      ('new_request', queued by the API)
--   * Scheduled errand 24 h and 1 h before          ('scheduled_reminder_24h' / '_1h')
--   * commission owed (KES 250, 400, paused at 500) ('commission_reminder')
--   * ID check result                               ('id_check_approved' / '_reupload' / '_rejected')
-- Emails wait in public.email_outbox. A trigger on public.notifications queues the chosen kinds,
-- so every place that already creates these notifications (API and the run_reminders SQL
-- function) gets an email too without code changes. The API sends the queue: once a minute
-- Supabase Cron (pg_cron + pg_net) calls POST /api/internal/send-emails, only when something waits.
-- The call address and its secret are kept in Supabase Vault ('email_send_url', 'email_cron_secret').
-- Where pg_cron or pg_net is missing (plain local PostgreSQL) only the table and trigger are created.
-- Undo: select cron.unschedule('send-email-reminders-every-minute'); drop table public.email_outbox;
--       drop function public.queue_notification_email();

create table if not exists public.email_outbox (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.users (id) on delete cascade,
  errand_id uuid references public.errands (id) on delete cascade,
  notification_id uuid unique references public.notifications (id) on delete set null,
  kind text not null check (kind in (
    'new_request', 'scheduled_reminder_24h', 'scheduled_reminder_1h', 'commission_reminder',
    'id_check_approved', 'id_check_reupload', 'id_check_rejected'
  )),
  message text not null check (char_length(message) between 1 and 1000),
  status text not null default 'pending' check (status in ('pending', 'sending', 'sent', 'failed', 'skipped')),
  attempts int not null default 0 check (attempts >= 0),
  last_error text,
  provider_message_id text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  sent_at timestamptz
);

create index if not exists email_outbox_pending_idx
  on public.email_outbox (created_at) where status in ('pending', 'sending');
create index if not exists email_outbox_user_idx on public.email_outbox (user_id);

-- Only the API (service role / table owner) reads or writes the queue; browsers never do.
alter table public.email_outbox enable row level security;
revoke all on public.email_outbox from anon, authenticated;

create or replace function public.queue_notification_email()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.kind in ('scheduled_reminder_24h', 'scheduled_reminder_1h', 'commission_reminder',
                  'id_check_approved', 'id_check_reupload', 'id_check_rejected') then
    insert into public.email_outbox (user_id, errand_id, notification_id, kind, message, created_at, updated_at)
    values (new.user_id, new.errand_id, new.id, new.kind, left(new.message, 1000), new.created_at, new.created_at)
    on conflict (notification_id) do nothing;
  end if;
  return new;
end;
$$;

revoke all on function public.queue_notification_email() from public, anon, authenticated;

drop trigger if exists notifications_queue_email on public.notifications;
create trigger notifications_queue_email
  after insert on public.notifications
  for each row execute function public.queue_notification_email();

do $migration$
begin
  if not exists (select 1 from pg_available_extensions where name = 'pg_cron')
     or not exists (select 1 from pg_available_extensions where name = 'pg_net') then
    raise notice 'pg_cron or pg_net not available: email reminders are not scheduled in this database';
    return;
  end if;

  create extension if not exists pg_cron;
  create extension if not exists pg_net;

  -- Re-running the migration replaces the job instead of adding a second one.
  perform cron.unschedule(jobid) from cron.job where jobname = 'send-email-reminders-every-minute';

  perform cron.schedule(
    'send-email-reminders-every-minute',
    '* * * * *',
    $job$
    select net.http_post(
      url := (select decrypted_secret from vault.decrypted_secrets where name = 'email_send_url'),
      headers := jsonb_build_object(
        'Content-Type', 'application/json',
        'x-cron-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'email_cron_secret')
      ),
      body := '{}'::jsonb,
      timeout_milliseconds := 25000
    )
    where exists (select 1 from public.email_outbox where status in ('pending', 'sending'))
      and exists (select 1 from vault.decrypted_secrets where name = 'email_send_url');
    $job$
  );
end
$migration$;
