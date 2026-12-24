# Travel AI 2.0 — Master Project Roadmap & Execution Plan

> **Document Role:** Central Master Project Plan & Execution Specification  
> **Repository:** `travel-ai` (D:/CONNECT/travel-ai)  
> **Status:** Official Master Roadmap | **Baseline Source:** `docs/TRAVEL_AI_2_0_DISCOVERY_AUDIT.md`  
> **Architecture:** Hybrid Rust Systems Core (Axum/Tokio/Serde) + Headless Python ML Sidecar (PyTorch/Whisper/EasyOCR)  
> **Date:** November 2026 | **Author:** Principal Software Architect, Rust Systems Engineer, Technical Project Manager  

---

## 1. Executive Summary & Objective

**Travel AI 2.0** represents the gradual, risk-managed architectural migration of the Travel AI backend from a monolithic Python service into an ultra-lean, highly scalable **hybrid Rust + Python system**.

The primary objectives are to:
1. **Accelerate Analysis Speed:** Cut caption fast-path latency from **3.7s–6.5s down to <2.0s**, and full multimodal latency from **13.8s–17.5s down to <10.0s**.
2. **Shrink Resource Consumption:** Reduce core orchestrator resident memory (RSS) from **1,800–2,400 MB down to <35 MB**.
3. **Expand Concurrency Capacity:** Eliminate the hardcoded 4-request concurrency ceiling, supporting **32+ concurrent requests** with intelligent queueing and watchdog guards.
4. **Harden Production Reliability:** Implement Tokio-native token-bucket rate limiting (strictly 1.0s for OpenStreetMap Nominatim), circuit-broken Overpass POI queries, and lock-free multi-level caching via `moka`.
5. **Preserve Complete Operational Continuity:** The existing application remains 100% functional throughout development; mobile clients, database tables, and external REST contracts experience zero breaking changes.

---

## 2. Current Verified Baseline (Phase 0 Truth)

All planning targets are anchored in the authoritative, empirical measurements verified during the Phase 0 audit:

| Dimension | Baseline Value (Stage 11 Validated) | Travel AI 2.0 Target Gate | Improvement Metric |
| :--- | :--- | :--- | :--- |
| **Caption Fast-Path Latency** | **3.7s – 6.5s** | **< 2.0s** | **~2.5x speedup** |
| **Full Multimodal Latency (Avg)** | **13.8s – 17.5s** | **< 10.0s** | **~1.75x speedup** |
| **P95 Tail Latency** | **35.5s** | **< 20.0s** | **~44% tail reduction** |
| **Historical Cold Start** | ~94.0s (Stage 8) / 25–35s (Stage 11) | **< 5.0s (Fast Path)** | **Instant startup** |
| **Core Process Memory (RSS)** | **1,200 MB – 2,400 MB** | **< 35 MB** | **>98% RAM reduction** |
| **Ingress Concurrency Limit** | **4 concurrent requests (Hard 503)** | **32+ concurrent requests** | **8x concurrency expansion** |
| **Scored Location Accuracy** | **95.7% (45/47 passed)** | **>= 95.7% (Zero regressions)**| **Parity guaranteed** |
| **Backend Test Suite Pass Rate** | **100% (310/310 passed in 65.5s)** | **100% pass rate** | **Zero test regressions** |

---

## 3. Master Architecture & Crate Topology

Travel AI 2.0 partitions responsibilities into two decoupled tiers:

```mermaid
flowchart TD
    subgraph Clients["Clients"]
        Mobile["React Native / Expo Mobile App (SDK 57)"]
        Landing["Showcase Landing (Next.js 16 Static)"]
    end

    subgraph RustCore["Tier 1: Rust Systems Core (Axum + Tokio)"]
        direction TB
        Gateway["crates/travel-ai-gateway (:8000)\n(Rate Limiter, Security, Tracing, CORS)"]
        Cache["crates/travel-ai-cache\n(Moka In-Memory TinyLFU + Redis)"]
        Pipeline["crates/travel-ai-pipeline\n(State Machine & Early-Exit Evaluator)"]
        Scoring["crates/travel-ai-scoring\n(Candidate Mining, SIMD strsim, Heuristics)"]
        Providers["crates/travel-ai-providers\n(Nominatim, Overpass, Meteo, Wiki, Gemini)"]
    end

    subgraph PythonSidecar["Tier 2: Headless Python ML Sidecar (:8001 / UDS)"]
        IPC["FastAPI / Uvicorn Headless Daemon"]
        YTDL["yt-dlp Video Stream Ingestion"]
        CV["OpenCV Keyframe Density Sampler"]
        OCR["EasyOCR CPU Reader (PyTorch)"]
        Whisper["Whisper Base Transcriber (PyTorch)"]
    end

    subgraph DataUpstream["External Zero-Cost Providers"]
        OSM["OSM Nominatim (1 rps) & Overpass"]
        Meteo["Open-Meteo Climate Normals"]
        Wiki["Wikimedia Commons & Wikidata"]
        Gemini["Google Gemini 2.5 Flash"]
    end

    Clients -->|POST /analyze| Gateway
    Gateway --> Cache
    Gateway --> Pipeline
    Pipeline --> Providers
    Providers <--> DataUpstream
    Pipeline --> Scoring
    Pipeline -.->|On-Demand Neural Signals| IPC
    IPC --> YTDL & CV & OCR & Whisper
```

### Architecture Decision Records (ADRs)
- [ADR-001: Hybrid Rust + Python Architecture](file:///d:/CONNECT/travel-ai/docs/travel-ai-2.0/decisions/ADR-001-hybrid-architecture.md)
- [ADR-002: Inter-Process Communication Mechanism](file:///d:/CONNECT/travel-ai/docs/travel-ai-2.0/decisions/ADR-002-ipc-mechanism.md)
- [ADR-003: Cargo Workspace Boundaries](file:///d:/CONNECT/travel-ai/docs/travel-ai-2.0/decisions/ADR-003-cargo-workspace-boundaries.md)
- [ADR-004: Multi-Level Caching Strategy](file:///d:/CONNECT/travel-ai/docs/travel-ai-2.0/decisions/ADR-004-caching-layer-design.md)
- [ADR-005: Concurrency Control and Rate Limiting](file:///d:/CONNECT/travel-ai/docs/travel-ai-2.0/decisions/ADR-005-concurrency-and-rate-limiting.md)
- [ADR-006: Resilient Provider Token Buckets](file:///d:/CONNECT/travel-ai/docs/travel-ai-2.0/decisions/ADR-006-resilient-provider-token-buckets.md)

---

## 4. End-to-End Phase Roadmap & Gantt Schedule

The 11-phase roadmap is structured to ensure that every phase delivers independently verifiable value with continuous rollback capability:

```mermaid
gantt
    title Travel AI 2.0 Master Execution Timeline
    dateFormat  YYYY-MM-DD
    section Phase 0
    Phase 0: Engineering Discovery (Complete)    :done, 2026-11-01, 2026-11-11
    section Phase 1
    Phase 1: Rust Foundation & Core Workspace   :active, 2026-11-12, 2026-11-25
    section Phase 2
    Phase 2: Rust Provider Ecosystem & Cache    :2026-11-26, 2026-12-10
    section Phase 3
    Phase 3: Rust Intelligence & Scoring Engine :2026-12-11, 2026-12-24
    section Phase 4
    Phase 4: Rust Orchestration & API Gateway   :2026-12-25, 2027-01-08
    section Phase 5
    Phase 5: Python ML Sidecar Isolation        :2027-01-09, 2027-01-22
    section Phase 6
    Phase 6: Performance Engineering & Tuning   :2027-01-23, 2027-02-05
    section Phase 7
    Phase 7: Data & Infrastructure Engineering  :2027-02-06, 2027-02-18
    section Phase 8
    Phase 8: Testing, Reliability & Fuzzing     :2027-02-19, 2027-03-03
    section Phase 9
    Phase 9: Deployment, Observability & CI/CD  :2027-03-04, 2027-03-16
    section Phase 10
    Phase 10: Controlled Production Migration   :2027-03-17, 2027-03-30
    section Phase 11
    Phase 11: General Availability (GA) Release :2027-03-31, 2027-04-07
```

---

## 5. Phase-by-Phase Execution Summary

### [Phase 1: Rust Foundation & Core Workspace](file:///d:/CONNECT/travel-ai/docs/travel-ai-2.0/PHASE_1_RUST_FOUNDATION.md)
- **Goal:** Initialize Cargo workspace and build `crates/travel-ai-core` (domain types, canonical Serde schemas, error taxonomy, configuration, and secret redaction).
- **Key Milestones:** M1.1 Workspace Setup → M1.2 Domain Models & Serde → M1.3 Error Taxonomy → M1.4 Config & Secrets → M1.5 Observability → M1.6 Debt Retirement (DEBT-001 corrupted benchmark file, DEBT-006 empty docs).
- **Parallelizable:** M1.6 can run independently from M1.1.

### [Phase 2: Rust Provider Ecosystem & Resilient Caching](file:///d:/CONNECT/travel-ai/docs/travel-ai-2.0/PHASE_2_PROVIDERS.md)
- **Goal:** Implement `crates/travel-ai-cache` (Moka lock-free in-memory cache) and `crates/travel-ai-providers` (async `reqwest` clients for Nominatim with 1.0s TokenBucket, Overpass with 4.0s timeout cap, Open-Meteo, Wikimedia, Wikidata, World Bank ICP, and Gemini 2.5 Flash).
- **Key Milestones:** M2.1 Moka Cache → M2.2 Nominatim/Open-Meteo → M2.3 Overpass POIs → M2.4 Wikimedia/Wikidata → M2.5 Climate/Budget → M2.6 Gemini Client → M2.7 WireMock Suite.
- **Parallelizable:** M2.6 (Gemini) can run in parallel with M2.2 (Nominatim).

### [Phase 3: Rust Intelligence & Scoring Engine](file:///d:/CONNECT/travel-ai/docs/travel-ai-2.0/PHASE_3_INTELLIGENCE_ENGINE.md)
- **Goal:** Port candidate mining, script detection (CJK, Cyrillic, Latin), typo tolerance, RapidFuzz-equivalent SIMD string distance (`strsim`), heuristic scoring, negative business filtering, early-exit evaluation, and honest abstention into `crates/travel-ai-scoring`.
- **Key Milestones:** M3.1 Tokenization & Scripts → M3.2 Typo Tolerance → M3.3 SIMD String Distance → M3.4 Scoring Heuristics → M3.5 Early-Exit & Abstention → M3.6 61-Case Parity Harness.
- **Parallelizable:** M3.2 and M3.3 can run concurrently once M3.1 completes.

### [Phase 4: Rust Orchestration & API Gateway](file:///d:/CONNECT/travel-ai/docs/travel-ai-2.0/PHASE_4_ORCHESTRATION.md)
- **Goal:** Implement `crates/travel-ai-pipeline` (Tokio state machine coordinating providers, scoring, early exits, scratchpad unlinking) and binary crate `crates/travel-ai-gateway` (Axum HTTP server on port 8000 with Tower rate limiting, 100KB body limit, security headers, photo proxy, and mobile contract verification).
- **Key Milestones:** M4.1 Pipeline Orchestrator → M4.2 Scratchpad Cleanup → M4.3 Axum Gateway & Middleware → M4.4 Concurrency Queue & Watchdog → M4.5 REST Endpoints → M4.6 Contract Verification.
- **Parallelizable:** M4.1 and M4.3 can begin concurrently.

### [Phase 5: Python ML Sidecar Isolation](file:///d:/CONNECT/travel-ai/docs/travel-ai-2.0/PHASE_5_PYTHON_SIDECAR.md)
- **Goal:** Strip public HTTP routing and places providers from Python, isolating PyTorch Whisper-base, EasyOCR, and yt-dlp inside a headless daemon (`engine/sidecar/`) communicating over Unix Domain Sockets (Linux) or Loopback TCP (Windows).
- **Key Milestones:** M5.1 Headless Sidecar Server → M5.2 IPC Endpoints → M5.3 Socket Transports → M5.4 Rust IPC Client → M5.5 Dual-Process Integration Test.
- **Parallelizable:** M5.2 and M5.3 can run in parallel.

### [Phase 6: Performance Engineering & System Tuning](file:///d:/CONNECT/travel-ai/docs/travel-ai-2.0/PHASE_6_PERFORMANCE.md)
- **Goal:** Microbenchmark hot paths via Criterion.rs (`rust/benches/`), implement zero-copy string slicing, tune Tokio connection pools and DNS caching, optimize Moka cache TinyLFU hit ratios, and achieve <2.0s fast-path and <10.0s multimodal targets.
- **Key Milestones:** M6.1 Criterion Suite → M6.2 Zero-Copy & SIMD → M6.3 Connection Pooling & DNS → M6.4 Cache Tuning → M6.5 Benchmark Validation.
- **Parallelizable:** M6.2, M6.3, and M6.4 can run concurrently once M6.1 is established.

### [Phase 7: Data & Infrastructure Engineering](file:///d:/CONNECT/travel-ai/docs/travel-ai-2.0/PHASE_7_INFRASTRUCTURE.md)
- **Goal:** Multi-stage Docker builds (<35MB Rust binary image), containerized Python sidecar, `docker-compose.yml` multi-container environment, Supabase PostgreSQL pool, Redis distributed cache adapter, and resolving DEBT-004 (transitive npm CVEs).
- **Key Milestones:** M7.1 Rust Dockerfile → M7.2 Python Dockerfile → M7.3 Docker Compose Stack → M7.4 Supabase Pool → M7.5 Redis Cache Adapter → M7.6 Dependency Audit (DEBT-004).
- **Parallelizable:** M7.1, M7.2, and M7.6 can run concurrently.

### [Phase 8: Testing, Reliability & Verification](file:///d:/CONNECT/travel-ai/docs/travel-ai-2.0/PHASE_8_TESTING_RELIABILITY.md)
- **Goal:** Full golden regression suite validation (47 scored cases >= 95.7% accuracy), property-based testing (`proptest`), security fuzzing (`cargo fuzz`), chaos fault-injection testing, and cross-platform mobile contract verification.
- **Key Milestones:** M8.1 Golden Benchmark Parity → M8.2 Property-Based Testing → M8.3 Security Fuzzing → M8.4 Chaos & Fault Injection → M8.5 Mobile Contract Verification.
- **Parallelizable:** M8.2 and M8.3 can run concurrently.

### [Phase 9: Deployment, Observability & Telemetry](file:///d:/CONNECT/travel-ai/docs/travel-ai-2.0/PHASE_9_DEPLOYMENT.md)
- **Goal:** Prometheus metrics exporter (`GET /metrics`), OpenTelemetry distributed tracing across Rust and Python, Grafana dashboard and alert configurations, GitHub Actions CI/CD workflows, and operational runbooks.
- **Key Milestones:** M9.1 Prometheus Metrics → M9.2 OpenTelemetry Tracing → M9.3 Grafana & Alerts → M9.4 CI/CD Workflows → M9.5 Operational Runbook.
- **Parallelizable:** M9.1 and M9.2 can run concurrently.

### [Phase 10: Controlled Production Migration](file:///d:/CONNECT/travel-ai/docs/travel-ai-2.0/PHASE_10_MIGRATION.md)
- **Goal:** Zero-downtime traffic cutover: Shadow Traffic Mirroring (diffing 1,000 requests) → Canary Routing (10% → 25% → 50% → 100%) → Automated Fallback & Rollback Drill → Retiring DEBT-005 (legacy `web/` cleanup).
- **Key Milestones:** M10.1 Migration Router → M10.2 Shadow Traffic & Diffs → M10.3 Canary Shifting → M10.4 Rollback Drill → M10.5 Legacy `web/` Archive (DEBT-005).
- **Parallelizable:** M10.5 can run in parallel with M10.1.

### [Phase 11: General Availability (GA) Release](file:///d:/CONNECT/travel-ai/docs/travel-ai-2.0/PHASE_11_RELEASE.md)
- **Goal:** Final 61-case benchmark certification, physical device mobile verification, root `README.md` refresh, final Ponytail quality audit, and executive GA sign-off.
- **Key Milestones:** M11.1 Benchmark Certification → M11.2 Mobile Certification → M11.3 Documentation Refresh → M11.4 Ponytail Quality Audit → M11.5 Executive Sign-Off.
- **Parallelizable:** M11.1 can run independently.

---

## 6. Comprehensive Risk Register & Mitigation Strategy

| Risk ID | Description & Severity | Root Cause | Impact | Mitigation Strategy | Rollback Action |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **RSK-01** | **Model Drift in Scoring** (High) | Floating-point differences in RapidFuzz vs Rust `strsim` | Accuracy drops below 95.7% on golden cases | Automated parity test suite compares score outputs on all 47 cases; flag any drift > 0.05 pts | Keep Python `scoring_service.py` active |
| **RSK-02** | **Nominatim Rate-Limit Ban** (High) | Burst requests exceeding 1 req/sec policy | IP blocked by OpenStreetMap Foundation | Strictly enforce `governor` TokenBucket (1 token / 1000ms); city-level fallback to Open-Meteo | Fallback immediately to Open-Meteo Geocoder |
| **RSK-03** | **Overpass Gateway Timeout** (Medium) | Public Overpass server cluster saturation | Nearby amenities fail to return | 4.0s timeout cap; circuit breaker trips to open after 3 timeouts; return empty nearby list | Primary destination resolution succeeds without nearby POIs |
| **RSK-04** | **Instagram Scraper Invalidation** (Medium) | Instagram updates frontend DOM / anti-bot scripts | `yt-dlp` download errors | Retain `yt-dlp` in Python sidecar with automated `pip install -U yt-dlp` pipeline | Mobile client shows clean "Reel temporarily inaccessible" message |
| **RSK-05** | **IPC Socket Permission Fault** (Low) | Linux Docker container volume permissions | Rust unable to connect to Python sidecar UDS | Implement dual transport: auto-fallback to Loopback TCP (`127.0.0.1:8001`) via env flag | Flip `SIDECAR_TRANSPORT=tcp` |

---

## 7. Master Acceptance Gates

Before any phase is marked complete, it must clear its designated acceptance gate:

```text
Travel AI 2.0 Master Quality & Performance Gates:
┌──────┬───────────────────────────────┬────────────────────────────────────────────────────────┐
│ Gate │ Phase                         │ Quantitative Acceptance Threshold                      │
├──────┼───────────────────────────────┼────────────────────────────────────────────────────────┤
│ G-01 │ Phase 1: Foundation           │ `cargo check` & `cargo test` clean; DEBT-001 resolved  │
│ G-02 │ Phase 2: Providers            │ 6 WireMock suites pass; Nominatim strictly 1 req/sec   │
│ G-03 │ Phase 3: Intelligence         │ 47 golden cases match Python winners 100%              │
│ G-04 │ Phase 4: Orchestration        │ 9/9 mobile contract tests pass against Axum on :8000   │
│ G-05 │ Phase 5: Python Sidecar       │ Dual-process end-to-end multimodal analysis < 14.0s    │
│ G-06 │ Phase 6: Performance          │ Fast path < 2.0s; Multimodal < 10.0s; P95 < 20.0s      │
│ G-07 │ Phase 7: Infrastructure       │ Rust Docker image < 35MB; npm audit reports 0 CVEs     │
│ G-08 │ Phase 8: Testing & Chaos      │ 61 golden cases >= 95.7% accuracy; 0 ReDoS fuzz panics │
│ G-09 │ Phase 9: Deployment           │ Prometheus `/metrics` scraping & OpenTelemetry traces  │
│ G-10 │ Phase 10: Migration           │ Shadow diff discrepancy < 0.5%; 0 dropped connections  │
│ G-11 │ Phase 11: Release GA          │ Final certification report published; README updated  │
└──────┴───────────────────────────────┴────────────────────────────────────────────────────────┘
```

---

## 8. Migration & Rollback Protocol

The migration protocol enforces a non-destructive zero-downtime rollout:

```mermaid
stateDiagram-v2
    [*] --> PythonPrimary: Baseline (1.0)
    PythonPrimary --> ShadowMode: MIGRATION_MODE=shadow
    ShadowMode --> Canary10: Audit Discrepancies < 0.5%
    Canary10 --> Canary25: 24h Clean Metrics
    Canary25 --> Canary50: 24h Clean Metrics
    Canary50 --> RustPrimary: 24h Clean Metrics (100% Cutover)
    
    Canary10 --> PythonPrimary: Anomaly Alert (Rollback)
    Canary25 --> PythonPrimary: Anomaly Alert (Rollback)
    Canary50 --> PythonPrimary: Anomaly Alert (Rollback)
    RustPrimary --> PythonPrimary: Emergency Switch (<100ms)
    
    RustPrimary --> GA: 7 Days Stable Operation
    GA --> [*]
```

---

## 9. Recommended First Implementation Milestone

The immediate, highest-leverage first milestone to execute upon approval is:

### **Milestone 1.1 + 1.2: Cargo Workspace Foundation & Core Domain Schemas**
1. Initialize `rust/Cargo.toml` with workspace configuration and compiler optimization flags.
2. Build `crates/travel-ai-core` implementing `AnalysisResponse`, `VerifiedPlace`, and canonical Serde schemas.
3. Validate round-trip JSON serialization against existing Python test fixtures (`engine/tests/test_response_builder.py`).
4. Re-run benchmark runner to cleanly overwrite corrupted `engine/tests/benchmark/results/latest.json` (retiring DEBT-001).

---

## 10. Documentation Index & Cross-References

| Document | Path | Description |
| :--- | :--- | :--- |
| **Phase 0 Baseline Audit** | [`docs/TRAVEL_AI_2_0_DISCOVERY_AUDIT.md`](file:///d:/CONNECT/travel-ai/docs/TRAVEL_AI_2_0_DISCOVERY_AUDIT.md) | Authoritative source of truth & baseline measurements |
| **System Architecture** | [`docs/travel-ai-2.0/ARCHITECTURE.md`](file:///d:/CONNECT/travel-ai/docs/travel-ai-2.0/ARCHITECTURE.md) | Deep architectural specification & IPC comparison |
| **API & IPC Contracts** | [`docs/travel-ai-2.0/API_CONTRACTS.md`](file:///d:/CONNECT/travel-ai/docs/travel-ai-2.0/API_CONTRACTS.md) | Ingress REST & internal sidecar IPC specifications |
| **Benchmark Protocol** | [`docs/travel-ai-2.0/BENCHMARK_PROTOCOL.md`](file:///d:/CONNECT/travel-ai/docs/travel-ai-2.0/BENCHMARK_PROTOCOL.md) | Measurement methodology & acceptance thresholds |
| **Technical Debt Ledger** | [`docs/travel-ai-2.0/TECHNICAL_DEBT.md`](file:///d:/CONNECT/travel-ai/docs/travel-ai-2.0/TECHNICAL_DEBT.md) | Ponytail debt tracking and retirement schedule |
| **Phase 1 Execution Plan** | [`docs/travel-ai-2.0/PHASE_1_RUST_FOUNDATION.md`](file:///d:/CONNECT/travel-ai/docs/travel-ai-2.0/PHASE_1_RUST_FOUNDATION.md) | Cargo workspace, domain models & debt retirement |
| **Phase 2 Execution Plan** | [`docs/travel-ai-2.0/PHASE_2_PROVIDERS.md`](file:///d:/CONNECT/travel-ai/docs/travel-ai-2.0/PHASE_2_PROVIDERS.md) | Moka cache & async provider ecosystem |
| **Phase 3 Execution Plan** | [`docs/travel-ai-2.0/PHASE_3_INTELLIGENCE_ENGINE.md`](file:///d:/CONNECT/travel-ai/docs/travel-ai-2.0/PHASE_3_INTELLIGENCE_ENGINE.md) | Candidate extraction, SIMD scoring & early exits |
| **Phase 4 Execution Plan** | [`docs/travel-ai-2.0/PHASE_4_ORCHESTRATION.md`](file:///d:/CONNECT/travel-ai/docs/travel-ai-2.0/PHASE_4_ORCHESTRATION.md) | Axum gateway, Tower middleware & contract testing |
| **Phase 5 Execution Plan** | [`docs/travel-ai-2.0/PHASE_5_PYTHON_SIDECAR.md`](file:///d:/CONNECT/travel-ai/docs/travel-ai-2.0/PHASE_5_PYTHON_SIDECAR.md) | Headless Python ML sidecar & IPC transport |
| **Phase 6 Execution Plan** | [`docs/travel-ai-2.0/PHASE_6_PERFORMANCE.md`](file:///d:/CONNECT/travel-ai/docs/travel-ai-2.0/PHASE_6_PERFORMANCE.md) | Criterion microbenchmarks & zero-copy tuning |
| **Phase 7 Execution Plan** | [`docs/travel-ai-2.0/PHASE_7_INFRASTRUCTURE.md`](file:///d:/CONNECT/travel-ai/docs/travel-ai-2.0/PHASE_7_INFRASTRUCTURE.md) | Multi-stage Docker, Supabase pool & Redis cache |
| **Phase 8 Execution Plan** | [`docs/travel-ai-2.0/PHASE_8_TESTING_RELIABILITY.md`](file:///d:/CONNECT/travel-ai/docs/travel-ai-2.0/PHASE_8_TESTING_RELIABILITY.md) | 61-case golden parity, proptest & cargo fuzz |
| **Phase 9 Execution Plan** | [`docs/travel-ai-2.0/PHASE_9_DEPLOYMENT.md`](file:///d:/CONNECT/travel-ai/docs/travel-ai-2.0/PHASE_9_DEPLOYMENT.md) | Prometheus metrics, OpenTelemetry & CI/CD |
| **Phase 10 Execution Plan**| [`docs/travel-ai-2.0/PHASE_10_MIGRATION.md`](file:///d:/CONNECT/travel-ai/docs/travel-ai-2.0/PHASE_10_MIGRATION.md) | Shadow traffic, canary shifting & rollback drills |
| **Phase 11 Execution Plan**| [`docs/travel-ai-2.0/PHASE_11_RELEASE.md`](file:///d:/CONNECT/travel-ai/docs/travel-ai-2.0/PHASE_11_RELEASE.md) | GA certification, README refresh & sign-off |
| **ADR Index** | [`docs/travel-ai-2.0/decisions/`](file:///d:/CONNECT/travel-ai/docs/travel-ai-2.0/decisions/) | 6 permanent architecture decision records |

---

## 11. Final Rule Compliance & Next Steps

All planning documents have been created. No code has been modified, no Cargo projects initialized, no dependencies installed, and no production changes executed.

**We are completely stopped and awaiting your explicit approval before initiating Phase 1 implementation.**

