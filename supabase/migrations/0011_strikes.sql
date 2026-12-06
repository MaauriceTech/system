-- 0011: Provider strikes ("warn first, punish later").
-- When an admin upholds a report about a provider they choose how serious it was:
--   minor    -> warning message only, no strike
--   standard -> 1 strike (counts for 90 days)
--   severe   -> account suspended immediately
-- Active strikes (last 90 days, not removed): 1 = warning banner, 2 = Express off for 30 days,
-- 3 = listing hidden for 7 days and the account goes to admin review.
-- Replaces "one upheld report = Express lost forever". Idempotent.

create table if not exists public.strikes (
  id uuid primary key default gen_random_uuid(),
  provider_id uuid not null references public.users (id) on delete cascade,
  report_id uuid references public.reports (id) on delete set null,
  errand_id uuid references public.errands (id) on delete set null,
  reason text not null check (char_length(reason) between 3 and 300),
  created_by uuid references public.users (id) on delete set null,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  removed_at timestamptz,
  removed_by uuid references public.users (id) on delete set null
);
create index if not exists strikes_provider_idx on public.strikes (provider_id, expires_at desc);
create unique index if not exists strikes_one_per_report on public.strikes (report_id) where report_id is not null;
alter table public.strikes enable row level security;

alter table public.reports add column if not exists severity text;
alter table public.reports drop constraint if exists reports_severity_check;
alter table public.reports add constraint reports_severity_check
  check (severity is null or severity in ('minor', 'standard', 'severe'));

alter table public.provider_profiles add column if not exists express_off_until timestamptz;
alter table public.provider_profiles add column if not exists strike_paused_until timestamptz;

alter table public.notifications drop constraint if exists notifications_kind_check;
alter table public.notifications add constraint notifications_kind_check check (
  kind in (
    'scheduled_reminder_24h', 'scheduled_reminder_1h', 'request_rejected', 'payment_settled',
    'verification_requested', 'errand_reported', 'support_ticket_created', 'support_ticket_reply',
    'start_reminder', 'start_overdue', 'errand_handed_back', 'errand_cancelled', 'runner_unavailable',
    'auto_offline', 'commission_reminder', 'conduct_warning', 'conduct_review', 'errand_help_requested',
    'strike_added', 'strike_removed'
  )
);
