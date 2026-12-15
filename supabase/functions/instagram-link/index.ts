import { createClient, isAuthRetryableFetchError } from 'npm:@supabase/supabase-js@2.117.3';
import { corsHeaders } from 'npm:@supabase/supabase-js@2.117.3/cors';
import { anonKey, authOptions, instagramDb, supabaseUrl, waitUntil } from '../_shared/instagram/runtime.ts';
import { createLinkHandler } from './lib.ts';

Deno.serve(createLinkHandler({
  db: instagramDb,
  fetch,
  waitUntil,
  headers: corsHeaders,
  onError: () => console.warn('Instagram link processing failed'),
  accessToken: Deno.env.get('IG_ACCESS_TOKEN'),
  async authenticate(authorization) {
    const caller = createClient(supabaseUrl(), anonKey(), {
      auth: authOptions,
      global: { headers: { Authorization: authorization } },
    });
    const { data: { user }, error } = await caller.auth.getUser();
    if (isAuthRetryableFetchError(error)) throw new Error('Authentication is unavailable');
    return error ? null : user?.id ?? null;
  },
}));
