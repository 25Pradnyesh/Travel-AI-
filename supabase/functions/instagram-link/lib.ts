import { hashToken, linkTokenPattern } from '../_shared/instagram/crypto.ts';
import { saveButton, sendPlace, sendText } from '../_shared/instagram/send.ts';
import type { InstagramDatabase, InstagramMessaging } from '../_shared/instagram/types.ts';

interface Deps extends InstagramMessaging {
  db: InstagramDatabase;
  authenticate: (authorization: string) => Promise<string | null>;
  headers?: Record<string, string>;
  waitUntil?: (work: Promise<void>) => void;
  onError?: () => void;
}

export function createLinkHandler(deps: Deps): (request: Request) => Promise<Response> {
  const methods = 'POST, DELETE, OPTIONS';
  const headers = { ...deps.headers, 'Access-Control-Allow-Methods': methods };
  const json = (body: { ok: true } | { error: string }, status = 200) =>
    Response.json(body, { status, headers });

  return async (request) => {
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers });
    if (request.method !== 'POST' && request.method !== 'DELETE') {
      return Response.json({ error: 'Method not allowed.' }, {
        status: 405,
        headers: { ...headers, Allow: methods },
      });
    }

    const authorization = request.headers.get('Authorization');
    if (!authorization || !/^Bearer [^\s,]+$/i.test(authorization)) {
      return json({ error: 'Authentication required.' }, 401);
    }
    let userId: string | null;
    try {
      userId = await deps.authenticate(authorization);
    } catch {
      return json({ error: 'Authentication is unavailable. Please try again.' }, 503);
    }
    if (!userId) return json({ error: 'Authentication required.' }, 401);

    try {
      if (request.method === 'DELETE') {
        await deps.db.unlink(userId);
        return json({ ok: true });
      }

      const body: { token?: unknown } | null = await request.json().catch(() => null);
      if (typeof body?.token !== 'string' || !linkTokenPattern.test(body.token)) {
        return json({ error: 'Open a valid Connect VAMO link from Instagram.' }, 400);
      }

      const result = await deps.db.redeemToken(await hashToken(body.token), userId);
      if (result.status === 'expired') {
        return json({ error: 'This link has expired or was already used. Ask for a new link in Instagram.' }, 410);
      }
      if (result.status !== 'linked') {
        return json({ error: 'One of these accounts is already connected. Disconnect it first.' }, 400);
      }

      const notify = async () => {
        await sendText(deps, result.igsid, 'Connected to VAMO. Tap Save on any place.');
        if (!result.result_id) return;
        const place = await deps.db.getResult(result.igsid, result.result_id);
        if (place) {
          await sendPlace(deps, result.igsid, place, place.formatted_address ?? '', saveButton(result.result_id));
        }
      };
      const work = notify().catch(() => deps.onError?.());
      if (deps.waitUntil) deps.waitUntil(work);
      else await work;
      return json({ ok: true });
    } catch {
      deps.onError?.();
      return json({ error: 'Could not update your Instagram connection. Please try again.' }, 500);
    }
  };
}
