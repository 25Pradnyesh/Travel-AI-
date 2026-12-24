import { createClient } from 'npm:@supabase/supabase-js@2.117.3';
import type { InstagramDatabase, LinkResult, Place, SaveResult } from './types.ts';

export const authOptions = { persistSession: false, autoRefreshToken: false };

type EdgeGlobal = typeof globalThis & {
  EdgeRuntime?: { waitUntil?: (work: Promise<void>) => void };
};
const runtime = (globalThis as EdgeGlobal).EdgeRuntime;
export const waitUntil = runtime?.waitUntil?.bind(runtime);

function env(name: string): string {
  const value = Deno.env.get(name);
  if (!value) throw new Error('Missing Supabase configuration');
  return value;
}

export function supabaseUrl(): string {
  return env('SUPABASE_URL');
}

export function anonKey(): string {
  return env('SUPABASE_ANON_KEY');
}

function createAdmin() {
  return createClient(supabaseUrl(), env('SUPABASE_SERVICE_ROLE_KEY'), { auth: authOptions });
}

let admin: ReturnType<typeof createAdmin> | undefined;
function db() {
  return admin ??= createAdmin();
}

function requireData<T>(result: { data: T; error: unknown }): T {
  if (result.error) throw new Error('Instagram database request failed');
  return result.data;
}

export const instagramDb: InstagramDatabase = {
  async claimMessage(mid) {
    const rows = requireData(await db().from('instagram_handled_messages')
      .upsert({ mid }, { onConflict: 'mid', ignoreDuplicates: true }).select('mid'));
    return Boolean(rows?.length);
  },
  async takeAnalysisSlot(igsid) {
    const data = requireData(await db().rpc('instagram_take_analysis_slot', { p_igsid: igsid }));
    return data === true;
  },
  async isLinked(igsid) {
    return Boolean(requireData(await db().from('instagram_links')
      .select('igsid').eq('igsid', igsid).maybeSingle()));
  },
  async storeResult(igsid, place) {
    const row = requireData(await db().from('instagram_results').insert({ igsid, place })
      .select('id').single());
    if (!row) throw new Error('Instagram result was not created');
    return row.id;
  },
  async getResult(igsid, id) {
    const row = requireData(await db().from('instagram_results').select('place')
      .eq('id', id).eq('igsid', igsid).maybeSingle());
    return (row?.place as Place | undefined) ?? null;
  },
  async storeToken(token) {
    requireData(await db().from('instagram_link_tokens').insert(token));
  },
  async saveResult(igsid, id) {
    return requireData(await db().rpc('instagram_save_result', {
      p_igsid: igsid,
      p_result_id: id,
    })) as SaveResult;
  },
  async redeemToken(hash, userId) {
    return requireData(await db().rpc('instagram_redeem_token', {
      p_token_hash: hash,
      p_user_id: userId,
    }).single()) as LinkResult;
  },
  async unlink(userId) {
    requireData(await db().from('instagram_links').delete().eq('user_id', userId));
  },
};
