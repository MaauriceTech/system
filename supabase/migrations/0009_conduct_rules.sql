-- 0009: Conduct rules (fixes A, C, D, F, G, H, J).
--
-- A  Start deadline: accepted_at / started_at timestamps on errands.
-- C  Runner hand-back and G customer cancel: who ended the errand and why.
-- D  Suspension: errands closed with ended_reason 'suspended'.
-- F  Missed requests: timed-out requests are recorded with ended_reason 'timed_out'.
-- G  Late cancels and H upheld reports against customers: conduct_events + a 14-day Express block.
-- H  Runners can report customers: reports.against_role and reports.category.
-- J  Commission reminders and the other new notices: new notification kinds.
-- Idempotent, so it is safe to run more than once.

alter table public.errands add column if not exists accepted_at timestamptz;
alter table public.errands add column if not exists started_at timestamptz;
alter table public.errands add column if not exists ended_by text;
alter table public.errands add column if not exists ended_reason text;

alter table public.errands drop constraint if exists errands_ended_by_check;
alter table public.errands add constraint errands_ended_by_check
  check (ended_by is null or ended_by in ('customer', 'provider', 'admin', 'system'));

-- One row per thing that counts towards a warning (late start, late hand-back, late cancel, ...).
create table if not exists public.conduct_events (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.users (id) on delete cascade,
  errand_id uuid references public.errands (id) on delete cascade,
  kind text not null check (
    kind in ('late_start', 'late_handback', 'late_cancel', 'missed_requests', 'report_upheld')
  ),
  note text,
  created_at timestamptz not null default now()
);
create unique index if not exists conduct_events_once_per_errand
  on public.conduct_events (user_id, errand_id, kind)
  where errand_id is not null;
create index if not exists conduct_events_user_idx on public.conduct_events (user_id, created_at desc);

alter table public.conduct_events enable row level security;

-- Customers with 3 late cancels in 30 days cannot send Express requests for 14 days.
alter table public.users add column if not exists express_blocked_until timestamptz;

-- Runners can report customers (H).
alter table public.reports add column if not exists against_role text not null default 'provider';
alter table public.reports drop constraint if exists reports_against_role_check;
alter table public.reports add constraint reports_against_role_check
  check (against_role in ('provider', 'customer'));
alter table public.reports add column if not exists category text;

alter table public.notifications drop constraint if exists notifications_kind_check;
alter table public.notifications add constraint notifications_kind_check check (
  kind in (
    'scheduled_reminder_24h',
    'scheduled_reminder_1h',
    'request_rejected',
    'payment_settled',
    'verification_requested',
    'errand_reported',
    'support_ticket_created',
    'support_ticket_reply',
    'start_reminder',
    'start_overdue',
    'errand_handed_back',
    'errand_cancelled',
    'runner_unavailable',
    'auto_offline',
    'commission_reminder',
    'conduct_warning',
    'conduct_review'
  )
);
