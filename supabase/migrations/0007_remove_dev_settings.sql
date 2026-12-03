-- 0007: Remove the development-only settings table.
-- app_settings only held dev-tool simulation keys (clock offset, mock Daraja outcome); nothing
-- reads it any more. Idempotent: safe on databases that already dropped it (the old
-- backend/supabase/migrations/0004_remove_dev_settings.sql did the same thing).

drop table if exists public.app_settings cascade;
