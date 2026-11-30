# Travel AI 2.0 — Phase 1: Rust Foundation & Core Workspace

> **Phase:** 1 of 11 | **Status:** Planned (Awaiting User Explicit Approval)  
> **Document Role:** Detailed Execution Plan  
> **Author:** Principal Software Architect, Rust Systems Engineer

---

## 1. Objective

Establish the production-grade Rust development foundation for Travel AI 2.0:
- Initialize the Cargo workspace and standard toolchain configurations.
- Implement `crates/travel-ai-core` containing domain entities, canonical Serde schemas, error taxonomy, and observability tracing.
- Retire historical Phase 0 debts (DEBT-001 corrupted benchmark file, DEBT-006 empty documentation).
- Establish the baseline CI verification pipeline for Rust.

---

## 2. Scope

### In Scope
- Creation of `rust/` workspace directory and `Cargo.toml`.
- Implementation of `crates/travel-ai-core` (Data models, `AnalysisResponse`, `VerifiedPlace`, `Evidence`, `PlaceDetails`).
- Implementation of strongly typed error taxonomy (`TravelError`, `ErrorCategory`).
- Environment configuration loader with secret masking (`Config`).
- Structured JSON logging and OpenTelemetry-compatible tracing via `tracing-subscriber`.
- Clean regeneration of `engine/tests/benchmark/results/latest.json` (resolving DEBT-001).
- Populating `docs/pipeline.md` with pointers to 2.0 architecture (resolving DEBT-006).

### Out of Scope
- Implementation of HTTP network servers or external API clients (Phases 2 & 4).
- Modifications to existing Python code, mobile app, or landing page.
- Modifying production API contracts.

---

## 3. Prerequisites

- User approval to begin Phase 1 implementation.
- Rust stable toolchain (1.80+) installed via `rustup`.
- Clean Git working tree on `ui-redesign`.

---

## 4. Independently Verifiable Milestones & Exact Implementation Tasks

```mermaid
graph TD
    M11["Milestone 1.1: Workspace Setup\n(Cargo.toml & Toolchain Config)"]
    M12["Milestone 1.2: Domain Models & Serde\n(crates/travel-ai-core)"]
    M13["Milestone 1.3: Error Taxonomy\n(thiserror & Status Mappings)"]
    M14["Milestone 1.4: Config & Secret Redaction"]
    M15["Milestone 1.5: Observability & Tracing"]
    M16["Milestone 1.6: Technical Debt Retirement\n(DEBT-001 & DEBT-006)"]

    M11 --> M12
    M11 --> M13
    M12 & M13 --> M14
    M14 --> M15
    M11 --> M16
```

### Milestone 1.1: Cargo Workspace Initialization
- **Task 1.1.1:** Create `rust/Cargo.toml` configuring the virtual workspace:
  ```toml
  [workspace]
  members = ["crates/*"]
  resolver = "2"
  ```
- **Task 1.1.2:** Configure workspace-level compiler flags, linting rules (`clippy`), and optimization profiles:
  - `opt-level = 3` and `lto = "thin"` in release profile.
  - Deny unsafe code by default: `#![deny(unsafe_code)]`.
- **Parallelizable:** Independent start.

### Milestone 1.2: Core Domain Models (`crates/travel-ai-core`)
- **Task 1.2.1:** Create `crates/travel-ai-core/Cargo.toml` with `serde`, `serde_json`, `chrono`.
- **Task 1.2.2:** Port canonical response schemas from `engine/domain/schemas/response.py` to Rust structs:
  - `AnalysisResponse`, `Coordinates`, `WeatherInfo`, `BudgetEstimate`, `NearbyPlaces`, `PhotoItem`.
- **Task 1.2.3:** Implement round-trip JSON serialization tests verifying byte-for-byte schema parity against Python test fixtures.
- **Depends on:** Milestone 1.1.

### Milestone 1.3: Error Taxonomy & HTTP Mapping
- **Task 1.3.1:** Implement `TravelError` enum using `thiserror`:
  - Categories: `Validation`, `Extraction`, `Resolution`, `RateLimitExceeded`, `ConcurrencyLimitReached`, `UpstreamProvider`, `Internal`.
- **Task 1.3.2:** Implement deterministic status code and JSON serialization mappings matching existing Python exception handlers.
- **Depends on:** Milestone 1.1.

### Milestone 1.4: Configuration & Secret Redaction
- **Task 1.4.1:** Implement `Config` struct loading from environment variables (`PLACES_PROVIDER`, `APP_CONTACT`, `GEMINI_API_KEY`, `RATE_LIMIT_PER_MINUTE`).
- **Task 1.4.2:** Implement custom `Debug` and `Display` traits that mask secrets (`GEMINI_API_KEY` renders as `***redacted***`).
- **Depends on:** Milestones 1.2 & 1.3.

### Milestone 1.5: Observability & Tracing Primitives
- **Task 1.5.1:** Set up `tracing` and `tracing-subscriber` with JSON formatting.
- **Task 1.5.2:** Implement request-scoped tracing context tracking `X-Request-ID`.
- **Depends on:** Milestone 1.4.

### Milestone 1.6: Technical Debt Retirement
- **Task 1.6.1 (DEBT-001):** Re-run `python -m engine.tests.benchmark.runner` with proper file flush to overwrite the corrupted zero-byte `latest.json` with valid JSON benchmark results.
- **Task 1.6.2 (DEBT-006):** Update empty `docs/pipeline.md` with cross-references to `docs/travel-ai-2.0/ARCHITECTURE.md`.
- **Parallelizable:** Can run in parallel with Task 1.1.

---

## 5. Expected File & Directory Changes

```text
travel-ai/
├── rust/
│   ├── Cargo.toml                      # NEW: Workspace root
│   ├── Cargo.lock                      # NEW: Lockfile
│   └── crates/
│       └── travel-ai-core/             # NEW: Core crate
│           ├── Cargo.toml
│           └── src/
│               ├── lib.rs
│               ├── models/
│               │   ├── mod.rs
│               │   ├── request.rs
│               │   └── response.rs
│               ├── error.rs
│               ├── config.rs
│               └── telemetry.rs
├── engine/tests/benchmark/results/
│   └── latest.json                     # UPDATED: Overwritten with valid benchmark data (DEBT-001)
└── docs/
    └── pipeline.md                     # UPDATED: Populated with reference link (DEBT-006)
```

---

## 6. Architecture Decisions
- [ADR-001: Hybrid Rust + Python Architecture](file:///d:/CONNECT/travel-ai/docs/travel-ai-2.0/decisions/ADR-001-hybrid-architecture.md)
- [ADR-003: Cargo Workspace Boundaries](file:///d:/CONNECT/travel-ai/docs/travel-ai-2.0/decisions/ADR-003-cargo-workspace-boundaries.md)

---

## 7. Dependencies
- Rust Crates: `serde = { version = "1.0", features = ["derive"] }`, `serde_json = "1.0"`, `thiserror = "1.0"`, `chrono = { version = "0.4", features = ["serde"] }`, `tracing = "0.1"`, `tracing-subscriber = { version = "0.3", features = ["json", "env-filter"] }`.

---

## 8. Testing Strategy
1. **Schema Parity Tests:** Compare serialized Rust JSON outputs against existing test fixtures in `engine/tests/test_response_builder.py`.
2. **Secret Redaction Tests:** Verify that calling `format!("{:?}", config)` never leaks API keys.
3. **Clippy & Rustfmt:** Require zero warnings with `cargo clippy --all-targets -- -D warnings`.

---

## 9. Benchmark Requirements
- Rust JSON deserialization of sample analysis response must complete in `< 50 microseconds` (compared to ~2.5 ms in Python Pydantic).

---

## 10. Acceptance Criteria
- [ ] `cargo check --workspace` passes cleanly.
- [ ] `cargo test -p travel-ai-core` passes with 100% test success.
- [ ] Round-trip JSON test passes against sample Python payload.
- [ ] `engine/tests/benchmark/results/latest.json` contains valid, parsable JSON.
- [ ] All 310 existing Python tests continue to pass (`pytest engine/tests/`).

---

## 11. Risks & Rollback Strategy
- **Risk:** Typo or field mismatch in Serde structs breaks compatibility with mobile app.
  - **Mitigation:** Snapshot test against mobile app fixture JSON (`mobile/lib/fixtures/results-fixtures.ts`).
- **Rollback:** Delete `rust/` directory; zero existing production code is touched.

---

## 12. Deliverables
- Fully initialized Cargo workspace and `travel-ai-core` crate.
- Unit test suite for models, error mappings, and configuration.
- Healthy `latest.json` benchmark file.

---

## 13. Definition of Done
All acceptance criteria are satisfied, automated unit tests pass on Windows and Linux CI, and the phase sign-off is recorded.

