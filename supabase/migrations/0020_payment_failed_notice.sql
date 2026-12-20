-- 0020: tell the runner when a commission payment does not go through.
-- When an M-Pesa STK payment fails, is cancelled on the phone, or the prompt expires unanswered,
-- the API now saves an in-app notification ('payment_failed') saying nothing was taken and what is
-- still owed. In-app only: it is NOT in the email list (emails stay the core 4 kinds from 0019).
-- Undo: re-run the kind list from 0017 (without 'payment_failed') after deleting those rows.

alter table public.notifications drop constraint if exists notifications_kind_check;
alter table public.notifications add constraint notifications_kind_check check (
  kind in (
    'scheduled_reminder_24h', 'scheduled_reminder_1h', 'request_rejected', 'payment_settled',
    'verification_requested', 'errand_reported', 'support_ticket_created', 'support_ticket_reply',
    'start_reminder', 'start_overdue', 'errand_handed_back', 'errand_cancelled', 'runner_unavailable',
    'auto_offline', 'commission_reminder', 'conduct_warning', 'conduct_review', 'errand_help_requested',
    'strike_added', 'strike_removed', 'report_decided',
    'id_check_submitted', 'id_check_approved', 'id_check_reupload', 'id_check_rejected',
    'payment_failed'
  )
);
