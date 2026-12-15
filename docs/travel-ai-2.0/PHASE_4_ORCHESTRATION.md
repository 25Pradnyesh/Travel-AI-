# Travel AI 2.0 — Phase 4: Rust Orchestration & API Gateway

> **Phase:** 4 of 11 | **Status:** Planned  
> **Document Role:** Detailed Execution Plan  
> **Author:** Principal Software Architect, Rust Systems Engineer

---

## 1. Objective

Build the native Rust ingress API gateway and pipeline orchestration engine:
- Implement `crates/travel-ai-pipeline` (Tokio state machine coordinating providers, scoring, early exits, and scratchpad file lifecycles).
- Implement `crates/travel-ai-gateway` (Production-grade Axum HTTP service listening on port 8000).
- Integrate Tower middleware: 60 req/min sliding-window rate limiting, 100KB payload guard, CORS, security headers, and request-scoped tracing.
- Provide a seamless transition path by proxying unhandled requests to the existing Python engine while validating live contracts.

---

## 2. Scope

### In Scope
- Creation of `crates/travel-ai-pipeline` and binary crate `crates/travel-ai-gateway`.
- Production Axum HTTP server with graceful shutdown.
- Public REST endpoints: `POST /analyze`, `GET /health`, `GET /places/photo`.
- Pipeline state machine executing caption extraction, candidate resolution, scoring, early exit evaluation, and winner enrichment.
- Ephemeral scratchpad cleanup manager with Windows file lock retry loop.
- Ingress rate limiter (60 rpm, burst 15) and concurrency limiter with 5.0s queue watchdog.
- End-to-end execution against existing mobile contract tests (`mobile/scripts/test-mobile-contract.js`).

### Out of Scope
- Direct neural Whisper/EasyOCR execution in Rust (delegated to Python in Phase 5).
- Mobile application UI modifications.

---

## 3. Prerequisites

- Phases 1, 2, and 3 completed (Core, Cache, Providers, and Scoring crates available).
- Existing Python engine running on `localhost:8000` (for fallback testing).

---

## 4. Independently Verifiable Milestones & Implementation Tasks

```mermaid
graph TD
    M41["Milestone 4.1: Pipeline Orchestrator\n(crates/travel-ai-pipeline)"]
    M42["Milestone 4.2: Scratchpad Cleanup Manager\n(Windows Lock Retry Safety)"]
    M43["Milestone 4.3: Axum HTTP Gateway & Middleware\n(Rate Limit, Body Guard, CORS)"]
    M44["Milestone 4.4: Concurrency Queue & Watchdog\n(Permit Pool with 5.0s Timeout)"]
    M45["Milestone 4.5: REST Endpoints & Photo Proxy\n(/analyze, /health, /places/photo)"]
    M46["Milestone 4.6: End-to-End Contract Verification\n(Mobile Scripts & Pytest Parity)"]

    M41 --> M42
    M41 --> M43
    M43 --> M44
    M44 --> M45
    M42 & M45 --> M46
```

### Milestone 4.1: Pipeline Orchestrator State Machine (`crates/travel-ai-pipeline`)
- **Task 4.1.1:** Implement `LocationPipeline` coordinating evidence assembly, candidate resolution, and winner enrichment.
- **Task 4.1.2:** Implement parallel winner enrichment: run Wikimedia photos, Wikidata overview, Overpass POIs, Open-Meteo climate, and World Bank budget concurrently via `tokio::join!`.
- **Task 4.1.3:** Implement caption early-exit fast path: if `score >= 65.0` and `!is_country_only`, assemble final response immediately and terminate pipeline.
- **Parallelizable:** Independent start.

### Milestone 4.2: Ephemeral Scratchpad Lifecycle Manager
- **Task 4.2.1:** Implement `TempFileManager` tracking ephemeral video files (`.mp4`) and frame directories (`assets/frames/{request_id}/`).
- **Task 4.2.2:** Implement robust unlink routine with 3-attempt retry spaced by 50ms to prevent Windows `PermissionError` file-locking crashes.
- **Depends on:** Milestone 4.1.

### Milestone 4.3: Axum HTTP Gateway & Middleware (`crates/travel-ai-gateway`)
- **Task 4.3.1:** Initialize binary crate `crates/travel-ai-gateway` with Axum and Tokio.
- **Task 4.3.2:** Implement sliding-window rate limiter middleware (60 req/min per IP, burst 15) using `DashMap`.
- **Task 4.3.3:** Implement body size limit middleware rejecting payloads > 100KB with HTTP 413.
- **Task 4.3.4:** Implement standard security headers (`X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin`).
- **Depends on:** Milestone 4.1.

### Milestone 4.4: Concurrency Queue & Watchdog Limiter
- **Task 4.4.1:** Implement Tokio-based semaphore for ingress concurrency (`MAX_GATEWAY_CONCURRENCY=64`).
- **Task 4.4.2:** Implement ML sidecar concurrency permit pool (`MAX_ML_CONCURRENCY=4`) with a 5.0-second queue timeout. If permit acquired, request proceeds; if timeout expires, returns `HTTP 503 Service Unavailable`.
- **Depends on:** Milestone 4.3.

### Milestone 4.5: REST Endpoints & Photo Proxy
- **Task 4.5.1:** Implement `POST /analyze` handling input validation, triggering pipeline, and returning `AnalysisResponse`.
- **Task 4.5.2:** Implement `GET /health` reporting provider and cache statistics.
- **Task 4.5.3:** Implement `GET /places/photo` proxying upstream Google Place photos with SHA-256 disk caching and `X-Cache: HIT|MISS` headers.
- **Depends on:** Milestone 4.4.

### Milestone 4.6: End-to-End Contract Verification
- **Task 4.6.1:** Run mobile client contract tests (`node mobile/scripts/test-mobile-contract.js`) against the Axum gateway running on `127.0.0.1:8000`.
- **Task 4.6.2:** Verify all 9 error classification assertions pass with 100% precision.
- **Depends on:** Milestones 4.2 & 4.5.

---

## 5. Expected File & Directory Changes

```text
rust/crates/
├── travel-ai-pipeline/
│   ├── Cargo.toml
│   └── src/
│       ├── lib.rs
│       ├── state.rs
│       ├── orchestrator.rs
│       ├── enrichment.rs
│       └── cleanup.rs
└── travel-ai-gateway/
    ├── Cargo.toml
    └── src/
        ├── main.rs
        ├── server.rs
        ├── routes/
        │   ├── mod.rs
        │   ├── analyze.rs
        │   ├── health.rs
        │   └── photos.rs
        └── middleware/
            ├── mod.rs
            ├── rate_limit.rs
            ├── body_limit.rs
            ├── security_headers.rs
            └── tracing_ctx.rs
```

---

## 6. Architecture Decisions
- [ADR-001: Hybrid Architecture](file:///d:/CONNECT/travel-ai/docs/travel-ai-2.0/decisions/ADR-001-hybrid-architecture.md)
- [ADR-005: Concurrency Control and Rate Limiting](file:///d:/CONNECT/travel-ai/docs/travel-ai-2.0/decisions/ADR-005-concurrency-and-rate-limiting.md)

---

## 7. Dependencies
- Rust Crates: `axum = "0.7"`, `tower = "0.4"`, `tower-http = { version = "0.5", features = ["cors", "trace"] }`, `tokio = { version = "1.0", features = ["full"] }`, `dashmap = "5.5"`, `tempfile = "3.10"`.

---

## 8. Testing Strategy
1. **Middleware Tests:** Test rate-limiting by sending 65 requests from a test client; verify 61st through 65th return HTTP 429 with `Retry-After`.
2. **Payload Guard Tests:** Test sending 150KB payload; assert instant HTTP 413 rejection.
3. **Mobile Contract Verification:** Execute `node mobile/scripts/test-mobile-contract.js` against the live Rust gateway.

---

## 9. Benchmark Requirements
- Gateway routing & middleware overhead: `< 200 microseconds`.
- Caption fast-path end-to-end analysis: `< 2.0 seconds` (compared to 3.7s–6.5s in Python).

---

## 10. Acceptance Criteria
- [ ] `cargo run -p travel-ai-gateway` boots cleanly on port 8000.
- [ ] `node mobile/scripts/test-mobile-contract.js` passes all 9 tests against the Rust gateway.
- [ ] Photo proxy delivers cached photos with `X-Cache: HIT`.
- [ ] Scratchpad videos and frames are cleanly deleted after response delivery.

---

## 11. Risks & Rollback Strategy
- **Risk:** Gateway port conflict during local testing.
  - **Mitigation:** Gateway port configurable via `PORT` (default 8080 during testing, 8000 for production).
- **Rollback:** Switch traffic back to Python FastAPI on port 8000.

---

## 12. Deliverables
- Fully functioning Axum HTTP gateway and pipeline orchestrator.
- Complete middleware suite (rate limiting, security headers, tracing).
- Verified compatibility with mobile client error classification contracts.

---

## 13. Definition of Done
Mobile client contract tests pass, benchmark latency targets achieved, and phase sign-off recorded.

