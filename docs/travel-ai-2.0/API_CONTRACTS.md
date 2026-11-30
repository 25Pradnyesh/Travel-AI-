# Travel AI 2.0 — Canonical API & IPC Contracts Specification

> **Document Role:** Authoritative API & Inter-Process Communication (IPC) Specification  
> **Status:** Accepted Contract Specification | **Repository:** `travel-ai`  
> **Zero-Breakage Guarantee:** Public HTTP contracts must match the existing Python engine with 100% byte-for-byte semantic compatibility.

---

## 1. Overview and Invariant Contracts

Travel AI 2.0 serves both external clients (React Native mobile application, Next.js web client, automated health monitors) and internal micro-processes (Rust Core Orchestrator to Python ML Sidecar).

To guarantee zero regression or disruption to mobile users:
1. Public HTTP endpoints (`/analyze`, `/health`, `/places/photo`) preserve identical URI routes, request headers, JSON payloads, and error status codes.
2. Field-level serialization uses strict camelCase / snake_case parity matching existing Pydantic models in `engine/domain/schemas/`.
3. Private internal IPC contracts are established specifically for the Python ML sidecar communication.

---

## 2. Public HTTP Endpoints (Ingress Contract)

### 2.1 `POST /analyze`

Primary analysis endpoint converting an Instagram Reel URL into a verified travel intelligence dossier.

#### Request Headers
```http
POST /analyze HTTP/1.1
Host: api.travelai.local:8000
Content-Type: application/json
Accept: application/json
X-Request-ID: 7b31b3ea-15e2-4ef8-a401-447dd2c96c56 (optional; generated if omitted)
Content-Length: 68
```

#### Request Payload Schema
```json
{
  "target_url": "https://www.instagram.com/reel/C8qXyz0O123/"
}
```

- `target_url` (string, required): A valid, publicly accessible Instagram Reel URL matching domain regex `^(https?://)?(www\.)?instagram\.com/(reel|p)/[\w-]+`.

#### Success Response (`HTTP 200 OK`)
```json
{
  "success": true,
  "stage": "caption",
  "error": null,
  "error_category": null,
  "destination": "Varenna, Lake Como",
  "country": "Italy",
  "coordinates": {
    "latitude": 45.9987,
    "longitude": 9.2845
  },
  "confidence": 92.5,
  "confidence_level": "VERY_HIGH",
  "verification_status": "VERIFIED",
  "overview": [
    "Historic village situated on the eastern shore of Lake Como in Lombardy, Italy.",
    "Designated as a significant cultural heritage landmark characterized by steep stone stairways.",
    "Total administrative municipal area spans approximately 11.2 square kilometers.",
    "Settlement center rests at an official geographic elevation of 220 meters above sea level.",
    "Temperate sub-Mediterranean climate moderated by Alpine lake thermal mass."
  ],
  "editorial_summary": "Varenna is a picturesque traditional fishing village on the eastern shore of Lake Como.",
  "weather": {
    "current_temp": 21.4,
    "best_months": ["May", "June", "September", "October"],
    "season": "Spring / Autumn",
    "historical_climate": {
      "may": {"avg_temp": 18.2, "rain_days": 8},
      "june": {"avg_temp": 22.5, "rain_days": 6}
    }
  },
  "budget": {
    "currency": "EUR",
    "daily_estimate_usd": 145.0,
    "price_level_ratio": 1.08,
    "tier": "Mid-Range",
    "disclaimer": "Estimate from national price levels; not city-specific or live."
  },
  "nearby_places": {
    "attractions": [
      {
        "id": "node_123456",
        "name": "Villa Monastero",
        "category": "attraction",
        "latitude": 46.0012,
        "longitude": 9.2861,
        "rating": null,
        "user_ratings_total": null
      }
    ],
    "dining": [],
    "cafes": []
  },
  "photos": [
    {
      "url": "https://upload.wikimedia.org/wikipedia/commons/thumb/a/ab/Varenna_Lake_Como.jpg/1280px-Varenna_Lake_Como.jpg",
      "author": "Sailko",
      "license": "CC BY-SA 4.0",
      "license_uri": "https://creativecommons.org/licenses/by-sa/4.0/"
    }
  ],
  "performance": {
    "total_seconds": 4.12,
    "request_id": "7b31b3ea-15e2-4ef8-a401-447dd2c96c56",
    "stages": {
      "provider": 0.95,
      "location_extraction": 0.05,
      "candidate_resolution": 1.25,
      "verification": 0.0,
      "nearby_places": 0.85,
      "travel_intelligence": 0.65,
      "response_building": 0.02
    },
    "external_calls": {
      "nominatim": 1,
      "open_meteo": 1,
      "overpass": 1,
      "wikimedia": 2
    }
  },
  "timings": {
    "download": 0.95,
    "caption": 0.05,
    "ocr": 0.0,
    "speech": 0.0,
    "resolve": 1.25,
    "gemini": 0.0,
    "nearby": 0.85,
    "photos": 0.45,
    "weather": 0.20,
    "total": 4.12
  }
}
```

#### Unresolved Response (`HTTP 200 OK`)
When a reel contains no discernible location:
```json
{
  "success": false,
  "stage": "failed",
  "error": "No verified destination resolved. Candidates could not be confirmed.",
  "error_category": "RESOLUTION_FAILURE",
  "destination": null,
  "country": null,
  "coordinates": null,
  "confidence": 0.0,
  "confidence_level": "VERY_LOW",
  "verification_status": "FAILED",
  "extracted_candidates": ["hotel room", "cozy bed"],
  "performance": {
    "total_seconds": 14.85,
    "request_id": "7b31b3ea-15e2-4ef8-a401-447dd2c96c56",
    "stages": {
      "provider": 1.2,
      "location_extraction": 11.5,
      "candidate_resolution": 1.8,
      "verification": 0.0,
      "response_building": 0.01
    }
  }
}
```

#### Standard Error Responses

- **`HTTP 400 Bad Request` (Invalid URL):**
```json
{
  "detail": "Enter a valid public Instagram Reel URL.",
  "error": "Enter a valid public Instagram Reel URL.",
  "error_category": "VALIDATION_ERROR",
  "request_id": "7b31b3ea-15e2-4ef8-a401-447dd2c96c56"
}
```

- **`HTTP 413 Payload Too Large` (>100KB Body):**
```json
{
  "detail": "Request payload exceeds maximum allowed size of 100KB.",
  "error_category": "PAYLOAD_TOO_LARGE",
  "request_id": "7b31b3ea-15e2-4ef8-a401-447dd2c96c56"
}
```

- **`HTTP 429 Too Many Requests` (>60 req/min):**
```json
{
  "detail": "Rate limit exceeded. Please try again in 42 seconds.",
  "error_category": "RATE_LIMIT_EXCEEDED",
  "request_id": "7b31b3ea-15e2-4ef8-a401-447dd2c96c56"
}
```

- **`HTTP 503 Service Unavailable` (Server at Capacity):**
```json
{
  "detail": "Server is currently processing maximum concurrent analyses. Please try again shortly.",
  "error_category": "CONCURRENCY_LIMIT_REACHED",
  "request_id": "7b31b3ea-15e2-4ef8-a401-447dd2c96c56"
}
```

---

### 2.2 `GET /health`

Health check endpoint reporting engine subsystem statuses.

#### Response Schema (`HTTP 200 OK`)
```json
{
  "status": "healthy",
  "version": "2.0.0",
  "provider": "osm",
  "ready": true,
  "destination_lookup_ready": true,
  "nearby_amenities_ready": true,
  "sidecar_ready": true,
  "cache_stats": {
    "entries": 342,
    "hit_ratio": 0.84
  }
}
```

---

### 2.3 `GET /places/photo`

Server-side photo proxy for Google Places photos (when Google provider is enabled) with local caching.

#### Query Parameters
- `name` (string, required): Upstream place photo resource name.

#### Response Headers
```http
HTTP/1.1 200 OK
Content-Type: image/jpeg
Cache-Control: public, max-age=604800, immutable
X-Cache: HIT
```

---

## 3. Internal IPC Contracts (Rust Core to Python ML Sidecar)

The internal IPC protocol runs over Unix Domain Sockets (`/var/run/travel-ai/sidecar.sock` in Linux containers) or HTTP loopback (`http://127.0.0.1:8001` in Windows development).

### 3.1 `POST /internal/v1/extract-media`

Requests the Python sidecar to extract reel metadata and download the video stream via `yt-dlp`.

#### Request Schema
```json
{
  "url": "https://www.instagram.com/reel/C8qXyz0O123/",
  "request_id": "7b31b3ea-15e2-4ef8-a401-447dd2c96c56"
}
```

#### Success Response Schema (`HTTP 200 OK`)
```json
{
  "success": true,
  "metadata": {
    "title": "Hidden Cove in Italy 🌊",
    "caption": "Exploring Varenna on Lake Como! #travel #italy #lakecomo",
    "tags": ["travel", "italy", "lakecomo"],
    "author": "traveler_jane",
    "duration": 22.4
  },
  "video_path": "engine/assets/downloads/reel_7b31b3ea.mp4",
  "download_seconds": 1.15
}
```

---

### 3.2 `POST /internal/v1/extract-neural`

Invoked strictly when the caption early-exit misses, requiring OpenCV frame extraction, EasyOCR text recognition, and Whisper speech transcription.

#### Request Schema
```json
{
  "video_path": "engine/assets/downloads/reel_7b31b3ea.mp4",
  "request_id": "7b31b3ea-15e2-4ef8-a401-447dd2c96c56",
  "max_frames": 3,
  "max_audio_seconds": 25.0
}
```

#### Success Response Schema (`HTTP 200 OK`)
```json
{
  "success": true,
  "ocr_text": "VARENNA LAKE COMO FERRY DOCK",
  "speech_text": "We just took the ferry from Bellagio over to Varenna and it is stunning.",
  "frame_paths": [
    "engine/assets/frames/7b31b3ea/frame_01.jpg",
    "engine/assets/frames/7b31b3ea/frame_02.jpg"
  ],
  "timings": {
    "frame_extraction": 0.42,
    "ocr": 3.85,
    "speech": 4.12
  }
}
```

---

### 3.3 `POST /internal/v1/cleanup`

Instructs the sidecar to guarantee deletion of scratchpad files (.mp4, frame JPGs) with Windows retry safety.

#### Request Schema
```json
{
  "video_path": "engine/assets/downloads/reel_7b31b3ea.mp4",
  "frame_paths": [
    "engine/assets/frames/7b31b3ea/frame_01.jpg",
    "engine/assets/frames/7b31b3ea/frame_02.jpg"
  ]
}
```

#### Success Response Schema (`HTTP 200 OK`)
```json
{
  "success": true,
  "deleted_files_count": 3
}
```

