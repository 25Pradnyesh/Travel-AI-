// Local preview of the Instagram bot: a chat page that sends your messages through the real webhook and
// Connect handlers to the engine on this machine. Instagram's Send API and the database are stand-ins
// (replies are captured for the page; data lives in memory), so no Meta app or Supabase project is needed.
// Run from the repo root with the engine on :8000 (or set LOCAL_ENGINE), then open http://localhost:8787:
//   npx -y deno@2 run --node-modules-dir=none --allow-net --allow-env supabase/functions/instagram-webhook/preview.ts
import { createWebhookHandler } from './lib.ts';
import { createLinkHandler } from '../instagram-link/lib.ts';
import { memoryDatabase, signedEvent } from './harness.ts';

const LOCAL = (Deno.env.get('LOCAL_ENGINE') ?? 'http://127.0.0.1:8000').replace(/\/+$/, '');
const PORT = Number(Deno.env.get('PORT') ?? 8787);
// The bot only accepts https photo links, so the engine gets a stand-in https address routed to LOCAL.
const ENGINE_HOST = 'engine.preview.test';
const SECRET = 'preview-app-secret';
const ACCOUNT = 'vamo-business';

type Reply = { n: number; to: string; ms: number; message: unknown };
const replies: Reply[] = [];
let lastSentAt = performance.now();
let errors = 0;
let busy = 0;
let user = 1;
const igsid = () => `ig-preview-${user}`;

const fetcher: typeof fetch = async (input, init) => {
  const url = new URL(typeof input === 'string' ? input : input instanceof URL ? input.href : input.url);
  if (url.host === 'graph.instagram.com') {
    const body = JSON.parse(String(init?.body));
    replies.push({ n: replies.length, to: body.recipient.id, ms: performance.now() - lastSentAt, message: body.message });
    return new Response('{"message_id":"m"}', { status: 200 });
  }
  if (url.host === ENGINE_HOST) return fetch(LOCAL + url.pathname + url.search, init);
  throw new Error(`unexpected host ${url.host}`);
};

const { db, saved } = memoryDatabase();
const onError = () => { errors++; };
const webhook = createWebhookHandler({
  db, fetch: fetcher, accessToken: 'preview-access', now: Date.now, appSecret: SECRET,
  verifyToken: 'preview-verify', engineUrl: `https://${ENGINE_HOST}`, connectUrlBase: 'https://vamo.preview.test',
  onError, waitUntil: (work) => { busy++; work.finally(() => busy--); },
});
const link = createLinkHandler({
  db, fetch: fetcher, accessToken: 'preview-access', onError,
  authenticate: (auth) => Promise.resolve(auth.startsWith('Bearer preview-') ? `user-${auth.slice(15)}` : null),
});

async function send(event: object): Promise<Response> {
  lastSentAt = performance.now();
  const res = await webhook(await signedEvent(SECRET, ACCOUNT, {
    sender: { id: igsid() }, recipient: { id: ACCOUNT }, timestamp: Date.now(), ...event,
  }));
  return Response.json({ webhook_status: res.status }, { status: res.ok ? 200 : 502 });
}

// Card photos on the stand-in engine address are shown through this server.
function forPage(message: unknown): unknown {
  return JSON.parse(JSON.stringify(message), (_key, value) =>
    typeof value === 'string' && value.startsWith(`https://${ENGINE_HOST}/`) ? value.replace(`https://${ENGINE_HOST}`, '/engine') : value);
}

Deno.serve({ port: PORT, hostname: '127.0.0.1' }, async (req) => {
  const url = new URL(req.url);
  const body = req.method === 'POST' ? await req.json().catch(() => ({})) : {};

  if (req.method === 'GET' && url.pathname === '/') return new Response(PAGE, { headers: { 'Content-Type': 'text/html; charset=utf-8' } });
  if (req.method === 'GET' && url.pathname === '/state') {
    const after = Number(url.searchParams.get('after') ?? -1);
    const engine = await fetch(`${LOCAL}/livez`, { signal: AbortSignal.timeout(1500) }).then((r) => r.ok, () => false);
    return Response.json({
      user: igsid(), engine, busy: busy > 0, errors, saved: saved.size,
      replies: replies.filter((r) => r.n > after && r.to === igsid()).map((r) => ({ ...r, message: forPage(r.message) })),
    });
  }
  if (req.method === 'GET' && url.pathname.startsWith('/engine/')) {
    return fetch(LOCAL + url.pathname.slice('/engine'.length) + url.search).catch(() => new Response(null, { status: 502 }));
  }
  if (req.method === 'POST' && url.pathname === '/send') {
    const text = String(body.text ?? '').slice(0, 1000);
    // A shared Reel arrives as an ig_reel attachment instead of text; the bot reads attachment.payload.url.
    const message = body.shared
      ? { mid: crypto.randomUUID(), attachments: [{ type: 'ig_reel', payload: { url: text.trim() } }] }
      : { mid: crypto.randomUUID(), text };
    return send({ message });
  }
  if (req.method === 'POST' && url.pathname === '/tap') return send({ postback: { mid: crypto.randomUUID(), payload: String(body.payload ?? '') } });
  if (req.method === 'POST' && url.pathname === '/connect') {
    // Stands in for signing in to VAMO in the app and confirming the link.
    const token = new URL(String(body.url ?? 'https://x')).searchParams.get('token');
    lastSentAt = performance.now();
    const res = await link(new Request('https://edge.preview.test/instagram-link', {
      method: 'POST', headers: { Authorization: `Bearer preview-${user}` }, body: JSON.stringify({ token }),
    }));
    return Response.json({ link_status: res.status, body: await res.json().catch(() => null) });
  }
  if (req.method === 'POST' && url.pathname === '/new-user') {
    user++;
    return Response.json({ user: igsid() });
  }
  return new Response('Not found', { status: 404 });
});

console.log(`Bot preview on http://localhost:${PORT} (engine: ${LOCAL})`);

const PAGE = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>VAMO bot preview</title>
<style>
  :root { --onyx: #070d12; --panel: #0e171f; --line: #1d2a35; --ivory: #fbf4e3; --muted: #a9a294;
    --gold: linear-gradient(135deg, #f4dc94, #c99a3f); --gold-solid: #d9b15c; --bad: #ff8f7a; --ok: #8fd6a4; }
  * { box-sizing: border-box; }
  body { margin: 0; min-height: 100vh; background: var(--onyx); color: var(--ivory);
    font: 15px/1.45 system-ui, -apple-system, "Segoe UI", sans-serif; display: grid; place-items: start center; }
  main { width: min(560px, 100%); min-height: 100vh; display: flex; flex-direction: column; border-inline: 1px solid var(--line); }
  header { padding: 16px 20px; border-bottom: 1px solid var(--line); display: flex; align-items: center; gap: 12px; }
  .avatar { width: 40px; height: 40px; border-radius: 50%; background: var(--gold); color: var(--onyx);
    display: grid; place-items: center; font: italic 600 18px Georgia, serif; flex: none; }
  h1 { margin: 0; font: italic 600 19px Georgia, serif; }
  .status { font-size: 13px; color: var(--muted); display: flex; gap: 14px; flex-wrap: wrap; }
  .dot::before { content: ""; display: inline-block; width: 8px; height: 8px; border-radius: 50%; margin-right: 6px; background: var(--muted); }
  .dot.ok::before { background: var(--ok); } .dot.bad::before { background: var(--bad); }
  header button { margin-left: auto; }
  #thread { flex: 1; padding: 20px; display: flex; flex-direction: column; gap: 10px; overflow-y: auto; }
  .empty { color: var(--muted); text-align: center; margin: auto 0; padding: 24px; }
  .row { display: flex; flex-direction: column; max-width: 82%; }
  .row.me { align-self: flex-end; align-items: flex-end; } .row.bot { align-self: flex-start; }
  .bubble { padding: 9px 14px; border-radius: 18px; white-space: pre-wrap; overflow-wrap: anywhere; }
  .me .bubble { background: var(--gold); color: var(--onyx); border-bottom-right-radius: 6px; }
  .bot .bubble { background: var(--panel); border: 1px solid var(--line); border-bottom-left-radius: 6px; }
  .meta { font-size: 12px; color: var(--muted); margin: 3px 6px 0; font-variant-numeric: tabular-nums; }
  .card { width: 300px; background: var(--panel); border: 1px solid var(--line); border-radius: 16px; overflow: hidden; }
  .card img { display: block; width: 100%; aspect-ratio: 1.91; object-fit: cover; background: var(--line); }
  .card .text { padding: 12px 14px; } .card .title { font-weight: 600; } .card .sub { color: var(--muted); font-size: 14px; }
  .card .actions { display: flex; flex-direction: column; border-top: 1px solid var(--line); }
  .card .actions > * { padding: 11px; text-align: center; color: var(--gold-solid); font: inherit; font-weight: 600;
    background: none; border: 0; border-top: 1px solid var(--line); text-decoration: none; cursor: pointer; }
  .card .actions > :first-child { border-top: 0; }
  .card .actions > :hover { background: #13202b; }
  .note { align-self: center; font-size: 12px; color: var(--muted); text-align: center; max-width: 90%; }
  .samples { padding: 0 20px 10px; display: flex; gap: 8px; flex-wrap: wrap; }
  .samples button, header button { font: inherit; font-size: 13px; color: var(--ivory); background: var(--panel);
    border: 1px solid var(--line); border-radius: 999px; padding: 6px 12px; cursor: pointer; }
  .samples button:hover, header button:hover { border-color: var(--gold-solid); }
  form { display: flex; gap: 8px; padding: 12px 20px 8px; border-top: 1px solid var(--line); }
  input[type=text] { flex: 1; min-width: 0; font: inherit; color: var(--ivory); background: var(--panel);
    border: 1px solid var(--line); border-radius: 999px; padding: 10px 16px; }
  input[type=text]:focus { outline: 2px solid var(--gold-solid); outline-offset: 1px; }
  form button { font: inherit; font-weight: 600; color: var(--onyx); background: var(--gold); border: 0; border-radius: 999px; padding: 0 18px; cursor: pointer; }
  form button:disabled { opacity: .5; cursor: default; }
  .opts { padding: 0 20px 16px; font-size: 13px; color: var(--muted); }
  :focus-visible { outline: 2px solid var(--gold-solid); outline-offset: 2px; }
</style>
</head>
<body>
<main>
  <header>
    <div class="avatar" aria-hidden="true">V</div>
    <div>
      <h1>VAMO bot preview</h1>
      <div class="status"><span id="engine" class="dot">Checking engine…</span><span id="counts"></span></div>
    </div>
    <button id="newUser" type="button" title="Start over as a user who has not connected VAMO">New user</button>
  </header>
  <section id="thread" aria-live="polite" aria-label="Conversation with the bot">
    <p class="empty" id="empty">Paste a public Reel link, or tap a sample below. Replies come from the real bot code and the engine on this computer; Instagram and the database are simulated.</p>
  </section>
  <div class="samples" aria-label="Sample Reels">
    <button type="button" data-url="https://www.instagram.com/reel/Dbnub_HxMi7/">Monument Valley</button>
    <button type="button" data-url="https://www.instagram.com/reel/DaAiVGUx7Cf/">Varenna</button>
    <button type="button" data-url="https://www.instagram.com/reel/DUoJDhZj6hv/">Austria (spoken)</button>
    <button type="button" data-url="https://www.instagram.com/reel/DaLCfAjyR6I/">No place</button>
    <button type="button" data-text="hi, where is this place?">Message without a link</button>
  </div>
  <form id="form">
    <input id="msg" type="text" autocomplete="off" placeholder="Paste a Reel link or type a message" aria-label="Message">
    <button id="sendBtn" type="submit">Send</button>
  </form>
  <label class="opts"><input type="checkbox" id="shared"> Send as a shared Reel (attachment) instead of a pasted link</label>
</main>
<script>
const thread = document.getElementById('thread');
const empty = document.getElementById('empty');
let after = -1, waitingSince = 0;

function el(tag, cls, text) { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; }
function add(node) { empty.remove(); thread.append(node); node.scrollIntoView({ block: 'end', behavior: 'smooth' }); }
function note(text) { add(el('p', 'note', text)); }
function mine(text, shared) {
  const row = el('div', 'row me'); row.append(el('div', 'bubble', text));
  if (shared) row.append(el('div', 'meta', 'shared as a Reel'));
  add(row);
}

function botMessage(r) {
  const row = el('div', 'row bot');
  const m = r.message || {};
  const card = m.attachment && m.attachment.payload && m.attachment.payload.elements && m.attachment.payload.elements[0];
  if (card) {
    const c = el('article', 'card');
    if (card.image_url) { const img = el('img'); img.src = card.image_url; img.alt = 'Photo of ' + card.title; c.append(img); }
    const t = el('div', 'text'); t.append(el('div', 'title', card.title));
    if (card.subtitle) t.append(el('div', 'sub', card.subtitle));
    c.append(t);
    const actions = el('div', 'actions');
    for (const b of card.buttons || []) {
      if (b.type === 'web_url' && b.title === 'Connect VAMO') {
        const btn = el('button', '', b.title); btn.type = 'button'; btn.onclick = () => connect(b.url); actions.append(btn);
      } else if (b.type === 'web_url') {
        const a = el('a', '', b.title); a.href = b.url; a.target = '_blank'; a.rel = 'noopener'; actions.append(a);
      } else if (b.type === 'postback') {
        const btn = el('button', '', b.title); btn.type = 'button'; btn.onclick = () => tap(b.title, b.payload); actions.append(btn);
      }
    }
    c.append(actions); row.append(c);
  } else {
    row.append(el('div', 'bubble', m.text || JSON.stringify(m)));
  }
  row.append(el('div', 'meta', 'after ' + (r.ms / 1000).toFixed(1) + ' s'));
  add(row);
}

async function post(path, body) {
  const res = await fetch(path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body || {}) });
  return res.json().catch(() => ({}));
}
async function sendText(text, shared) {
  if (!text.trim()) return;
  mine(text, shared); waitingSince = Date.now();
  const r = await post('/send', { text, shared });
  if (r.webhook_status !== 200) note('The webhook answered ' + r.webhook_status + ' (expected 200).');
}
async function tap(title, payload) { mine(title); await post('/tap', { payload }); }
async function connect(url) {
  note('Signing in to VAMO and confirming the link (simulated)…');
  const r = await post('/connect', { url });
  note(r.link_status === 200 ? 'Connected. The bot should now send the place with a Save button.' : 'Connect failed: ' + r.link_status + ' ' + JSON.stringify(r.body));
}

document.getElementById('form').onsubmit = (e) => {
  e.preventDefault();
  const input = document.getElementById('msg');
  sendText(input.value, document.getElementById('shared').checked); input.value = '';
};
for (const b of document.querySelectorAll('.samples button')) {
  b.onclick = () => sendText(b.dataset.url || b.dataset.text, !!b.dataset.url && document.getElementById('shared').checked);
}
document.getElementById('newUser').onclick = async () => {
  const r = await post('/new-user'); after = -1;
  thread.replaceChildren(); note('New user ' + r.user + ': not connected to VAMO yet.');
};

async function poll() {
  try {
    const s = await (await fetch('/state?after=' + after)).json();
    const engine = document.getElementById('engine');
    engine.className = 'dot ' + (s.engine ? 'ok' : 'bad');
    engine.textContent = s.engine ? 'Engine connected' : 'Engine not running on :8000';
    document.getElementById('counts').textContent = (s.busy ? 'Bot working… ' + Math.round((Date.now() - waitingSince) / 1000) + ' s · ' : '') +
      'saved ' + s.saved + (s.errors ? ' · bot errors ' + s.errors : '');
    for (const r of s.replies) { botMessage(r); after = Math.max(after, r.n); }
  } catch { document.getElementById('engine').textContent = 'Preview server stopped'; }
  setTimeout(poll, 700);
}
poll();
</script>
</body>
</html>`;
