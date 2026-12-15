-- Data minimisation for the Instagram bot: nothing it stores outlives its use.
-- Saved places in the app are never touched. A Save button older than 30 days replies
-- "send the Reel again".
CREATE OR REPLACE FUNCTION public.instagram_purge_expired()
RETURNS void
LANGUAGE sql
SET search_path = ''
AS $$
  DELETE FROM public.instagram_link_tokens WHERE used_at IS NOT NULL OR expires_at <= now();
  DELETE FROM public.instagram_results WHERE created_at < now() - interval '30 days';
  DELETE FROM public.instagram_rate_limits WHERE window_started_at < now() - interval '1 day';
$$;

REVOKE EXECUTE ON FUNCTION public.instagram_purge_expired() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.instagram_purge_expired() TO service_role;

-- Daily at 03:17 UTC via Supabase Cron. Skipped where pg_cron is not available (local test databases).
-- cron.schedule replaces an existing job of the same name, so re-running this is safe.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_available_extensions WHERE name = 'pg_cron') THEN
    CREATE EXTENSION IF NOT EXISTS pg_cron WITH SCHEMA pg_catalog;
    PERFORM cron.schedule('instagram-purge-expired', '17 3 * * *', 'SELECT public.instagram_purge_expired()');
  END IF;
END
$$;
