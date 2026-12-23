-- ==============================================================================
-- Travel AI V2 — Supabase Consolidated Schema (Stages 1, 2 & 3)
-- File: supabase/schema.sql
-- Description: Core cloud tables, performance indexes, and Row Level Security
--              (RLS) access control policies for profiles, analyses,
--              analysis_places, saved_places, and waitlist_signups.
-- ==============================================================================

-- Enable UUID extension if not already enabled
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";
CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- ==============================================================================
-- 1. Profiles Table
-- Stores user identity and presentation metadata linked to Supabase Auth.
-- ==============================================================================
CREATE TABLE IF NOT EXISTS public.profiles (
    id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
    display_name TEXT,
    avatar_url TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

-- ==============================================================================
-- 2. Analyses Table
-- Stores historical high-level Reel analysis records.
-- NOTE: Raw videos, extracted frames, and audio files are strictly ephemeral
-- and are NEVER stored in Supabase. Only structured intelligence is persisted.
-- ==============================================================================
CREATE TABLE IF NOT EXISTS public.analyses (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID REFERENCES public.profiles(id) ON DELETE CASCADE,
    reel_url TEXT NOT NULL,
    reel_id TEXT,
    thumbnail_url TEXT,
    destination TEXT NOT NULL,
    country TEXT,
    confidence INTEGER CHECK (confidence IS NULL OR (confidence >= 0 AND confidence <= 100)),
    travel_intelligence JSONB DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

-- ==============================================================================
-- 3. Analysis Places Table
-- Stores granular points of interest (best guess & nearby places) associated
-- with an analysis run.
-- ==============================================================================
CREATE TABLE IF NOT EXISTS public.analysis_places (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    analysis_id UUID NOT NULL REFERENCES public.analyses(id) ON DELETE CASCADE,
    place_id TEXT NOT NULL,
    name TEXT NOT NULL,
    address TEXT,
    latitude DOUBLE PRECISION,
    longitude DOUBLE PRECISION,
    rating NUMERIC(3, 2),
    category TEXT,
    photo_url TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

-- ==============================================================================
-- 4. Saved Places Table
-- Bookmarked places saved by users for offline or future reference.
-- ==============================================================================
CREATE TABLE IF NOT EXISTS public.saved_places (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID REFERENCES public.profiles(id) ON DELETE CASCADE,
    place_id TEXT NOT NULL,
    name TEXT NOT NULL,
    address TEXT,
    latitude DOUBLE PRECISION,
    longitude DOUBLE PRECISION,
    rating NUMERIC(3, 2),
    category TEXT,
    photo_url TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
    CONSTRAINT saved_places_user_place_unique UNIQUE (user_id, place_id)
);

-- ==============================================================================
-- 5. Waitlist Signups Table (Stage 3)
-- Stores verified waitlist signups with consent tracking and uniqueness.
-- ==============================================================================
CREATE TABLE IF NOT EXISTS public.waitlist_signups (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    email TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
    source TEXT NOT NULL DEFAULT 'website',
    consent BOOLEAN NOT NULL DEFAULT true,
    consent_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
    status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'unsubscribed')),
    unsubscribed_at TIMESTAMPTZ
);

-- ==============================================================================
-- Indexes for Performance & Query Optimization
-- ==============================================================================
CREATE INDEX IF NOT EXISTS idx_analyses_user_id ON public.analyses(user_id);
CREATE INDEX IF NOT EXISTS idx_analyses_created_at ON public.analyses(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_analysis_places_analysis_id ON public.analysis_places(analysis_id);
CREATE INDEX IF NOT EXISTS idx_analysis_places_place_id ON public.analysis_places(place_id);
CREATE INDEX IF NOT EXISTS idx_saved_places_user_id ON public.saved_places(user_id);
CREATE INDEX IF NOT EXISTS idx_saved_places_place_id ON public.saved_places(place_id);
CREATE UNIQUE INDEX IF NOT EXISTS idx_waitlist_signups_email_lower ON public.waitlist_signups (LOWER(BTRIM(email)));
CREATE INDEX IF NOT EXISTS idx_waitlist_signups_created_at ON public.waitlist_signups (created_at DESC);

-- ==============================================================================
-- Row Level Security (RLS) Enablement
-- All tables are private by default. Unauthenticated (anon) requests have zero access.
-- ==============================================================================
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.analyses ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.analysis_places ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.saved_places ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.waitlist_signups ENABLE ROW LEVEL SECURITY;

-- Revoke all direct permissions from anon and authenticated client roles on waitlist
REVOKE ALL ON public.waitlist_signups FROM anon, authenticated;

-- Grant full management permissions strictly to service_role (backend API)
GRANT ALL ON public.waitlist_signups TO service_role;

-- ==============================================================================
-- Row Level Security (RLS) Policies
-- ==============================================================================

-- ------------------------------------------------------------------------------
-- Profiles Table Policies
-- ------------------------------------------------------------------------------
DROP POLICY IF EXISTS "profiles_select_own" ON public.profiles;
CREATE POLICY "profiles_select_own"
ON public.profiles
FOR SELECT
TO authenticated
USING (auth.uid() = id);

DROP POLICY IF EXISTS "profiles_insert_own" ON public.profiles;
CREATE POLICY "profiles_insert_own"
ON public.profiles
FOR INSERT
TO authenticated
WITH CHECK (auth.uid() = id);

DROP POLICY IF EXISTS "profiles_update_own" ON public.profiles;
CREATE POLICY "profiles_update_own"
ON public.profiles
FOR UPDATE
TO authenticated
USING (auth.uid() = id)
WITH CHECK (auth.uid() = id);

DROP POLICY IF EXISTS "profiles_delete_own" ON public.profiles;
CREATE POLICY "profiles_delete_own"
ON public.profiles
FOR DELETE
TO authenticated
USING (auth.uid() = id);

-- ------------------------------------------------------------------------------
-- Analyses Table Policies
-- ------------------------------------------------------------------------------
DROP POLICY IF EXISTS "analyses_select_own" ON public.analyses;
CREATE POLICY "analyses_select_own"
ON public.analyses
FOR SELECT
TO authenticated
USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "analyses_insert_own" ON public.analyses;
CREATE POLICY "analyses_insert_own"
ON public.analyses
FOR INSERT
TO authenticated
WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "analyses_update_own" ON public.analyses;
CREATE POLICY "analyses_update_own"
ON public.analyses
FOR UPDATE
TO authenticated
USING (auth.uid() = user_id)
WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "analyses_delete_own" ON public.analyses;
CREATE POLICY "analyses_delete_own"
ON public.analyses
FOR DELETE
TO authenticated
USING (auth.uid() = user_id);

-- ------------------------------------------------------------------------------
-- Analysis Places Table Policies
-- ------------------------------------------------------------------------------
DROP POLICY IF EXISTS "analysis_places_select_own" ON public.analysis_places;
CREATE POLICY "analysis_places_select_own"
ON public.analysis_places
FOR SELECT
TO authenticated
USING (
    EXISTS (
        SELECT 1 FROM public.analyses
        WHERE public.analyses.id = public.analysis_places.analysis_id
          AND public.analyses.user_id = auth.uid()
    )
);

DROP POLICY IF EXISTS "analysis_places_insert_own" ON public.analysis_places;
CREATE POLICY "analysis_places_insert_own"
ON public.analysis_places
FOR INSERT
TO authenticated
WITH CHECK (
    EXISTS (
        SELECT 1 FROM public.analyses
        WHERE public.analyses.id = public.analysis_places.analysis_id
          AND public.analyses.user_id = auth.uid()
    )
);

DROP POLICY IF EXISTS "analysis_places_update_own" ON public.analysis_places;
CREATE POLICY "analysis_places_update_own"
ON public.analysis_places
FOR UPDATE
TO authenticated
USING (
    EXISTS (
        SELECT 1 FROM public.analyses
        WHERE public.analyses.id = public.analysis_places.analysis_id
          AND public.analyses.user_id = auth.uid()
    )
)
WITH CHECK (
    EXISTS (
        SELECT 1 FROM public.analyses
        WHERE public.analyses.id = public.analysis_places.analysis_id
          AND public.analyses.user_id = auth.uid()
    )
);

DROP POLICY IF EXISTS "analysis_places_delete_own" ON public.analysis_places;
CREATE POLICY "analysis_places_delete_own"
ON public.analysis_places
FOR DELETE
TO authenticated
USING (
    EXISTS (
        SELECT 1 FROM public.analyses
        WHERE public.analyses.id = public.analysis_places.analysis_id
          AND public.analyses.user_id = auth.uid()
    )
);

-- ------------------------------------------------------------------------------
-- Saved Places Table Policies
-- ------------------------------------------------------------------------------
DROP POLICY IF EXISTS "saved_places_select_own" ON public.saved_places;
CREATE POLICY "saved_places_select_own"
ON public.saved_places
FOR SELECT
TO authenticated
USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "saved_places_insert_own" ON public.saved_places;
CREATE POLICY "saved_places_insert_own"
ON public.saved_places
FOR INSERT
TO authenticated
WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "saved_places_update_own" ON public.saved_places;
CREATE POLICY "saved_places_update_own"
ON public.saved_places
FOR UPDATE
TO authenticated
USING (auth.uid() = user_id)
WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "saved_places_delete_own" ON public.saved_places;
CREATE POLICY "saved_places_delete_own"
ON public.saved_places
FOR DELETE
TO authenticated
USING (auth.uid() = user_id);

-- Auto-provision profiles (mirrors migration 20261214000000_profiles_auto_provision.sql)
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
    INSERT INTO public.profiles (id, display_name, avatar_url)
    VALUES (
        NEW.id,
        COALESCE(NEW.raw_user_meta_data ->> 'full_name', NEW.raw_user_meta_data ->> 'name'),
        NEW.raw_user_meta_data ->> 'avatar_url'
    )
    ON CONFLICT (id) DO NOTHING;
    RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.handle_new_user() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
    AFTER INSERT ON auth.users
    FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

-- Backfill users who signed up before this migration.
INSERT INTO public.profiles (id, display_name, avatar_url)
SELECT
    u.id,
    COALESCE(u.raw_user_meta_data ->> 'full_name', u.raw_user_meta_data ->> 'name'),
    u.raw_user_meta_data ->> 'avatar_url'
FROM auth.users u
ON CONFLICT (id) DO NOTHING;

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

-- Meta can deliver the same message more than once; the webhook claims each message ID before replying.
CREATE TABLE IF NOT EXISTS public.instagram_handled_messages (
  mid text PRIMARY KEY,
  handled_at timestamptz NOT NULL DEFAULT now()
);

-- Expired tokens, results older than 30 days and stale rate windows are purged daily
-- by public.instagram_purge_expired() (end of this file).
CREATE INDEX IF NOT EXISTS instagram_tokens_expires_idx ON public.instagram_link_tokens(expires_at);
CREATE INDEX IF NOT EXISTS instagram_tokens_result_idx ON public.instagram_link_tokens(result_id);
CREATE INDEX IF NOT EXISTS instagram_results_created_idx ON public.instagram_results(created_at);
CREATE INDEX IF NOT EXISTS instagram_rate_window_idx ON public.instagram_rate_limits(window_started_at);

ALTER TABLE public.instagram_links ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.instagram_results ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.instagram_link_tokens ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.instagram_rate_limits ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.instagram_handled_messages ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.instagram_links, public.instagram_results, public.instagram_link_tokens,
  public.instagram_rate_limits, public.instagram_handled_messages FROM PUBLIC, anon, authenticated;
GRANT SELECT, DELETE ON public.instagram_links TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.instagram_links, public.instagram_results,
  public.instagram_link_tokens, public.instagram_rate_limits, public.instagram_handled_messages TO service_role;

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
  DELETE FROM public.instagram_handled_messages WHERE handled_at < now() - interval '3 days';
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
