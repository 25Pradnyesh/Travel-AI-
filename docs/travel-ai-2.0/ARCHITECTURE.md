# Travel AI 2.0 — System Architecture Specification

> **Document Role:** Authoritative System Architecture Specification  
> **Status:** Accepted Target Architecture | **Repository:** `travel-ai`  
> **Architecture Model:** Decoupled Hybrid Rust Core + Headless Python ML Sidecar

---

## 1. Architectural Philosophy & Principles

Travel AI 2.0 transforms an existing monolithic Python service into an ultra-lean, highly scalable hybrid systems architecture.

```mermaid
flowchart TD
    subgraph Clients["Clients"]
        Mobile["React Native / Expo Mobile App"]
        Web["Web Prototype / Landing"]
    end

    subgraph RustCore["Tier 1: Rust Systems Core (Axum + Tokio)"]
        Gateway["Axum Gateway (:8000)\n(Rate Limit, Security, CORS)"]
        Cache["Moka In-Memory Cache\n(TinyLFU, Lock-Free)"]
        Pipeline["Tokio Pipeline Coordinator\n(Early-Exit Evaluator)"]
        
        subgraph Crates["Internal Workspace Crates"]
            Scoring["crates/travel-ai-scoring\n(Candidate Mining & SIMD Matcher)"]
            Providers["crates/travel-ai-providers\n(Nominatim, Overpass, Meteo, Wiki, Gemini)"]
        end
    end

    subgraph PythonSidecar["Tier 2: Python ML Sidecar (Localhost / UDS)"]
        IPC["FastAPI / Uvicorn Headless Daemon (:8001)"]
        YTDL["yt-dlp Video Ingestion"]
        CV["OpenCV Keyframe Density Sampler"]
        OCR["EasyOCR CPU Reader (PyTorch)"]
        Whisper["Whisper Base Transcriber (PyTorch)"]
    end

    subgraph Upstream["External Zero-Cost Providers"]
        OSM["OSM Nominatim (1 rps) & Overpass"]
        Meteo["Open-Meteo Climate Normals"]
        Wiki["Wikimedia Commons & Wikidata"]
        Gemini["Google Gemini 2.5 Flash"]
    end

    Clients -->|POST /analyze| Gateway
    Gateway --> Cache
    Gateway --> Pipeline
    Pipeline --> Providers
    Providers <--> Upstream
    Pipeline --> Scoring
    Pipeline -.->|On-Demand Neural Signals| IPC
    IPC --> YTDL & CV & OCR & Whisper
```

### Core Design Invariants
1. **Separation of I/O Orchestration and Neural Inference:** I/O concurrency, caching, rate limiting, and candidate scoring are executed in Rust. Neural network weights (PyTorch) remain isolated in a Python micro-daemon.
2. **Instant Caption Fast-Path:** When video captions contain decisive location entities (Score >= 65 and non-country), Rust resolves and enriches the destination completely in **<2.0 seconds**, without invoking the Python ML sidecar.
3. **Strict Contract Preservation:** External REST contracts (`AnalysisResponse`) remain byte-for-byte compatible with existing mobile and web frontends.
4. **Epistemic Honesty:** Zero fabricated reviews or star ratings; transparent climate normals from Open-Meteo; purchasing-power budget ratios from World Bank ICP.

---

## 2. Component Architecture & Crate Topology

The Rust systems core is organized as a Cargo workspace with compile-time dependency boundaries:

```text
rust/
├── Cargo.toml
├── crates/
│   ├── travel-ai-core/             # Pure domain models, Serde structs, error categories
│   ├── travel-ai-cache/            # Moka high-concurrency cache & optional Redis adapter
│   ├── travel-ai-providers/        # Upstream clients (Nominatim, Overpass, Meteo, Wiki, Gemini)
│   ├── travel-ai-scoring/          # Typo correction, candidate extraction, heuristic ranker
│   ├── travel-ai-pipeline/         # Orchestrator state machine, scratchpad lifecycle
│   └── travel-ai-gateway/          # Binary: Axum HTTP ingress, Tower middleware, tracing
```

### Detailed Crate Responsibilities

| Crate Name | Primary Role | Key Technologies | Downstream Dependencies |
| :--- | :--- | :--- | :--- |
| **`travel-ai-core`** | Domain types, canonical schemas, telemetry models | `serde`, `serde_json`, `thiserror`, `chrono` | None (Zero internal dependencies) |
| **`travel-ai-cache`** | High-performance multi-level caching | `moka` (future), `redis` (optional), `sha2` | `travel-ai-core` |
| **`travel-ai-providers`** | Non-blocking external API clients | `reqwest`, `governor`, `tokio`, `quick-xml` | `travel-ai-core`, `travel-ai-cache` |
| **`travel-ai-scoring`** | Candidate mining, regex, fuzzy matching | `regex`, `strsim`, `unicode-segmentation` | `travel-ai-core` |
| **`travel-ai-pipeline`** | Pipeline execution and early-exit evaluator | `tokio`, `futures`, `tempfile` | All library crates |
| **`travel-ai-gateway`** | Ingress HTTP server and CLI entrypoint | `axum`, `tower`, `tower-http`, `tracing` | `travel-ai-pipeline`, `travel-ai-core` |

---

## 3. Inter-Process Communication (IPC) Deep Dive

As established in [ADR-002](file:///d:/CONNECT/travel-ai/docs/travel-ai-2.0/decisions/ADR-002-ipc-mechanism.md), Travel AI 2.0 rejects in-process PyO3 FFI to prevent Python GIL contention and unmanaged PyTorch memory crashes from bringing down the Rust server.

```mermaid
sequenceDiagram
    autonumber
    participant C as Mobile Client
    participant R as Rust Core (Axum)
    participant P as Python ML Sidecar
    participant E as External APIs (OSM/Wiki)

    C->>R: POST /analyze { target_url }
    R->>R: Check Ingress Rate Limit & Concurrency Permit
    R->>P: POST /internal/v1/extract-media { url }
    P->>P: Run yt-dlp (Stream <= 720p)
    P-->>R: Return { metadata, video_path }
    
    R->>R: Candidate Extraction & Caption Heuristic Scoring
    alt Caption Score >= 65 and not Country (Fast-Path Hit)
        R->>E: Parallel Candidate Resolution & Winner Enrichment
        E-->>R: Geocoding, Climate, POIs & Photos
        R->>P: POST /internal/v1/cleanup { video_path }
        R-->>C: Return 200 OK AnalysisResponse (3.5s total)
    else Ambiguous or Low Confidence Caption (Multimodal Fallback)
        R->>P: POST /internal/v1/extract-neural { video_path }
        P->>P: Extract Frames (OpenCV) + Run EasyOCR & Whisper (CPU)
        P-->>R: Return { ocr_text, speech_text, frame_paths }
        R->>R: Combined Candidate Mining & Heuristic Ranking
        R->>E: Parallel Candidate Resolution & Gemini Verification
        E-->>R: Winner Verified & Enriched
        R->>P: POST /internal/v1/cleanup { video_path, frame_paths }
        R-->>C: Return 200 OK AnalysisResponse (14s total)
    end
```

### IPC Transport Specification
- **Development (Windows 11):** HTTP/1.1 over Loopback TCP (`http://127.0.0.1:8001`).
- **Production (Linux Containers):** HTTP/1.1 over Unix Domain Socket (`/var/run/travel-ai/sidecar.sock`).
- **Payload Format:** JSON serialized via `serde_json` (Rust) and `orjson` / `pydantic` (Python).
- **Zero Video Over the Wire:** Raw video files remain on the shared ephemeral scratchpad filesystem (`/tmp/assets/downloads/`); only metadata strings and filepaths cross the IPC interface.

---

## 4. Concurrency & Memory Management Model

### Rust Multi-Threaded Concurrency
- The Rust gateway runs on the **Tokio multi-threaded work-stealing runtime** (`#[tokio::main]`), utilizing all available CPU cores without Global Interpreter Lock constraints.
- Ingress requests are managed by an asynchronous semaphore (`MAX_GATEWAY_CONCURRENCY=64`).
- Upstream requests (Nominatim, Overpass, Open-Meteo, Wikimedia) execute in parallel using `futures::join_all` with bounded task timeouts.

### Python Sidecar Isolation
- The Python sidecar operates as a single worker process with internal thread pools for OpenCV and PyTorch.
- Bounded concurrency permit queue (`MAX_ML_CONCURRENCY=4`) in Rust buffers excess multimodal requests with a 5.0-second watchdog timer, eliminating abrupt HTTP 503 drops.

### Memory Profile Comparison

```text
Memory Footprint Comparison (RSS):
┌──────────────────────────────┬───────────────────────────────┐
│ Architecture                 │ Resident Memory (RSS)         │
├──────────────────────────────┼───────────────────────────────┤
│ Python Monolith (Current)    │ 1,800 MB – 2,400 MB per pod   │
│ Rust Core Gateway (2.0)      │ 20 MB – 35 MB per pod         │
│ Python ML Sidecar (2.0)      │ 1,200 MB (Invoked on-demand)  │
│ Total System Savings         │ ~40%–50% overall RAM reduction│
│ Horizontal Scaling Footprint │ Rust pods scale at 30MB each  │
└──────────────────────────────┴───────────────────────────────┘
```

---

## 5. Security & Data Integrity Boundaries

1. **Input Payload Sanitization:** Strict regex enforcement ensures only genuine Instagram Reel URLs (`instagram.com/reel/`, `instagram.com/p/`) are accepted. Non-compliant domains return `HTTP 400 Bad Request`.
2. **Payload Protection:** 100KB body limit via Tower middleware rejects oversized payloads before JSON parsing.
3. **SSRF and Path Traversal Prevention:** The Google Places photo proxy (`/places/photo`) strictly validates resource names (`places/[A-Za-z0-9_-]+/photos/[A-Za-z0-9_-]+`), forbidding path traversals or arbitrary URLs.
4. **Deterministic Secret Redaction:** API keys (`GEMINI_API_KEY`, `GOOGLE_PLACES_API_KEY`) and bearer tokens are automatically stripped from all logs and trace spans by `crates/travel-ai-core/telemetry`.
5. **Guaranteed Ephemeral Cleanup:** All downloaded videos (.mp4) and extracted frames are unlinked in a mandatory `finally` block with a 3-attempt retry loop to handle Windows file lock delays.

