-- 0010: "Get help" on in-progress errands (fix B, small version).
-- After 3 hours in progress (or straight away if the runner is suspended) the customer can tap
-- Get help. That opens one urgent support ticket linked to the errand. Admins can then cancel
-- the errand with no commission. Idempotent.

alter table public.support_tickets add column if not exists urgent boolean not null default false;

-- One open urgent help ticket per errand.
create unique index if not exists support_tickets_one_open_help
  on public.support_tickets (errand_id)
  where urgent and status <> 'resolved';

alter table public.notifications drop constraint if exists notifications_kind_check;
alter table public.notifications add constraint notifications_kind_check check (
  kind in (
    'scheduled_reminder_24h', 'scheduled_reminder_1h', 'request_rejected', 'payment_settled',
    'verification_requested', 'errand_reported', 'support_ticket_created', 'support_ticket_reply',
    'start_reminder', 'start_overdue', 'errand_handed_back', 'errand_cancelled', 'runner_unavailable',
    'auto_offline', 'commission_reminder', 'conduct_warning', 'conduct_review', 'errand_help_requested'
  )
);
