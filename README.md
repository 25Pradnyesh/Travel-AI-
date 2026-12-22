<p align="center">
  <a href="https://vamo-xi.vercel.app"><img src="docs/assets/readme-banner.webp" alt="VAMO. Drop a reel. Find the place. Three phone screens show pasting a link, the Jeju Island result, and its seasons and daily budget."></a>
</p>

<p align="center">
  <a href="https://vamo-xi.vercel.app">Website</a> ·
  <a href="https://vamo-xi.vercel.app/waitlist">Join the waitlist</a> ·
  <a href="#run-it-locally">Run it locally</a> ·
  <a href="#documentation">Docs</a>
</p>

<p align="center">
  <a href="https://github.com/25Pradnyesh/Travel-AI-/actions/workflows/ci.yml"><img src="https://github.com/25Pradnyesh/Travel-AI-/actions/workflows/ci.yml/badge.svg?branch=ui-redesign" alt="CI status"></a>
</p>

Travel Reels rarely say where they were filmed. Give VAMO a public Instagram Reel and it works out the place, then shows you:

- **Where it is**, on a map, with photos and places nearby
- **When to go**, from the last five full years of weather records
- **What a day there costs**, at three spending levels

> [!NOTE]
> VAMO is in pre-launch. It isn't in the App Store or Google Play yet, and it can get a place wrong, so check the result before you book.

## How it works

```mermaid
flowchart LR
    R[Instagram Reel] --> C[Caption and hashtags]
    R --> S[Speech<br>Whisper]
    R --> T[Text in frames<br>EasyOCR]
    C & S & T --> M[Match and score<br>candidate places]
    P[(OpenStreetMap or<br>Google Places)] --> M
    M --> V[Check against the video<br>Gemini, optional]
    V --> O[Place, seasons,<br>budget, nearby]
```

The engine collects clues from the Reel, looks them up as real places and scores the matches. With a Gemini key, it also compares the best matches with the video frames. In the latest [trial of 13 real Reels](docs/benchmark/bot-trials-2026-12-15.md), it found the right place or area for all 11 that had one. That's a small sample, not an accuracy guarantee.

## What's in this repo

| Folder | What it is | Built with |
| --- | --- | --- |
| [`mobile/`](mobile) | The VAMO app for Android and iOS | Expo 57, React Native |
| [`engine/`](engine) | The API that turns a Reel into a place | Python, FastAPI |
| [`supabase/`](supabase) | Database, account deletion and the [Instagram DM bot](supabase/functions/instagram-webhook/README.md) | Postgres, Deno Edge Functions |
| [`landing/`](landing) | The public website and waitlist | Next.js |
| [`web/`](web) | An earlier browser version of the app | Next.js |

## Run it locally

You need Python 3.11 or newer, Node.js 22 and [ffmpeg](https://ffmpeg.org/download.html). No paid API key is required. Run every command from the repo root unless it says otherwise.

### 1. Start the engine

```bash
python -m venv .venv
source .venv/bin/activate        # Windows PowerShell: .\.venv\Scripts\Activate.ps1
pip install -r engine/requirements.txt
```

Create a file named `.env` with a contact email, which OpenStreetMap's usage policy asks for:

```ini
APP_CONTACT=you@example.com
```

Then start the engine:

```bash
python -m uvicorn engine.app.main:app --port 8000
```

Open <http://localhost:8000/docs> to try the API. The first install is large because it includes the speech and text models' libraries.

In `.env`, set `GEMINI_API_KEY` to turn on the video check, or `GOOGLE_PLACES_API_KEY` to use Google Places instead of OpenStreetMap. [`.env.example`](.env.example) lists the other settings.

### 2. Start the app

```bash
npm install
cd mobile
npm run web
```

To run it on an Android device or emulator, use `npx expo run:android` instead. For a real phone, join the same Wi-Fi and start the engine with `--host 0.0.0.0` so the phone can reach it. Sharing a Reel into VAMO from Instagram needs this native build; Expo Go can't do it. The Android map also needs a Google Maps key.

Signing in needs a Supabase project; the [mobile guide](mobile/README.md) covers it.

**No engine?** In the app, open Profile and tap **Version** five times to turn on demo mode. Jeju Island, Rome and Kyoto are built in and work offline.

### 3. Start the website

```bash
npm run landing:dev
```

### Try the Instagram bot

With the engine running, chat with the bot in your browser. You don't need a Meta or Supabase account.

```bash
npx -y deno@2 run --node-modules-dir=none --allow-net --allow-env supabase/functions/instagram-webhook/preview.ts
```

Then open <http://localhost:8787>.

## Tests

CI runs these on every pull request to `main` or `ui-redesign`.

| Part | Command |
| --- | --- |
| Engine | `pip install -r engine/requirements-dev.txt`, then `python -m pytest engine/tests` |
| App | `cd mobile`, then `npm test` and `npx tsc --noEmit` |
| Website | `npm run landing:build` |
| Bot | `npx -y deno@2 test --node-modules-dir=none --allow-env --allow-read supabase/functions/` |

## Limits

- **Public Reels and posts only.** Private accounts, stories, TikTok and YouTube links don't work.
- **Budgets are estimates.** They come from World Bank price levels, not live hotel or flight prices.
- **OpenStreetMap lookups are limited to one a second**, so its free service suits development, not heavy traffic.
- **Sharing from Instagram's share menu is Android only** for now.

## Documentation

- [Architecture](docs/ARCHITECTURE.md) and [API](docs/API.md)
- [Deploying to production](docs/PRODUCTION.md) and [deploying the bot](supabase/functions/instagram-webhook/README.md#deploy)
- [Design system](docs/DESIGN_SYSTEM.md) and [testing](docs/TESTING.md)
- [Security](docs/SECURITY.md)
- [Progress and roadmap](docs/RELEASE_PROGRESS.md)

## Data and credits

| Data | Source | License |
| --- | --- | --- |
| Places and map tiles | © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright) | [ODbL](https://opendatacommons.org/licenses/odbl/) |
| Weather | [Open-Meteo](https://open-meteo.com/) | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) |
| Place facts | [Wikidata](https://www.wikidata.org) | [CC0](https://creativecommons.org/publicdomain/zero/1.0/) |
| Place photos | [Wikimedia Commons](https://commons.wikimedia.org) | Varies; credited per photo |
| Price levels | [World Bank](https://data.worldbank.org) | [World Bank terms](https://www.worldbank.org/en/about/legal/terms-of-use-for-datasets) |

VAMO is an independent project, not affiliated with Instagram or Meta. No license has been chosen for this code yet, so all rights are reserved.
