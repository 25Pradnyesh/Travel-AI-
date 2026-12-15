-- Instagram messaging data is managed by the Edge Functions with the service role.
CREATE TABLE IF NOT EXISTS public.instagram_links (
  igsid text PRIMARY KEY,
  user_id uuid NOT NULL UNIQUE REFERENCES auth.users(id) ON DELETE CASCADE,
  linked_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.instagram_results (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  igsid text NOT NULL,
  place jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.instagram_link_tokens (
  token_hash text PRIMARY KEY,
  igsid text NOT NULL,
  result_id uuid REFERENCES public.instagram_results(id) ON DELETE SET NULL,
  expires_at timestamptz NOT NULL,
  used_at timestamptz
);

CREATE TABLE IF NOT EXISTS public.instagram_rate_limits (
  igsid text PRIMARY KEY,
  window_started_at timestamptz NOT NULL,
  analysis_count integer NOT NULL
);

-- Schedule service-role cleanup of expired tokens, results older than 30 days,
-- and rate limit windows older than one day. See the webhook README.
CREATE INDEX IF NOT EXISTS instagram_tokens_expires_idx ON public.instagram_link_tokens(expires_at);
CREATE INDEX IF NOT EXISTS instagram_tokens_result_idx ON public.instagram_link_tokens(result_id);
CREATE INDEX IF NOT EXISTS instagram_results_created_idx ON public.instagram_results(created_at);
CREATE INDEX IF NOT EXISTS instagram_rate_window_idx ON public.instagram_rate_limits(window_started_at);

ALTER TABLE public.instagram_links ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.instagram_results ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.instagram_link_tokens ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.instagram_rate_limits ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.instagram_links, public.instagram_results, public.instagram_link_tokens,
  public.instagram_rate_limits FROM PUBLIC, anon, authenticated;
GRANT SELECT, DELETE ON public.instagram_links TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.instagram_links, public.instagram_results,
  public.instagram_link_tokens, public.instagram_rate_limits TO service_role;

DROP POLICY IF EXISTS instagram_links_select_own ON public.instagram_links;
CREATE POLICY instagram_links_select_own ON public.instagram_links
  FOR SELECT TO authenticated USING ((SELECT auth.uid()) = user_id);
DROP POLICY IF EXISTS instagram_links_delete_own ON public.instagram_links;
CREATE POLICY instagram_links_delete_own ON public.instagram_links
  FOR DELETE TO authenticated USING ((SELECT auth.uid()) = user_id);

CREATE OR REPLACE FUNCTION public.instagram_take_analysis_slot(p_igsid text)
RETURNS boolean
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
  stamp timestamptz := clock_timestamp();
BEGIN
  INSERT INTO public.instagram_rate_limits AS rate (igsid, window_started_at, analysis_count)
  VALUES (p_igsid, stamp, 1)
  ON CONFLICT (igsid) DO UPDATE SET
    window_started_at = CASE WHEN rate.window_started_at <= stamp - interval '1 hour'
      THEN stamp ELSE rate.window_started_at END,
    analysis_count = CASE WHEN rate.window_started_at <= stamp - interval '1 hour'
      THEN 1 ELSE rate.analysis_count + 1 END
  WHERE rate.window_started_at <= stamp - interval '1 hour' OR rate.analysis_count < 10;

  RETURN FOUND;
END;
$$;

CREATE OR REPLACE FUNCTION public.instagram_redeem_token(p_token_hash text, p_user_id uuid)
RETURNS TABLE (status text, igsid text, result_id uuid)
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
  link_token public.instagram_link_tokens%ROWTYPE;
BEGIN
  SELECT t.* INTO link_token
  FROM public.instagram_link_tokens AS t
  WHERE t.token_hash = p_token_hash
  FOR UPDATE;

  IF NOT FOUND OR link_token.used_at IS NOT NULL OR link_token.expires_at <= clock_timestamp() THEN
    RETURN QUERY SELECT 'expired'::text, NULL::text, NULL::uuid;
    RETURN;
  END IF;

  INSERT INTO public.instagram_links AS link (igsid, user_id)
  VALUES (link_token.igsid, p_user_id)
  ON CONFLICT ON CONSTRAINT instagram_links_pkey DO UPDATE SET linked_at = now()
  WHERE link.user_id = p_user_id;

  IF NOT FOUND THEN
    RETURN QUERY SELECT 'conflict'::text, NULL::text, NULL::uuid;
    RETURN;
  END IF;

  UPDATE public.instagram_link_tokens AS t
  SET used_at = clock_timestamp()
  WHERE t.token_hash = p_token_hash;

  RETURN QUERY SELECT 'linked'::text, link_token.igsid, link_token.result_id;
EXCEPTION WHEN unique_violation THEN
  RETURN QUERY SELECT 'conflict'::text, NULL::text, NULL::uuid;
END;
$$;

CREATE OR REPLACE FUNCTION public.instagram_save_result(p_igsid text, p_result_id uuid)
RETURNS text
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
  owner_id uuid;
  saved jsonb;
BEGIN
  SELECT user_id INTO owner_id FROM public.instagram_links WHERE igsid = p_igsid FOR SHARE;
  IF NOT FOUND THEN
    RETURN 'unlinked';
  END IF;

  SELECT place INTO saved FROM public.instagram_results WHERE id = p_result_id AND igsid = p_igsid;
  IF NOT FOUND THEN
    RETURN 'missing';
  END IF;

  INSERT INTO public.saved_places (
    user_id, place_id, name, address, latitude, longitude, rating, category, photo_url
  )
  VALUES (
    owner_id, saved->>'place_id', saved->>'name', saved->>'formatted_address',
    (saved->>'latitude')::double precision, (saved->>'longitude')::double precision,
    (saved->>'rating')::numeric, 'Primary Destination', saved->>'photo_url'
  )
  ON CONFLICT ON CONSTRAINT saved_places_user_place_unique DO NOTHING;

  IF FOUND THEN
    RETURN 'saved';
  END IF;
  RETURN 'duplicate';
END;
$$;

REVOKE EXECUTE ON FUNCTION public.instagram_take_analysis_slot(text),
  public.instagram_redeem_token(text, uuid), public.instagram_save_result(text, uuid)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.instagram_take_analysis_slot(text),
  public.instagram_redeem_token(text, uuid), public.instagram_save_result(text, uuid)
  TO service_role;
