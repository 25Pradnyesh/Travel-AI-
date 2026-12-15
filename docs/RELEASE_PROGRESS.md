# Release progress checkpoint

Resume from here. Scope and acceptance criteria: [LAUNCH_PLAN.md](LAUNCH_PLAN.md).

**Branch:** `ui-redesign` (PR 25Pradnyesh/Travel-AI-#1 into `main`) · **Updated:** 2026-12-15

## Done and verified

| Roadmap item | Commit | Verified by |
|---|---|---|
| B4 CI: engine, mobile, landing on push/PR | `2780c89`, `9e19c90` | Green GitHub Actions runs |
| Jest-expo replaces `run-tests.ts` | `9e19c90` | `npm test` 47/47 |
| B1 account deletion (Edge Function + Profile button) | `f58102b` | Code review, tsc; **not run against live Supabase** |
| B6 photo proxy: no disk cache, `Cache-Control` | `35a9637` | Engine pytest 342 passed |
| B2 privacy, terms, delete-account pages (draft text) | `4757c78` | `next build`, lint |
| Cloud Run deploy script with health gate + rollback; EAS env profiles | `57efb92` | `bash -n`, mocked checks; **never deployed** |
| UI: processing screen, nav theme, PosterCard, map recenter, paste feedback, save stamp | `9beb2b7`…`b10e6ad` | tsc, lint, web build, 108-button sweep, screenshots |

Load balancer: none in the repo. Cloud Run's built-in load balancing is the plan (`PRODUCTION.md`); nothing to verify until it is deployed.

## Blockers (need you)

1. **GCP project + Secret Manager secrets** to run `scripts/deploy/engine-cloudrun.sh staging`.
2. **Staging/production Supabase projects**, then `supabase db push` and `supabase functions deploy delete-account --no-verify-jwt`.
3. **EAS environments**: set `EXPO_PUBLIC_API_URL` (and Supabase public keys) for `preview` and `production`.
4. **Legal text review** and a real contact inbox (replace `support@example.com` in `landing/components/LegalPage.tsx`).
5. Decisions B5 (Instagram) and B7 (bundle ID); merge PR into `main` and protect `main`.
6. Sentry needs a DSN (B3); not started.
7. Home inspiration chips do nothing: remove them or make them filter Explore.

## Next actions (no credentials needed)

- Sentry wiring behind an env flag (B3), shared rate limiting (Phase 3), Expo SDK 58 upgrade.
- After blockers 1–3: deploy staging, smoke-test analyze → results → save → delete account on a preview APK.
