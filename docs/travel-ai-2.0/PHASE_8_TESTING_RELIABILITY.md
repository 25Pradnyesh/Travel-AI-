# Travel AI 2.0 — Phase 8: Testing, Reliability & Verification

> **Phase:** 8 of 11 | **Status:** Planned  
> **Document Role:** Detailed Execution Plan  
> **Author:** Principal Software Architect, Performance Engineer

---

## 1. Objective

Deliver an exhaustive quality and reliability engineering suite for Travel AI 2.0:
- Validate complete parity against the 61-case golden benchmark suite with zero location accuracy regressions (>= 95.7% accuracy).
- Implement property-based testing via `proptest` for candidate mining and heuristic scoring.
- Implement security fuzzing via `cargo fuzz` for URL parsing and payload ingestion.
- Execute chaos and fault-injection testing (upstream rate limit bans, network partitions, sidecar crashes).
- Guarantee zero regression across all mobile native client contract suites.

---

## 2. Scope

### In Scope
- Automated Rust benchmark runner evaluating `engine/tests/benchmark/dataset.json`.
- `proptest` suites generating thousands of arbitrary unicode strings, malformed hashtags, and emojis.
- `cargo fuzz` fuzzing target for Instagram URL validation and request JSON deserialization.
- Fault-injection testing: simulating Nominatim 429 rate bans, Overpass 504 gateway timeouts, Gemini 500 internal errors, and Python sidecar crashes.
- Verification against all mobile client test scripts:
  - `mobile/scripts/test-mobile-contract.js`
  - `mobile/scripts/test-saved-places-contract.js`
  - `scripts/verify-demo-scenarios.ts`
  - `scripts/test-navigation-matrix.ts`

### Out of Scope
- Manual QA testing on physical app store devices (covered in Phase 11).

---

## 3. Prerequisites

- Phase 6 (Performance Tuning) and Phase 7 (Infrastructure) completed.
- Golden benchmark dataset available in `engine/tests/benchmark/dataset.json`.

---

## 4. Independently Verifiable Milestones & Implementation Tasks

```mermaid
graph TD
    M81["Milestone 8.1: Golden Benchmark Parity Suite\n(61 Real-World Reels Automated)"]
    M82["Milestone 8.2: Property-Based Testing\n(proptest for Candidate Mining)"]
    M83["Milestone 8.3: Security Fuzz Testing\n(cargo fuzz for URL Ingress)"]
    M84["Milestone 8.4: Chaos & Fault-Injection Suite\n(Simulating Upstream Outages)"]
    M85["Milestone 8.5: Mobile Contract Verification\n(Native Test Scripts Execution)"]

    M81 --> M82
    M81 --> M83
    M82 & M83 --> M84
    M84 --> M85
```

### Milestone 8.1: Golden Benchmark Parity Suite in Rust
- **Task 8.1.1:** Build `rust/tests/golden_benchmark.rs` loading the 61 real-world Instagram Reels dataset.
- **Task 8.1.2:** Execute all 47 scored cases through the live Travel AI 2.0 pipeline; verify >= 45/47 passed (>= 95.7% accuracy).
- **Task 8.1.3:** Verify the 14 untested / ambiguous cases maintain truthful abstention without hallucinating destinations.
- **Parallelizable:** Independent start.

### Milestone 8.2: Property-Based Testing (`proptest`)
- **Task 8.2.1:** Implement `proptest` suites generating random unicode strings, CJK glyphs, Cyrillic text, and right-to-left Arabic strings.
- **Task 8.2.2:** Assert that the candidate generator and regex tokenizers never panic, loop infinitely, or produce memory faults.
- **Depends on:** Milestone 8.1.

### Milestone 8.3: Security Fuzz Testing (`cargo fuzz`)
- **Task 8.3.1:** Set up `rust/fuzz/` with `libfuzzer-sys`.
- **Task 8.3.2:** Fuzz target 1: Instagram URL validation (detecting regex catastrophic backtracking / ReDoS).
- **Task 8.3.3:** Fuzz target 2: Request payload deserialization and photo resource path sanitization (detecting path traversals).
- **Depends on:** Milestone 8.1.

### Milestone 8.4: Chaos & Fault-Injection Suite
- **Task 8.4.1:** Inject simulated Nominatim HTTP 429 response; assert the provider governor backs off and falls back to Open-Meteo city search cleanly.
- **Task 8.4.2:** Inject simulated Overpass HTTP 504 timeout; assert the circuit breaker opens and primary destination returns with empty nearby list.
- **Task 8.4.3:** Inject simulated Gemini HTTP 500 error; assert pipeline falls back to rule-engine top candidate without failing request.
- **Task 8.4.4:** Forcefully terminate Python ML sidecar process; assert Rust Gateway returns clean HTTP 502 with `SERVICE_UNAVAILABLE`.
- **Depends on:** Milestones 8.2 & 8.3.

### Milestone 8.5: Cross-Platform Mobile Contract Verification
- **Task 8.5.1:** Execute `node mobile/scripts/test-mobile-contract.js` against the Rust gateway; verify 9/9 tests pass.
- **Task 8.5.2:** Execute `node mobile/scripts/test-saved-places-contract.js`; verify 5/5 tests pass.
- **Task 8.5.3:** Execute `npx tsx scripts/test-navigation-matrix.ts`; verify 14/14 navigation routes pass.
- **Task 8.5.4:** Execute `npx tsx scripts/verify-demo-scenarios.ts`; verify 3/3 offline demo scenarios pass.
- **Depends on:** Milestone 8.4.

---

## 5. Expected File & Directory Changes

```text
rust/
├── tests/
│   ├── golden_benchmark.rs             # NEW: 61-case regression harness
│   ├── proptest_scoring.rs             # NEW: Property-based testing
│   └── chaos_injection.rs              # NEW: Fault-injection tests
└── fuzz/                               # NEW: Cargo fuzz workspace
    ├── Cargo.toml
    └── fuzz_targets/
        ├── fuzz_url_validator.rs
        └── fuzz_photo_name.rs
```

---

## 6. Architecture Decisions
- [ADR-001: Hybrid Architecture](file:///d:/CONNECT/travel-ai/docs/travel-ai-2.0/decisions/ADR-001-hybrid-architecture.md)
- [ADR-006: Resilient Provider Token Buckets](file:///d:/CONNECT/travel-ai/docs/travel-ai-2.0/decisions/ADR-006-resilient-provider-token-buckets.md)

---

## 7. Dependencies
- Rust Crates: `proptest = "1.4"`, `libfuzzer-sys = "0.4"`, `wiremock = "0.6"`.

---

## 8. Testing Strategy
- Automated CI pipeline runs unit, integration, property-based, and golden benchmark suites on every pull request.
- Fuzzing runs overnight for 1,000,000 iterations to guarantee ReDoS immunity.

---

## 9. Benchmark Requirements
- 61-case golden regression suite execution: `< 180 seconds` total wall-clock time.

---

## 10. Acceptance Criteria
- [ ] Golden benchmark accuracy is **>= 95.7%** (45/47 passed).
- [ ] Zero unhandled panics across 50,000 `proptest` iterations.
- [ ] Fuzzing discovers zero memory or ReDoS vulnerabilities.
- [ ] All fault-injection simulations recover gracefully with sanitized client responses.
- [ ] All mobile contract scripts pass with 100% precision.

---

## 11. Risks & Rollback Strategy
- **Risk:** Intermittent external rate limits on Overpass public servers during bulk benchmark runs.
  - **Mitigation:** Use WireMock playback mode for deterministic CI regression runs.
- **Rollback:** Phase changes are additive test harnesses; zero production risk.

---

## 12. Deliverables
- Automated golden benchmark runner in Rust.
- Property-based and fuzzing test suites.
- Chaos fault-injection verification harness.

---

## 13. Definition of Done
All acceptance criteria satisfied, benchmark accuracy verified regression-free, and phase sign-off completed.

