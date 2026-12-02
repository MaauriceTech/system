-- 0003: scheduled reminders SQL function (SPEC Section 8, T-5.3).
-- Finds accepted scheduled errands whose scheduled_for is after p_now.
-- Creates scheduled_reminder_24h when scheduled_for - p_now <= 24 hours,
-- and scheduled_reminder_1h when scheduled_for - p_now <= 1 hour,
-- for both customer and provider, idempotently via ON CONFLICT DO NOTHING.
-- Never modifies errand status.

create or replace function public.run_reminders(p_now timestamptz default now())
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_inserted_24h integer := 0;
  v_inserted_1h integer := 0;
begin
  -- 24-hour reminders for customer and provider
  insert into public.notifications (user_id, errand_id, kind, message, created_at)
  select
    u.recipient_id,
    e.id,
    'scheduled_reminder_24h',
    format(
      'Reminder: your %s errand in %s is scheduled for %s.',
      e.service_type,
      e.area,
      to_char(e.scheduled_for at time zone 'Africa/Nairobi', 'DD Mon YYYY, HH24:MI')
    ),
    p_now
  from public.errands e
  cross join lateral (
    values (e.customer_id), (e.provider_id)
  ) as u(recipient_id)
  where e.status = 'accepted'
    and e.urgency = 'scheduled'
    and e.scheduled_for is not null
    and e.scheduled_for > p_now
    and e.scheduled_for - p_now <= interval '24 hours'
  on conflict on constraint notifications_unique do nothing;

  get diagnostics v_inserted_24h = row_count;

  -- 1-hour reminders for customer and provider
  insert into public.notifications (user_id, errand_id, kind, message, created_at)
  select
    u.recipient_id,
    e.id,
    'scheduled_reminder_1h',
    format(
      'Reminder: your %s errand in %s is scheduled for %s.',
      e.service_type,
      e.area,
      to_char(e.scheduled_for at time zone 'Africa/Nairobi', 'DD Mon YYYY, HH24:MI')
    ),
    p_now
  from public.errands e
  cross join lateral (
    values (e.customer_id), (e.provider_id)
  ) as u(recipient_id)
  where e.status = 'accepted'
    and e.urgency = 'scheduled'
    and e.scheduled_for is not null
    and e.scheduled_for > p_now
    and e.scheduled_for - p_now <= interval '1 hour'
  on conflict on constraint notifications_unique do nothing;

  get diagnostics v_inserted_1h = row_count;

  return v_inserted_24h + v_inserted_1h;
end;
$$;

revoke all on function public.run_reminders(timestamptz) from public, anon, authenticated;
grant execute on function public.run_reminders(timestamptz) to service_role;
