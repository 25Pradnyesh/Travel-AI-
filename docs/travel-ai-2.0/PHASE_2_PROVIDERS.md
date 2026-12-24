# Travel AI 2.0 — Phase 2: Rust Provider Ecosystem & Resilient Caching

> **Phase:** 2 of 11 | **Status:** Planned  
> **Document Role:** Detailed Execution Plan  
> **Author:** Principal Software Architect, Rust Systems Engineer

---

## 1. Objective

Build the native, non-blocking external API provider ecosystem and high-concurrency caching layer in Rust:
- Implement `crates/travel-ai-cache` powered by `moka` (lock-free in-memory cache).
- Implement `crates/travel-ai-providers` with async `reqwest` clients for OpenStreetMap (Nominatim with 1.0s token-bucket rate limiting, Overpass POIs), Open-Meteo, Wikimedia Commons, Wikidata, World Bank ICP, and Google Gemini 2.5 Flash.
- Enforce strict upstream policy compliance (AUP) and circuit breakers.

---

## 2. Scope

### In Scope
- Creation of `crates/travel-ai-cache` with Moka TinyLFU cache and pluggable `CacheStore` trait.
- Creation of `crates/travel-ai-providers` with connection pooling, automatic retries, and exponential backoff.
- OpenStreetMap Nominatim client with token bucket rate-governor (strictly 1 req/sec).
- Overpass client for POI amenity scans (1500m radius, 20 max places, 4.0s timeout cap).
- Open-Meteo Geocoding client for instant city-level resolution fallback.
- Open-Meteo Climate client for 5-year / 30-year monthly temperature and rainfall normals.
- Wikimedia Commons and Wikidata clients with Creative Commons attribution parsing.
- World Bank ICP budget ratio calculations.
- Google Gemini 2.5 Flash REST client for multimodal verification.
- Mock server integration tests using `wiremock`.

### Out of Scope
- HTTP ingress routing or public endpoints (Phase 4).
- Candidate scoring and heuristic algorithms (Phase 3).
- Python ML sidecar modifications (Phase 5).

---

## 3. Prerequisites

- Phase 1 completed (`travel-ai-core` available in Cargo workspace).
- Access to external network for provider integration verification (or mock playback).

---

## 4. Independently Verifiable Milestones & Implementation Tasks

```mermaid
graph TD
    M21["Milestone 2.1: Moka Cache Layer\n(crates/travel-ai-cache)"]
    M22["Milestone 2.2: Nominatim & Open-Meteo Geocoding\n(Token Bucket Rate Limiter)"]
    M23["Milestone 2.3: Overpass POI Amenities\n(Circuit Breaker & Timeout)"]
    M24["Milestone 2.4: Wikimedia & Wikidata\n(Attribution License Parser)"]
    M25["Milestone 2.5: Climate & Budget Engine\n(Open-Meteo & World Bank ICP)"]
    M26["Milestone 2.6: Gemini 2.5 Flash Client\n(REST API & Fallback)"]
    M27["Milestone 2.7: Integration Suite\n(WireMock Verification)"]

    M21 --> M22
    M21 --> M23
    M21 --> M24
    M21 --> M25
    M22 & M23 & M24 & M25 & M26 --> M27
```

### Milestone 2.1: High-Concurrency Moka Cache (`crates/travel-ai-cache`)
- **Task 2.1.1:** Implement `CacheStore` trait supporting `get`, `set`, and `invalidate`.
- **Task 2.1.2:** Implement `MokaCache` using `moka::future::Cache` with TinyLFU admission and domain-specific TTLs (Geocoding: 7 days; Overpass: 24 hours; Climate: 30 days).
- **Task 2.1.3:** Implement string and coordinate normalization hashing (coordinates rounded to 3 decimals, query strings stripped/lowercased).
- **Parallelizable:** Independent start.

### Milestone 2.2: Nominatim & Open-Meteo Geocoding Clients
- **Task 2.2.1:** Implement Nominatim async client with `governor` rate limiter enforcing strictly 1 request every 1,000 milliseconds.
- **Task 2.2.2:** Enforce mandatory `User-Agent: VAMO-TravelAI/2.0 ({APP_CONTACT})`.
- **Task 2.2.3:** Implement Open-Meteo city search client as zero-wait fast path for city entities.
- **Depends on:** Milestone 2.1.

### Milestone 2.3: Overpass POI Amenity Client
- **Task 2.3.1:** Implement Overpass QL query builder querying attractions, dining, and cafes within a 1500m radius, capped at 20 elements.
- **Task 2.3.2:** Implement a 4.0-second timeout cap and circuit breaker that trips to open after 3 consecutive server timeouts, returning empty nearby lists without failing primary analysis.
- **Depends on:** Milestone 2.1.

### Milestone 2.4: Wikimedia Commons & Wikidata Client
- **Task 2.4.1:** Implement Wikidata entity lookup querying official area, elevation, and heritage designations.
- **Task 2.4.2:** Implement Wikimedia Commons image resolution with strict whitelist filtering for CC BY-SA 4.0, CC BY 3.0, and Public Domain.
- **Depends on:** Milestone 2.1.

### Milestone 2.5: Open-Meteo Climate & World Bank ICP Budget Engine
- **Task 2.5.1:** Implement Open-Meteo historical archive API client computing 5-year monthly temperature normals, peak highs/lows, and rain days.
- **Task 2.5.2:** Implement World Bank ICP purchasing-power parity calculations scaling baseline USD daily costs (Budget, Mid-Range, Luxury) with mandatory legal disclaimers.
- **Depends on:** Milestone 2.1.

### Milestone 2.6: Google Gemini 2.5 Flash REST Client
- **Task 2.6.1:** Implement async REST client for Gemini 2.5 Flash via `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent`.
- **Task 2.6.2:** Support multimodal requests attaching base64-encoded frame images.
- **Task 2.6.3:** Implement graceful fallback: if Gemini fails or returns 503, the provider returns `status: "FAILED"` without halting execution.
- **Parallelizable:** Can be implemented in parallel with Milestone 2.2.

### Milestone 2.7: Integration & Mock Verification Suite
- **Task 2.7.1:** Build comprehensive unit and mock integration test suites using `wiremock` for all 6 providers.
- **Depends on:** Milestones 2.2 through 2.6.

---

## 5. Expected File & Directory Changes

```text
rust/crates/
├── travel-ai-cache/
│   ├── Cargo.toml
│   └── src/
│       ├── lib.rs
│       ├── traits.rs
│       ├── moka_store.rs
│       └── keys.rs
└── travel-ai-providers/
    ├── Cargo.toml
    └── src/
        ├── lib.rs
        ├── error.rs
        ├── nominatim.rs
        ├── overpass.rs
        ├── open_meteo.rs
        ├── wikimedia.rs
        ├── wikidata.rs
        ├── world_bank.rs
        └── gemini.rs
```

---

## 6. Architecture Decisions
- [ADR-004: Multi-Level Caching Strategy](file:///d:/CONNECT/travel-ai/docs/travel-ai-2.0/decisions/ADR-004-caching-layer-design.md)
- [ADR-006: Resilient Provider Token Buckets](file:///d:/CONNECT/travel-ai/docs/travel-ai-2.0/decisions/ADR-006-resilient-provider-token-buckets.md)

---

## 7. Dependencies
- Rust Crates: `reqwest = { version = "0.12", features = ["json", "stream"] }`, `moka = { version = "0.12", features = ["future"] }`, `governor = "0.6"`, `wiremock = "0.6"`, `tokio = { version = "1.0", features = ["full"] }`.

---

## 8. Testing Strategy
1. **Mock HTTP Tests:** Verify rate limiting in Nominatim by firing 10 simultaneous requests; assert that requests complete sequentially spaced by >= 1,000ms.
2. **Circuit Breaker Tests:** Verify that when Overpass times out at 4.0s, the client returns an empty nearby list and does not crash.
3. **License Whitelist Tests:** Verify that non-compliant Wikimedia images (e.g. non-commercial or fair use) are rejected.

---

## 9. Benchmark Requirements
- In-memory cache hit: `< 5 microseconds`.
- Nominatim client token acquisition overhead: `< 50 microseconds` (excluding the 1s sleep when token is depleted).

---

## 10. Acceptance Criteria
- [ ] `cargo test -p travel-ai-cache` passes with 100% success.
- [ ] `cargo test -p travel-ai-providers` passes with 100% success across all WireMock suites.
- [ ] Nominatim token governor guarantees exactly 1 req/sec under concurrent burst.
- [ ] Overpass client enforces 4.0s timeout cap with graceful fallback.

---

## 11. Risks & Rollback Strategy
- **Risk:** Upstream API structure change in Open-Meteo or Wikimedia breaks JSON deserialization.
  - **Mitigation:** Use lenient deserialization (`#[serde(default)]`) and comprehensive WireMock fixtures.
- **Rollback:** Disable crate; existing Python provider ecosystem remains fully functional.

---

## 12. Deliverables
- Fully tested `travel-ai-cache` and `travel-ai-providers` crates.
- Complete WireMock test suite covering all 6 external providers.

---

## 13. Definition of Done
All acceptance criteria met, Clippy clean with zero warnings, and integration tests verified.

