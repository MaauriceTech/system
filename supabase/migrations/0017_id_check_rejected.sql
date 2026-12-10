-- 0017: admins can reject an ID outright (fake ID, someone else's ID, ...), not only ask for a
-- re-upload. A rejected runner cannot send again unless an admin reopens it. The reason is
-- required and shown to the runner.

alter table public.provider_id_checks drop constraint if exists provider_id_checks_status_check;
alter table public.provider_id_checks add constraint provider_id_checks_status_check
  check (status in ('pending', 'approved', 'reupload', 'rejected'));

alter table public.provider_id_checks drop constraint if exists provider_id_checks_reason;
alter table public.provider_id_checks add constraint provider_id_checks_reason
  check (status not in ('reupload', 'rejected') or reason is not null);

-- The admin's "Reviewed" list: newest decisions first.
create index if not exists provider_id_checks_reviewed_idx
  on public.provider_id_checks (reviewed_at desc)
  where status <> 'pending';

alter table public.notifications drop constraint if exists notifications_kind_check;
alter table public.notifications add constraint notifications_kind_check check (
  kind in (
    'scheduled_reminder_24h', 'scheduled_reminder_1h', 'request_rejected', 'payment_settled',
    'verification_requested', 'errand_reported', 'support_ticket_created', 'support_ticket_reply',
    'start_reminder', 'start_overdue', 'errand_handed_back', 'errand_cancelled', 'runner_unavailable',
    'auto_offline', 'commission_reminder', 'conduct_warning', 'conduct_review', 'errand_help_requested',
    'strike_added', 'strike_removed', 'report_decided',
    'id_check_submitted', 'id_check_approved', 'id_check_reupload', 'id_check_rejected'
  )
);
