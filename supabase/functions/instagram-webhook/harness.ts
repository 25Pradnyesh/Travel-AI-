// Stand-ins shared by trials.ts and preview.ts: an in-memory database with the same semantics as the
// SQL functions (the contract is covered by bot_test.ts, the SQL by db_test.ts) and Meta-style signed events.
import type { InstagramDatabase, LinkToken, Place, SaveResult } from '../_shared/instagram/types.ts';

export function memoryDatabase(): { db: InstagramDatabase; saved: Map<string, Place> } {
  const links = new Map<string, string>();
  const tokens = new Map<string, LinkToken & { used?: boolean }>();
  const results = new Map<string, { igsid: string; place: Place }>();
  const slots = new Map<string, { start: number; count: number }>();
  const saved = new Map<string, Place>();
  const handled = new Set<string>();
  const db: InstagramDatabase = {
    claimMessage: (mid) => Promise.resolve(!handled.has(mid) && Boolean(handled.add(mid))),
    takeAnalysisSlot(igsid) {
      const now = Date.now();
      let slot = slots.get(igsid);
      if (!slot || now - slot.start >= 3_600_000) slots.set(igsid, slot = { start: now, count: 0 });
      if (slot.count >= 10) return Promise.resolve(false);
      slot.count++;
      return Promise.resolve(true);
    },
    isLinked: (igsid) => Promise.resolve([...links.values()].includes(igsid)),
    storeResult(igsid, place) {
      const id = crypto.randomUUID();
      results.set(id, { igsid, place });
      return Promise.resolve(id);
    },
    getResult(igsid, id) {
      const r = results.get(id);
      return Promise.resolve(r?.igsid === igsid ? r.place : null);
    },
    storeToken(token) {
      tokens.set(token.token_hash, token);
      return Promise.resolve();
    },
    saveResult(igsid, id): Promise<SaveResult> {
      const userId = [...links.entries()].find(([, ig]) => ig === igsid)?.[0];
      const r = results.get(id);
      if (!userId) return Promise.resolve('unlinked');
      if (r?.igsid !== igsid) return Promise.resolve('missing');
      const key = `${userId}:${r.place.place_id}`;
      if (saved.has(key)) return Promise.resolve('duplicate');
      saved.set(key, r.place);
      return Promise.resolve('saved');
    },
    redeemToken(hash, userId) {
      const t = tokens.get(hash);
      if (!t || t.used || Date.parse(t.expires_at) <= Date.now()) return Promise.resolve({ status: 'expired' as const });
      if (links.has(userId) || [...links.values()].includes(t.igsid)) return Promise.resolve({ status: 'conflict' as const });
      t.used = true;
      links.set(userId, t.igsid);
      return Promise.resolve({ status: 'linked' as const, igsid: t.igsid, result_id: t.result_id });
    },
    unlink(userId) {
      links.delete(userId);
      return Promise.resolve();
    },
  };
  return { db, saved };
}

export async function signedEvent(secret: string, account: string, event: object): Promise<Request> {
  const body = JSON.stringify({ object: 'instagram', entry: [{ id: account, time: Date.now(), messaging: [event] }] });
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const sig = new Uint8Array(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(body)));
  const hex = Array.from(sig, (b) => b.toString(16).padStart(2, '0')).join('');
  return new Request('https://edge.trial.test/instagram-webhook', {
    method: 'POST', headers: { 'X-Hub-Signature-256': `sha256=${hex}`, 'Content-Type': 'application/json' }, body,
  });
}
