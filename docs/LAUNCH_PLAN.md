# VAMO Launch Plan: from today to public release

> Written 2026-12-15. Builds on `docs/AUDIT_2026_12.md` (what's fixed and what's open), `docs/RELEASE_READINESS.md` (manual gates), `docs/PRODUCTION.md` (deploy commands) and `docs/BETA_TESTING.md` (beta metrics).
> **Owner key:** **You** = needs your accounts, money, legal call or a device · **Claude** = code/docs here · **Codex** = delegated or second-opinion work.

## 0. Scope decisions (read first)

These cut work that launch doesn't need. Overrule any of them if you disagree.

| Decision | Why |
|---|---|
| **The Travel AI 2.0 Rust rewrite is not part of launch.** | The Python engine handles beta and early public load. Scale by adding containers (each one takes 4 concurrent analyses). Revisit only if p95 latency or container cost hurts at real traffic. |
| **`web/` doesn't ship.** Archive it after launch. | The mobile app plus the landing site are the products. |
| **Android first, iOS right behind.** | Play internal testing is faster to iterate on. iOS needs Apple Sign-In, the account-deletion review and TestFlight, which run in parallel but gate later. |
| **No custom analytics.** Crash reporting plus the engine's existing observability logs only. | Analytics SDKs add privacy disclosures and consent work. Add them after launch, once there's a question they answer. |
| **Free at launch, no payments.** | Payments add store billing, tax and refunds. Monetization is a separate project. |

## 1. Launch blockers I found that no doc tracked yet

| # | Blocker | Why it blocks | Owner |
|---|---|---|---|
| B1 | **No in-app account deletion** | App Store guideline 5.1.1(v) requires it when an app has account sign-in; Google Play requires a deletion path (in-app plus a web URL). | Claude (Supabase function + Profile button) |
| B2 | **No privacy policy or terms** | Required by both store listings, the Google OAuth consent screen and Apple Sign-In. | You (legal text) + Claude (landing pages `/privacy`, `/terms`) |
| B3 | **No crash reporting** | You'd be blind during beta: Android Vitals alone misses JS errors. | Claude (Sentry free tier, mobile + engine) |
| B4 | **No CI** | Every check in the audit is manual today. | Claude (GitHub Actions) |
| B5 | **Instagram content rights** | The engine downloads public Reels with yt-dlp. Instagram's terms prohibit automated collection; the risks are a store-review rejection, a cease-and-desist, or blocking by Instagram. | **You decide** (see §4.3) |
| B6 | **Google Places caching** | The photo proxy caches photos for 7 days, but the Places terms limit caching. | Claude: switch to OSM/Wikimedia only (default already) or drop the photo disk cache when Google is on |
| B7 | **Bundle ID `com.travelai.mobile` vs brand VAMO** | IDs are permanent once published. | **You decide** before the first Play upload |

## 2. Phases

Each phase has an exit gate. Don't start the next phase until the gate passes.

### Phase 1: Production foundations (week 1–2)

| Task | Owner | Done when |
|---|---|---|
| Merge PR 1 into `main`; protect `main` (PR + CI required) | You | `main` = current `ui-redesign` |
| CI: engine pytest, mobile tsc/lint/contract tests, landing build on every PR | Claude | Green check on the PR |
| Replace the broken `mobile/lib/supabase/__tests__/run-tests.ts` with jest-expo | Claude/Codex | Runs in CI |
| Separate **staging** and **production** Supabase projects; apply all migrations (incl. `20261214000000_profiles_auto_provision.sql`) | You (create projects) + Claude (migration script) | `supabase db push` clean on both |
| Deploy the engine to **staging** (Cloud Run recommended in `PRODUCTION.md`): `APP_CONTACT`, `ALLOWED_ORIGINS`, keys from Secret Manager, `TRUSTED_PROXY_HOPS=1`, min instances 1 (avoids model cold start) | You (GCP account) + Claude (deploy script) | `GET /livez` and `/health` OK on the staging URL |
| Rotate Gemini and Places keys if any old image with `engine/.env` was pushed | You | New keys in Secret Manager only |
| EAS: `preview` → staging API URL, `production` → prod API URL (`EXPO_PUBLIC_API_URL`) | Claude (eas.json) + You (EAS secrets) | A preview build reaches staging |
| Sentry for mobile + engine (B3) | Claude | A test crash shows up in Sentry |

**Gate:** CI green on `main`; staging engine + staging Supabase + a preview APK work end to end.

### Phase 2: Compliance & data (week 2–3), runs alongside Phase 1

| Task | Owner | Done when |
|---|---|---|
| Account deletion (B1): Profile → "Delete account" → confirm → Supabase Edge Function deletes the `auth.users` row (cascade removes `profiles`, `analyses`, `analysis_places`, `saved_places`) → local cache cleared | Claude | Deleting a test account leaves zero rows (SQL check in CI) |
| Web deletion URL for Play (form on landing that emails a deletion link) | Claude | Linked in the Play listing |
| Privacy policy + terms (B2), hosted at `vamo…/privacy` and `/terms`, linked from login and profile | You (text) + Claude (pages, links) | Live URLs |
| Store data-safety forms (Play Data safety, Apple privacy nutrition label) from the §3 inventory | You | Submitted |
| Decide B5 (Instagram) and B7 (bundle ID) | You | Written in `docs/DECISIONS.md` |
| Waitlist: double opt-in, or keep single opt-in with an unsubscribe link in every email | You (email provider) + Claude | Decision recorded |

**Gate:** all store compliance items exist; deletion verified.

### Phase 3: Hardening & load (week 3–4)

| Task | Owner | Done when |
|---|---|---|
| Re-run the 61-case accuracy benchmark against staging; regenerate `latest.json` | Claude | ≥ 95.7% (the documented baseline) |
| Load test staging: 20 concurrent `/analyze` requests, caption path and full multimodal path | Claude | No 5xx besides deliberate 503 back-pressure; p95 recorded |
| Size production: instances × 4 concurrent slots; set Cloud Run max instances as a cost cap | You + Claude | Budget alert set |
| Shared rate limit across instances (Redis/Memorystore or Upstash) | Claude | Limits hold across 2+ instances |
| Expo SDK 58 upgrade (clears the last 6 npm advisories) | Claude/Codex | Builds + tests green |
| Codex security pass on the full diff since the audit | Codex | No high findings open |

**Gate:** accuracy holds, load test passes, cost cap set.

### Phase 3B: Experience redesign (week 3–5), runs alongside Phase 3

The audience is 16–60, but the design target is **Gen Z, 16–35**. Older users must still find it clear and readable, but they don't set the visual tone. The closed beta (Phase 4) tests this redesign, not the current UI.

**What we design around (user psychology)**

| Insight | What it means for VAMO |
|---|---|
| Gen Z discovers travel on Reels and TikTok, then forgets the saved post. | The core promise is "the place from that Reel, found, in seconds". Make that the first thing every screen reinforces. |
| Attention is earned in the first seconds; friction before value loses people. | Value before sign-up: guests run an analysis and see results first. Ask for an account only when they save or sync. No forced onboarding carousel. |
| Visual-first, skim-first reading. | Photo-led screens, one main action per screen, short copy, progress you can see (the processing stages). |
| Identity and sharing drive engagement more than features. | Shareable output: a story-sized card of the found place and the save stamp, so the app spreads through the same feeds it reads. |
| Collecting is motivating; pressure isn't. Gen Z is quick to spot dark patterns. | Engagement loop = a **stamp passport** that grows with each saved place (countries, regions, firsts). **No** streaks that punish missed days, fake urgency or guilt-trip notifications. |
| Trust is fragile: they check whether an app is "real". | Show confidence and sources plainly ("Verified", "Best guess"), make the AI's uncertainty honest, and make undo, delete and privacy settings easy to find. |
| 36–60 users value clarity and legibility. | Respect system text size (up to 200%), 4.5:1 contrast, 44 pt touch targets, plain labels next to icons, no gesture-only actions. |
| 16–17-year-olds are minors in many regions. | No ad tracking or profiling, age-appropriate store rating, privacy-by-default settings, data minimisation (§3). |

**Tasks**

| Task | Owner | Done when |
|---|---|---|
| Research: 8–10 short interviews and 5 usability sessions (at least 6 aged 16–24, 3 aged 25–35, 2 aged 36–60) on the current app | You (recruit from the waitlist) + Claude (script, synthesis) | A findings doc in `docs/research/` with the top 5 problems ranked |
| Journey map: Reel seen → share or paste into VAMO → result → save/share → plan → come back. Mark drop-off points | Claude | Map with one fix per drop-off |
| Design system refresh: type scale, colour, motion rules, glass used consistently (Profile and Login move onto `GlassView`) | Claude + Impeccable skill | `DESIGN.md` updated; every screen uses shared components |
| Redesign the core flow: share-sheet entry (Android share intent / iOS share extension), analyze, processing, results, place, map | Claude/Codex | Time from share to result ≤ 3 taps; usability task success ≥ 90% |
| Engagement loop: stamp passport screen, story-sized share card, gentle return triggers (e.g. "3 places saved in Kyoto, plan a day?") with opt-in notifications only | Claude | Each loop has an off switch; no notification without opt-in |
| Empty, error and offline states written in VAMO's voice | Claude | Every state has a next step; no dead ends |
| Accessibility and older-user pass: dynamic type at 200%, screen reader on the core flow, contrast audit | Claude + Codex | Zero blocking issues in the audit |
| Analytics events (privacy-safe, no ad IDs): first analysis, result viewed, save, share, return within 7 days | Claude | Events in a dashboard before the beta starts |

**Gate:** usability task success ≥ 90%; median time from share to result ≤ 30 s; in the closed beta, ≥ 40% of new users save or share a place in their first session and D7 return ≥ 20%. These are starting targets; reset them once real beta numbers exist.

### Phase 3C: Instagram DM bot (week 3–5), runs alongside Phase 3B

Users send the VAMO Instagram account a Reel and get the place back in the chat, with **Connect VAMO** (link their account once) and then **Save to VAMO**. Built and tested on branch `instagram-bot` (see `supabase/functions/instagram-webhook/README.md`). It uses the same engine path as the app, so the B5 decision (§4.3) applies to it too.

| Task | Owner | Done when |
|---|---|---|
| Webhook + link Edge Functions, migration, app connect screen, web hand-off page | Claude/Codex | Done: 26 Deno tests incl. a real-Postgres run of the migration |
| Retention: purge used/expired link tokens, bot results after 30 days, stale rate-limit rows | Claude | Scheduled job in a migration, tested on Postgres |
| Meta setup: Instagram professional account, Meta app (Instagram API with Instagram Login), `instagram_business_basic` + `instagram_business_manage_messages`, webhook URL + verify token | You | Webhook verified in the Meta dashboard |
| Deploy: `supabase db push`; deploy `instagram-webhook` (`--no-verify-jwt`) and `instagram-link`; set `IG_APP_SECRET`, `IG_ACCESS_TOKEN`, `IG_VERIFY_TOKEN`, `ENGINE_URL`, `ENGINE_BOT_KEY`, `CONNECT_URL_BASE` | You (secrets) + Claude | Functions live on staging |
| Ship `/connect-instagram` on the public site (it is in `landing/` on branch `instagram-bot`; the deployed site is branch `vamo-website-deploy`) | Claude | `CONNECT_URL_BASE` page opens the app |
| End-to-end with tester accounts: DM a Reel → card → Connect → sign in → Save → place appears in Saved | You + Claude | 10 real Reels in a row without an error |
| Meta App Review (needed before anyone outside the app's testers can use it): privacy policy URL, data deletion URL, screencast | You | Approved |

**Gate:** a tester's Reel becomes a saved place in under 60 s, and Meta App Review is approved.

### Phase 4: Closed beta (week 6–8)

| Task | Owner | Done when |
|---|---|---|
| Play **internal testing** (≤ 100 testers), then **closed testing**; iOS **TestFlight** | You | Builds live |
| Invite from the waitlist in batches of 20–50 | You | |
| Run the `BETA_TESTING.md` metrics weekly: analysis success rate, p95 latency, crash-free sessions, P0/P1 bug count | Claude (report script) + You | Weekly numbers |
| Two-device sync and physical-device checks from `RELEASE_READINESS.md` | You | Checked off |
| Fix P0/P1 bugs; P2s get scheduled | Claude/Codex | |

**Gate:** crash-free sessions ≥ 99%, analysis success ≥ 90% on real reels, zero open P0/P1, two weeks stable.

### Phase 5: Public launch (week 9)

| Task | Owner |
|---|---|
| Store listings: screenshots (`scripts/generate_screenshots.py`), description, category, content rating | You + Claude |
| Production deploy: engine prod, Supabase prod, EAS production builds | You + Claude |
| Staged rollout on Play: 10% → 50% → 100% over a week; watch Sentry and `/health` | You |
| Landing: swap waitlist CTA for store badges; email the waitlist | You + Claude |
| On-call runbook (§5) printed and tested once | You |

### Phase 6: After launch (ongoing)

Weekly dependency and security check (Codex), monthly accuracy benchmark, archive `web/`, then decide whether the Rust migration, analytics or monetization is worth it, based on real numbers.

## 3. Data handling

### 3.1 Inventory: what we hold, where, for how long

| Data | Where | Personal? | Retention | Who can read it |
|---|---|---|---|---|
| Reel video, audio, frames | Engine disk (`engine/assets/downloads`, `/frames`) | No (third-party content) | Deleted at the end of each request | Engine process only |
| Reel URL submitted | Engine logs (redacted by `sanitize_url`), Supabase `analyses.reel_url` for signed-in users | Linked to the user when signed in | Until the user deletes it or their account | The user (RLS) |
| Analysis results (destination, places, travel intelligence) | Supabase `analyses`, `analysis_places`; device AsyncStorage | Linked to the user | Same as above | The user (RLS) |
| Saved places (bookmarks) | Supabase `saved_places`; AsyncStorage for guests | Linked to the user | Same as above | The user (RLS) |
| Profile (display name, avatar URL) | Supabase `profiles` (from OAuth metadata) | Yes | Until account deletion | The user (RLS) |
| Email, OAuth identity | Supabase Auth (`auth.users`) | Yes | Until account deletion | Supabase/service role only |
| Waitlist emails | Supabase `waitlist_signups` | Yes | Until launch email + 90 days, or unsubscribe | Service role only (RLS blocks clients) |
| Geocoding / POI / weather caches | Engine disk caches (`assets/cache/nominatim`, `overpass`, `weather`) | No | Rebuildable; container disk is ephemeral | Engine only |
| IP addresses | Engine in-memory rate limiter; Cloud Run request logs | Yes (IP) | Memory: 24 h window; logs: set 30-day retention | You (GCP project) |
| Crash reports | Sentry | Device info; scrub user IDs/emails | 90 days (Sentry default plan) | You |

### 3.2 Rules

1. **Never store reel media.** It's already ephemeral; keep it that way (it's also the strongest position on B5).
2. **RLS on every user table.** Already true; CI keeps the contract tests (`test_v2_supabase_schema.py`) green.
3. **Service-role key only on servers** (landing API route, Edge Functions), never in the mobile bundle. Mobile uses the publishable key.
4. **Secrets live in Secret Manager / EAS secrets**, never `.env` files in images (`.dockerignore` now enforces this).
5. **Deletion is real deletion:** account deletion cascades, and backups expire under Supabase's retention (state this in the privacy policy).
6. **Logs carry no tokens, keys or full emails.** The OAuth URL logging was removed in the audit pass. Add a Sentry `beforeSend` scrubber.
7. **Backups:** Supabase daily backups (Pro plan) or a weekly `pg_dump` to cloud storage; test one restore before launch. `scripts/backup-waitlist.ps1` covers the waitlist only.

### 3.3 Guest → signed-in

Guests keep everything on the device. On sign-in, the pending save resumes (`executePendingSaveAction`) and cloud data becomes the source of truth. On sign-out or an account switch, the local cache is cleared (now bound to the account, after fix C2).

## 4. Decisions only you can make

1. **Supabase plan.** Free tier pauses after a week of inactivity and has no daily backups → **Pro** for production.
2. **Engine hosting budget.** Cloud Run with min instances 1 and ~2 GB RAM per instance (Whisper + EasyOCR) is the main fixed cost. Set a budget alert.
3. **Instagram (B5).** Options: (a) launch as is and accept the risk, (b) caption-only mode (use the post's public metadata, no video download), which also makes the fast path faster, (c) ask users to share a screen recording or upload instead. **My recommendation: (b) at launch, keep (a) behind a server flag.** It removes the riskiest part, and the caption early-exit already resolves many reels.
4. **Bundle ID (B7)** and app name on the stores.
5. **Legal text** for the privacy policy and terms (a generator works for a first version; get a lawyer's review before scaling).

## 5. Operations runbook (minimum)

| Signal | Where | Action |
|---|---|---|
| `/health` → `degraded` | Uptime check (Cloud Monitoring, free) | Check `reachability` fields; OSM/Open-Meteo outages are upstream, so wait; config errors → redeploy |
| 5xx spike or p95 > 30 s | Cloud Run metrics | Scale max instances; check Gemini quota (`/health` → `gemini.quota_exhausted`) |
| Crash spike | Sentry alert | Halt the Play staged rollout; hotfix via EAS Update for JS-only fixes |
| Leaked key | Anyone | Rotate in Secret Manager → redeploy; `mask_secret` keeps keys out of logs |
| Bad deploy | Cloud Run | Roll back to the previous revision (one command) |

## 6. Rough timeline

| Week | Phase |
|---|---|
| 1–2 | Phase 1 foundations + Phase 2 compliance (parallel) |
| 3–4 | Phase 3 hardening & load |
| 3–5 | Phase 3B experience redesign (parallel with Phase 3) |
| 3–5 | Phase 3C Instagram bot (parallel; public use waits on Meta App Review) |
| 6–8 | Phase 4 closed beta (on the redesigned UI) |
| 9 | Phase 5 public launch (staged rollout) |

The fastest path depends on two things only you control: B5 (the Instagram decision) and getting the store and cloud accounts set up.
