-- 0008: Final shape of public.notifications constraints.
--
-- The repo used to carry two diverging migration folders. Depending on which one a database
-- was built from, the notification constraints differ. This migration sets one final state and
-- is idempotent, so it is safe on fresh databases and on databases built from either folder.
--
-- 1. kind: the complete list of notification kinds used by the API.
-- 2. notifications_unique: plain UNIQUE (user_id, errand_id, kind). With the original
--    NULLS NOT DISTINCT rule, notifications that have no errand (errand_id is null, e.g.
--    'payment_settled') could only ever be stored once per user, so a provider's second
--    successful payment produced no notification. Errand-linked kinds (reminders, rejections)
--    stay de-duplicated per errand. Replaces old backend 0005/0006.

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

alter table public.notifications drop constraint if exists notifications_unique;
alter table public.notifications add constraint notifications_unique
  unique (user_id, errand_id, kind);
