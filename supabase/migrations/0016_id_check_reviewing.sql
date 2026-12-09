-- 0016: "Grace is reviewing this" on the admin ID queue.
-- When an admin opens a runner's ID, the row is claimed for a short time (the app treats a
-- claim older than 2 minutes as expired). Other admins see who is looking and are moved past it,
-- so two admins do not review the same runner. Purely advisory: the review itself still locks
-- the row and refuses a second decision.

alter table public.provider_id_checks
  add column if not exists reviewing_by uuid references public.users (id) on delete set null,
  add column if not exists reviewing_at timestamptz;
