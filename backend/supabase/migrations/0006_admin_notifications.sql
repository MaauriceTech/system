-- Migration 0006: Add admin notification kinds and improve unique index for null errand_id
alter table public.notifications drop constraint if exists notifications_kind_check;
alter table public.notifications add constraint notifications_kind_check
  check (kind in (
    'scheduled_reminder_24h',
    'scheduled_reminder_1h',
    'request_rejected',
    'payment_settled',
    'verification_requested',
    'errand_reported'
  ));

alter table public.notifications drop constraint if exists notifications_unique;
alter table public.notifications add constraint notifications_unique
  unique (user_id, errand_id, kind);
