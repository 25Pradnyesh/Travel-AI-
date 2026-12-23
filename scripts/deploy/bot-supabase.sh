#!/usr/bin/env bash
set -euo pipefail

# Deploys the Instagram DM bot (two Edge Functions and their migrations) to a Supabase project, then
# smoke-tests the live webhook. Run from anywhere:
#   SUPABASE_PROJECT_REF=... IG_VERIFY_TOKEN=... IG_APP_SECRET=... IG_ACCESS_TOKEN=... \
#   ENGINE_URL=https://... ENGINE_BOT_KEY=... CONNECT_URL_BASE=https://... bash scripts/deploy/bot-supabase.sh
# Set SUPABASE_DB_PASSWORD too, or the Supabase CLI asks for the database password.

secrets=(IG_VERIFY_TOKEN IG_APP_SECRET IG_ACCESS_TOKEN ENGINE_URL ENGINE_BOT_KEY CONNECT_URL_BASE)
for name in SUPABASE_PROJECT_REF "${secrets[@]}"; do
  if [[ -z ${!name:-} ]]; then
    printf 'Set %s. See supabase/functions/instagram-webhook/README.md.\n' "$name" >&2
    exit 2
  fi
done
for name in ENGINE_URL CONNECT_URL_BASE; do
  if [[ ${!name} != https://* ]]; then
    printf '%s must be a public https:// URL.\n' "$name" >&2
    exit 2
  fi
done

for command in npx curl; do
  if ! command -v "$command" >/dev/null; then
    printf '%s is required.\n' "$command" >&2
    exit 2
  fi
done

ref=$SUPABASE_PROJECT_REF
supabase() { npx -y supabase@latest "$@"; }
deno() { npx -y deno@2 "$@"; }

if ! curl --fail --silent --show-error --retry 3 --max-time 20 "${ENGINE_URL%/}/livez" >/dev/null; then
  printf 'The engine does not answer %s/livez. Deploy it first (scripts/deploy/engine-cloudrun.sh).\n' "${ENGINE_URL%/}" >&2
  exit 1
fi

if ! supabase projects list >/dev/null 2>&1; then
  printf 'The Supabase CLI is not logged in. Run "npx supabase login" yourself, then run this again.\n' >&2
  exit 1
fi

cd -- "$(dirname -- "${BASH_SOURCE[0]}")/../.."
supabase link --project-ref "$ref"
# Newer CLIs push to the local database unless told otherwise.
supabase db push --linked

# Secrets go through a private temp file so their values never reach the terminal or the process list.
env_file=$(umask 077 && mktemp)
trap 'rm -f -- "$env_file"' EXIT
for name in "${secrets[@]}"; do
  printf '%s=%s\n' "$name" "${!name}" >>"$env_file"
done
supabase secrets set --project-ref "$ref" --env-file "$env_file" >/dev/null
rm -f -- "$env_file"
printf 'Set secrets: %s\n' "${secrets[*]}"

for function in instagram-webhook instagram-link; do
  supabase functions deploy "$function" --project-ref "$ref" --no-verify-jwt
done

webhook_url="https://$ref.supabase.co/functions/v1/instagram-webhook"
if ! deno run --node-modules-dir=none --allow-net --allow-env supabase/functions/instagram-webhook/smoke.ts "$webhook_url"; then
  printf 'Smoke test failed. Re-run it alone with:\n  npx -y deno@2 run --node-modules-dir=none --allow-net --allow-env supabase/functions/instagram-webhook/smoke.ts %s\n' "$webhook_url" >&2
  exit 1
fi

printf '\nDeployed. In the Meta app dashboard, set the Instagram webhook:\n  Callback URL: %s\n  Verify token: the IG_VERIFY_TOKEN you set\nthen subscribe to messages and messaging_postbacks.\n' "$webhook_url"
