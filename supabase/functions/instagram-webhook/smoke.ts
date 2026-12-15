// Smoke test for a deployed webhook: Meta's verification handshake and signature checks.
// Needs IG_VERIFY_TOKEN and IG_APP_SECRET as set on the function. From the repo root:
//   npx -y deno@2 run --node-modules-dir=none --allow-net --allow-env supabase/functions/instagram-webhook/smoke.ts \
//     https://<project-ref>.supabase.co/functions/v1/instagram-webhook
import { signedEvent } from './harness.ts';

const url = Deno.args[0];
const verifyToken = Deno.env.get('IG_VERIFY_TOKEN');
const appSecret = Deno.env.get('IG_APP_SECRET');
if (!url || !verifyToken || !appSecret) {
  console.error('Usage: IG_VERIFY_TOKEN=... IG_APP_SECRET=... smoke.ts <webhook URL>');
  Deno.exit(2);
}

// Not a numeric Instagram-scoped id, so no real user can receive the bot's reply.
const SENDER = 'vamo-smoke-test-no-such-user';
const ACCOUNT = 'vamo-smoke-test-account';
let failed = 0;

async function check(name: string, run: () => Promise<[boolean, string]>) {
  const [ok, detail] = await run().catch((e): [boolean, string] => [false, String(e)]);
  if (!ok) failed++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}  (${detail})`);
}

function verify(token: string, challenge: string): Promise<Response> {
  const u = new URL(url);
  u.search = new URLSearchParams({ 'hub.mode': 'subscribe', 'hub.verify_token': token, 'hub.challenge': challenge }).toString();
  return fetch(u);
}

async function post(secret: string): Promise<Response> {
  const signed = await signedEvent(secret, ACCOUNT, {
    sender: { id: SENDER }, recipient: { id: ACCOUNT }, timestamp: Date.now(),
    message: { mid: `smoke-${crypto.randomUUID()}`, text: 'smoke test' },
  });
  return fetch(url, { method: 'POST', headers: signed.headers, body: await signed.text() });
}

await check('verification handshake returns the challenge', async () => {
  const challenge = crypto.randomUUID();
  const res = await verify(verifyToken, challenge);
  const body = await res.text();
  return [res.status === 200 && body === challenge, `HTTP ${res.status}`];
});
await check('wrong verify token is refused', async () => {
  const res = await verify(`${verifyToken}-wrong`, 'x');
  await res.body?.cancel();
  return [res.status === 403, `HTTP ${res.status}`];
});
await check('bad signature is refused', async () => {
  const res = await post(`${appSecret}-wrong`);
  await res.body?.cancel();
  return [res.status === 401, `HTTP ${res.status}`];
});
await check('signed event is accepted', async () => {
  const res = await post(appSecret);
  await res.body?.cancel();
  return [res.status === 200, `HTTP ${res.status}`];
});

console.log(`\nThe signed event came from ${SENDER}, which is not a real Instagram user, so the bot's reply is expected to fail` +
  ' at Instagram (one "Instagram webhook processing failed" warning in the function logs). No one was messaged.');
if (failed) {
  console.error(`${failed} check(s) failed.`);
  Deno.exit(1);
}
console.log('All 4 checks passed.');
