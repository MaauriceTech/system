-- 0002: row-level security, Realtime and the private proofs bucket (SPEC Section 7).
-- The API uses the service role, so clients never write directly.

alter table public.ref_service_types enable row level security;
alter table public.ref_areas enable row level security;
alter table public.users enable row level security;
alter table public.provider_profiles enable row level security;
alter table public.errands enable row level security;
alter table public.messages enable row level security;
alter table public.ratings enable row level security;
alter table public.transactions enable row level security;
alter table public.reports enable row level security;
alter table public.commission_payments enable row level security;
alter table public.notifications enable row level security;
alter table public.app_settings enable row level security;

-- Second layer of defence: signed-out clients get nothing, signed-in clients cannot write.
revoke all on all tables in schema public from anon;
revoke insert, update, delete, truncate on all tables in schema public from authenticated;

-- Read policies only (no insert, update or delete policies exist for authenticated).
create policy users_select_own on public.users
  for select to authenticated using (id = auth.uid());

create policy provider_profiles_select_own on public.provider_profiles
  for select to authenticated using (user_id = auth.uid());

create policy notifications_select_own on public.notifications
  for select to authenticated using (user_id = auth.uid());

-- Policies cannot read errands directly (errands has no read policy), so this
-- helper runs with the owner's rights. It only answers for the caller (auth.uid()):
-- true when the caller is the customer or provider of the errand AND the chat is open.
create function public.chat_open_for_caller(p_errand_id uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.errands e
    where e.id = p_errand_id
      and (e.customer_id = auth.uid() or e.provider_id = auth.uid())
      and e.status in ('accepted', 'in_progress', 'completed', 'confirmed')
  );
$$;

revoke all on function public.chat_open_for_caller(uuid) from public, anon;
grant execute on function public.chat_open_for_caller(uuid) to authenticated;

create policy messages_select_parties_when_open on public.messages
  for select to authenticated using (public.chat_open_for_caller(errand_id));

-- Realtime: chat and notifications.
alter publication supabase_realtime add table public.messages, public.notifications;

-- Private bucket for proof photos. No storage policies exist, so clients cannot
-- touch it; photos are served only through short-lived signed URLs from the API.
insert into storage.buckets (id, name, public)
values ('proofs', 'proofs', false)
on conflict (id) do nothing;
