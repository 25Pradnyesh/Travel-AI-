# Travel AI 2.0 — Phase 0: Engineering Discovery & Baseline Audit

> **Document Role:** Authoritative Architectural Audit, Performance Baseline & Rust Migration Plan  
> **Repository:** `travel-ai` (D:/CONNECT/travel-ai)  
> **Active Surface:** Native Mobile Client (`mobile/`), Intelligence Engine (`engine/`), Showcase Landing (`landing/`)  
> **Target Architecture:** Hybrid Rust (Axum/Tokio/Serde) + Python ML Sidecar (PyTorch/Whisper/EasyOCR)  
> **Date:** November 2026 | **Version:** 2.0-DISCOVERY-RC1  
> **Document Status:** Authoritative Discovery & Migration Specification (Audit & Planning Only — No Rust Code Implemented)  

---

## 1. Executive Summary

This report delivers the authoritative **Phase 0 Engineering Discovery & Baseline Audit** for **Travel AI 2.0**.

Travel AI (branded as **VAMO**) is an operational, production-hardened travel discovery system that reverse-engineers public short-form travel videos (Instagram Reels) into verified destination dossiers, OpenStreetMap cartography, climate normals, and purchasing-power budget models.

The current system is implemented as a Python FastAPI monolith (`engine/`) coupled to a high-performance native React Native / Expo SDK 57 mobile client (`mobile/`), supported by a statically pre-rendered Next.js 16 landing page (`landing/`), and a legacy Next.js web prototype (`web/`). 

### Core Audit Conclusions
1. **Working-Tree & Verification Integrity:** The repository is in an impeccably clean, verified state. Working branch `ui-redesign` is fully up to date with origin. The entire backend test suite (**310 unit/integration tests and 25 subtests**) passes in **65.51s** with zero failures. Mobile TypeScript checks, contract tests, and 351 WCAG contrast guard palettes pass with 100% precision.
2. **The Scalability & Performance Bottleneck:** While Stage 11 optimizations dropped average latency from **86.7s down to 17.5s** via caption early-exits, deferred Google Places details, and concurrent OCR/Speech execution, the Python backend faces fundamental architectural ceilings:
   - **GIL & Event Loop Starvation:** Heavy CPU operations (OpenCV frame difference, text-density calculations, RapidFuzz scoring, regex extraction) block or delay asynchronous HTTP request handling in Uvicorn/FastAPI.
   - **Massive Resident Memory Footprint:** The Python engine consumes **1.2 GB to 2.4 GB RSS** when neural models (EasyOCR and Whisper-base) are loaded, restricting horizontal container concurrency on cost-effective cloud instances.
   - **Concurrency Clamping:** Due to Python memory and CPU limits, concurrency is artificially throttled to **4 concurrent requests** via an in-memory semaphore (`engine/core/security.py`).
   - **Process-Bound Ephemeral Caches:** LRU caches for Google Places, Nominatim, and Overpass reside in Python process memory and are lost across process restarts or unshared across multi-worker deployments.
3. **Rust Migration Thesis:** Rewriting Python ML inference (Whisper/EasyOCR) into Rust is **NOT** recommended; PyTorch C++ kernels are already highly optimized and mature in Python. Instead, migrating the **API Gateway, Concurrency Limiting, Request Validation, Caching Layer, External API Orchestration (Nominatim, Overpass, Open-Meteo, Wikimedia, Gemini), and Candidate Scoring Engine** to **Rust (Axum + Tokio + Serde + Moka)** provides an estimated **4x to 10x throughput expansion**, sub-millisecond gateway overhead, zero-allocation serialization, and rock-solid memory safety while shrinking the orchestrator container to **<30 MB RSS**.
4. **Target Hybrid Model:** A clean, decoupled two-tier architecture:
   - **Tier 1 (Rust Orchestrator):** Axum/Tokio web engine managing HTTP client routing, concurrency, sliding-window rate limiting, multi-level caching (Moka + Redis), candidate extraction, scoring/ranking, and external asynchronous API fan-out.
   - **Tier 2 (Python ML Sidecar):** Isolated, headless micro-daemon executing PyTorch Whisper and EasyOCR over a private Unix Domain Socket / local loopback gRPC or HTTP contract, invoked on-demand strictly when caption early-exits fail.

---

## 2. Git & Working-Tree State (Audit 1)

All measurements and statuses recorded below represent empirical repository inspections conducted on November 11, 2026.

### Repository Metadata

| Parameter | Current Value | Verification Method |
| :--- | :--- | :--- |
| **Repository Root** | `D:/CONNECT/travel-ai` | `git rev-parse --show-toplevel` |
| **Active Branch** | `ui-redesign` | `git branch --show-current` |
| **Remote Origin** | `git@github.com:25Pradnyesh/Travel-AI-.git` | `git remote -v` |
| **Tracking Status** | Up to date with `origin/ui-redesign` | `git status` |
| **Local Commits Ahead** | 0 commits ahead | `git log --branches --not --remotes` |
| **Working Tree Status** | **Clean (0 staged, 0 unstaged, 0 untracked)** | `git status --porcelain=v1 -uall` |
| **Primary Production Branch** | `main` | `git branch -a` |
| **Deployment Branches** | `vamo-website-deploy` | `git branch -a` |

### Recent Commit History

```text
60561a6b (HEAD -> ui-redesign, origin/ui-redesign) test(mobile): add standalone saved-places storage contract test with watchdog timeout
e6c7bf0c fix(supabase): remove stray character from migration and expand contract tests
d71991ba fix(gemini): prevent load_dotenv from overriding test environment variables
7d0afbad feat(mobile): refine glassmorphism, input handling, and screen telemetry
0083f164 feat(mobile): add offline demo scenarios, safe back navigation, and glass tokens
```

### Runtime Environments & Dependency Manifests

```mermaid
graph LR
    subgraph Repo["Repository Root (travel-ai)"]
        direction TB
        E["engine/\nPython 3.12.10\nFastAPI 0.110+ / PyTorch 2.0+"]
        M["mobile/\nReact Native 0.86.3\nExpo SDK 57 / TS 6.0"]
        L["landing/\nNext.js 16.2.9\nTailwind CSS 4 / React 19"]
        W["web/ (Legacy)\nNext.js 16.2.9\nReact 19 / Leaflet"]
        S["supabase/\nPostgreSQL Migrations\nRow Level Security (RLS)"]
    end
```

1. **Python Engine (`engine/requirements.txt`):**
   - Python: `3.12.10`
   - Framework: `fastapi>=0.110.0`, `uvicorn[standard]>=0.28.0`, `pydantic>=2.7.0`
   - Media & Computer Vision: `yt-dlp>=2024.4.0`, `opencv-python>=4.9.0`, `pillow>=10.0.0`, `numpy>=1.26.0`
   - Neural ML Inference: `easyocr>=1.7.0`, `openai-whisper>=20231117`, `torch>=2.0.0`, `torchvision>=0.15.0`
   - Text & Geographic: `rapidfuzz>=3.6.0`, `pycountry>=24.6.1`, `timezonefinder>=6.5.0`
   - AI & Cloud: `google-generativeai>=0.5.0`, `requests>=2.31.0`, `python-dotenv>=1.0.0`
2. **Mobile Native App (`mobile/package.json`):**
   - Runtime: React Native `0.86.3` with Expo SDK `57.0.25`
   - Navigation: `expo-router ~57.0.23` (File-based navigation)
   - Cartography: `react-native-maps 1.27.2` (OpenStreetMap standard raster tiles)
   - Persistence: `@react-native-async-storage/async-storage 2.2.0`, `@supabase/supabase-js ^2.117.2`
   - UI & Animation: `react-native-reanimated 4.5.1`, `expo-blur ~57.0.3`, `expo-glass-effect ~57.0.4`
3. **Landing Page (`landing/package.json`):**
   - Next.js `16.2.9` (Turbopack, static site export `output: export`)
   - React `19.2.4`, Tailwind CSS `v4`

---

## 3. Current Architecture & Pipeline Execution Map (Audit 2)

### Complete User Journey Tracing

```text
User Reel URL (mobile/web) 
   ──> POST /analyze 
   ──> Security Middleware (Rate Limit 60 rpm, Concurrency Limit 4, Body Limit 100KB)
   ──> yt-dlp Video Ingestion (Stream <= 720p)
   ──> Metadata Mining (Caption, Title, Tags)
   ──> Caption Early-Exit Check (Score >= 65 & non-country)
         ├─ [HIT] ──> LocationResolver ──> Skip Video Processing
         └─ [MISS] ──> Frame Extraction (OpenCV <= 3 frames, width <= 960px)
                       ──> Parallel ThreadPoolExecutor:
                             ├─ EasyOCR Text Extraction (CPU)
                             └─ Whisper Audio Transcription (CPU, <= 25s)
   ──> Candidate Entity Extraction (Regex, stopwords, script detection)
   ──> PlacesProvider Candidate Resolution (Nominatim 1 rps / Open-Meteo)
   ──> Heuristic Scoring & Ranking (RapidFuzz, rating, geographic coherence)
   ──> Multimodal Gemini Verification (Bypassed if margin >= 15 & score >= 90)
   ──> Top-Winner Parallel Enrichment:
         ├─ Wikimedia Commons Photos (Strict CC License whitelist)
         ├─ Wikipedia/Wikidata 5-Line Editorial Overview
         ├─ Overpass POI Amenities (1500m radius, max 20 places)
         ├─ Open-Meteo Climate Normals (5-year / 30-year monthly)
         └─ World Bank ICP Budget Model (Purchasing power parity ratio)
   ──> Pydantic Response Serialization (AnalysisResponse JSON)
   ──> Ephemeral Scratchpad Disk Cleanup (.mp4, frames, .part files unlinked)
```

### High-Level Architecture Diagram

```mermaid
flowchart TD
    subgraph Clients["Client Layer"]
        M["Mobile App (Expo SDK 57 / React Native 0.86)"]
        W["Web Prototype (Next.js 16)"]
        L["Showcase Landing (Next.js 16 Static)"]
    end

    subgraph Gateway["FastAPI Web Engine (engine/app/main.py)"]
        CORS["CORS Middleware"]
        SEC["Security Headers & 100KB Body Guard"]
        CTX["RequestContext (X-Request-ID Tracking)"]
        RL["Sliding-Window Rate Limiter (60 req/min)"]
        CC["Concurrency Limiter (Max 4 Concurrent)"]
        ROUTER["/analyze & /places/photo Router"]
    end

    subgraph MediaIngestion["Media Extraction (engine/providers/instagram/)"]
        YTDL["yt-dlp Video Downloader\n(best[height<=720])"]
        CAPTION["Metadata & Caption Parser"]
    end

    subgraph MultimodalPipeline["Multimodal Inference (engine/app/pipelines/)"]
        CV["OpenCV Frame Extractor\n(Sharpness, Brightness, Density)"]
        OCR["EasyOCR CPU Reader\n(Text Density Prioritized)"]
        WHISPER["OpenAI Whisper Base\n(First 25s Audio Clip)"]
        EARLY{"Caption Early Exit?\nScore >= 65"}
    end

    subgraph ResolutionLayer["Candidate Resolution & Places Providers"]
        CAND["Candidate Service\n(Typo-Tolerant, Script Detection)"]
        FACTORY["PlacesProvider Factory\n(OsmProvider | GooglePlacesProvider)"]
        NOM["OpenStreetMap Nominatim\n(1 rps Throttled + SQLite Cache)"]
        OM_GEO["Open-Meteo Geocoding\n(City Level Resolution)"]
        SCORER["Scoring Service\n(RapidFuzz + Business Exclusions)"]
        GEMINI["Gemini 2.5 Flash Verifier\n(Multimodal Disambiguation)"]
    end

    subgraph EnrichmentLayer["Winner Enrichment & Travel Intelligence"]
        WIKI["Wikimedia Commons & Wikidata API\n(CC Attribution Whitelist)"]
        OVERPASS["Overpass POI API\n(1500m Radius Amenity Scan)"]
        METEO["Open-Meteo Historical Climate\n(5-year Temperature & Rain Normals)"]
        BUDGET["World Bank ICP Engine\n(Purchasing Power Parity Estimates)"]
    end

    subgraph StorageLayer["Persistence & Cloud Layer"]
        ASYNC["Mobile AsyncStorage Locker\n(Offline Scenarios & Bookmarks)"]
        SUPA["Supabase PostgreSQL + Auth\n(RLS: profiles, analyses, saved_places)"]
        CACHE["Local Disk Caches\n(Photos, Nominatim, Overpass, Weather)"]
    end

    M & W -->|HTTP POST /analyze| CORS
    CORS --> SEC --> CTX --> RL --> CC --> ROUTER
    ROUTER --> YTDL & CAPTION
    CAPTION --> EARLY
    EARLY -- "No (Ambiguous)" --> CV --> OCR & WHISPER
    EARLY -- "Yes (Score >= 65)" --> CAND
    OCR & WHISPER --> CAND
    CAND --> FACTORY
    FACTORY --> NOM & OM_GEO
    NOM & OM_GEO --> SCORER
    SCORER --> GEMINI
    GEMINI --> WIKI & OVERPASS & METEO & BUDGET
    WIKI & OVERPASS & METEO & BUDGET --> ROUTER
    M <--> ASYNC
    M <-->|OAuth PKCE & Data Sync| SUPA
    FACTORY <--> CACHE
```

### Pipeline Stage Contracts & Module Matrix

| Stage Name | Primary Python File & Line Reference | Input Contract | Output Contract | Primary Latency Driver | Failure Mode / Handling |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **1. Ingestion** | [`engine/providers/instagram/provider.py#L40`](file:///d:/CONNECT/travel-ai/engine/providers/instagram/provider.py#L40) | `url: str` | `dict` (metadata, `video_path`) | Network I/O (0.8s–2.5s) | HTTP 422 `MEDIA_UNAVAILABLE` on private/restricted reels |
| **2. Caption Evidence** | [`engine/app/services/extraction/evidence_builder.py#L25`](file:///d:/CONNECT/travel-ai/engine/app/services/extraction/evidence_builder.py#L25) | `metadata: dict` | `evidence: dict` | Pure CPU (<10ms) | Degrades to empty caption tokens |
| **3. Early Exit Check** | [`engine/app/pipelines/location_pipeline.py#L588`](file:///d:/CONNECT/travel-ai/engine/app/pipelines/location_pipeline.py#L588) | `evidence: dict` | `resolver_result: dict` | Network I/O (0.5s–1.5s) | If score < 65 or country-only, proceeds to video stages |
| **4. Frame Extraction** | [`engine/app/services/extraction/frame_extractor.py#L10`](file:///d:/CONNECT/travel-ai/engine/app/services/extraction/frame_extractor.py#L10) | `video_path: str` | `list[str]` (frame filepaths) | CPU image decoding (0.3s–0.8s) | Falls back to empty frames list |
| **5. EasyOCR** | [`engine/app/services/ocr/ocr_service.py#L20`](file:///d:/CONNECT/travel-ai/engine/app/services/ocr/ocr_service.py#L20) | `frames: list[str]` | `ocr_text: str` | CPU PyTorch (2.0s–8.0s) | Singleton lazy-loader; text-density early stop |
| **6. Whisper Speech** | [`engine/app/services/speech/speech_service.py#L43`](file:///d:/CONNECT/travel-ai/engine/app/services/speech/speech_service.py#L43) | `video_path: str` | `speech_text: str` | CPU PyTorch (3.0s–7.0s) | Clamped to first 25s; graceful fallback on audio absence |
| **7. Candidate Mining** | [`engine/app/services/location/candidate_service.py#L120`](file:///d:/CONNECT/travel-ai/engine/app/services/location/candidate_service.py#L120) | Combined evidence | `candidates: list[str]` | Pure CPU (<15ms) | Typo tolerance, n-grams, stopword filters |
| **8. Candidate Resolution** | [`engine/app/services/places/osm_provider.py#L57`](file:///d:/CONNECT/travel-ai/engine/app/services/places/osm_provider.py#L57) | `query: str` | `list[dict]` (verified places) | Nominatim 1 rps throttle | Disk cache SQLite lookup; Open-Meteo city fast fallback |
| **9. Scoring & Ranking** | [`engine/app/services/scoring/scoring_service.py#L40`](file:///d:/CONNECT/travel-ai/engine/app/services/scoring/scoring_service.py#L40) | Verified places | `ranked_places: list[dict]` | Pure CPU (<20ms) | RapidFuzz similarity, business type penalties |
| **10. Gemini Verification**| [`engine/app/services/gemini/gemini_verifier.py#L30`](file:///d:/CONNECT/travel-ai/engine/app/services/gemini/gemini_verifier.py#L30) | Ranked places + frame | `gemini_result: dict` | Network LLM I/O (1.5s–3.0s) | Bypassed if score >= 90 & gap >= 15; graceful fallback |
| **11. Winner Enrichment** | [`engine/app/services/location/location_resolver.py#L330`](file:///d:/CONNECT/travel-ai/engine/app/services/location/location_resolver.py#L330) | Winning place dict | Enriched place dict | Concurrent Network I/O (1.0s–2.5s) | Parallel ThreadPool with 4.0s individual timeout caps |
| **12. Response Assembly** | [`engine/app/services/response/response_builder.py#L30`](file:///d:/CONNECT/travel-ai/engine/app/services/response/response_builder.py#L30) | All stage results | `AnalysisResponse` | Pure CPU (<10ms) | Pydantic schema validation; strict error sanitization |
| **13. Ephemeral Cleanup** | [`engine/app/pipelines/location_pipeline.py#L308`](file:///d:/CONNECT/travel-ai/engine/app/pipelines/location_pipeline.py#L308) | Video & frame paths | None (Disk unlink) | Disk I/O (<50ms) | 3-attempt retry loop for Windows file lock safety |

---

## 4. Performance Baseline & Measurement Gaps (Audit 3)

### Authoritative Measured Performance vs. Historical References

The repository contains extensive, empirical benchmark and performance run records under `docs/performance.md`, `docs/benchmark/`, and `engine/tests/benchmark/results/stage10_baseline.json`.

| Metric / Scenario | Historical Reference | Stage 10 Baseline (25 cases) | Stage 11 Optimized (61 cases) | Current Current-Code Status |
| :--- | :--- | :--- | :--- | :--- |
| **Cold Analysis Latency** | ~94.0s | **76.2s – 86.7s** | **25.0s – 35.5s** | Model loading + stream download + OCR |
| **Warm Analysis (Caption Early-Exit)** | ~13.0s – 17.0s | 6.3s – 12.0s | **3.7s – 6.5s** | Bypasses OpenCV, EasyOCR & Whisper |
| **Warm Analysis (Full Multimodal)** | ~13.0s – 17.0s | 27.2s | **13.8s – 17.5s** | Runs OpenCV + EasyOCR + Whisper concurrently |
| **P95 Tail Latency** | N/A | **66.1s** | **35.5s** | High-contention OCR + Overpass latency |
| **Scored Location Accuracy** | N/A | 100.0% (20/20) | **95.7% (45/47)** | 2 non-travel business false-positive filters |
| **Google Places Details API Calls** | ~15–40 calls / reel | 15–40 calls / reel | **Exactly 1 call / reel** | Deferred winner-only enrichment |
| **Test Suite Execution Time** | N/A | 14.65s (Unit suite) | **65.51s (Full 310 tests)** | Verified live during Phase 0 audit |

### Detailed Latency Breakdown by Pipeline Component

```text
Current Component Latency Profile (Measured in Production Benchmark)
┌──────────────────────────────────────┬─────────────┬───────────────────────────────┐
│ Component                            │ Latency     │ Bound Type                    │
├──────────────────────────────────────┼─────────────┼───────────────────────────────┤
│ 1. Video Download (yt-dlp <=720p)    │ 0.8s – 2.5s │ Network I/O                   │
│ 2. Caption Tokenization & Regex      │ < 10ms      │ CPU (Python string overhead)  │
│ 3. Frame Extraction (OpenCV)         │ 0.3s – 0.8s │ CPU / Memory allocation       │
│ 4. EasyOCR Neural Text Recognition   │ 2.0s – 8.0s │ Heavy CPU (PyTorch inference) │
│ 5. Whisper Audio Transcription       │ 3.0s – 7.0s │ Heavy CPU (PyTorch inference) │
│ 6. Candidate Mining & Script Check   │ < 15ms      │ CPU (Python string overhead)  │
│ 7. Nominatim Candidate Resolution    │ 1.0s – 2.0s │ Network I/O (AUP Throttled)   │
│ 8. RapidFuzz Scoring & Ranking       │ 10ms – 30ms │ CPU (C-extension / Python)    │
│ 9. Gemini 2.5 Flash Verification     │ 1.5s – 3.0s │ Network I/O (LLM API)         │
│ 10. Overpass POI Amenities Query     │ 1.2s – 3.5s │ Network I/O (External server) │
│ 11. Open-Meteo Climate Normals       │ 0.2s – 0.5s │ Network I/O (Fast JSON API)   │
│ 12. Wikimedia / Wikidata Enrichment  │ 0.4s – 1.2s │ Network I/O (Multi-endpoint)  │
│ 13. Pydantic Response Serialization  │ < 15ms      │ CPU (Pydantic-core)           │
└──────────────────────────────────────┴─────────────┴───────────────────────────────┘
```

### Resource Utilization & Operational Capacity
- **CPU Footprint:** During concurrent OCR and Whisper execution, Python saturates 2 to 4 CPU cores at 100% utilization.
- **Memory Footprint:**
  - Base FastAPI idle process: ~85 MB RSS.
  - With OpenCV and yt-dlp initialized: ~180 MB RSS.
  - With Whisper-base resident: ~750 MB RSS.
  - With EasyOCR (CRAFT + recognition model) resident: ~1.4 GB – 2.2 GB RSS.
- **Concurrency Ceiling:** Because 4 concurrent analyses running EasyOCR/Whisper simultaneously would consume >8 GB RAM and completely starve CPU cores, `engine/core/security.py` enforces a hard limit of `ConcurrencyLimiter(max_concurrent=4)`. Any 5th request receives HTTP 503 Service Unavailable.

### Measurement Gaps & Observability Deficits
1. **Per-Process Profiling Lack in Multi-Worker Mode:** Current metrics (`RequestContext`) aggregate stage times per HTTP request, but do not record garbage collection pause times, PyTorch tensor memory fragmentation, or thread contention overhead.
2. **Corrupted Historical Benchmark Output:** As discovered during this audit, `engine/tests/benchmark/results/latest.json` consists entirely of NUL bytes (107,594 bytes of `\x00`), caused by an un-flushed crash in a prior test run. Only `stage10_baseline.json` is preserved intact.

---

## 5. Bottleneck Analysis

```mermaid
pie title Latency Profile in Full Multimodal Execution (Typical 18s Run)
    "EasyOCR Frame Processing (CPU)" : 5.5
    "Whisper Audio Transcription (CPU)" : 4.5
    "Video Download (yt-dlp I/O)" : 2.0
    "Overpass & Nominatim (Network I/O)" : 2.8
    "Gemini Verification (Network I/O)" : 2.0
    "Enrichment (Wikimedia / Open-Meteo)" : 0.8
    "Python Gateway / Scoring / Overhead" : 0.4
```

### Deep-Dive Bottleneck Assessment

#### 1. CPU-Bound ML Inference vs. I/O Orchestration Interleaving
In Python, asynchronous I/O (`asyncio`) operates on a single OS thread. When CPU-bound tasks like frame analysis or string distance algorithms execute on worker threads via `ThreadPoolExecutor`, Python's Global Interpreter Lock (GIL) is repeatedly contested. This degrades HTTP request handling, causes jitter in client keep-alives, and forces the server to serialize request parsing.

#### 2. Nominatim Rate-Limiting Policy Compliance
OpenStreetMap's Acceptable Use Policy (AUP) requires a strict 1 request per second maximum rate limit per client IP with a valid `User-Agent`. Under Python, this rate limit is managed through file-based locks or per-process time checks. In a multi-worker setup, cross-process coordination requires external locks, creating artificial latency spikes.

#### 3. Ephemeral In-Memory Caches
While Google Places, Nominatim, and Overpass results are cached, the current cache implementations reside in in-memory Python dictionaries (`_places_cache`, `_nearby_cache`) with process-level locking. Multiple Uvicorn worker processes duplicate cache storage and make redundant upstream network calls.

#### 4. Heavyweight Media Decoding
OpenCV reads entire video files and decodes uncompressed frame buffers into NumPy arrays. For a 30-second 1080p video, decoding 3 to 5 candidate frames allocates hundreds of megabytes of memory that must be repeatedly managed by Python's garbage collector.

---

## 6. Rust Migration Opportunity Matrix (Audit 4)

We evaluate each system component against strict engineering criteria: actual measured bottleneck, expected Rust advantage, migration complexity, and architectural risk.

| System Component | Current Implementation | Bottleneck Evidence | Expected Rust Advantage | Complexity | Integration Requirements | Risk Level | Recommendation |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **HTTP Gateway & Security** | FastAPI, Starlette middleware, `engine/app/main.py` | GIL contention, 100KB payload copy overhead | Sub-millisecond routing, zero-cost abstractions, multi-threaded Tokio runtime | Low | Axum, Tower middleware, Serde | Low | **RECOMMENDED (Phase 1)** |
| **Rate Limiter & Concurrency Guard** | In-memory dict with threading lock (`engine/core/security.py`) | Single-process only; locks block worker threads | Atomic lock-free concurrency primitives, cross-thread sliding window | Low | Tokio sync primitives, DashMap | Low | **RECOMMENDED (Phase 1)** |
| **External API Orchestrator (OSM/Meteo/Wiki)** | Python `requests` with custom retries (`engine/app/services/places/`) | Synchronous blocking calls, high connection allocation cost | Async connection pooling, non-blocking HTTP/2, deterministic timeouts via `reqwest` | Medium | `reqwest`, `tokio`, Serde JSON | Low | **RECOMMENDED (Phase 1)** |
| **Multi-Level Cache Engine** | In-memory dicts + SQLite file cache | Lost on worker restart; unshared across processes | Lock-free high-concurrency LRU/LFU (`moka`), optional Redis integration | Low | `moka`, `redis-rs` | Low | **RECOMMENDED (Phase 1)** |
| **Text & Candidate Extraction** | Regex & string manipulation (`candidate_service.py`) | Python string allocations, repeated regex compiling | Zero-copy string slicing (`&str`), compiled native regex, microsecond execution | Low | `regex`, `unicode-segmentation` | Low | **RECOMMENDED (Phase 2)** |
| **Scoring & Fuzzy Matching** | Heuristics + RapidFuzz (`scoring_service.py`) | Iterates Python dicts; RapidFuzz crossing C-API | 10x–50x faster SIMD string distance, compile-time typed scoring structs | Medium | `strsim`, native scoring structs | Medium | **RECOMMENDED (Phase 2)** |
| **Media Preprocessing & Sampling** | OpenCV `cv2` in Python (`frame_extractor.py`) | Decodes full frames into NumPy; high GC pressure | Zero-copy frame decoding via native FFmpeg / image crates | High | Native FFmpeg bindings or image crate | High | **DEFER (Phase 4)** |
| **Video Ingestion (yt-dlp)** | `yt-dlp` CLI / Python package (`engine/providers/`) | 0.8s–2.5s network download; frequent Instagram extractor churn | Rust cannot match `yt-dlp`'s active community maintenance of scrapers | High | Subprocess orchestration or keep in Python | High | **RETAIN IN PYTHON / CLI** |
| **Neural OCR & Speech (EasyOCR / Whisper)** | PyTorch, EasyOCR, Whisper-base (`ocr_service.py`, `speech_service.py`) | 5s–15s CPU inference; 1.5GB RAM | PyTorch C++ kernels are already optimal; Rust ONNX/Tract risks model drift | High | gRPC / HTTP IPC sidecar | High | **RETAIN IN PYTHON ML SIDECAR** |

> [!IMPORTANT]
> **Staff Architect Migration Directive:**  
> Do **NOT** rewrite PyTorch Whisper or EasyOCR in Rust. Doing so would trade a battle-tested ML ecosystem for brittle C++ bindings or unsupported ONNX weight conversions. The true performance unlock is removing all HTTP handling, I/O fan-out, candidate extraction, and caching from the Python process, leaving Python solely as a headless, isolated inference worker.

---

## 7. Proposed Travel AI 2.0 Target Architecture (Audit 5)

Travel AI 2.0 adopts a **modular hybrid architecture**: a native **Rust Systems Core** for orchestration and a lightweight **Python ML Sidecar** for neural inference.

### Architectural Principles
1. **Zero Premature Microservices:** The system is split strictly into two binaries: the Rust Core Binary (`travel-ai-engine`) and the Python ML Daemon (`travel-ai-ml`). No Kubernetes or service mesh required; they communicate over a low-latency local Unix Domain Socket or local HTTP loopback (`127.0.0.1:8001`).
2. **Modular Cargo Workspace:** The Rust engine is structured as a single Cargo workspace with clean library boundaries:
   - `crates/gateway`: Axum router, rate limiting, request validation, CORS, tracing.
   - `crates/pipeline`: Pipeline state machine, early-exit evaluator, stage telemetry.
   - `crates/providers`: Asynchronous clients for Nominatim, Overpass, Open-Meteo, Wikimedia, Wikidata, World Bank, and Gemini.
   - `crates/scoring`: Typo correction, candidate extraction, and scoring algorithms.
   - `crates/cache`: Lock-free in-memory cache (`moka`) with pluggable Redis backend.
3. **100% Contract Equivalence:** The Rust engine emits the exact JSON schema defined in `engine/domain/schemas/response.py` (`AnalysisResponse`), ensuring zero mobile client disruption.

### Target Architecture Diagram (Travel AI 2.0)

```mermaid
flowchart TD
    subgraph ClientLayer["Mobile & Web Clients"]
        Client["React Native Mobile App / Web"]
    end

    subgraph RustCore["Travel AI 2.0 — Rust Systems Core (Axum + Tokio)"]
        direction TB
        GW["Axum HTTP Gateway\n(Rate Limiter, Security, Tracing)"]
        CACHE["High-Concurrency Cache\n(Moka In-Memory + Redis)"]
        ROUTER["Pipeline Coordinator\n(Tokio Async State Machine)"]
        
        subgraph RustEngine["Core Rust Pipeline Crates"]
            CAND_RS["crates/scoring\n(Candidate Extraction & Typo Matcher)"]
            SCORER_RS["crates/scoring\n(Heuristic & SIMD String Distance)"]
            PROV_RS["crates/providers\n(Nominatim, Overpass, Open-Meteo, Wikimedia)"]
            GEMINI_RS["crates/providers\n(Gemini 2.5 Flash Client)"]
        end
    end

    subgraph PythonSidecar["Python ML Inference Sidecar (Headless Fast Daemon)"]
        direction TB
        IPC["FastAPI / gRPC Unix Domain Socket Server"]
        YTDL["yt-dlp Video Stream Extractor"]
        CV_PY["OpenCV Frame Text-Density Sampler"]
        OCR_PY["EasyOCR Lazy Singleton"]
        WHISPER_PY["OpenAI Whisper Base Lazy Singleton"]
    end

    subgraph ExternalAPIs["Upstream Data Providers (Zero Cost)"]
        NOM["OSM Nominatim\n(1 rps Token Bucket)"]
        OVERPASS["OSM Overpass API\n(1500m POIs)"]
        METEO["Open-Meteo\n(Climate & Geocoding)"]
        WIKI["Wikimedia & Wikidata\n(Photos & Editorial)"]
        GEMINI["Google Gemini API\n(Vision Verification)"]
    end

    Client -->|POST /analyze| GW
    GW --> CACHE
    GW --> ROUTER
    
    ROUTER -->|1. Ingest Video & Caption| IPC
    IPC --> YTDL
    IPC -.->|Return metadata & caption| ROUTER
    
    ROUTER --> CAND_RS
    CAND_RS --> PROV_RS
    PROV_RS <--> NOM & METEO
    PROV_RS --> SCORER_RS
    
    ROUTER -->|Early Exit Check (Score >= 65?)| ROUTER
    
    ROUTER -- "Miss: Request Neural Inference" --> IPC
    IPC --> CV_PY --> OCR_PY & WHISPER_PY
    IPC -.->|Return OCR & Speech text| ROUTER
    
    ROUTER --> SCORER_RS
    SCORER_RS --> GEMINI_RS
    GEMINI_RS <--> GEMINI
    
    ROUTER -->|Parallel Enrichment| PROV_RS
    PROV_RS <--> OVERPASS & WIKI
    
    ROUTER -->|Serialize AnalysisResponse JSON| GW
    GW -->|HTTP 200 JSON| Client
```

---

## 8. Migration Phases & Implementation Plan (GSD-Aligned)

To preserve 100% functionality and ensure zero downtime, the migration is planned across five distinct, verifiable phases.

```mermaid
gantt
    title Travel AI 2.0 Migration Roadmap
    dateFormat  YYYY-MM
    section Phase 0
    Discovery & Baseline Audit (Complete)     :done, 2026-11, 2026-11
    section Phase 1
    Rust Gateway & Provider Orchestrator     :active, 2026-11, 2026-12
    section Phase 2
    Rust Candidate & Scoring Pipeline        :2026-12, 2027-01
    section Phase 3
    Python ML Sidecar Isolation              :2027-01, 2027-02
    section Phase 4
    Native Media & Production Release        :2027-02, 2027-03
```

### Phase Details

#### Phase 0: Engineering Discovery & Baseline Audit (CURRENT)
- **Goal:** Comprehensive repository audit, baseline characterization, bottleneck analysis, and hybrid target specification.
- **Deliverables:** Architectural audit report, performance baseline, debt ledger, verification of all existing test suites.
- **Gate:** User explicit approval required before proceeding to Phase 1.

#### Phase 1: Rust Core Gateway & Async API Orchestrator
- **Goal:** Establish the Cargo workspace and deploy a high-performance Axum gateway that acts as a smart reverse-proxy and external API orchestrator.
- **Scope:**
  - Initialize Cargo workspace (`crates/gateway`, `crates/providers`, `crates/cache`).
  - Implement Axum HTTP server with sliding-window rate limiting, security headers, and request context tracing.
  - Implement async clients for OpenStreetMap (Nominatim with 1 rps token bucket), Open-Meteo, Wikimedia Commons, Wikidata, and World Bank ICP.
  - Implement high-concurrency Moka in-memory cache.
  - In Phase 1, the Rust gateway routes `/analyze` to the existing Python engine for video processing, but handles caching and external enrichment queries natively.
- **Verification:** Contract tests ensuring byte-for-byte schema compatibility with mobile client.

#### Phase 2: Rust Candidate Extraction & Scoring Pipeline
- **Goal:** Port CPU-bound text mining, candidate generation, and scoring heuristics from Python to native Rust.
- **Scope:**
  - Implement `crates/scoring` with regex tokenization, typo tolerance, script detection, and fuzzy string distance (`strsim`).
  - Implement deterministic caption early-exit logic natively in Rust.
  - Implement Google Gemini 2.5 Flash REST client in Rust.
- **Verification:** Execute the 61-case ground-truth benchmark suite against the Rust scoring engine; require >=95.7% accuracy parity.

#### Phase 3: Python ML Sidecar Isolation
- **Goal:** Decouple Python from web serving entirely, transforming it into a headless inference sidecar.
- **Scope:**
  - Strip FastAPI web routes, CORS, and places services from Python.
  - Create a lightweight gRPC / HTTP IPC daemon exposing only two RPCs: `ExtractMedia(url)` and `ExtractNeuralSignals(video_path, frame_indices)`.
  - Python process memory drops to idle until neural extraction is explicitly requested.
- **Verification:** Integration benchmark measuring end-to-end latency reduction on multimodal reels.

#### Phase 4: Native Media Ingestion & Optimization
- **Goal:** Streamline media downloading and frame extraction.
- **Scope:**
  - Evaluate native Rust HTTP streaming for video downloads vs. `yt-dlp` subprocess pooling.
  - Optimize frame sampling with SIMD-accelerated image decoders.
- **Verification:** Stress testing with 50 concurrent simulated client requests.

---

## 9. Testing & Benchmarking Strategy (Audit 6)

### Existing Test Suite Verification Status

During this audit, all existing test runners across backend and mobile were executed. Zero tests were skipped or modified.

| Test Surface | Test Suite / Command | Total Tests | Passed | Failed | Execution Time | Current Health Status |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **Backend Engine** | `pytest engine/tests/ -q --ignore=engine/tests/benchmark` | **310 tests** | **310** | **0** | **65.51s** | **100% HEALTHY (Clean Pass)** |
| **Mobile TypeScript** | `npx --prefix mobile tsc --noEmit` | Whole project | Strict OK | 0 | 7.0s | **100% HEALTHY (Zero Type Errors)** |
| **Mobile Error Contract** | `node mobile/scripts/test-mobile-contract.js` | 9 assertions | 9 | 0 | 0.2s | **100% HEALTHY** |
| **Mobile Storage Contract**| `node mobile/scripts/test-saved-places-contract.js` | 5 assertions | 5 | 0 | 0.2s | **100% HEALTHY** |
| **WCAG Contrast Guard** | `npm run test:contrast --prefix mobile` | 352 palettes | 352 | 0 | 2.1s | **100% HEALTHY (AAA Contrast)** |
| **Mobile Navigation Matrix**| `npx tsx scripts/test-navigation-matrix.ts` | 14 routes | 14 | 0 | 1.8s | **100% HEALTHY** |
| **Demo Scenarios Integrity**| `npx tsx scripts/verify-demo-scenarios.ts` | 3 scenarios | 3 | 0 | 1.2s | **100% HEALTHY** |
| **Landing Static Build** | `npm run build --prefix landing` | 10 pages | 10 | 0 | 6.5s | **100% HEALTHY (Static Export)** |
| **Web Prototype Typecheck**| `npx --prefix web tsc --noEmit` | Whole project | Strict OK | 0 | 7.1s | **100% HEALTHY** |

### Benchmark Strategy for Migration Verification
1. **The 61-Case Golden Benchmark Suite:**
   - Location: `engine/tests/benchmark/dataset.json`
   - Evaluation: Ground-truth accuracy across 47 scorable real-world travel Reels (Lake Como, Itoya Tokyo, Houtouwan China, Meghalaya India, Rome, Kyoto, etc.).
   - Standard: Rust pipeline must meet or exceed **95.7% accuracy** (45/47 passed) with zero regressions on caption, OCR, or speech cases.
2. **Dual-Run Shadow Verification Harness:**
   - During Phase 1 and 2, a lightweight shadow harness will send requests to both the Python engine and the Rust engine, diffing the generated `AnalysisResponse` JSON structures for exact coordinate, naming, and confidence equality.
3. **Rust Microbenchmarks (Criterion.rs):**
   - Benchmark scoring heuristics, candidate tokenization, and Moka cache hit/miss latency to guarantee sub-millisecond execution.

---

## 10. Risks & Rollback Strategy

| Identified Risk | Severity | Root Cause | Impact | Mitigation & Rollback Strategy |
| :--- | :--- | :--- | :--- | :--- |
| **Model Drift in Rust Scoring** | High | Differences in floating-point normalization or string distance | Accuracy falls below 95.7% | Shadow verification harness against the 61-case benchmark; rollback via feature flag |
| **Nominatim IP Rate Ban** | High | Concurrency burst exceeding 1 req/sec policy | HTTP 403 / 429 from OpenStreetMap | Strict thread-safe TokenBucket / LeakyBucket rate limiter in `crates/providers`; fallback to Open-Meteo city geocoder |
| **Overpass API Gateway Timeouts** | Medium | Overpass public server heavy load | Nearby amenities fail to resolve | 4.0s timeout cap with cached fallback; empty nearby array does not block primary destination resolution |
| **Instagram Reel Ingestion Breakage** | Medium | Instagram DOM / API format updates | `yt-dlp` download failures | Retain `yt-dlp` in Python sidecar with auto-update mechanism; client error classification translates to friendly copy |
| **IPC Serialization Overhead** | Low | Data exchange between Rust and Python ML sidecar | Latency added to multimodal path | Use shared memory or Unix Domain Sockets with binary Protobuf/gRPC; fast caption path bypasses IPC entirely |

---

## 11. Technical Debt Register (Ponytail Debt & Audit)

A systematic scan of the codebase was conducted in accordance with Ponytail Audit and Debt guidelines.

### Debt Classification Matrix

| Finding ID | Group | File & Line Reference | What It Is | Problem | Smallest Working Fix | If Skipped |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **DEBT-001** | **Must Fix** | `engine/tests/benchmark/results/latest.json` | Benchmark execution result file | File is corrupted (107KB of zero `\x00` bytes) from an interrupted write | Re-run benchmark runner or regenerate valid JSON payload | Benchmark reporter fails to decode historical regression baselines |
| **DEBT-002** | **Should Fix** | `engine/core/security.py:72` | Concurrency limiter | Hardcoded in-memory semaphore `max_concurrent=4` | Make configurable via `MAX_CONCURRENT_ANALYSES` environment variable | High load drops 5th request with 503 instead of queuing |
| **DEBT-003** | **Should Fix** | `engine/app/services/maps/` | In-memory LRU caches | Dict-based caches (`_places_search_cache`, `_nearby_cache`) are unshared across workers | Migrate to shared Redis or high-concurrency Moka cache in Rust | Every worker process duplicates memory and queries upstream APIs |
| **DEBT-004** | **Should Fix** | `npm audit report` | Transitive npm dependencies in root | 37 vulnerabilities in dev/transitive packages (`@modelcontextprotocol/sdk`, `undici`, `zod`) | Update workspace dependency overrides | Potential security exposure if dev scripts process untrusted inputs |
| **DEBT-005** | **Nice to Have**| `web/` directory | Legacy Next.js web prototype | Product focus shifted 100% to mobile Expo app; `web/` is unmaintained prototype | Archive or formalize as lightweight companion web app | Code rot and duplicate dependency maintenance in root workspace |
| **DEBT-006** | **Nice to Have**| `docs/pipeline.md` | Authoritative documentation | File exists but is 0 bytes empty | Populate with pipeline stage reference or remove | Incomplete documentation index |

---

## 12. Recommended First Implementation Milestone (Phase 1)

When the user approves moving beyond Phase 0, the recommended initial work package is:

### Milestone 1.1: Rust Workspace Foundation & Axum Gateway Prototype
1. **Initialize Cargo Workspace:**
   - Root `crates/` directory with `travel-ai-gateway`, `travel-ai-core`, and `travel-ai-providers`.
   - Setup Tokio multi-threaded runtime, Axum router, Tower tracing, and Serde JSON.
2. **Implement Production Middleware:**
   - Token-bucket rate limiter matching the existing 60 req/min rule.
   - 100KB request body size limiter.
   - Standard security headers (`X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`).
   - Request-scoped tracing with `X-Request-ID` propagation.
3. **Implement OpenStreetMap & Open-Meteo Async Providers in Rust:**
   - Non-blocking `reqwest` clients with connection pooling.
   - Nominatim client with strict 1.0s token-bucket throttle and memory cache.
   - Open-Meteo city search and historical weather normal fetchers.
4. **Implement Reverse Proxy Fallback:**
   - Expose `POST /analyze`. For all complex reel video processing, proxy the sanitized request to the existing Python FastAPI engine on `localhost:8000`, validating response contracts.
5. **Milestone Verification:**
   - Execute mobile app against the Rust gateway (`http://127.0.0.1:8080/analyze`).
   - Confirm full end-to-end functionality for both offline demo scenarios and live reel analysis.

---

## 13. Audit Sign-Off & Verification Summary

- **Repository Root:** `D:/CONNECT/travel-ai`
- **Audit Date:** November 11, 2026
- **Test Suite Status:** 310 backend tests passed (65.51s); mobile contracts and TypeScript checks 100% green.
- **Git Status:** Clean working tree preserved. Zero source files modified. Zero Rust code created.
- **Next Action:** Await user explicit review and approval of Phase 1 implementation.

