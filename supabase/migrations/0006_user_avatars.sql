-- 0006: User profile photos (avatar_url on public.users for customers, admins, and general users)
alter table public.users
  add column if not exists avatar_url text;
