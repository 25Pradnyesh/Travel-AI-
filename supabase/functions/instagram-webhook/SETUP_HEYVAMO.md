# Turn @heyvamo into the bot

Steps only the account owner can do. Checked against Meta's docs on 24 December 2026. Meta renames menus often, so if a label differs, look for the closest one.

Never paste a password, app secret or token into a chat. They go only into Meta's pages and your own terminal.

Once the bot is on, it answers **every** DM to @heyvamo, including a plain "hey" or a message from a brand.

## A. Instagram app, signed in as @heyvamo

1. **Settings > Account type and tools > Switch to professional account**. Choose **Business**. (Creator also works, but Meta asks Creator accounts for an extra step first.) It is free, and no Facebook Page is needed.
2. Check that the account is **public**.
3. **Settings > Messages and story replies > Message controls > Connected tools**: turn on **Allow access to messages**.

## B. Meta app, on a computer

4. Open [developers.facebook.com/apps](https://developers.facebook.com/apps), sign in with your Facebook account and register as a developer if asked.
5. **Create App**. Name it `VAMO bot` (avoid "Instagram" in the name) and enter your contact email.
6. For the use case, pick the one about Instagram messaging if you see it. Otherwise pick **Other**, then the **Business** app type. When asked about a business portfolio, choose to connect one later.
7. In the dashboard, find **Instagram** and click **Set up**. Open **API setup with Instagram login**. If only a Facebook Login version is offered, stop there: this bot needs the Instagram login version.
8. Under permissions, make sure these two are added: `instagram_business_basic` and `instagram_business_manage_messages`.
9. Click **Add account**, sign in as @heyvamo and allow access. Then click **Generate token**. The token lasts 60 days.

Keep this page open. The deploy needs the token and the **Instagram app secret** shown on it.

## C. Tester account

10. In the dashboard, open **App roles > Roles > Add people > Instagram Tester** and enter a second Instagram account, such as your personal one.
11. Signed in as that second account, accept under **Settings > Apps and websites > Tester invites**.

## D. Deploy

Do this after the engine has a public HTTPS address. Open **Git Bash** in the repo folder and paste this block. It asks for each secret without showing it on screen or saving it in the shell history.

```bash
read -rsp 'Instagram app secret: ' IG_APP_SECRET; echo
read -rsp 'Instagram token: ' IG_ACCESS_TOKEN; echo
read -rsp 'Engine bot key (same as ENGINE_BOT_KEY in engine/.env): ' ENGINE_BOT_KEY; echo
read -rp 'Engine https address: ' ENGINE_URL
IG_VERIFY_TOKEN=$(openssl rand -hex 16); echo "Verify token for step 12: $IG_VERIFY_TOKEN"
export IG_APP_SECRET IG_ACCESS_TOKEN ENGINE_BOT_KEY ENGINE_URL IG_VERIFY_TOKEN
export SUPABASE_PROJECT_REF=imultxhftotsxrhtuzzy CONNECT_URL_BASE=https://vamo-xi.vercel.app
bash scripts/deploy/bot-supabase.sh
```

12. Back on **API setup with Instagram login**, under webhooks, click **Configure**. Enter the callback URL the script printed and the verify token, then **Save**.
13. Subscribe to `messages` and `messaging_postbacks`, and check that the webhook switch beside @heyvamo is on.
14. From the tester account, share a public Reel to @heyvamo.

## If no reply arrives

- **Supabase shows `401` for `instagram-webhook`:** wrong secret. Meta's docs don't say which one signs these events. Deploy again with the secret from **App settings > Basic** instead of the Instagram app secret. The smoke test can't catch this, because it signs with whichever secret you gave.
- **Supabase shows no request at all:** check steps 3 and 13 and that the tester accepted the invite. Meta also says an app must be published to receive some notifications. To publish, use `https://vamo-xi.vercel.app/privacy` as the privacy policy and `https://vamo-xi.vercel.app/delete-account` for data deletion.
- **"I couldn't find the place right now":** the engine is off or its address changed. Set the new one with `npx supabase secrets set ENGINE_URL=https://... --project-ref imultxhftotsxrhtuzzy`.

## Every 60 days

Generate a new token (step 9), then replace `IG_ACCESS_TOKEN` in the Supabase dashboard under **Edge Functions > Secrets**. The bot does not renew it by itself and goes silent when it expires.

## Later: open it to everyone

Until this is done, expect replies only for people with a role on the app.

15. Move the engine off your computer to a host that is always on.
16. In the dashboard, set the app icon, privacy policy, data deletion address and category, then publish the app.
17. Test from an account with no role. Meta says an app that serves only your own account needs just Standard Access. If messages from the public still don't arrive, request Advanced Access for `instagram_business_manage_messages`. That needs App Review (a screen recording of the bot working) and Business Verification.
18. Say in the @heyvamo bio that replies are automated. Meta recommends it, and some places require it by law.

Sources: [create the app](https://developers.facebook.com/docs/instagram-platform/instagram-api-with-instagram-login/create-a-meta-app-with-instagram), [messaging](https://developers.facebook.com/docs/instagram-platform/instagram-api-with-instagram-login/messaging-api), [webhooks](https://developers.facebook.com/docs/instagram-platform/webhooks), [access levels](https://developers.facebook.com/docs/instagram-platform/overview), [App Review](https://developers.facebook.com/docs/instagram-platform/app-review). Meta's pages did not give the menu paths in steps 1, 10 and 11; those come from third-party guides and general knowledge.
