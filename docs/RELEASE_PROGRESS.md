# Release progress checkpoint

Resume from here. Scope and acceptance criteria: [LAUNCH_PLAN.md](LAUNCH_PLAN.md).

**Branches:** `ui-redesign` (app, engine, docs; PR 25Pradnyesh/Travel-AI-#1 into `main`) · `instagram-bot` (DM bot, from `ui-redesign`) · `vamo-website-deploy` (public website) · **Updated:** 2026-12-15 (third pass)

## Done and verified

| Roadmap item | Commit | Verified by |
|---|---|---|
| B4 CI: engine, mobile, landing on push/PR | `2780c89`, `9e19c90` | Green GitHub Actions runs |
| Jest-expo replaces `run-tests.ts` | `9e19c90` | `npm test` 47/47 |
| B1 account deletion (Edge Function + Profile button) | `f58102b` | Code review, tsc; **not run against live Supabase** |
| B6 photo proxy: no disk cache, `Cache-Control` | `35a9637` | Engine pytest 342 passed |
| B2 privacy, terms, delete-account pages (draft text) | `4757c78` | `next build`, lint |
| Cloud Run deploy script with health gate + rollback; EAS env profiles | `57efb92` | `bash -n`, mocked checks; **never deployed** |
| B3 Sentry: mobile (`EXPO_PUBLIC_SENTRY_DSN`) and engine (`SENTRY_DSN`), off unless configured | `f83746b`, `66937ee` | tsc, jest, engine tests with scrubbing test; **no DSN yet** |
| Phase 3 shared rate limit via Redis (`REDIS_URL`), fail-open | `3e9f58f` | Fake-Redis tests across two limiter instances |
| Phase 3 load-test script + runbook | `b94a0d6` | Offline tests; **not run against staging** |
| Phase 3B stamp passport (engagement loop) | `87ba790` | Web build screenshots, tsc, lint |
| Phase 3B Home: inert discovery chips removed | `a4ae0f9` | tsc, lint |
| Phase 3B roadmap stage | `6233099` | n/a |
| UI: processing screen, nav theme, PosterCard, map recenter, paste feedback, save stamp | `9beb2b7`…`b10e6ad` | tsc, lint, web build, 108-button sweep, screenshots |
| Login: no email in logs (Sentry breadcrumbs); tests for OAuth code exchange, raw-token rejection, provider errors | `ed886fd`, `40da8af` | jest 51/51; **live sign-in blocked: Supabase project gone (see blockers)** |
| Every suggested place gets its own Wikipedia/Commons photo (2.5 s budget inside the 4 s enrichment deadline) | `0821db9` | Engine pytest 360 passed |
| Demo places photo script (needs `APP_CONTACT`) | `33bb002` | Not run yet |
| Phase 3C Instagram DM bot: webhook, account link, retention-ready schema, app connect screen, web hand-off | `instagram-bot`: `3717cbd`, `aeb4d29` | 25 Deno handler tests + schema and migration run on real Postgres (PGlite): rate limit, tokens, conflicts, saves, RLS/grants; mobile tsc/lint/jest, landing build; **not deployed (no Supabase project, no Meta app)** |
| Processing screen: airplane-window dotted globe (551 KB H.264, `expo-video`) | `bb2b9fc` | Web build: plays, loops, muted, still under reduced motion; tsc, jest; **native playback not checked on a device** |
| Place matching: lakes/parks no longer filtered out, junk town matches dropped, hashtag clues cleaned, nearby clues back each other, grader checks the country | `129ebd1` | Engine pytest 369; same 13 bot trials: right place or area 11/11 (was 5), wrong 0 (was 4), missed 0 (was 2) |
| Website: sharp 2000 px hero photos with correct captions, video 8.8→2.5 MB, fonts 1.4 MB→160 KB, one clear "how it works" section | `vamo-website-deploy`: `2a22391`, `3dfbf8a` | `next build`; first view 10.5 MB → 1.3 MB; desktop and phone screenshots |

Load balancer: none in the repo. Cloud Run's built-in load balancing is the plan (`PRODUCTION.md`); nothing to verify until it is deployed.

## Blockers (need you)

1. **Supabase project.** The project in `mobile/.env.local` no longer exists (its domain does not resolve), so sign-in, sync and the bot cannot run anywhere. Create staging (and later a Pro production) project, enable Google and Apple sign-in with redirect `travelai://auth/callback`, then update `mobile/.env.local` and the EAS environments. The Supabase connector in Claude is signed in but exposes only documentation search; reconnect it with project access (or install the Supabase CLI and log in) so Claude can push migrations, deploy functions and read logs.
2. **GCP project + Secret Manager secrets** to run `scripts/deploy/engine-cloudrun.sh staging`.
3. **Meta app for the bot** (Phase 3C): Instagram professional account, app with Instagram API with Instagram Login, the two messaging permissions, then the five bot secrets.
4. **EAS environments**: `EXPO_PUBLIC_API_URL` and Supabase public keys for `preview` and `production`.
5. **Legal text review** and a real contact inbox (replace `support@example.com` in `landing/components/LegalPage.tsx`); Meta App Review needs both URLs.
6. Decisions B5 (Instagram: affects the app and the bot) and B7 (bundle ID); merge the PR into `main` and protect `main`.
7. Sentry DSNs and an optional Redis (`REDIS_URL`) for staging/production.
8. A contact for the Wikimedia User-Agent (`APP_CONTACT`, an email or URL) to run `scripts/add_demo_place_photos.py`.
9. Phase 3B research recruits (8–10 from the waitlist); Phase 3 accuracy benchmark spends Gemini credits, run it when you approve the cost.

## Next steps, in order

| # | Step | Owner | Needs |
|---|---|---|---|
| 1 | ~~Bot retention job (purge tokens, results > 30 days, stale rate rows), tested on Postgres~~ Done: `instagram-bot` `c437c5b` | Claude | — |
| 2 | Create Supabase staging, GCP project, Meta app; reconnect the Supabase connector with project access | You | ~1 day of account setup |
| 3 | Deploy staging: engine on Cloud Run, `supabase db push`, `delete-account` + bot functions, EAS preview build | Claude + You | step 2 |
| 4 | Smoke test on a preview APK: analyze → results → save → stamp → delete account; real Google sign-in | You + Claude | step 3 |
| 5 | Bot end-to-end with tester accounts, then submit Meta App Review | You + Claude | steps 3–4 |
| 6 | Merge `instagram-bot` into `ui-redesign`; ship `/connect-instagram` and the redesigned site from `vamo-website-deploy` | Claude | your OK |
| 7 | Phase 3B: story-sized share card, share-sheet entry (native build), privacy-safe analytics | Claude | analytics provider choice |
| 8 | Phase 4 closed beta on Play internal testing / TestFlight | You + Claude | gates of Phases 1–3B |
| 9 | Expo SDK 58 upgrade once stable | Claude | release |
