-- 0013: tell the person who filed an incident report when the team decides it.
-- Adds the 'report_decided' notification kind (no errand link, so several reports on one
-- errand each get their own notice under the plain UNIQUE (user_id, errand_id, kind)).
alter table public.notifications drop constraint if exists notifications_kind_check;
alter table public.notifications add constraint notifications_kind_check check (
  kind in (
    'scheduled_reminder_24h', 'scheduled_reminder_1h', 'request_rejected', 'payment_settled',
    'verification_requested', 'errand_reported', 'support_ticket_created', 'support_ticket_reply',
    'start_reminder', 'start_overdue', 'errand_handed_back', 'errand_cancelled', 'runner_unavailable',
    'auto_offline', 'commission_reminder', 'conduct_warning', 'conduct_review', 'errand_help_requested',
    'strike_added', 'strike_removed', 'report_decided'
  )
);
