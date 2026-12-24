# VAMO Instagram DM bot

## Deploy

Create these first: a Supabase project (run `npx supabase login` once on your computer), a Meta app set up as in [Meta setup](#meta-setup), and a public HTTPS engine URL (`scripts/deploy/engine-cloudrun.sh`). Then, from the repo root:

```bash
SUPABASE_PROJECT_REF=<project-ref> SUPABASE_DB_PASSWORD=<db-password> \
IG_VERIFY_TOKEN=<token you choose> IG_APP_SECRET=<meta app secret> IG_ACCESS_TOKEN=<instagram token> \
ENGINE_URL=https://<engine> ENGINE_BOT_KEY=<same key as the engine> CONNECT_URL_BASE=https://vamo.travel \
bash scripts/deploy/bot-supabase.sh
```

The script checks that the engine answers `/livez`, applies the migrations, sets the six secrets, deploys both functions and runs `smoke.ts` against the live webhook: the verification handshake, a wrong token, a bad signature and a signed test event. The test event comes from a sender that does not exist, so its reply fails at Instagram and nobody is messaged.

Then, in order:

1. In the Meta dashboard, paste the callback URL the script prints and your `IG_VERIFY_TOKEN`, and verify.
2. Subscribe to `messages` and `messaging_postbacks`.
3. DM the VAMO account a public Reel from a tester account (see [Test with an Instagram tester](#test-with-an-instagram-tester)).

## Meta setup

For the click-by-click version for @heyvamo, see [SETUP_HEYVAMO.md](SETUP_HEYVAMO.md).

1. Use the VAMO Instagram Business or Creator account. Allow connected tools to access messages in the account’s Instagram message settings.
2. In the Meta app dashboard, set up **Instagram API with Instagram Login**. Authorize the professional account with `instagram_business_basic` and `instagram_business_manage_messages`. Use its Instagram user access token with `graph.instagram.com`.
3. After deploying the webhook, register `https://<project-ref>.supabase.co/functions/v1/instagram-webhook` as the callback URL. Use the same verification token in the Meta dashboard and `IG_VERIFY_TOKEN`.
4. Subscribe to `messages` and `messaging_postbacks` on the Instagram webhook object. Enable the subscription for the VAMO professional account as well, using its `/{ig-user-id}/subscribed_apps` endpoint if required by the dashboard flow.
5. While the Meta app is in development, use accounts with the required app roles. Complete App Review and obtain the required access for public users before taking the app live.

[Meta Instagram Messaging documentation](https://developers.facebook.com/documentation/business-messaging/instagram-messaging) · [Instagram webhook fields](https://developers.facebook.com/docs/graph-api/webhooks/reference/instagram/)

## Edge Function configuration

Set these values in the Supabase Edge Function Secrets dashboard.

| Variable | Value |
| --- | --- |
| `IG_VERIFY_TOKEN` | A verification token you choose and also enter in Meta’s webhook settings |
| `IG_APP_SECRET` | The Meta app secret for webhook HMAC verification |
| `IG_ACCESS_TOKEN` | The VAMO professional account’s Instagram user access token. Keep it current. |
| `ENGINE_URL` | The public HTTPS base URL of the FastAPI engine. The bot appends `/analyze`. |
| `ENGINE_BOT_KEY` | A long random key (`openssl rand -hex 32`), set to the same value on the engine. It exempts the bot from the engine's per-address limits, since all bot users share a few addresses. Each sender still gets 10 Reels an hour. |
| `CONNECT_URL_BASE` | The public HTTPS base URL of the landing site, such as `https://vamo.travel` |

Supabase supplies `SUPABASE_URL`, `SUPABASE_ANON_KEY`, and `SUPABASE_SERVICE_ROLE_KEY`. Configure any hosting request logs to redact the `token` query parameter on `/connect-instagram`. The handoff page keeps it in browser memory after removing it from the address bar.

From the linked Supabase project root, apply the migration and deploy both functions.

```sh
supabase db push --linked
supabase functions deploy instagram-webhook --no-verify-jwt
supabase functions deploy instagram-link --no-verify-jwt
```

The webhook authenticates requests with Meta’s HMAC signature. Like `delete-account`, `instagram-link` authenticates the caller inside the function with Supabase Auth `getUser()`.

## Preview locally

Before there is a Meta app or a Supabase project, try the bot in a chat page on your computer. Start the engine on port 8000, then from the repo root:

```bash
npx -y deno@2 run --node-modules-dir=none --allow-net --allow-env supabase/functions/instagram-webhook/preview.ts
```

Open http://localhost:8787 and paste a public Reel link. Replies come from the real webhook and Connect code and the local engine. Instagram's Send API and the database are stand-ins, and saved places are kept in memory until you stop the preview. **New user** starts over as someone who hasn't connected VAMO. Each user gets 10 Reels an hour, as in production.

## Test with an Instagram tester

1. Add an Instagram tester or other eligible app-role account in the Meta dashboard and have them accept the invitation. Use that account to DM VAMO a public Reel. Test both sharing from Instagram and pasting a canonical Reel link.
2. Check for the progress message and a place card with a Maps button. The card includes an image when the engine returns a public HTTPS photo URL.
3. Tap **Connect VAMO** on a device with the app installed. Start signed out to verify that sign-in resumes the connection. The DM thread should receive a confirmation and a fresh copy of the original place card with **Save to VAMO**.
4. Tap **Save to VAMO** twice. Confirm that the place appears once in Saved in the app and that the second tap says it is already saved. DM another Reel to verify that its card goes straight to Save.
5. In Profile, tap **Disconnect**. The next place card should offer Connect again. A previously redeemed Connect link should report that it has already been used.
6. If an Instagram share supplies a CDN or other unsupported URL, paste the Reel’s public Instagram permalink into the chat.

Run the mocked, offline checks locally.

```sh
npx -y deno@2 test --node-modules-dir=none --allow-env --allow-read supabase/functions/
```

## Retention

Migration `20261216000100_instagram_retention.sql` schedules `public.instagram_purge_expired()` daily at 03:17 UTC with Supabase Cron (`pg_cron`). It deletes used or expired link tokens, bot results older than 30 days (older Save buttons then reply "send the Reel again") rate-limit rows older than a day, and handled message IDs older than 3 days (kept so a message Meta delivers twice is answered once). App saved places are never touched. Check the job with `SELECT * FROM cron.job WHERE jobname = 'instagram-purge-expired';`.
