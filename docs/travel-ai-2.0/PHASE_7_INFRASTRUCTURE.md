# Travel AI 2.0 — Phase 7: Data & Infrastructure Engineering

> **Phase:** 7 of 11 | **Status:** Planned  
> **Document Role:** Detailed Execution Plan  
> **Author:** Principal Software Architect, Rust Systems Engineer

---

## 1. Objective

Harden the infrastructure, data persistence, and containerization layers for Travel AI 2.0:
- Construct ultra-lean, multi-stage Docker images for the Rust Core Orchestrator (<35MB image size).
- Containerize the headless Python ML Sidecar with cached PyTorch CPU wheels.
- Provide a unified local `docker-compose.yml` multi-container environment with health-check coordination.
- Implement an async PostgreSQL connection pool (`sqlx`) or authenticated Supabase client for cloud analysis sync.
- Provide an optional Redis distributed cache adapter in `crates/travel-ai-cache`.
- Retire technical debt DEBT-004 (transitive npm security vulnerabilities).

---

## 2. Scope

### In Scope
- Multi-stage `Dockerfile.rust` compiling static musl/glibc binaries with stripping.
- `Dockerfile.python` for the headless ML sidecar with minimized system packages.
- Root `docker-compose.yml` connecting Rust Gateway, Python Sidecar, optional Redis, and local volume mounts.
- PostgreSQL connection pooling and schema verification for Supabase tables (`profiles`, `analyses`, `analysis_places`, `saved_places`).
- Optional Redis distributed cache adapter in `travel-ai-cache` using `redis-rs`.
- Root package.json security audit and override deduplication (resolving DEBT-004).

### Out of Scope
- Production cloud provisioning / Terraform (handled in Phase 9).
- Modifying Supabase Row-Level Security policies.

---

## 3. Prerequisites

- Phase 5 (Python ML Sidecar) and Phase 6 (Performance Tuning) completed.
- Docker & Docker Compose installed on host system.

---

## 4. Independently Verifiable Milestones & Implementation Tasks

```mermaid
graph TD
    M71["Milestone 7.1: Rust Multi-Stage Dockerfile\n(travel-ai-engine < 35MB)"]
    M72["Milestone 7.2: Python ML Sidecar Dockerfile\n(PyTorch CPU Base)"]
    M73["Milestone 7.3: Docker Compose Multi-Container Stack\n(Health Check Orchestration)"]
    M74["Milestone 7.4: Supabase PostgreSQL Pool\n(crates/travel-ai-core / sqlx)"]
    M75["Milestone 7.5: Redis Distributed Cache Adapter\n(crates/travel-ai-cache)"]
    M76["Milestone 7.6: Dependency Audit & Debt Retirement\n(DEBT-004 Resolution)"]

    M71 & M72 --> M73
    M73 --> M74
    M74 --> M75
    M71 --> M76
```

### Milestone 7.1: Multi-Stage Dockerfile for Rust Core
- **Task 7.1.1:** Create `deploy/docker/Dockerfile.rust` using a multi-stage build:
  - Builder: `rust:1.80-slim-bullseye` caching cargo dependencies via `cargo-chef`.
  - Final: `debian:bullseye-slim` or `scratch`/`alpine` containing only compiled binary and CA certificates.
  - Stripping: `strip --strip-all target/release/travel-ai-gateway`.
- **Task 7.1.2:** Assert final image size is < 35 MB.
- **Parallelizable:** Independent start.

### Milestone 7.2: Python ML Sidecar Dockerfile
- **Task 7.2.1:** Create `deploy/docker/Dockerfile.python`:
  - Base: `python:3.12-slim-bullseye`.
  - Install FFmpeg and OpenCV system dependencies (`libgl1`, `libglib2.0-0`).
  - Pre-download PyTorch CPU wheels (`torch`, `torchvision` from PyTorch CPU index).
  - Pre-download Whisper `base` weights during build to prevent runtime download delays.
- **Depends on:** Phase 5 completion.

### Milestone 7.3: Multi-Container Docker Compose Stack
- **Task 7.3.1:** Create `docker-compose.yml` defining services:
  - `gateway`: Rust Core listening on port `8000`, depends on `sidecar` health check.
  - `sidecar`: Python ML Sidecar listening on socket or port `8001`.
  - `redis`: Redis 7-alpine for L2 distributed caching (optional, toggled via profile).
- **Task 7.3.2:** Verify shared volume mount `/tmp/assets` for ephemeral scratchpad video files.
- **Depends on:** Milestones 7.1 & 7.2.

### Milestone 7.4: Supabase PostgreSQL Pool & RLS Verification
- **Task 7.4.1:** Implement optional `sqlx` PostgreSQL pool in Rust for direct database persistence of authenticated analysis history (`analyses` and `analysis_places`).
- **Task 7.4.2:** Replicate child cascade deletes and atomic transaction guarantees: if child place insertion fails, parent analysis is cleanly rolled back under RLS rules.
- **Depends on:** Milestone 7.3.

### Milestone 7.5: Redis Distributed Cache Adapter (`crates/travel-ai-cache`)
- **Task 7.5.1:** Implement `RedisCache` implementing `CacheStore` using `redis = { version = "0.25", features = ["tokio-comp"] }`.
- **Task 7.5.2:** Implement seamless fallback: if Redis connection drops, the cache manager logs a warning and falls back to L1 Moka without failing user requests.
- **Depends on:** Milestone 7.4.

### Milestone 7.6: Dependency Audit & Debt Retirement (DEBT-004)
- **Task 7.6.1:** Run `npm audit fix` in the root workspace; deduplicate transitive packages (`undici`, `zod`).
- **Task 7.6.2:** Verify zero high or critical security advisories remain in `npm audit --omit=dev`.
- **Parallelizable:** Can be run concurrently with Milestone 7.1.

---

## 5. Expected File & Directory Changes

```text
deploy/
└── docker/
    ├── Dockerfile.rust                 # NEW: Multi-stage Rust build
    └── Dockerfile.python               # NEW: Headless ML sidecar build
docker-compose.yml                      # NEW: Multi-container orchestration
rust/crates/travel-ai-cache/src/
└── redis_store.rs                      # NEW: Redis distributed cache adapter
package.json                            # UPDATED: Resolved CVE overrides (DEBT-004)
package-lock.json                       # UPDATED: Clean audit state
```

---

## 6. Architecture Decisions
- [ADR-004: Multi-Level Caching Strategy](file:///d:/CONNECT/travel-ai/docs/travel-ai-2.0/decisions/ADR-004-caching-layer-design.md)

---

## 7. Dependencies
- Rust Crates: `sqlx = { version = "0.7", features = ["runtime-tokio", "tls-rustls", "postgres", "chrono", "uuid"] }`, `redis = { version = "0.25", features = ["tokio-comp", "connection-manager"] }`.

---

## 8. Testing Strategy
1. **Container Integration Test:** Boot the entire stack via `docker-compose up -d`; verify `curl http://localhost:8000/health` returns status healthy with `sidecar_ready: true`.
2. **Redis Failover Test:** Terminate the Redis container while sending requests; verify requests succeed via L1 Moka cache.
3. **Database RLS Test:** Verify that unauthenticated guest requests perform zero database writes.

---

## 9. Benchmark Requirements
- Rust Docker image size: `< 35 MB`.
- Dockerized cold container startup time: `< 1.5 seconds` (Rust) and `< 3.5 seconds` (Python sidecar).

---

## 10. Acceptance Criteria
- [ ] Multi-stage Docker builds pass cleanly for both Rust and Python.
- [ ] `docker-compose up` boots a fully functional local development stack.
- [ ] Redis caching activates when `REDIS_URL` is provided and fails over to Moka gracefully when disconnected.
- [ ] `npm audit --omit=dev` reports 0 high/critical vulnerabilities.

---

## 11. Risks & Rollback Strategy
- **Risk:** Discrepancy between host filesystem paths and container volume mounts for ephemeral video files.
  - **Mitigation:** Standardize on `/tmp/assets/` across both containers via shared volume.
- **Rollback:** Retain local bare-metal execution scripts (`scripts/run_engine.ps1`).

---

## 12. Deliverables
- Production Dockerfiles for Rust and Python.
- Root `docker-compose.yml` multi-container stack.
- Clean npm audit state resolving DEBT-004.

---

## 13. Definition of Done
Container stack verified end-to-end, security audit clean, and phase sign-off recorded.

