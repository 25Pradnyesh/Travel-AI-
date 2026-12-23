# Travel AI — Production Deployment & Configuration Guide

**Application:** Travel AI  
**Mobile Package:** `com.travelai.mobile`  
**Backend Service:** Travel AI FastAPI Engine (`engine`)  
**Database & Auth:** Supabase Cloud (`supabase`)

---

## 1. Production Architecture Overview

```mermaid
graph TD
    subgraph Mobile Client [Android Device - com.travelai.mobile]
        App[Travel AI Mobile App]
        SecureStore[AsyncStorage - Session Tokens]
        ConfigGuard[Production URL Validation Guard]
    end

    subgraph Production Cloud [HTTPS Infrastructure]
        Backend[FastAPI Engine - Python 3.12]
        HealthCheck["/health Endpoint"]
        RateLimiter[Rate Limiter - 60 rpm]
        SecurityHeaders[Security Headers Middleware]
    end

    subgraph External APIs [External Providers]
        Places[OpenStreetMap or Google Places]
        Gemini[Google Gemini 2.5 Flash]
        OpenWeather[OpenWeather API]
    end

    subgraph Supabase Cloud [Supabase Project]
        AuthServer[Supabase Auth (Google & Apple OAuth)]
        Postgres[(PostgreSQL with RLS)]
    end

    App -->|HTTPS /analyze| ConfigGuard
    ConfigGuard -->|Rejects Loopback & Insecure HTTP| Backend
    App -->|Deep Link OAuth & JWT| AuthServer
    App -->|PostgREST RLS Queries| Postgres
    Backend --> Places
    Backend --> Gemini
    Backend --> OpenWeather
```

---

## 2. Backend Engine Production Deployment

### A. Prerequisites & Environment Variables
Configure the FastAPI engine with the following environment variables.

| Variable | Description | Required | Example |
|---|---|---|---|
| `ENVIRONMENT` | Deployment environment identifier | Yes | `production` |
| `APP_CONTACT` | Public contact email or URL for the engine's provider requests | Yes, in staging and production | `ops@example.com` |
| `PLACES_PROVIDER` | `auto` (default): Google Places while its key works, OpenStreetMap otherwise. Also `osm`, `google`, `disabled`. | No | `auto` |
| `GOOGLE_PLACES_ENABLED` | Set `false` to turn Google Places off while keeping the key | No | unset |
| `GOOGLE_PLACES_API_KEY` | Google Places API key for candidate resolution and photos | Optional. Required with `google`. | Secret Manager reference on Cloud Run |
| `GEMINI_API_KEY` | Google Gemini API key for visual verification | Optional (falls back to heuristic) | `AIzaSy...` |
| `GEMINI_MODEL` | Gemini model name | No | `gemini-2.5-flash` |
| `SUPABASE_URL` | Supabase project URL | Yes (if engine direct database access enabled) | `https://xyzcompany.supabase.co` |
| `SUPABASE_SERVICE_ROLE_KEY` | Supabase server-side service-role secret | Yes (if engine direct database access enabled) | `eyJhbGci...` |
| `ALLOWED_ORIGINS` | Comma-separated allowed origins (synonym: `CORS_ORIGINS`) | Yes (if web client enabled) | `https://api.travelai.app` |
| `OPENWEATHER_API_KEY` | Weather intelligence API key | No | `your_key_here` |
| `SENTRY_DSN` | Enables engine error reporting to Sentry | No | Secret Manager reference on Cloud Run |
| `SENTRY_TRACES_SAMPLE_RATE` | Fraction of new traces to sample, from `0.0` to `1.0`. Defaults to `0.0`. | No | `0.0` |
| `SENTRY_RELEASE` | Release identifier attached to Sentry events | No | Deployment revision |
| `RATE_LIMIT_ENABLED` | Enables per-IP sliding-window rate limiting | Yes | `true` |
| `RATE_LIMIT_PER_MINUTE` | Max `/analyze` requests per minute per IP | No | `10` |
| `RATE_LIMIT_PER_DAY` | Max `/analyze` requests per 24 hours per IP. Raise it if many users share one mobile-network address. | No | `100` |
| `ENGINE_BOT_KEY` | Key the Instagram bot sends to skip the per-IP limits. Same value as the bot's secret. | With the bot | Secret Manager reference on Cloud Run |
| `RATE_LIMIT_BURST` | Max burst requests per IP | Yes | `15` |
| `REDIS_URL` | Shared Redis connection URL for rate limiting across engine instances. The engine uses local limits during Redis errors or when the URL is unset. | No | Secret Manager reference on Cloud Run |
| `MAX_CONCURRENT_ANALYSIS` | Maximum simultaneous heavy Reel analyses processed | Yes | `4` |
| `MAX_REQUEST_BODY_SIZE_BYTES`| Maximum HTTP request payload size in bytes | Yes | `102400` (100KB) |

> [!CAUTION]
> Never configure `ALLOWED_ORIGINS=*` or `CORS_ORIGINS=*` with credentials enabled. The engine's `configure_cors()` function hardens against this and will reject wildcard origins if credentials are required.

### B. Production Container Build & Execution
Build the Docker image from the repository root.

```bash
# Build production image
docker build -t travel-ai-engine:latest -f engine/Dockerfile .

# Run locally in production mode
docker run -d --name travel-ai-engine -p 8000:8000 \
  -e ENVIRONMENT=production \
  -e APP_CONTACT="you@yourdomain.com" \
  -e ALLOWED_ORIGINS="https://api.travelai.app" \
  travel-ai-engine:latest
```

### C. Cloud Deployment Commands

#### Option 1: Google Cloud Run

Enable Cloud Build, Artifact Registry, Cloud Run, and Secret Manager in the target project. Create a Docker repository named `travel-ai` in the target region, or set `ARTIFACT_REGISTRY_REPOSITORY` to an existing repository name. The build identity needs write access to that repository. Grant the Cloud Run service identity Secret Manager Secret Accessor on each referenced secret. Set `CLOUD_RUN_SERVICE_ACCOUNT` to select a specific runtime identity.

Run from the repository root with Bash, an authenticated `gcloud` CLI, `curl`, and `python3`. Replace the project and contact placeholders with your staging values. Choose a maximum instance count for the target environment.

```bash
export GCP_PROJECT_ID='<staging-project-id>'
export GCP_REGION='us-central1'
export CLOUD_RUN_MAX_INSTANCES=3
export APP_CONTACT='ops@example.com'
# Optional example for Gemini. Use an existing secret name and version.
export GEMINI_API_KEY_SECRET='gemini-api-key:1'
bash scripts/deploy/engine-cloudrun.sh staging
```

For production, set the target project, region, contact, instance cap, and secret references for production, then run `bash scripts/deploy/engine-cloudrun.sh production`. The script deploys an HTTPS service named `travel-ai-engine-staging` or `travel-ai-engine-production` with public access, one warm instance, 2 GiB of memory per instance, one engine process handling up to 4 requests at a time, and `TRUSTED_PROXY_HOPS=1`. Each engine process holds about 0.9 GB of text-reading and speech models, so add instances rather than processes; on a larger machine set `WEB_CONCURRENCY`.

Set any of `GEMINI_API_KEY_SECRET`, `GOOGLE_PLACES_API_KEY_SECRET`, `OPENWEATHER_API_KEY_SECRET`, `SUPABASE_SERVICE_ROLE_KEY_SECRET`, `ENGINE_BOT_KEY_SECRET`, and `REDIS_URL_SECRET` to a Secret Manager `NAME:VERSION` reference. Cloud Run exposes the referenced versions to the engine as environment variables. Omitting a reference preserves any existing binding on the service. Use numbered versions so a rollback can use the same versions as the previous revision. Set `SUPABASE_URL` alongside the Supabase reference if the engine needs direct database access. [Cloud Run secret configuration](https://docs.cloud.google.com/run/docs/configuring/services/secrets)

Set an optional `SENTRY_DSN` binding on the Cloud Run service. With `CLOUD_RUN_MAX_INSTANCES` above 1, set `REDIS_URL_SECRET` so the instances share rate limits. Point all engine instances in the environment to the same Redis database and give the service network access to it.

Places default to `auto`. Deploy with `GOOGLE_PLACES_API_KEY_SECRET` set even before billing is on: until then Google answers with a billing error, the engine pauses Google for 10 minutes at a time and uses OpenStreetMap and Wikimedia photos. Set `PLACES_PROVIDER=osm` to never call Google, or `google` to use only Google.

#### After turning on Google Cloud billing

1. In the Google Cloud project that owns the keys, link the billing account and enable **Places API (New)** and **Maps SDK for Android**.
2. Engine: nothing to change or redeploy. Within 10 minutes `/health` reports `"active_places_provider": "google"`. Restrict this server key to Places API (New), and set a daily quota on Places API (New) in the console to cap spend.
3. Android app: create a separate key restricted to Android apps (package `com.travelai.mobile` and the SHA-1 of your signing certificate) and to Maps SDK for Android. Set it as `GOOGLE_MAPS_ANDROID_API_KEY` for EAS builds (see `mobile/README.md`) and rebuild Android. Builds without it show a "map unavailable" notice instead of the map. iOS uses Apple Maps and needs no key.
4. Web app map (if you ship the web build): set `EXPO_PUBLIC_CARTO_BASEMAPS_KEY` to a free key from carto.com/basemaps/apikey. Without it the web map uses OpenStreetMap's own tiles, whose usage policy allows only light traffic.

If the deployment fails its health checks, route traffic back to a known-good revision. Set `DEPLOY_ENV` to the affected environment and `PREVIOUS_REVISION` to its known-good revision name.

```bash
gcloud run revisions list --service "travel-ai-engine-${DEPLOY_ENV}" \
  --project "$GCP_PROJECT_ID" --region "$GCP_REGION"

gcloud run services update-traffic "travel-ai-engine-${DEPLOY_ENV}" \
  --project "$GCP_PROJECT_ID" --region "$GCP_REGION" \
  --to-revisions="${PREVIOUS_REVISION}=100"
```

#### Option 2: Fly.io
```bash
# Launch app
fly launch --dockerfile engine/Dockerfile

# Set production secrets
fly secrets set \
  ENVIRONMENT=production \
  APP_CONTACT="ops@example.com" \
  GEMINI_API_KEY="AIzaSy..."

# Deploy
fly deploy
```

#### Option 3: AWS App Runner / ECS
```bash
# Push image to Amazon ECR
aws ecr get-login-password --region us-east-1 | docker login --username AWS --password-stdin <aws_account_id>.dkr.ecr.us-east-1.amazonaws.com
docker tag travel-ai-engine:latest <aws_account_id>.dkr.ecr.us-east-1.amazonaws.com/travel-ai-engine:latest
docker push <aws_account_id>.dkr.ecr.us-east-1.amazonaws.com/travel-ai-engine:latest

# Create App Runner service with HTTPS termination
aws apprunner create-service \
  --service-name travel-ai-engine \
  --source-configuration ImageRepository='{ImageIdentifier="<aws_account_id>.dkr.ecr.us-east-1.amazonaws.com/travel-ai-engine:latest",ImageRepositoryType="ECR"}'
```

### D. Production Verification
The Cloud Run script checks `/livez` and `/health`, and exits non-zero on an HTTP failure or a JSON status other than `ok`. To verify the service manually after a deploy or rollback, set `SERVICE_URL` to the public HTTPS service URL.

```bash
curl -fsS "$SERVICE_URL/livez"
curl -fsS "$SERVICE_URL/health"
```

With the default OpenStreetMap provider, `/livez` returns `{"status":"ok"}` and `/health` includes these fields.
```json
{
  "status": "ok",
  "service": "Travel AI Engine",
  "version": "1.0.0",
  "environment": "production",
  "places_provider": "osm",
  "configuration": {
    "places_provider_ready": true,
    "google_places_ready": false,
    "rate_limiting_active": true
  }
}
```

---

## 3. Supabase Cloud Database Production Setup

1. **Deploy Consolidated Schema:**
   - Open the Supabase SQL Editor.
   - Execute the complete `supabase/schema.sql` file.
   - Confirms creation of `profiles`, `analyses`, `analysis_places`, and `saved_places`.
2. **Verify Row Level Security:**
   - Execute the verification query:
   ```sql
   SELECT tablename, rowsecurity
   FROM pg_tables
   WHERE schemaname = 'public';
   ```
   All 4 tables must show `rowsecurity = true`.
3. **Configure Authentication Providers:**
   - Follow the detailed steps in [docs/AUTHENTICATION.md](AUTHENTICATION.md) to enable Google and Apple OAuth providers.
   - Configure authorized redirect URLs: `travelai://auth/callback`.

---

## 4. Mobile Production Release Configuration

### A. Environment Separation Matrix

| Configuration Variable | Development (`__DEV__ = true`) | Preview Build (Internal APK) | Production Build (Google Play AAB) |
|---|---|---|---|
| `EXPO_PUBLIC_API_URL` | `http://localhost:8000` or `http://10.0.2.2:8000` | `https://api-staging.example.com` | `https://api.example.com` |
| `EXPO_PUBLIC_SUPABASE_URL` | `https://<dev-id>.supabase.co` | `https://<prod-id>.supabase.co` | `https://<prod-id>.supabase.co` |
| `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Public publishable anon key | Public publishable anon key | Public publishable anon key |
| Android Package ID | `com.travelai.mobile` | `com.travelai.mobile` | `com.travelai.mobile` |
| Android Build Format | Dev Client / Metro | Standalone `.apk` | Signed `.aab` (Android App Bundle) |

### B. Production Loopback Guards
The mobile client's `mobile/constants/config.ts` incorporates automated production guards:
- If `__DEV__ = false`, any `EXPO_PUBLIC_API_URL` containing `localhost`, `127.0.0.1`, `10.0.2.2`, or private LAN IPs (`192.168.x.x`, `10.x.x.x`) is **rejected**.
- Any URL not beginning with `https://` is **rejected**.
- If rejected, `Config.API_BASE_URL` resolves to empty string, and `HttpClient` throws a descriptive `NetworkError` preventing insecure or failed loopback connection attempts.

### C. Building Android Binaries with EAS

From `mobile/`, set the plaintext `EXPO_PUBLIC_API_URL` variable in each EAS environment. Replace the placeholder URLs with the public HTTPS URLs returned by the staging and production deployments. The build profiles select these EAS environments through `environment` in `eas.json`. [EAS environment variables](https://docs.expo.dev/eas/environment-variables/)

```bash
eas env:set --name EXPO_PUBLIC_API_URL --value https://api-staging.example.com --environment preview --visibility plaintext
eas env:set --name EXPO_PUBLIC_API_URL --value https://api.example.com --environment production --visibility plaintext
```

#### 1. Internal Preview APK (For Physical Device QA)
```bash
cd mobile
eas build --platform android --profile preview
```
Produces a standalone `.apk` directly installable on physical Android test devices.

#### 2. Production Release AAB (For Google Play Console)
```bash
cd mobile
eas build --platform android --profile production
```
Produces an optimized, signed `.aab` ready for upload to Google Play Internal Testing or Production track.
