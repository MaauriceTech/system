-- 0014: move the chat helper out of the API-exposed public schema.
--
-- chat_open_for_caller runs with the owner's rights (security definer). Functions in
-- the public schema can be called directly through the Supabase API, so the helper now
-- lives in a private schema that the API does not expose. The messages policy is
-- pointed at the new location. This matches the live project, where the change was
-- first made by hand, so every step is safe to run whether or not it was already done.
--
-- It also turns on row-level security for public.schema_migrations, the table that
-- `npm run migrate` uses to record applied files. No policies are added: only the
-- migration script (table owner) and the service role need it.

create schema if not exists private;
revoke all on schema private from public, anon;
grant usage on schema private to authenticated;

-- Same logic as 0002. search_path is empty and every name is schema-qualified, so the
-- function cannot be tricked into using objects from another schema.
create or replace function private.chat_open_for_caller(p_errand_id uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.errands e
    where e.id = p_errand_id
      and (e.customer_id = auth.uid() or e.provider_id = auth.uid())
      and e.status in ('accepted', 'in_progress', 'completed', 'confirmed')
  );
$$;

revoke all on function private.chat_open_for_caller(uuid) from public, anon;
grant execute on function private.chat_open_for_caller(uuid) to authenticated;

drop policy if exists messages_select_parties_when_open on public.messages;
create policy messages_select_parties_when_open on public.messages
  for select to authenticated using (private.chat_open_for_caller(errand_id));

-- The old public copy is no longer used by any policy.
drop function if exists public.chat_open_for_caller(uuid);

-- The table only exists where `npm run migrate` was used (not when files are pasted
-- into the Supabase SQL editor), so check first.
do $$
begin
  if to_regclass('public.schema_migrations') is not null then
    alter table public.schema_migrations enable row level security;
    revoke all on table public.schema_migrations from anon, authenticated;
  end if;
end $$;
