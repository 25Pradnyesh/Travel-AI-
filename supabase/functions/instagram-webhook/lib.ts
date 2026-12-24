import { createLinkToken, hashToken, verifySignature } from '../_shared/instagram/crypto.ts';
import { analyzeReel } from '../_shared/instagram/engine.ts';
import { saveButton, sendPlace, sendText } from '../_shared/instagram/send.ts';
import type { InstagramDatabase, InstagramMessaging, SaveResult } from '../_shared/instagram/types.ts';

interface Message {
  mid?: string;
  is_echo?: boolean;
  is_self?: boolean;
  is_deleted?: boolean;
  text?: string;
  attachments?: { type?: string; payload?: { url?: string } }[];
}

interface Event {
  sender?: { id?: string };
  recipient?: { id?: string };
  message?: Message;
  postback?: { mid?: string; payload?: string };
}

interface Deps extends InstagramMessaging {
  db: InstagramDatabase;
  now: () => number;
  waitUntil?: (work: Promise<void>) => void;
  onError?: () => void;
  verifyToken?: string;
  appSecret?: string;
  engineUrl: string;
  engineKey?: string;
  connectUrlBase: string;
}

// Only the kind and ID are kept: canonicalReel rebuilds the URL, so the host sent to the engine is fixed.
const reelPattern = /^(?:https?:\/\/)?(?:www\.|m\.)?instagram\.com\/(?:(?!share\/)[A-Za-z0-9._]+\/)?(reel|reels|p)\/([A-Za-z0-9_-]{3,100})\/?(?:[?#][^\s]*)?$/;
const savePattern = /^save:([a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12})$/i;
const attachmentTypes = new Set(['ig_reel', 'ig_post', 'share', 'reel']);
const promptForReel = 'Send me a Reel link or share a public Instagram Reel to find the place.';
const saveReplies: Record<SaveResult, string> = {
  saved: 'Saved to VAMO',
  duplicate: 'Already saved to VAMO',
  unlinked: 'Send me a Reel and tap Connect VAMO before saving a place.',
  missing: 'This place is unavailable. Send the Reel again to get a new Save button.',
};

function canonicalReel(candidate: unknown): string | null {
  const match = typeof candidate === 'string' && reelPattern.exec(candidate);
  return match ? `https://www.instagram.com/${match[1]}/${match[2]}/` : null;
}

export function extractReelUrl(message: Message): string | null {
  if (Array.isArray(message.attachments)) {
    for (const attachment of message.attachments) {
      if (!attachmentTypes.has(attachment?.type ?? '')) continue;
      const url = canonicalReel(attachment.payload?.url);
      if (url) return url;
    }
  }

  if (typeof message.text === 'string') {
    for (const word of message.text.split(/\s+/)) {
      const url = canonicalReel(word.replace(/^[<(\["']+|[>)\]"'.,!?]+$/g, ''));
      if (url) return url;
    }
  }
  return null;
}

async function processEvent(deps: Deps, event: Event, accountId?: string): Promise<void> {
  const igsid = event?.sender?.id;
  const message = event?.message;
  if (typeof igsid !== 'string' || !igsid || igsid === accountId || igsid === event.recipient?.id ||
    message?.is_echo || message?.is_self || message?.is_deleted) return;

  const mid = message?.mid ?? event.postback?.mid;
  if (mid) {
    try {
      if (!await deps.db.claimMessage(mid)) return;
    } catch {
      // A possible repeat reply is better than silence.
      deps.onError?.();
    }
  }

  if (event.postback) {
    const match = savePattern.exec(event.postback.payload ?? '');
    if (match) {
      let reply: string;
      try {
        reply = saveReplies[await deps.db.saveResult(igsid, match[1])];
      } catch {
        deps.onError?.();
        reply = 'I couldn’t save this place right now. Please try again.';
      }
      await sendText(deps, igsid, reply);
    }
    return;
  }

  if (!message) return;
  const reelUrl = extractReelUrl(message);
  if (!reelUrl) {
    await sendText(deps, igsid, promptForReel);
    return;
  }

  try {
    if (!await deps.db.takeAnalysisSlot(igsid)) {
      await sendText(deps, igsid, 'You’ve reached the hourly Reel limit. Try again in a little while.');
      return;
    }
    await sendText(deps, igsid, 'Finding the place...');
    const result = await analyzeReel(deps.fetch, deps.engineUrl, reelUrl, deps.engineKey);
    if (!result) {
      await sendText(deps, igsid, 'I couldn’t identify the place confidently. Try another public Reel.');
      return;
    }

    const { place, area } = result;
    const id = await deps.db.storeResult(igsid, place);
    if (await deps.db.isLinked(igsid)) {
      await sendPlace(deps, igsid, place, area, saveButton(id));
      return;
    }

    const token = createLinkToken();
    const url = new URL(`${deps.connectUrlBase.replace(/\/+$/, '')}/connect-instagram`);
    if (url.protocol !== 'https:') throw new Error('Invalid Instagram connect URL');
    url.searchParams.set('token', token);
    await deps.db.storeToken({
      token_hash: await hashToken(token),
      igsid,
      result_id: id,
      expires_at: new Date(deps.now() + 15 * 60_000).toISOString(),
    });
    await sendPlace(deps, igsid, place, area, { type: 'web_url', title: 'Connect VAMO', url: url.href });
  } catch {
    deps.onError?.();
    await sendText(deps, igsid, 'I couldn’t find the place right now. Check that the Reel is public or try again later.');
  }
}

async function processBody(deps: Deps, raw: ArrayBuffer): Promise<void> {
  const body: { entry?: { id?: string; messaging?: Event[] }[] } = JSON.parse(new TextDecoder().decode(raw));
  if (!Array.isArray(body?.entry)) return;

  const work = body.entry.flatMap((entry) => Array.isArray(entry?.messaging)
    ? entry.messaging.map((event: Event) => processEvent(deps, event, entry.id).catch(() => deps.onError?.()))
    : []);
  await Promise.all(work);
}

export function createWebhookHandler(deps: Deps): (request: Request) => Promise<Response> {
  return async (request) => {
    if (request.method === 'GET') {
      const params = new URL(request.url).searchParams;
      const challenge = params.get('hub.challenge');
      if (params.get('hub.mode') === 'subscribe' && deps.verifyToken &&
        params.get('hub.verify_token') === deps.verifyToken && challenge !== null) {
        return new Response(challenge, { headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
      }
      return new Response(null, { status: 403 });
    }
    if (request.method !== 'POST') {
      return new Response(null, { status: 405, headers: { Allow: 'GET, POST' } });
    }

    const raw = await request.arrayBuffer();
    if (!await verifySignature(raw, request.headers.get('X-Hub-Signature-256'), deps.appSecret)) {
      return new Response(null, { status: 401 });
    }

    const work = Promise.resolve().then(() => processBody(deps, raw)).catch(() => deps.onError?.());
    if (deps.waitUntil) deps.waitUntil(work);
    else await work;
    return new Response('OK');
  };
}
