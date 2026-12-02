-- 0004_remove_dev_settings.sql
-- Removes development simulation keys (clock offset and mock Daraja outcome)
-- and drops the app_settings table which existed solely for dev tools.

DELETE FROM public.app_settings
WHERE key IN ('clock_offset_minutes', 'daraja_outcome', 'mock_daraja_outcome');

DROP TABLE IF EXISTS public.app_settings CASCADE;
