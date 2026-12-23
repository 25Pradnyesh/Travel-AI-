#!/usr/bin/env bash
set -euo pipefail

# Roll back by routing traffic to a known-good revision:
# gcloud run services update-traffic "travel-ai-engine-${DEPLOY_ENV}" \
#   --project "$GCP_PROJECT_ID" --region "$GCP_REGION" --to-revisions="${PREVIOUS_REVISION}=100"

if [[ $# -ne 1 || ( $1 != staging && $1 != production ) ]]; then
  printf 'Usage: bash %s staging|production\n' "$0" >&2
  exit 2
fi

deploy_env=$1
: "${GCP_PROJECT_ID:?Set the target Google Cloud project ID}"
: "${GCP_REGION:?Set the target Google Cloud region}"
: "${CLOUD_RUN_MAX_INSTANCES:?Set the maximum number of service instances}"
: "${APP_CONTACT:?Set a public contact email or URL for the engine}"

if [[ ! $CLOUD_RUN_MAX_INSTANCES =~ ^[1-9][0-9]*$ ]]; then
  printf 'CLOUD_RUN_MAX_INSTANCES must be a positive integer.\n' >&2
  exit 2
fi

for command in gcloud curl python3; do
  if ! command -v "$command" >/dev/null; then
    printf '%s is required.\n' "$command" >&2
    exit 2
  fi
done

# auto: Google Places while its key works (billing on), OpenStreetMap otherwise. No redeploy when billing starts.
places_provider=${PLACES_PROVIDER:-auto}
google_places_enabled=auto
case "$places_provider" in
  auto) ;;
  osm) google_places_enabled=false ;;
  google)
    : "${GOOGLE_PLACES_API_KEY_SECRET:?Set the Secret Manager name and version for Google Places}"
    google_places_enabled=true
    ;;
  *)
    printf 'PLACES_PROVIDER must be auto, osm or google.\n' >&2
    exit 2
    ;;
esac

service="travel-ai-engine-$deploy_env"
repository=${ARTIFACT_REGISTRY_REPOSITORY:-travel-ai}
image="$GCP_REGION-docker.pkg.dev/$GCP_PROJECT_ID/$repository/$service:$(date -u +%Y%m%d%H%M%S)-$RANDOM"
deploy_args=()
secret_bindings=
for key in GEMINI_API_KEY GOOGLE_PLACES_API_KEY OPENWEATHER_API_KEY SUPABASE_SERVICE_ROLE_KEY ENGINE_BOT_KEY REDIS_URL; do
  ref_var="${key}_SECRET"
  secret_ref=${!ref_var:-}
  if [[ -n $secret_ref ]]; then
    if [[ ! $secret_ref =~ ^[A-Za-z0-9_-]+:([1-9][0-9]*|latest)$ ]]; then
      printf '%s must be a Secret Manager name and version (NAME:VERSION).\n' "$ref_var" >&2
      exit 2
    fi
    secret_bindings+="${secret_bindings:+,}$key=$secret_ref"
  fi
done
if [[ -n $secret_bindings ]]; then
  deploy_args+=(--update-secrets "$secret_bindings")
fi
if [[ -n ${CLOUD_RUN_SERVICE_ACCOUNT:-} ]]; then
  deploy_args+=(--service-account "$CLOUD_RUN_SERVICE_ACCOUNT")
fi
runtime_env="ENVIRONMENT=$deploy_env,TRUSTED_PROXY_HOPS=1,APP_CONTACT=$APP_CONTACT,PLACES_PROVIDER=$places_provider,GOOGLE_PLACES_ENABLED=$google_places_enabled"
if [[ -n ${SUPABASE_URL:-} ]]; then
  runtime_env+=",SUPABASE_URL=$SUPABASE_URL"
fi

cd -- "$(dirname -- "${BASH_SOURCE[0]}")/../.."
gcloud builds submit . \
  --project "$GCP_PROJECT_ID" --region "$GCP_REGION" \
  --config scripts/deploy/engine-cloudbuild.yaml \
  --ignore-file scripts/deploy/engine-cloudrun.gcloudignore \
  --substitutions "_IMAGE=$image"

gcloud run deploy "$service" \
  --project "$GCP_PROJECT_ID" --region "$GCP_REGION" \
  --image "$image" --allow-unauthenticated --port 8000 \
  --memory 2Gi --cpu 2 --concurrency 4 \
  --min 1 --max "$CLOUD_RUN_MAX_INSTANCES" \
  --update-env-vars "$runtime_env" \
  "${deploy_args[@]}"

# A previous rollback can leave traffic pinned to an older revision.
gcloud run services update-traffic "$service" \
  --project "$GCP_PROJECT_ID" --region "$GCP_REGION" --to-latest

service_url=$(gcloud run services describe "$service" \
  --project "$GCP_PROJECT_ID" --region "$GCP_REGION" --format='value(status.url)')
: "${service_url:?Cloud Run did not return a service URL}"

for endpoint in livez health; do
  if ! curl --fail --silent --show-error --retry 3 --max-time 20 "${service_url%/}/$endpoint" |
    python3 -c 'import json, sys; sys.exit(json.load(sys.stdin).get("status") != "ok")'; then
    printf 'Health check failed for /%s on %s. See docs/PRODUCTION.md for rollback.\n' "$endpoint" "$service" >&2
    exit 1
  fi
done

printf '%s is healthy at %s\n' "$service" "$service_url"
