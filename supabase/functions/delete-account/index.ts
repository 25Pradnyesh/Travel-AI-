import { createClient, isAuthRetryableFetchError } from 'npm:@supabase/supabase-js@2.117.3';
import { corsHeaders } from 'npm:@supabase/supabase-js@2.117.3/cors';

const allowedMethods = 'POST, OPTIONS';
const headers = { ...corsHeaders, 'Access-Control-Allow-Methods': allowedMethods };
const authOptions = { persistSession: false, autoRefreshToken: false };

Deno.serve(async (request) => {
  if (request.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers });
  }
  if (request.method !== 'POST') {
    return Response.json({ error: 'Method not allowed.' }, {
      status: 405,
      headers: { ...headers, Allow: allowedMethods },
    });
  }

  const authorization = request.headers.get('Authorization');
  if (!authorization || !/^Bearer [^\s,]+$/i.test(authorization)) {
    return Response.json({ error: 'Authentication required.' }, { status: 401, headers });
  }

  try {
    const url = Deno.env.get('SUPABASE_URL');
    const anonKey = Deno.env.get('SUPABASE_ANON_KEY');
    const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
    if (!url || !anonKey || !serviceRoleKey) {
      return Response.json({ error: 'Account deletion is unavailable.' }, { status: 500, headers });
    }

    const caller = createClient(url, anonKey, {
      auth: authOptions,
      global: { headers: { Authorization: authorization } },
    });
    const { data: { user }, error: authError } = await caller.auth.getUser();
    if (isAuthRetryableFetchError(authError)) {
      return Response.json({ error: 'Authentication is unavailable.' }, { status: 503, headers });
    }
    if (authError || !user) {
      return Response.json({ error: 'Authentication required.' }, { status: 401, headers });
    }

    const admin = createClient(url, serviceRoleKey, { auth: authOptions });
    const { error } = await admin.auth.admin.deleteUser(user.id);
    if (error) {
      return Response.json({ error: 'Could not delete account.' }, { status: 500, headers });
    }
    return Response.json({ ok: true }, { headers });
  } catch {
    return Response.json({ error: 'Could not delete account.' }, { status: 500, headers });
  }
});
