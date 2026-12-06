-- Strikes (b): at 3 strikes the runner stays hidden after the 7-day pause until an admin clears them.
alter table public.provider_profiles
  add column if not exists strike_review_required boolean not null default false,
  add column if not exists strike_reviewed_at timestamptz,
  add column if not exists strike_reviewed_by uuid references public.users(id) on delete set null;
