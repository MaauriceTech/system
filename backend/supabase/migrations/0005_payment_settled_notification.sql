-- Migration 0005: Add 'payment_settled' to notifications kind check constraint
alter table public.notifications drop constraint if exists notifications_kind_check;
alter table public.notifications add constraint notifications_kind_check
  check (kind in ('scheduled_reminder_24h', 'scheduled_reminder_1h', 'request_rejected', 'payment_settled'));
