# Travel AI 2.0 — Phase 6: Performance Engineering & System Tuning

> **Phase:** 6 of 11 | **Status:** Planned  
> **Document Role:** Detailed Execution Plan  
> **Author:** Principal Software Architect, Performance Engineer

---

## 1. Objective

Systematically tune, optimize, and profile the hybrid Travel AI 2.0 system:
- Execute rigorous microbenchmarks via `criterion` to eliminate allocations and CPU hotspots.
- Implement SIMD-accelerated string distance and zero-copy string slicing across text extraction.
- Tune Tokio runtime worker thread pools, `reqwest` connection pooling, and DNS caching.
- Optimize Moka cache admission policies to exceed 85% cache hit rates on popular travel destinations.
- Validate that Travel AI 2.0 achieves the target performance gates (<2.0s caption fast-path, <10.0s multimodal average).

---

## 2. Scope

### In Scope
- Setup of Criterion.rs micro-benchmark harness in `rust/benches/`.
- Zero-copy string slicing and memory allocation audits using `cargo flamegraph` / heap profiling.
- HTTP connection pool tuning: HTTP/2 multiplexing, TCP keep-alives, connection pre-warming.
- SIMD optimization of fuzzy string matching algorithms in `crates/travel-ai-scoring`.
- Moka TinyLFU cache size and admission optimization.
- Execution of the authoritative benchmark protocol across the 61-case dataset.

### Out of Scope
- Hardware accelerator (GPU/CUDA) procurement for Python sidecar (focuses on CPU efficiency).
- Altering core heuristic scoring weights.

---

## 3. Prerequisites

- Phase 4 (Rust Gateway) and Phase 5 (Python ML Sidecar) fully integrated and functioning.
- Baseline measurements preserved from Phase 0 (`docs/TRAVEL_AI_2_0_DISCOVERY_AUDIT.md`).

---

## 4. Independently Verifiable Milestones & Implementation Tasks

```mermaid
graph TD
    M61["Milestone 6.1: Criterion Benchmark Suite\n(rust/benches/)"]
    M62["Milestone 6.2: Zero-Copy & SIMD Optimizations\n(crates/travel-ai-scoring)"]
    M63["Milestone 6.3: Connection Pooling & DNS Tuning\n(crates/travel-ai-providers)"]
    M64["Milestone 6.4: Cache Tuning & Hit Ratio Instrumentation\n(crates/travel-ai-cache)"]
    M65["Milestone 6.5: Full Pipeline Latency Verification\n(61 Golden Cases Benchmark)"]

    M61 --> M62
    M61 --> M63
    M61 --> M64
    M62 & M63 & M64 --> M65
```

### Milestone 6.1: Criterion.rs Micro-Benchmark Suite
- **Task 6.1.1:** Create `rust/benches/` with Criterion benchmarks for:
  - `scoring_bench.rs`: Candidate generation, stopword filtering, and string distance over 1,000 real-world captions.
  - `cache_bench.rs`: Moka concurrent read/write throughput across 16 worker threads.
  - `serde_bench.rs`: Serialization and deserialization of 50KB `AnalysisResponse` payloads.
- **Task 6.1.2:** Establish automated benchmark comparison in CI tracking nano/microsecond regressions.
- **Parallelizable:** Independent start.

### Milestone 6.2: Zero-Copy String & SIMD Optimizations
- **Task 6.2.1:** Audit `crates/travel-ai-scoring` using `cargo flamegraph`; eliminate unnecessary `String` allocations by utilizing borrowed string slices (`&str` and `Cow<'a, str>`).
- **Task 6.2.2:** Enable SIMD acceleration flags (`target-cpu = "native"` in production builds) for `strsim` string distance calculations.
- **Depends on:** Milestone 6.1.

### Milestone 6.3: Connection Pooling & DNS Tuning
- **Task 6.3.1:** Configure `reqwest::Client` connection pool in `crates/travel-ai-providers`:
  - `pool_idle_timeout = Duration::from_secs(90)`.
  - `pool_max_idle_per_host = 10`.
  - Enable HTTP/2 prior knowledge where supported.
- **Task 6.3.2:** Implement in-memory DNS caching (`trust-dns-resolver` or cached lookup) to eliminate repetitive DNS resolution delays on Nominatim, Open-Meteo, and Wikimedia.
- **Depends on:** Milestone 6.1.

### Milestone 6.4: Cache Tuning & Hit-Ratio Maximization
- **Task 6.4.1:** Instrument Moka cache with hit/miss counters exposed through `GET /health` telemetry.
- **Task 6.4.2:** Optimize TinyLFU parameters and capacity bounds based on geographic query distribution.
- **Task 6.4.3:** Benchmark cache hit ratio on repeated queries; assert hit ratio >= 85%.
- **Depends on:** Milestone 6.1.

### Milestone 6.5: Full Pipeline Benchmark Validation
- **Task 6.5.1:** Execute the full 61-case golden benchmark suite against Travel AI 2.0.
- **Task 6.5.2:** Compare execution times against the Stage 11 Python baseline (17.5s average, 35.5s P95).
- **Task 6.5.3:** Validate that caption fast-path latency averages < 2.0s and multimodal latency averages < 10.0s.
- **Depends on:** Milestones 6.2 through 6.4.

---

## 5. Expected File & Directory Changes

```text
rust/
├── benches/                            # NEW: Criterion microbenchmarks
│   ├── scoring_bench.rs
│   ├── cache_bench.rs
│   └── serde_bench.rs
└── crates/
    ├── travel-ai-scoring/src/          # OPTIMIZED: Zero-copy slicing & SIMD
    ├── travel-ai-providers/src/        # OPTIMIZED: Connection pooling & DNS
    └── travel-ai-cache/src/            # OPTIMIZED: Cache tuning & metrics
```

---

## 6. Architecture Decisions
- [ADR-004: Multi-Level Caching Strategy](file:///d:/CONNECT/travel-ai/docs/travel-ai-2.0/decisions/ADR-004-caching-layer-design.md)
- [ADR-005: Concurrency Control and Rate Limiting](file:///d:/CONNECT/travel-ai/docs/travel-ai-2.0/decisions/ADR-005-concurrency-and-rate-limiting.md)

---

## 7. Dependencies
- Rust Crates: `criterion = { version = "0.5", features = ["html_reports", "async_tokio"] }`.

---

## 8. Testing Strategy
1. **Regression Benchmark:** Compare Criterion execution reports between commit states; reject PRs with >5% CPU regression on hot paths.
2. **Allocation Profiling:** Run Valgrind / Heaptrack or DHAT on Rust binary to assert zero heap allocations in the inner candidate ranking loop.

---

## 9. Benchmark Requirements
- In-memory cache lookup: `< 2 microseconds`.
- Candidate generation & fuzzy scoring per reel: `< 200 microseconds`.
- Ingress routing & middleware: `< 150 microseconds`.

---

## 10. Acceptance Criteria
- [ ] Criterion benchmarks pass without regressions.
- [ ] Caption fast-path latency drops to **< 2.0 seconds** (vs. 3.7s–6.5s in Python).
- [ ] Full multimodal analysis drops to **< 10.0 seconds** (vs. 13.8s–17.5s in Python).
- [ ] P95 tail latency drops to **< 20.0 seconds** (vs. 35.5s in Python).
- [ ] Location accuracy remains strictly **>= 95.7%** on golden benchmark suite.

---

## 11. Risks & Rollback Strategy
- **Risk:** Aggressive compiler SIMD optimizations causing portability issues on older CPU architectures.
  - **Mitigation:** Use runtime feature detection (`is_x86_feature_detected!`) or standard portable Rust algorithms.
- **Rollback:** Revert crate-level optimization compiler flags to default `opt-level = 3`.

---

## 12. Deliverables
- Criterion microbenchmark harness with reproducible HTML reports.
- Tuned, zero-copy Rust crates (`scoring`, `providers`, `cache`).
- Phase 6 performance validation report comparing 2.0 against 1.0 baseline.

---

## 13. Definition of Done
All latency targets verified on the 61-case dataset, Criterion benchmarks integrated in CI, and Phase 6 sign-off completed.

