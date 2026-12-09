-- 0015: ID check for new runners (providers).
-- After sign up a runner uploads an ID (National ID or passport), the photos and a selfie
-- holding it. An admin approves it or asks for a re-upload with a reason. Until approved the
-- runner cannot set up a listing, so customers never see or book them.
--
-- Runners who already existed when this shipped count as approved (legacy = true, no photos).

create table public.provider_id_checks (
  user_id uuid primary key references public.users (id) on delete cascade,
  status text not null check (status in ('pending', 'approved', 'reupload')),
  legacy boolean not null default false,
  id_type text check (id_type in ('national_id', 'passport')),
  id_number text check (id_number ~ '^[A-Z0-9]{6,10}$'),
  front_path text,
  back_path text,
  selfie_path text,
  reason text check (reason is null or char_length(reason) between 5 and 300),
  submitted_at timestamptz,
  reviewed_at timestamptz,
  reviewed_by uuid references public.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  -- A real (non-legacy) check always has the details and photos. Passports have no back photo.
  constraint provider_id_checks_complete check (
    legacy
    or (
      id_type is not null and id_number is not null and front_path is not null
      and selfie_path is not null and submitted_at is not null
      and (id_type = 'passport' or back_path is not null)
    )
  ),
  -- Asking for a re-upload always tells the runner why.
  constraint provider_id_checks_reason check (status <> 'reupload' or reason is not null)
);

create index provider_id_checks_pending_idx
  on public.provider_id_checks (submitted_at)
  where status = 'pending';

create trigger provider_id_checks_updated_at
  before update on public.provider_id_checks
  for each row execute function public.set_updated_at();

-- Only the API (service role) reads or writes ID checks. No client policies.
alter table public.provider_id_checks enable row level security;

-- Existing runners are approved as they are.
insert into public.provider_id_checks (user_id, status, legacy, reviewed_at)
select id, 'approved', true, now()
from public.users
where role = 'provider'
on conflict (user_id) do nothing;

-- Private bucket for ID photos. No storage policies, so clients cannot touch it; admins see
-- the photos only through short-lived signed URLs from the API.
insert into storage.buckets (id, name, public)
values ('id-documents', 'id-documents', false)
on conflict (id) do nothing;

-- Notification kinds: admins hear about new IDs; the runner hears the decision.
alter table public.notifications drop constraint if exists notifications_kind_check;
alter table public.notifications add constraint notifications_kind_check check (
  kind in (
    'scheduled_reminder_24h', 'scheduled_reminder_1h', 'request_rejected', 'payment_settled',
    'verification_requested', 'errand_reported', 'support_ticket_created', 'support_ticket_reply',
    'start_reminder', 'start_overdue', 'errand_handed_back', 'errand_cancelled', 'runner_unavailable',
    'auto_offline', 'commission_reminder', 'conduct_warning', 'conduct_review', 'errand_help_requested',
    'strike_added', 'strike_removed', 'report_decided',
    'id_check_submitted', 'id_check_approved', 'id_check_reupload'
  )
);
