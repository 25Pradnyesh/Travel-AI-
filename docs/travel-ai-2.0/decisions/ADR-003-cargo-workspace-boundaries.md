# ADR-003: Cargo Workspace Boundaries and Modular Architecture

- **Status:** Accepted
- **Date:** 2026-11-11
- **Deciders:** Principal Software Architect, Rust Systems Engineer
- **Consulted:** Phase 0 Discovery Audit

---

## 1. Context and Problem Statement

Travel AI 2.0 requires a modular, maintainable Rust codebase that cleanly isolates domain responsibilities without premature microservice proliferation.

A monolithic single-crate binary becomes difficult to unit-test, tightly couples external HTTP clients to scoring logic, and increases compilation times. Conversely, breaking the project into independent network services introduces distributed systems failure modes, network latency, and deployment complexity.

---

## 2. Decision Outcome

We adopt a **Single Cargo Workspace** containing modular, compile-time separated library crates and a single executable binary crate:

```text
rust/
├── Cargo.toml                      # Workspace root manifest
├── crates/
│   ├── travel-ai-core/             # Domain models, canonical schemas, error taxonomy
│   ├── travel-ai-cache/            # Moka in-memory & Redis distributed caching
│   ├── travel-ai-providers/        # Async HTTP clients: OSM, Overpass, Open-Meteo, Wikimedia, Gemini
│   ├── travel-ai-scoring/          # Candidate extraction, typo tolerance, scoring & ranking heuristics
│   ├── travel-ai-pipeline/         # Pipeline orchestration, early-exit state machine
│   └── travel-ai-gateway/          # Binary crate: Axum HTTP server, rate limiter, CLI entrypoint
```

### Crate Dependency Graph

```mermaid
graph TD
    GATEWAY["crates/travel-ai-gateway (bin)"]
    PIPELINE["crates/travel-ai-pipeline (lib)"]
    SCORING["crates/travel-ai-scoring (lib)"]
    PROVIDERS["crates/travel-ai-providers (lib)"]
    CACHE["crates/travel-ai-cache (lib)"]
    CORE["crates/travel-ai-core (lib)"]

    GATEWAY --> PIPELINE
    GATEWAY --> CACHE
    GATEWAY --> CORE
    PIPELINE --> SCORING
    PIPELINE --> PROVIDERS
    PIPELINE --> CACHE
    PIPELINE --> CORE
    SCORING --> CORE
    PROVIDERS --> CACHE
    PROVIDERS --> CORE
    CACHE --> CORE
```

---

## 3. Crate Responsibilities

1. **`travel-ai-core`:**
   - Pure domain models (`AnalysisResponse`, `VerifiedPlace`, `Evidence`, `PlaceDetails`).
   - Strong typing via Serde (`#[derive(Serialize, Deserialize, Clone, Debug)]`).
   - Zero I/O dependencies; compile-time fast.
   - Comprehensive error taxonomy (`TravelError`, `ErrorCategory`).
2. **`travel-ai-cache`:**
   - Abstraction trait: `CacheStore` with `get`, `set`, `invalidate`.
   - Implementations: `MokaCache` (lock-free in-memory) and `RedisCache` (optional distributed).
3. **`travel-ai-providers`:**
   - Asynchronous HTTP clients using `reqwest` and `tokio`.
   - OpenStreetMap Nominatim with strict 1.0s TokenBucket rate-limiter.
   - OSM Overpass client with timeout handling and 1500m bounding.
   - Open-Meteo geocoding and climate normals.
   - Wikimedia Commons and Wikidata factual overview clients.
   - Google Gemini 2.5 Flash REST client for multimodal verification.
4. **`travel-ai-scoring`:**
   - Typo-tolerant candidate generator (n-grams, script detection, stopword filtering).
   - Heuristic scoring engine (caption match, OCR match, speech match, country bonus, business exclusion).
   - Fast SIMD string distance algorithms via `strsim`.
5. **`travel-ai-pipeline`:**
   - Orchestrates the full journey from evidence to final response.
   - Evaluates caption fast early-exits (`score >= 65` and non-country).
   - Coordinates with Python ML sidecar for neural signals.
   - Implements guaranteed cleanup of scratchpad artifacts.
6. **`travel-ai-gateway`:**
   - Application entry point (`main.rs`).
   - Axum router for `POST /analyze`, `GET /health`, `GET /places/photo`.
   - Tower middleware: sliding-window rate limiter, body size limit (100KB), CORS, tracing context.

---

## 4. Consequences
- **Build Times:** Incremental compilation benefits from clear boundaries; changing scoring rules does not recompile providers or gateway.
- **Testability:** Each crate can be tested in complete isolation using unit tests and mock provider implementations.
- **Single Deployment Artifact:** Compiles into a single high-performance binary executable (`travel-ai-gateway.exe` or `travel-ai-gateway`).

