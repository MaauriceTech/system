-- 0004: Provider profile photos (public avatars bucket + avatar_url)
-- and cross-device Customer saved providers with strict RLS (SELECT-only for authenticated).

alter table public.provider_profiles
  add column if not exists avatar_url text;

insert into storage.buckets (id, name, public)
values ('avatars', 'avatars', true)
on conflict (id) do update set public = true;

create table if not exists public.saved_providers (
  customer_id uuid not null references public.users(id) on delete cascade,
  provider_id uuid not null references public.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (customer_id, provider_id),
  constraint saved_providers_no_self check (customer_id <> provider_id)
);

create index if not exists idx_saved_providers_customer
  on public.saved_providers (customer_id, created_at desc);

alter table public.saved_providers enable row level security;

revoke all on public.saved_providers from anon;
revoke insert, update, delete, truncate on public.saved_providers from authenticated;

drop policy if exists saved_providers_select_own on public.saved_providers;
create policy saved_providers_select_own on public.saved_providers
  for select to authenticated using (customer_id = auth.uid());
