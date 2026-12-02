-- 0005: Customer & Provider Support Tickets and two-way Admin Support Replies
-- with strict RLS (SELECT-only policies for authenticated clients; writes via service role API).

create table if not exists public.support_tickets (
  id uuid primary key default gen_random_uuid(),
  requester_id uuid not null references public.users(id) on delete cascade,
  requester_role text not null check (requester_role in ('customer', 'provider')),
  errand_id uuid references public.errands(id) on delete set null,
  category text not null check (
    category in (
      'errand_issue',
      'payment_commission',
      'verification_account',
      'safety_conduct',
      'technical_other'
    )
  ),
  subject text not null check (char_length(subject) between 4 and 120),
  description text not null check (char_length(description) between 10 and 1000),
  status text not null default 'open' check (status in ('open', 'in_progress', 'resolved')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  resolved_at timestamptz,
  resolved_by uuid references public.users(id) on delete set null
);

create index if not exists idx_support_tickets_requester
  on public.support_tickets (requester_id, updated_at desc);

create index if not exists idx_support_tickets_status
  on public.support_tickets (status, updated_at desc);

drop trigger if exists support_tickets_updated_at on public.support_tickets;
create trigger support_tickets_updated_at
  before update on public.support_tickets
  for each row execute function public.set_updated_at();

create table if not exists public.support_messages (
  id uuid primary key default gen_random_uuid(),
  ticket_id uuid not null references public.support_tickets(id) on delete cascade,
  sender_id uuid not null references public.users(id) on delete cascade,
  sender_role text not null check (sender_role in ('customer', 'provider', 'admin')),
  message text not null check (char_length(message) between 1 and 1000),
  created_at timestamptz not null default now()
);

create index if not exists idx_support_messages_ticket
  on public.support_messages (ticket_id, created_at asc);

alter table public.support_tickets enable row level security;
alter table public.support_messages enable row level security;

revoke all on public.support_tickets, public.support_messages from anon;
revoke insert, update, delete, truncate on public.support_tickets, public.support_messages from authenticated;

drop policy if exists support_tickets_select_own on public.support_tickets;
create policy support_tickets_select_own on public.support_tickets
  for select to authenticated using (requester_id = auth.uid());

drop policy if exists support_messages_select_own on public.support_messages;
create policy support_messages_select_own on public.support_messages
  for select to authenticated using (
    exists (
      select 1 from public.support_tickets st
      where st.id = ticket_id and st.requester_id = auth.uid()
    )
  );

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
    'support_ticket_reply'
  )
);
