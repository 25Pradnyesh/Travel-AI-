import { instagramDb, waitUntil } from '../_shared/instagram/runtime.ts';
import { createWebhookHandler } from './lib.ts';

Deno.serve(createWebhookHandler({
  db: instagramDb,
  fetch,
  now: Date.now,
  waitUntil,
  onError: () => console.warn('Instagram webhook processing failed'),
  verifyToken: Deno.env.get('IG_VERIFY_TOKEN'),
  appSecret: Deno.env.get('IG_APP_SECRET'),
  accessToken: Deno.env.get('IG_ACCESS_TOKEN'),
  engineUrl: Deno.env.get('ENGINE_URL') ?? '',
  engineKey: Deno.env.get('ENGINE_BOT_KEY'),
  connectUrlBase: Deno.env.get('CONNECT_URL_BASE') ?? '',
}));
