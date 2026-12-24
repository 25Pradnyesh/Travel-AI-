# ADR-001: Hybrid Rust + Python Architecture for Travel AI 2.0

- **Status:** Accepted
- **Date:** 2026-11-11
- **Deciders:** Principal Software Architect, Rust Systems Engineer, Backend Performance Engineer
- **Consulted:** Phase 0 Engineering Discovery & Baseline Audit (`docs/TRAVEL_AI_2_0_DISCOVERY_AUDIT.md`)

---

## 1. Context and Problem Statement

Travel AI (VAMO) is a production-grade travel discovery system that reverse-engineers Instagram Reels into verified destination dossiers, OpenStreetMap cartography, climate normals, and purchasing-power budget models.

The current system is built as a single Python FastAPI service (`engine/`). While Stage 11 optimizations reduced latency from 86.7s to 17.5s, the engine faces fundamental architectural ceilings:
1. **Global Interpreter Lock (GIL) & Event Loop Contention:** Heavy CPU operations (OpenCV frame analysis, text-density calculations, RapidFuzz scoring, regex extraction) block or degrade the asynchronous HTTP request loop in Uvicorn/FastAPI.
2. **Excessive Memory Footprint:** Loading neural models (EasyOCR CRAFT + recognition, OpenAI Whisper-base) requires **1.2 GB to 2.4 GB resident set size (RSS)** per worker process.
3. **Severe Concurrency Limitation:** To prevent out-of-memory crashes and CPU core thrashing, concurrency is artificially clamped to **4 concurrent requests** via an in-memory semaphore (`engine/core/security.py`).
4. **Ephemerality of In-Memory Caches:** Process-bound LRU caches are unshared across workers and lost upon restart.

We must decide whether to:
- A: Rewrite the entire system in 100% pure Rust (including ML inference).
- B: Continue scaling Python with multi-process workers and Celery/Redis queues.
- C: Adopt a decoupled hybrid architecture: Rust for HTTP routing, concurrency, caching, provider orchestration, and candidate scoring; Python for neural ML inference.

---

## 2. Decision Drivers

- **Performance & Latency:** Sub-millisecond gateway overhead, zero-allocation serialization, and instant caption early-exits.
- **Resource Efficiency:** Enable deployment of the core orchestrator on low-resource container nodes (<50 MB RSS vs. 2.4 GB RSS).
- **Safety & Maintainability:** Strict memory safety, compile-time data contract guarantees, zero runtime type errors.
- **ML Ecosystem Maturity:** Avoid porting complex neural networks (Whisper, EasyOCR) to unproven or fast-moving Rust ML frameworks (Burn/Candle/Tract) that risk subtle weight discrepancies and continuous maintenance toil.
- **Zero Client Interruption:** Existing React Native mobile app (`mobile/`) and Next.js web client must continue working with zero contract modifications.

---

## 3. Considered Options

### Option A: Complete 100% Rust Rewrite (Including Neural Inference)
- **Description:** Port all components, including Whisper and EasyOCR, to native Rust using ONNX Runtime, `candle`, or `tract`.
- **Pros:** Single compiled binary; lowest possible overall runtime memory.
- **Cons:** High risk of model drift; EasyOCR and Whisper Python packages contain complex pre/post-processing heuristics; `yt-dlp` cannot be easily replaced in Rust due to constant Instagram DOM/anti-bot churn.
- **Verdict:** **Rejected**.

### Option B: Pure Python Optimization (Gunicorn Multi-Worker + Celery/Redis)
- **Description:** Maintain pure Python, running multiple Uvicorn worker processes behind NGINX with Celery job queues.
- **Pros:** No language boundary; familiar Python stack.
- **Cons:** Each worker process duplicates the 1.5–2.4 GB memory footprint. Running 4 workers requires 8–10 GB RAM. Does not solve GIL contention on single workers.
- **Verdict:** **Rejected**.

### Option C: Decoupled Hybrid Rust Core + Python ML Sidecar
- **Description:** 
  - **Rust (Axum + Tokio + Serde + Reqwest + Moka):** High-performance core handling HTTP ingress, sliding-window rate limiting, multi-level caching, candidate parsing, scoring/ranking, and asynchronous external API fan-out (Nominatim, Overpass, Open-Meteo, Wikimedia, Wikidata, World Bank, Gemini).
  - **Python ML Sidecar:** Headless micro-daemon handling `yt-dlp` stream extraction, OpenCV keyframe sampling, EasyOCR text recognition, and Whisper speech transcription.
- **Pros:** 
  - Rust gateway operates at <30 MB RSS and handles thousands of concurrent requests.
  - Caption fast-path (~3.7s–6.5s) executes 100% in Rust without ever waking or contacting Python ML models.
  - Python ML sidecar is invoked strictly on demand when video OCR or audio transcription is required.
  - Battle-tested ML libraries (PyTorch/Whisper/EasyOCR) remain intact without model drift.
- **Cons:** Introduces an inter-process communication (IPC) boundary between Rust and Python.
- **Verdict:** **Accepted**.

---

## 4. Decision Outcome

**Chosen Option:** **Option C: Decoupled Hybrid Rust Core + Python ML Sidecar**.

### Key Architectural Boundaries
1. **Rust Core (`travel-ai-engine`):**
   - Public-facing HTTP server listening on `:8000` (or behind reverse proxy).
   - Serves `POST /analyze`, `GET /health`, `GET /places/photo`.
   - Executes Candidate Mining, Nominatim, Overpass, Open-Meteo, Wikimedia, Wikidata, World Bank, Gemini 2.5 Flash, and Scoring.
   - Evaluates Caption Early Exit (Score >= 65 and non-country).
2. **Python Sidecar (`travel-ai-ml`):**
   - Private internal server listening on localhost or Unix Domain Socket.
   - Exposes minimal RPCs: `ExtractMedia(url)` and `ExtractNeuralSignals(video_path, frame_indices)`.
   - Zero public HTTP exposure.

---

## 5. Consequences

### Positive
- Core orchestrator throughput increases by an estimated 5x–10x.
- 60%–70% of typical reels with unambiguous captions bypass Python ML entirely.
- Memory consumption of the primary orchestrator drops from 2,400 MB to <30 MB.
- Concurrency limit expands from 4 to 50+ concurrent requests.

### Negative / Trade-offs
- Two runtimes (Rust toolchain + Python virtual environment) must be maintained in deployment.
- IPC latency is introduced between Rust and Python (budgeted at <5ms over Unix domain sockets or HTTP/1.1 loopback).

---

## 6. Validation and Re-evaluation Triggers
- Must pass all 310 backend regression tests via contract testing.
- Must maintain >= 95.7% accuracy on the 61-case golden benchmark suite.

