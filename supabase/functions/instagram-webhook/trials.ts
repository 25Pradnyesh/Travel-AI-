// End-to-end bot trials against a running engine (spends its Gemini calls: one analysis per Reel).
// Signed Meta-style webhook -> real handler -> engine -> captured Instagram replies -> Connect (link
// handler) -> Save postback -> duplicate Save. Stand-ins: the Instagram Send API (captured) and the
// database (in memory, same contract as bot_test.ts; the SQL is covered by db_test.ts).
// Run from the repo root with the engine on :8000 (or set LOCAL_ENGINE):
//   npx -y deno@2 run --node-modules-dir=none --allow-net --allow-read --allow-write --allow-env \
//     supabase/functions/instagram-webhook/trials.ts engine/tests/benchmark/dataset.json \
//     1,3,4,6,11,16,20,28,46,57,58,2,56 trials.jsonl
import { createWebhookHandler } from './lib.ts';
import { createLinkHandler } from '../instagram-link/lib.ts';
import type { InstagramDatabase, LinkToken, Place, SaveResult } from '../_shared/instagram/types.ts';

const [datasetPath, idList, outPath] = Deno.args;
const dataset: { id: number; url: string; expected: unknown; evidence: string[]; notes: string }[] =
  JSON.parse(await Deno.readTextFile(datasetPath));
const cases = idList.split(',').map((id) => {
  const found = dataset.find((c) => c.id === Number(id));
  if (!found) throw new Error(`No benchmark case ${id}`);
  return found;
});

const ENGINE = 'https://engine.trial.test';
const LOCAL = Deno.env.get('LOCAL_ENGINE') ?? 'http://127.0.0.1:8000';
const SECRET = 'trial-app-secret';
const ACCOUNT = 'vamo-business';

type Sent = { at: number; igsid: string; message: any };
const sent: Sent[] = [];
const engineCalls = new Map<string, { status: number; ms: number; body: any }>();
let errors = 0;

const fetcher: typeof fetch = async (input, init) => {
  const url = new URL(typeof input === 'string' ? input : input instanceof URL ? input.href : input.url);
  if (url.host === 'graph.instagram.com') {
    const body = JSON.parse(String(init?.body));
    sent.push({ at: performance.now(), igsid: body.recipient.id, message: body.message });
    return new Response('{"message_id":"m"}', { status: 200 });
  }
  if (url.host === 'engine.trial.test') {
    const t0 = performance.now();
    const res = await fetch(LOCAL + url.pathname + url.search, init);
    const text = await res.text();
    if (url.pathname === '/analyze') {
      let body: any = null;
      try { body = JSON.parse(text); } catch { body = text.slice(0, 500); }
      engineCalls.set(JSON.parse(String(init?.body)).reel_url, { status: res.status, ms: performance.now() - t0, body });
    }
    return new Response(text, { status: res.status, headers: { 'Content-Type': res.headers.get('Content-Type') ?? '' } });
  }
  throw new Error(`unexpected host ${url.host}`);
};

// In-memory database with the same semantics as the SQL functions.
const links = new Map<string, string>();
const tokens = new Map<string, LinkToken & { used?: boolean }>();
const results = new Map<string, { igsid: string; place: Place }>();
const slots = new Map<string, { start: number; count: number }>();
const saved = new Map<string, Place>();
const db: InstagramDatabase = {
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

const deps = {
  db, fetch: fetcher, accessToken: 'trial-access', now: () => Date.now(), appSecret: SECRET,
  verifyToken: 'trial-verify', engineUrl: ENGINE, connectUrlBase: 'https://vamo.trial.test',
  onError: () => { errors++; },
};
const webhook = createWebhookHandler(deps);
const link = createLinkHandler({
  db, fetch: fetcher, accessToken: 'trial-access', onError: deps.onError,
  authenticate: (a) => Promise.resolve(a.startsWith('Bearer session-') ? `user-${a.slice(15)}` : null),
});

async function signedEvent(event: object): Promise<Request> {
  const body = JSON.stringify({ object: 'instagram', entry: [{ id: ACCOUNT, time: Date.now(), messaging: [event] }] });
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(SECRET), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const sig = new Uint8Array(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(body)));
  const hex = Array.from(sig, (b) => b.toString(16).padStart(2, '0')).join('');
  return new Request('https://edge.trial.test/instagram-webhook', {
    method: 'POST', headers: { 'X-Hub-Signature-256': `sha256=${hex}`, 'Content-Type': 'application/json' }, body,
  });
}

function describe(m: any): string {
  if (m?.text) return `text: ${m.text.replace(/\n/g, ' | ')}`;
  const el = m?.attachment?.payload?.elements?.[0];
  return el ? `card: ${el.title} / ${el.subtitle ?? '-'} / img=${el.image_url ? 'yes' : 'no'} / [${el.buttons.map((b: any) => b.title).join(', ')}]` : JSON.stringify(m);
}

const out = await Deno.open(outPath, { create: true, write: true, truncate: true });
const enc = new TextEncoder();

for (const c of cases) {
  const sender = `ig-trial-${c.id}`;
  const before = sent.length;
  const errorsBefore = errors;
  // Shared links carry an igsh tracking parameter; users often add words around them.
  const text = `where is this?? ${c.url}?igsh=${crypto.randomUUID().slice(0, 12)}`;
  const t0 = performance.now();
  const response = await webhook(await signedEvent({
    sender: { id: sender }, recipient: { id: ACCOUNT }, timestamp: Date.now(), message: { mid: `m-${c.id}`, text },
  }));
  const t1 = performance.now();
  const replies = sent.slice(before).filter((s) => s.igsid === sender);
  const final = replies.at(-1)?.message;
  const card = final?.attachment?.payload?.elements?.[0];
  const engine = engineCalls.get(c.url);

  const record: any = {
    id: c.id, url: c.url, expected: c.expected, evidence: c.evidence, notes: c.notes,
    webhook_status: response.status, bot_seconds: +((t1 - t0) / 1000).toFixed(1),
    engine_seconds: engine ? +(engine.ms / 1000).toFixed(1) : null, engine_status: engine?.status ?? null,
    first_reply_seconds: replies[0] ? +((replies[0].at - t0) / 1000).toFixed(2) : null,
    replies: replies.map((r) => describe(r.message)), errors: errors - errorsBefore,
    best_guess: engine?.body?.best_guess ?? null, engine_success: engine?.body?.success ?? null,
    engine_error: engine && engine.status !== 200 ? engine.body : (engine?.body?.error ?? null),
    card: card ?? null,
  };

  if (card) {
    // Photo: Meta downloads image_url itself, so it must load.
    if (card.image_url) {
      const u = new URL(card.image_url);
      record.photo_host = u.host;
      if (u.host === 'engine.trial.test') {
        const p = await fetch(LOCAL + u.pathname + u.search).catch(() => null);
        const bytes = p ? (await p.arrayBuffer()).byteLength : 0;
        record.photo_check = p ? `${p.status} ${p.headers.get('content-type')} ${Math.round(bytes / 1024)} KB` : 'fetch failed';
      }
    }
    const connect = card.buttons.find((b: any) => b.title === 'Connect VAMO');
    if (connect) {
      const token = new URL(connect.url).searchParams.get('token');
      const mark = sent.length;
      const lr = await link(new Request('https://edge.trial.test/instagram-link', {
        method: 'POST', headers: { Authorization: `Bearer session-${c.id}` }, body: JSON.stringify({ token }),
      }));
      const after = sent.slice(mark).filter((s) => s.igsid === sender);
      record.link_status = lr.status;
      record.link_replies = after.map((r) => describe(r.message));
      const saveCard = after.map((r) => r.message?.attachment?.payload?.elements?.[0]).find(Boolean);
      const save = saveCard?.buttons?.find((b: any) => b.type === 'postback');
      if (save) {
        const taps: string[] = [];
        for (let i = 0; i < 2; i++) {
          const m2 = sent.length;
          await webhook(await signedEvent({
            sender: { id: sender }, recipient: { id: ACCOUNT }, timestamp: Date.now(),
            postback: { mid: `p-${c.id}-${i}`, title: save.title, payload: save.payload },
          }));
          taps.push(...sent.slice(m2).filter((s) => s.igsid === sender).map((r) => describe(r.message)));
        }
        record.save_taps = taps;
      }
    }
  }

  await out.write(enc.encode(JSON.stringify(record) + '\n'));
  console.log(`#${c.id} ${record.bot_seconds}s engine=${record.engine_status} -> ${record.replies.at(-1) ?? 'no reply'}` +
    (record.save_taps ? ` | save: ${record.save_taps.join(' / ')}` : ''));
}
out.close();
console.log(`DONE ${cases.length} trials, saved rows: ${saved.size}`);
