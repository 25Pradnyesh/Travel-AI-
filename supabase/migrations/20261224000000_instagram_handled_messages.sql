-- Meta can deliver the same Instagram message more than once. The webhook claims each message ID here
-- before replying, so a repeat delivery is ignored.
CREATE TABLE IF NOT EXISTS public.instagram_handled_messages (
  mid text PRIMARY KEY,
  handled_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.instagram_handled_messages ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.instagram_handled_messages FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.instagram_handled_messages TO service_role;

-- Same daily purge as before, plus message IDs once Meta has stopped retrying them.
CREATE OR REPLACE FUNCTION public.instagram_purge_expired()
RETURNS void
LANGUAGE sql
SET search_path = ''
AS $$
  DELETE FROM public.instagram_link_tokens WHERE used_at IS NOT NULL OR expires_at <= now();
  DELETE FROM public.instagram_results WHERE created_at < now() - interval '30 days';
  DELETE FROM public.instagram_rate_limits WHERE window_started_at < now() - interval '1 day';
  DELETE FROM public.instagram_handled_messages WHERE handled_at < now() - interval '3 days';
$$;
