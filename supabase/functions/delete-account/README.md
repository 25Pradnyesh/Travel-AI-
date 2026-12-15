# Deploy `delete-account`

- From the linked project root, run `supabase functions deploy delete-account --no-verify-jwt`.
- Supabase supplies `SUPABASE_URL`, `SUPABASE_ANON_KEY`, and `SUPABASE_SERVICE_ROLE_KEY` to the function.
- The function verifies the caller's bearer JWT with `auth.getUser()` before using the server-only service role key.
