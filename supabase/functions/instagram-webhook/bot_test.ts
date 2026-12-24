import assert from 'node:assert/strict';
import { hashToken } from '../_shared/instagram/crypto.ts';
import type { InstagramDatabase, LinkToken, Place, SaveResult } from '../_shared/instagram/types.ts';
import { createLinkHandler } from '../instagram-link/lib.ts';
import { createWebhookHandler, extractReelUrl } from './lib.ts';

const account = 'business';
const sender = 'sender-a';
const other = 'sender-b';
const user = 'vamo-user';
const start = Date.parse('2026-12-16T00:00:00Z');
const reel = 'https://www.instagram.com/reel/ABC_12-/';
const engineUrl = 'https://engine.example.test';
const graphUrl = 'https://graph.instagram.com/v23.0/me/messages';
const webhookUrl = 'https://edge.example.test/instagram-webhook';
const linkUrl = 'https://edge.example.test/instagram-link';
const mapsUrl = 'https://maps.google.com/?q=Castello';
const photoUrl = `${engineUrl}/places/photo?name=places/example/photos/example`;
const fixtureSecret = 'mock-webhook-key';
const fixtureVerify = 'mock-verify-token';
const fixtureEngineKey = 'mock-engine-key';
const fixtureAccess = 'mock-send-token';
const guess = {
  place_id: 'place-1',
  name: 'Castello di Vezio',
  formatted_address: 'Vezio, Varenna, Italy',
  city: 'Varenna',
  country: 'Italy',
  latitude: 46.01,
  longitude: 9.29,
  rating: 4.728,
  photos: [{ url: '/places/photo?name=places/example/photos/example' }],
  maps_url: mapsUrl,
  confidence: 83,
  confidence_level: 'HIGH',
};

type Button = { type: string; title: string; url?: string; payload?: string };
type Element = { title: string; subtitle: string; image_url?: string; buttons: Button[] };
type SentMessage = { recipient: { id: string }; message: {
  text?: string;
  attachment?: { type: string; payload: { template_type: string; elements: Element[] } };
} };

function fixture() {
  let now = start;
  const links = new Map<string, string>();
  const tokens = new Map<string, LinkToken & { used_at?: number }>();
  const results = new Map<string, { igsid: string; place: Place }>();
  const slots = new Map<string, { start: number; count: number }>();
  const saved = new Map<string, Place>();
  const handled = new Set<string>();
  const sent: SentMessage[] = [];
  const engineRequests: string[] = [];
  const engine = { status: 200, guess, ready: Promise.resolve() };
  let rejectTemplate = false;

  const db: InstagramDatabase = {
    claimMessage: (mid) => Promise.resolve(!handled.has(mid) && Boolean(handled.add(mid))),
    takeAnalysisSlot(igsid) {
      let slot = slots.get(igsid);
      if (!slot || now - slot.start >= 60 * 60_000) {
        slot = { start: now, count: 0 };
        slots.set(igsid, slot);
      }
      if (slot.count >= 10) return Promise.resolve(false);
      slot.count++;
      return Promise.resolve(true);
    },
    isLinked: (igsid) => Promise.resolve(links.has(igsid)),
    storeResult(igsid, place) {
      const id = crypto.randomUUID();
      results.set(id, { igsid, place });
      return Promise.resolve(id);
    },
    getResult(igsid, id) {
      const result = results.get(id);
      return Promise.resolve(result?.igsid === igsid ? result.place : null);
    },
    storeToken(token) {
      tokens.set(token.token_hash, token);
      return Promise.resolve();
    },
    saveResult(igsid, id): Promise<SaveResult> {
      const userId = links.get(igsid);
      const result = results.get(id);
      if (!userId) return Promise.resolve('unlinked');
      if (result?.igsid !== igsid) return Promise.resolve('missing');
      const key = `${userId}:${result.place.place_id}`;
      if (saved.has(key)) return Promise.resolve('duplicate');
      saved.set(key, result.place);
      return Promise.resolve('saved');
    },
    redeemToken(hash, userId) {
      const token = tokens.get(hash);
      if (!token || token.used_at !== undefined || Date.parse(token.expires_at) <= now) {
        return Promise.resolve({ status: 'expired' });
      }
      if ([...links].some(([igsid, linkedUser]) =>
        (igsid === token.igsid && linkedUser !== userId) || (linkedUser === userId && igsid !== token.igsid)
      )) return Promise.resolve({ status: 'conflict' });
      token.used_at = now;
      links.set(token.igsid, userId);
      return Promise.resolve({ status: 'linked', igsid: token.igsid, result_id: token.result_id });
    },
    unlink(userId) {
      for (const [igsid, linkedUser] of links) {
        if (linkedUser === userId) links.delete(igsid);
      }
      return Promise.resolve();
    },
  };

  const fetchMock: typeof fetch = async (input, init) => {
    const request = new Request(input, init);
    assert.equal(request.method, 'POST');
    if (request.url === `${engineUrl}/analyze`) {
      assert.equal(request.headers.get('Content-Type'), 'application/json');
      assert.equal(request.headers.get('X-Vamo-Bot-Key'), fixtureEngineKey);
      const body = await request.json();
      assert.deepEqual(body, { reel_url: body.reel_url });
      engineRequests.push(body.reel_url);
      await engine.ready;
      return Response.json({ success: true, best_guess: engine.guess }, { status: engine.status });
    }
    assert.equal(request.url, graphUrl);
    assert.equal(request.headers.get('Authorization'), `Bearer ${fixtureAccess}`);
    const body: SentMessage = await request.json();
    sent.push(body);
    return new Response(null, { status: rejectTemplate && body.message.attachment ? 400 : 200 });
  };

  const common = { db, fetch: fetchMock, accessToken: fixtureAccess };
  const webhook = (waitUntil?: (work: Promise<void>) => void) => createWebhookHandler({
    ...common,
    now: () => now,
    appSecret: fixtureSecret,
    verifyToken: fixtureVerify,
    engineUrl,
    engineKey: fixtureEngineKey,
    connectUrlBase: 'https://vamo.example.test/',
    waitUntil,
  });
  const link = createLinkHandler({
    ...common,
    authenticate: (authorization) => Promise.resolve(authorization === 'Bearer mock-session' ? user : null),
  });

  return {
    db, links, tokens, results, saved, sent, engineRequests, engine, webhook, link,
    moveClock: (ms: number) => { now += ms; },
    blockTemplate: () => { rejectTemplate = true; },
    send: async (event: object) => await webhook()(await webhookRequest(event)),
    lastMessage: () => sent.at(-1)?.message,
    lastCard: () => sent.at(-1)?.message.attachment?.payload.elements[0],
  };
}

function envelope(event: object) {
  return JSON.stringify({ entry: [{ id: account, messaging: [{ sender: { id: sender }, ...event }] }] });
}

async function signature(body: string): Promise<string> {
  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey(
    'raw', encoder.encode(fixtureSecret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'],
  );
  const bytes = new Uint8Array(await crypto.subtle.sign('HMAC', key, encoder.encode(body)));
  return `sha256=${Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('')}`;
}

async function webhookRequest(event: object, signed: 'valid' | 'invalid' | 'missing' = 'valid') {
  const body = envelope(event);
  const headers = new Headers();
  if (signed !== 'missing') headers.set('X-Hub-Signature-256', await signature(body));
  // Adding insignificant JSON whitespace still changes the signed bytes.
  return new Request(webhookUrl, { method: 'POST', headers, body: signed === 'invalid' ? `${body}\n` : body });
}

function linkRequest(token: string, authorization = 'Bearer mock-session') {
  return new Request(linkUrl, {
    method: 'POST', headers: { Authorization: authorization }, body: JSON.stringify({ token }),
  });
}

async function issueToken(f: ReturnType<typeof fixture>) {
  await f.send({ message: { text: reel } });
  const action = f.lastCard()?.buttons.find((button) => button.title === 'Connect VAMO');
  assert.ok(action?.url);
  return new URL(action.url).searchParams.get('token')!;
}

Deno.test('verifies GET with a matching subscription challenge', async () => {
  const url = `${webhookUrl}?hub.mode=subscribe&hub.verify_token=${fixtureVerify}&hub.challenge=test%20challenge`;
  const response = await fixture().webhook()(new Request(url));
  assert.equal(response.status, 200);
  assert.match(response.headers.get('Content-Type')!, /^text\/plain/);
  assert.equal(await response.text(), 'test challenge');
});

Deno.test('forbids GET with a wrong mode, token, or missing challenge', async () => {
  const handler = fixture().webhook();
  for (const query of [
    `hub.mode=bad&hub.verify_token=${fixtureVerify}&hub.challenge=1`,
    'hub.mode=subscribe&hub.verify_token=bad&hub.challenge=1',
    `hub.mode=subscribe&hub.verify_token=${fixtureVerify}`,
  ]) assert.equal((await handler(new Request(`${webhookUrl}?${query}`))).status, 403);
});

Deno.test('accepts a valid POST signature', async () => {
  const f = fixture();
  assert.equal((await f.send({ message: { text: 'Hello' } })).status, 200);
  assert.match(f.lastMessage()?.text ?? '', /^Send me a Reel link/);
});

for (const kind of ['invalid', 'missing'] as const) {
  Deno.test(`rejects POST requests with a signature that is ${kind}`, async () => {
    const f = fixture();
    const response = await f.webhook()(await webhookRequest({ message: { text: reel } }, kind));
    assert.equal(response.status, 401);
    assert.equal(f.sent.length, 0);
    assert.equal(f.engineRequests.length, 0);
  });
}

Deno.test('acknowledges before the engine completes when waitUntil is available', async () => {
  const f = fixture();
  const gate = Promise.withResolvers<void>();
  f.engine.ready = gate.promise;
  let work: Promise<void> | undefined;
  const handler = f.webhook((job) => { work = job; });
  const response = await handler(await webhookRequest({ message: { text: reel } }));
  assert.equal(response.status, 200);
  assert.ok(work);
  assert.equal(f.results.size, 0);
  gate.resolve();
  await work;
  assert.equal(f.results.size, 1);
});

Deno.test('extracts a canonical Reel or post from surrounding text', () => {
  assert.equal(extractReelUrl({ text: `Try (${reel}?igsh=test).` }), reel);
  assert.equal(extractReelUrl({ text: 'https://www.instagram.com/p/XYZ#test' }), 'https://www.instagram.com/p/XYZ/');
  assert.equal(extractReelUrl({ text: 'https://www.instagram.com/reels/XYZ' }), 'https://www.instagram.com/reels/XYZ/');
});

Deno.test('accepts the other ways people paste a Reel link', () => {
  for (const text of [
    'https://instagram.com/reel/XYZ/',
    'http://www.instagram.com/reel/XYZ',
    'instagram.com/reel/XYZ/?igsh=test',
    'https://m.instagram.com/reel/XYZ/',
    'https://www.instagram.com/some.user/reel/XYZ/',
  ]) assert.equal(extractReelUrl({ text }), 'https://www.instagram.com/reel/XYZ/', text);
});

Deno.test('extracts URLs from ig_reel, ig_post, share, and reel attachments', () => {
  for (const type of ['ig_reel', 'ig_post', 'share', 'reel']) {
    assert.equal(extractReelUrl({ attachments: [{ type, payload: { url: reel } }] }), reel);
  }
});

Deno.test('rejects invalid hosts, URL schemes, and non-Reel paths', () => {
  for (const text of [
    'https://www.instagram.com.evil.test/reel/XYZ/',
    'https://www.instagram.com@evil.test/reel/XYZ/',
    'https://evil.test@www.instagram.com/reel/XYZ/',
    'https://www.instagram.com:443/reel/XYZ/',
    'https://evil.test/?url=https://www.instagram.com/reel/XYZ/',
    'https://notinstagram.com/reel/XYZ/',
    'ftp://www.instagram.com/reel/XYZ/',
    'https://www.instagram.com/someone/',
    'https://www.instagram.com/share/reel/XYZ/',
    'https://www.instagram.com/reel/XYZ/extra',
    'https://www.instagram.com/a/../reel/XYZ',
    'https://www.instagram.com/reel/%2fXYZ',
    'https://www.instagram.com/reel/a',
  ]) assert.equal(extractReelUrl({ text }), null, text);
  assert.equal(extractReelUrl({ attachments: [{ type: 'image', payload: { url: reel } }] }), null);
});

Deno.test('ignores echoes and messages from the professional account', async () => {
  const f = fixture();
  await f.send({ message: { is_echo: true, text: reel } });
  await f.send({ sender: { id: account }, message: { text: reel } });
  await f.send({ recipient: { id: sender }, message: { text: reel } });
  await f.send({ message: { is_self: true, text: reel } });
  assert.equal(f.sent.length, 0);
  assert.equal(f.engineRequests.length, 0);
});

Deno.test('limits each sender to ten analyses per hour', async () => {
  const f = fixture();
  for (let i = 0; i < 11; i++) await f.send({ message: { text: reel } });
  assert.equal(f.engineRequests.length, 10);
  assert.match(f.lastMessage()?.text ?? '', /hourly Reel limit/);
  await f.send({ sender: { id: other }, message: { text: reel } });
  f.moveClock(60 * 60_000);
  await f.send({ message: { text: reel } });
  assert.equal(f.engineRequests.length, 12);
});

Deno.test('answers a message once when Meta delivers it again', async () => {
  const f = fixture();
  const event = { message: { mid: 'm-1', text: reel } };
  await Promise.all([f.send(event), f.send(event)]);
  assert.equal(f.engineRequests.length, 1);
  assert.equal(f.sent.length, 2, 'one progress message and one card');
  await f.send({ message: { mid: 'm-2', text: reel } });
  assert.equal(f.engineRequests.length, 2, 'the same Reel sent again on purpose is still answered');

  f.links.set(sender, user);
  const tap = { postback: { mid: 'm-3', payload: `save:${[...f.results.keys()][0]}` } };
  await f.send(tap);
  const sent = f.sent.length;
  await f.send(tap);
  assert.equal(f.sent.length, sent, 'a repeated Save tap gets no second reply');
});

Deno.test('still answers when the message cannot be claimed', async () => {
  const f = fixture();
  f.db.claimMessage = () => Promise.reject(new Error('down'));
  await f.send({ message: { mid: 'm-1', text: reel } });
  assert.equal(f.engineRequests.length, 1);
});

Deno.test('unlinked reply uses a Connect button and stores a fresh token hash with expiry', async () => {
  const f = fixture();
  const token = await issueToken(f);
  const [id, record] = [...f.results][0];
  assert.deepEqual(f.engineRequests, [reel]);
  assert.equal(f.sent[0].message.text, 'Finding the place...');
  assert.equal(f.sent.at(-1)?.recipient.id, sender);
  assert.equal(f.lastMessage()?.attachment?.payload.template_type, 'generic');
  assert.deepEqual(f.lastCard(), {
    title: guess.name,
    subtitle: 'Varenna, Italy',
    image_url: photoUrl,
    buttons: [
      { type: 'web_url', title: 'Open in Maps', url: mapsUrl },
      { type: 'web_url', title: 'Connect VAMO', url: `https://vamo.example.test/connect-instagram?token=${token}` },
    ],
  });
  const hash = await hashToken(token);
  assert.deepEqual([...f.tokens.values()], [{
    token_hash: hash, igsid: sender, expires_at: new Date(start + 15 * 60_000).toISOString(), result_id: id,
  }]);
  assert.equal(f.tokens.has(token), false);
  assert.equal(record.place.rating, 4.73);
  assert.notEqual(await issueToken(f), token);
});

Deno.test('linked reply uses a Save postback without issuing a token', async () => {
  const f = fixture();
  f.links.set(sender, user);
  await f.send({ message: { attachments: [{ type: 'ig_reel', payload: { url: reel } }] } });
  assert.deepEqual(f.lastCard()?.buttons[1], {
    type: 'postback', title: 'Save to VAMO', payload: `save:${[...f.results.keys()][0]}`,
  });
  assert.equal(f.tokens.size, 0);
});

Deno.test('falls back to plain text when Meta rejects a template', async () => {
  const f = fixture();
  f.blockTemplate();
  await f.send({ message: { text: reel } });
  assert.equal(f.sent.length, 3);
  assert.match(f.lastMessage()?.text ?? '', /Castello di Vezio\nVarenna, Italy/);
  assert.ok(f.lastMessage()?.text?.includes(mapsUrl));
  assert.match(f.lastMessage()?.text ?? '', /Connect VAMO: https:\/\//);
});

Deno.test('saves once and handles duplicate taps', async () => {
  const f = fixture();
  f.links.set(sender, user);
  await f.send({ message: { text: reel } });
  const payload = f.lastCard()?.buttons[1].payload;
  await f.send({ postback: { payload } });
  assert.equal(f.lastMessage()?.text, 'Saved to VAMO');
  await f.send({ postback: { payload } });
  assert.equal(f.lastMessage()?.text, 'Already saved to VAMO');
  assert.deepEqual([...f.saved], [[`${user}:${guess.place_id}`, {
    place_id: guess.place_id, name: guess.name, formatted_address: guess.formatted_address,
    latitude: guess.latitude, longitude: guess.longitude, rating: 4.73, photo_url: photoUrl, maps_url: mapsUrl,
  }]]);
});

Deno.test('rejects saving another sender’s place', async () => {
  const f = fixture();
  f.links.set(sender, user);
  f.links.set(other, 'another-user');
  await f.send({ message: { text: reel } });
  const payload = f.lastCard()?.buttons[1].payload;
  await f.send({ sender: { id: other }, postback: { payload } });
  assert.match(f.lastMessage()?.text ?? '', /place is unavailable/);
  assert.equal(f.saved.size, 0);
});

Deno.test('rejects saving without a current link', async () => {
  const f = fixture();
  await issueToken(f);
  await f.send({ postback: { payload: `save:${[...f.results.keys()][0]}` } });
  assert.match(f.lastMessage()?.text ?? '', /tap Connect VAMO/);
  assert.equal(f.saved.size, 0);
});

Deno.test('requires authentication and a well-formed link token', async () => {
  const f = fixture();
  assert.equal((await f.link(linkRequest('invalid', 'Bearer invalid'))).status, 401);
  assert.equal((await f.link(linkRequest('invalid'))).status, 400);
});

Deno.test('rejects an expired token', async () => {
  const f = fixture();
  const token = await issueToken(f);
  f.moveClock(15 * 60_000);
  assert.equal((await f.link(linkRequest(token))).status, 410);
  assert.equal(f.links.size, 0);
});

Deno.test('redeems a valid token, sends confirmation and the Save card', async () => {
  const f = fixture();
  const token = await issueToken(f);
  const response = await f.link(linkRequest(token));
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { ok: true });
  assert.equal(f.links.get(sender), user);
  assert.equal(f.tokens.get(await hashToken(token))?.used_at, start);
  assert.equal(f.sent.at(-2)?.message.text, 'Connected to VAMO. Tap Save on any place.');
  assert.equal(f.lastCard()?.buttons[1].payload, `save:${[...f.results.keys()][0]}`);
});

Deno.test('rejects a used token without sending a second confirmation', async () => {
  const f = fixture();
  const token = await issueToken(f);
  await f.link(linkRequest(token));
  const sent = f.sent.length;
  assert.equal((await f.link(linkRequest(token))).status, 410);
  assert.equal(f.sent.length, sent);
});

Deno.test('keeps a one-to-one link when the VAMO account is already connected', async () => {
  const f = fixture();
  f.links.set(other, user);
  const token = await issueToken(f);
  assert.equal((await f.link(linkRequest(token))).status, 400);
  assert.equal(f.links.get(other), user);
  assert.equal(f.tokens.get(await hashToken(token))?.used_at, undefined);
});

Deno.test('DELETE unlinks only the authenticated account', async () => {
  const f = fixture();
  f.links.set(sender, user);
  f.links.set(other, 'another-user');
  const response = await f.link(new Request(linkUrl, {
    method: 'DELETE', headers: { Authorization: 'Bearer mock-session' },
  }));
  assert.deepEqual(await response.json(), { ok: true });
  assert.deepEqual([...f.links], [[other, 'another-user']]);
});

Deno.test('replies with a friendly message on engine failure', async () => {
  const f = fixture();
  f.engine.status = 503;
  await f.send({ message: { text: reel } });
  assert.match(f.lastMessage()?.text ?? '', /couldn’t find the place right now/);
  assert.equal(f.results.size, 0);
});

Deno.test('does not publish a low-confidence result', async () => {
  const f = fixture();
  f.engine.guess = { ...guess, confidence_level: 'LOW' };
  await f.send({ message: { text: reel } });
  assert.match(f.lastMessage()?.text ?? '', /couldn’t identify the place confidently/);
  assert.equal(f.results.size, 0);
});
