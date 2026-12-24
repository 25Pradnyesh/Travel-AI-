// Runs supabase/schema.sql + the Instagram bot migration on real Postgres (PGlite) and
// exercises every database path the bot uses, as the roles Supabase would use.
import assert from 'node:assert/strict';
import { PGlite } from 'npm:@electric-sql/pglite@0.6.3';
import { uuid_ossp } from 'npm:@electric-sql/pglite@0.6.3/contrib/uuid_ossp';
import { pgcrypto } from 'npm:@electric-sql/pglite@0.6.3/contrib/pgcrypto';

const read = (path: string) => Deno.readTextFile(new URL(path, import.meta.url));

Deno.test('bot database paths on Postgres', async () => {
  const db = await PGlite.create({ extensions: { uuid_ossp, pgcrypto } });
  let passed = 0;
  const ok = (name: string) => { passed++; console.log('  ok -', name); };

  // --- Supabase platform stubs: roles, auth schema, auth.uid() --------------------------------
  await db.exec(`
    CREATE ROLE anon NOLOGIN; CREATE ROLE authenticated NOLOGIN; CREATE ROLE service_role NOLOGIN BYPASSRLS;
    CREATE SCHEMA auth;
    CREATE TABLE auth.users (id uuid PRIMARY KEY, email text, raw_user_meta_data jsonb DEFAULT '{}'::jsonb,
      created_at timestamptz DEFAULT now());
    CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE
      AS $$ SELECT nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
    GRANT USAGE ON SCHEMA auth, public TO anon, authenticated, service_role;
    GRANT EXECUTE ON FUNCTION auth.uid() TO anon, authenticated, service_role;
    -- Supabase's default privileges for objects created in public:
    ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON TABLES TO anon, authenticated, service_role;
    ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON SEQUENCES TO anon, authenticated, service_role;
    ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON FUNCTIONS TO anon, authenticated, service_role;
  `);
  await db.exec(await read('../../schema.sql'));
  ok('schema.sql applies on Postgres');
  const migration = await read('../../migrations/20261216000000_instagram_bot.sql');
  const retention = await read('../../migrations/20261216000100_instagram_retention.sql');
  await db.exec(migration);
  await db.exec(migration);
  const handled = await read('../../migrations/20261224000000_instagram_handled_messages.sql');
  await db.exec(retention);
  await db.exec(retention);
  await db.exec(handled);
  await db.exec(handled);
  ok('bot migration applies on top of the schema, and is safe to re-run');

  const USER_A = '11111111-1111-4111-8111-111111111111';
  const USER_B = '22222222-2222-4222-8222-222222222222';
  for (const [id, email] of [[USER_A, 'a@example.test'], [USER_B, 'b@example.test']]) {
    await db.query('INSERT INTO auth.users (id, email) VALUES ($1, $2)', [id, email]);
    // The app creates the profile on sign-in if no trigger does; mirror that.
    await db.query('INSERT INTO public.profiles (id) VALUES ($1) ON CONFLICT DO NOTHING', [id]);
  }

  // Run as the Edge Function's service role.
  const asService = async <T = any>(sql: string, params: unknown[] = []) => {
    await db.exec('SET ROLE service_role');
    try { return (await db.query<T>(sql, params)).rows; } finally { await db.exec('RESET ROLE'); }
  };
  // Run as a signed-in app user (RLS applies).
  const asUser = async (userId: string, sql: string, params: unknown[] = []) => {
    await db.exec(`SET ROLE authenticated; SELECT set_config('request.jwt.claim.sub', '${userId}', false);`);
    try { return (await db.query(sql, params)).rows; } finally {
      await db.exec(`RESET ROLE; SELECT set_config('request.jwt.claim.sub', '', false);`);
    }
  };
  const slot = async (igsid: string) => (await asService<{ ok: boolean }>('SELECT public.instagram_take_analysis_slot($1) AS ok', [igsid]))[0].ok;
  const redeem = async (hash: string, user: string) => (await asService<{ status: string; igsid: string | null; result_id: string | null }>('SELECT * FROM public.instagram_redeem_token($1, $2)', [hash, user]))[0];
  const save = async (igsid: string, id: string) => (await asService<{ r: string }>('SELECT public.instagram_save_result($1, $2) AS r', [igsid, id]))[0].r;

  // --- rate limit: 10 per hour per sender ------------------------------------------------------
  for (let i = 0; i < 10; i++) assert.equal(await slot('ig-1'), true);
  assert.equal(await slot('ig-1'), false);
  assert.equal(await slot('ig-2'), true, 'other senders unaffected');
  await db.query(`UPDATE public.instagram_rate_limits SET window_started_at = now() - interval '61 minutes' WHERE igsid = 'ig-1'`);
  assert.equal(await slot('ig-1'), true, 'window resets after an hour');
  ok('rate limit: 10/hour, per sender, resets after the window');

  // --- repeat deliveries: the statement PostgREST runs for claimMessage -------------------------
  const claim = async (mid: string) => (await asService(
    'INSERT INTO public.instagram_handled_messages (mid) VALUES ($1) ON CONFLICT (mid) DO NOTHING RETURNING mid', [mid])).length;
  assert.equal(await claim('m-1'), 1);
  assert.equal(await claim('m-1'), 0);
  assert.equal(await claim('m-2'), 1);
  ok('a message ID can be claimed once');

  // --- results + link tokens ------------------------------------------------------------------
  const place = { place_id: 'osm:node/123', name: 'Seongsan Ilchulbong', formatted_address: 'Jeju, South Korea',
    latitude: 33.458, longitude: 126.942, rating: 4.7, photo_url: 'https://upload.wikimedia.org/x.jpg',
    maps_url: 'https://www.google.com/maps/search/?api=1&query=Seongsan' };
  const [{ id: r1 }] = await asService('INSERT INTO public.instagram_results (igsid, place) VALUES ($1, $2) RETURNING id', ['ig-1', place]);
  const [{ id: r2 }] = await asService('INSERT INTO public.instagram_results (igsid, place) VALUES ($1, $2) RETURNING id', ['ig-2', place]);
  const token = (hash: string, igsid: string, minutes: number, result: string) => asService(
    `INSERT INTO public.instagram_link_tokens (token_hash, igsid, result_id, expires_at) VALUES ($1, $2, $3, now() + ($4 || ' minutes')::interval)`,
    [hash, igsid, result, String(minutes)]);

  assert.equal(await save('ig-1', r1), 'unlinked');
  ok('save before connecting -> unlinked');

  await token('h-expired', 'ig-1', -1, r1);
  assert.equal((await redeem('h-expired', USER_A)).status, 'expired');
  assert.equal((await redeem('h-unknown', USER_A)).status, 'expired');
  ok('expired or unknown token -> expired');

  await token('h-valid', 'ig-1', 15, r1);
  const linked = await redeem('h-valid', USER_A);
  assert.deepEqual([linked.status, linked.igsid, linked.result_id], ['linked', 'ig-1', r1]);
  assert.equal((await redeem('h-valid', USER_A)).status, 'expired', 'single use');
  ok('valid token links ig-1 -> user A once, returns the pending place');

  await token('h-steal', 'ig-1', 15, r1);
  assert.equal((await redeem('h-steal', USER_B)).status, 'conflict');
  await token('h-second', 'ig-2', 15, r2);
  assert.equal((await redeem('h-second', USER_A)).status, 'conflict');
  assert.equal((await asService('SELECT used_at FROM public.instagram_link_tokens WHERE token_hash = $1', ['h-second']))[0].used_at, null);
  ok('one Instagram account per VAMO account and vice versa; conflict leaves the token unused');

  // --- save ------------------------------------------------------------------------------------
  assert.equal(await save('ig-1', r2), 'missing', 'cannot save another sender\'s result');
  assert.equal(await save('ig-1', '33333333-3333-4333-8333-333333333333'), 'missing');
  assert.equal(await save('ig-1', r1), 'saved');
  assert.equal(await save('ig-1', r1), 'duplicate');
  const rows = await asService('SELECT user_id, place_id, name, address, latitude, longitude, rating, category, photo_url FROM public.saved_places');
  assert.equal(rows.length, 1);
  assert.deepEqual({ ...rows[0], rating: Number(rows[0].rating) }, { user_id: USER_A, place_id: 'osm:node/123', name: 'Seongsan Ilchulbong',
    address: 'Jeju, South Korea', latitude: 33.458, longitude: 126.942, rating: 4.7, category: 'Primary Destination',
    photo_url: 'https://upload.wikimedia.org/x.jpg' });
  ok('save writes exactly the app\'s saved_places row once; duplicates and foreign results rejected');

  const nullRating = { ...place, place_id: 'osm:node/999', rating: null, latitude: null, longitude: null, photo_url: null };
  const [{ id: r3 }] = await asService('INSERT INTO public.instagram_results (igsid, place) VALUES ($1, $2) RETURNING id', ['ig-1', nullRating]);
  assert.equal(await save('ig-1', r3), 'saved');
  ok('places without rating, coordinates or photo still save');

  // --- what a signed-in app user can and cannot touch -----------------------------------------
  assert.equal((await asUser(USER_A, 'SELECT igsid FROM public.instagram_links')).length, 1);
  assert.equal((await asUser(USER_B, 'SELECT igsid FROM public.instagram_links')).length, 0);
  for (const table of ['instagram_results', 'instagram_link_tokens', 'instagram_rate_limits', 'instagram_handled_messages']) {
    await assert.rejects(asUser(USER_A, `SELECT * FROM public.${table}`), /permission denied/);
  }
  for (const fn of ["instagram_take_analysis_slot('ig-1')", "instagram_save_result('ig-1', gen_random_uuid())",
    `instagram_redeem_token('h', '${USER_A}')`]) {
    await assert.rejects(asUser(USER_A, `SELECT public.${fn}`), /permission denied/);
  }
  await assert.rejects(asUser(USER_A, `INSERT INTO public.instagram_links (igsid, user_id) VALUES ('ig-x', '${USER_A}')`), /permission denied/);
  ok('app users see only their own link; no access to tokens, results, limits or bot functions');

  assert.equal((await asUser(USER_B, 'DELETE FROM public.instagram_links RETURNING igsid')).length, 0);
  assert.equal((await asUser(USER_A, 'DELETE FROM public.instagram_links RETURNING igsid')).length, 1);
  assert.equal(await save('ig-1', r1), 'unlinked');
  ok('disconnect removes only the caller\'s own link; saving stops afterwards');

  await asService('DELETE FROM auth.users WHERE id = $1', [USER_A]).catch(async () => {
    await db.query('DELETE FROM auth.users WHERE id = $1', [USER_A]);
  });
  assert.equal((await asService('SELECT count(*)::int AS n FROM public.saved_places WHERE user_id = $1', [USER_A]))[0].n, 0);
  assert.equal((await asService('SELECT count(*)::int AS n FROM public.profiles WHERE id = $1', [USER_A]))[0].n, 0);
  ok('account deletion cascades to the profile and saved places');

  // --- retention ------------------------------------------------------------------------
  const [{ id: old }] = await asService('INSERT INTO public.instagram_results (igsid, place, created_at) VALUES ($1, $2, now() - interval \'31 days\') RETURNING id', ['ig-9', place]);
  const [{ id: fresh }] = await asService('INSERT INTO public.instagram_results (igsid, place) VALUES ($1, $2) RETURNING id', ['ig-9', place]);
  await token('p-live', 'ig-9', 15, fresh);
  await token('p-expired', 'ig-9', -1, fresh);
  await token('p-old-result', 'ig-9', 15, old);
  await asService(`UPDATE public.instagram_link_tokens SET used_at = now() WHERE token_hash = 'h-valid'`);
  await asService(`INSERT INTO public.instagram_rate_limits VALUES ('ig-old', now() - interval '2 days', 3), ('ig-new', now(), 3)`);
  await asService(`INSERT INTO public.instagram_handled_messages VALUES ('m-old', now() - interval '4 days')`);
  const savedBefore = (await asService('SELECT count(*)::int AS n FROM public.saved_places'))[0].n;
  await assert.rejects(asUser(USER_B, 'SELECT public.instagram_purge_expired()'), /permission denied/);
  await asService('SELECT public.instagram_purge_expired()');
  const tokens = (await asService('SELECT token_hash, result_id FROM public.instagram_link_tokens ORDER BY token_hash')) as { token_hash: string; result_id: string | null }[];
  assert.ok(tokens.some((t) => t.token_hash === 'p-live' && t.result_id === fresh), 'live token kept');
  assert.ok(tokens.every((t) => t.token_hash !== 'p-expired' && t.token_hash !== 'h-valid' && t.token_hash !== 'h-expired'), 'used and expired tokens purged');
  assert.equal(tokens.find((t) => t.token_hash === 'p-old-result')?.result_id, null, 'a token pointing at a purged result survives without it');
  const results = (await asService(`SELECT id FROM public.instagram_results WHERE igsid = 'ig-9'`)).map((r: { id: string }) => r.id);
  assert.deepEqual(results, [fresh], 'results older than 30 days purged');
  const rates = (await asService('SELECT igsid FROM public.instagram_rate_limits ORDER BY igsid')).map((r: { igsid: string }) => r.igsid);
  assert.ok(rates.includes('ig-new') && !rates.includes('ig-old'), 'stale rate windows purged');
  const mids = (await asService('SELECT mid FROM public.instagram_handled_messages ORDER BY mid')).map((r: { mid: string }) => r.mid);
  assert.deepEqual(mids, ['m-1', 'm-2'], 'old message IDs purged');
  assert.equal((await asService('SELECT count(*)::int AS n FROM public.saved_places'))[0].n, savedBefore, 'saved places untouched');
  ok('retention purge: tokens, 30-day results, stale rate rows; saved places untouched; service role only');

  assert.equal(passed, 14);
    await db.close();
});
