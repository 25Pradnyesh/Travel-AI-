# Release progress checkpoint

Resume from here. Scope and acceptance criteria: [LAUNCH_PLAN.md](LAUNCH_PLAN.md).

**Branches:** `ui-redesign` (app, engine, docs; PR 25Pradnyesh/Travel-AI-#1 into `main`) · `instagram-bot` (DM bot, from `ui-redesign`) · `vamo-website-deploy` (public website) · **Updated:** 2026-12-15 (fourth pass)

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
| Video path: frame text and speech reach the place lookup again; Gemini text and image checks run side by side; models preload in production | `5dea520` | Engine pytest; Austria Reel 53.7 s → 43.8 s |
| Bot chat preview on your computer (`preview.ts`, port 8787) | `instagram-bot`: `e34b419` | Browser: Reel → card with photo → Connect → Save → "Already saved" |
| Photos on every place card: Wikidata record fetched once, photos get twice the enrichment wait | `e66c342` | Engine pytest; photo lookups 3–6 s (were 3–10 s) |
| One engine process per Cloud Run instance (each holds ~0.9 GB of models; 4 overflowed 2 GiB) | `5366a22` | Measured memory per process |
| Web map: OpenStreetMap tiles (CARTO now watermarks keyless tiles); Android build without a Maps key shows a notice instead of a blank map | `23a6ea9` | Browser: 15/15 tiles; tsc |
| Places `auto`: Google Places as soon as billing is on, OpenStreetMap until then, no redeploy | `7845504` | Real key (billing off): one 403, then OpenStreetMap with photos |
| Same-name places pick the well-known one (Bali → Indonesia, Valencia → Spain) | `c262198` | Engine pytest 383; live lookups |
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

## Roadmap from here

Work runs in three lanes at once. Lane A is yours and is the critical path: nothing goes live until it's done. Lane B runs now, in parallel Claude sessions, without your accounts. Lane C starts as soon as Lane A unlocks it.

### Lane A: your accounts and decisions (critical path)

| # | Step | Unlocks |
|---|---|---|
| A1 | Enable Google Cloud billing; follow "After turning on Google Cloud billing" in `PRODUCTION.md` (Places API (New), Maps SDK for Android, Secret Manager secrets) | C1, the Android map |
| A2 | Create the Supabase staging project (Google + Apple sign-in, redirect `travelai://auth/callback`); run `supabase login` in your own terminal | C1, C2, C3 |
| A3 | Meta app for the bot: Instagram professional account, Instagram API with Instagram Login, the two messaging permissions, a tester account | C3 |
| A4 | Decide B5 (Instagram content: recommended caption-only at launch) and B7 (bundle ID before the first Play upload) | C4 |
| A5 | Legal review of privacy/terms and a real contact inbox; merge PR 1 into `main` and protect `main` | C5 (Meta App Review), C6 |
| A6 | EAS environments (`EXPO_PUBLIC_API_URL`, Supabase keys), Sentry DSNs | C2 |

### Lane B: built in parallel sessions, merged

| # | Task | Branch · commit | Verified | Not verified |
|---|---|---|---|---|
| B-1 | Bot one-command deploy (`scripts/deploy/bot-supabase.sh`) with a 4-check live smoke test | `claude/bot-deploy-kit-3a694b` · `cbf8475` (from `instagram-bot`) | 4/4 checks against the real handler locally; 26 Deno tests; `deno check` | Never run against a real Supabase project |
| B-2 | Story-sized (9:16) share card on result and place screens | `claude/share-card-58f19a` · `0d8aefd` | tsc, lint, 51 jest tests; looked at on web at phone size | Image share from a phone; web shares text only |
| B-3 | Share a Reel from Instagram's share menu straight into analysis (Android) | `claude/share-intent-072bc6` · `238750c` | tsc, lint, jest incl. link-extraction tests; intent filter in the manifest | On a device (needs an EAS build); iOS share extension needs an App Group first |
| B-4 | Merge B-2 and B-3 into `ui-redesign`, B-1 into `instagram-bot` | `ca55749`, `612ca8c` · `instagram-bot` `956438e` | Merged app: tsc, lint, 55 jest tests; bot: 26 Deno tests | Done |
| B-5 | Next, needs your choice first: privacy-safe analytics provider; caption-only mode behind a flag (after B5) | — | Waiting |

### Lane C: deploy, test, launch (after Lane A)

| # | Step | Needs | Done when |
|---|---|---|---|
| C1 | Engine to Cloud Run staging: `bash scripts/deploy/engine-cloudrun.sh staging` | A1 | `/livez` and `/health` OK; `/health` shows `active_places_provider` |
| C2 | `supabase db push`, deploy `delete-account`; EAS preview APK on staging | A2, A6, C1 | Analyze → results → save → stamp → delete account on a phone, with real Google sign-in; share a Reel from Instagram into VAMO; share a story card |
| C3 | Bot: run `bot-supabase.sh` (B-1), paste the callback URL into Meta, DM a Reel from the tester | A2, A3, C1 | 10 real Reels in a row: card → Connect → Save, each under 60 s |
| C4 | Accuracy benchmark (spends Gemini credits) and load test against staging | C1, your OK on cost | ≥ 95.7% accuracy; no 5xx besides 503 back-pressure |
| C5 | Meta App Review (privacy URL, data deletion URL, screencast) | A5, C3 | Approved |
| C6 | Closed beta: Play internal testing, TestFlight, waitlist invites in batches | C2, C4 | Crash-free ≥ 99%, analysis success ≥ 90%, no open P0/P1 for two weeks |
| C7 | Public launch: store listings, production deploys, staged rollout 10 → 50 → 100% | C6 | Live |

After launch: Expo SDK upgrade, monthly accuracy benchmark, archive `web/`, then decide on analytics, monetization or the Rust rewrite from real numbers.
