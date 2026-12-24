# Travel AI 2.0 — Phase 10: Controlled Production Migration

> **Phase:** 10 of 11 | **Status:** Planned  
> **Document Role:** Detailed Execution Plan  
> **Author:** Principal Software Architect, Rust Systems Engineer

---

## 1. Objective

Execute a controlled, zero-downtime production migration from Travel AI 1.0 (Python) to Travel AI 2.0 (Hybrid Rust):
- Implement multi-stage traffic shifting controlled by feature flags (`MIGRATION_MODE`).
- Stage 1: **Shadow Traffic Mirroring** (Live traffic served by Python 1.0; cloned asynchronously to Rust 2.0; responses diffed and audited for 100% agreement).
- Stage 2: **Canary Traffic Shifting** (10% → 25% → 50% → 100% live traffic cutover with automated anomaly detection).
- Stage 3: **Automated Fallback & Instant Rollback** (If Rust encounters an unexpected failure, the request automatically falls back to Python 1.0; flipping `MIGRATION_MODE=python_primary` instantly reverts 100% of traffic).
- Retire technical debt DEBT-005 (Legacy `web/` cleanup).

---

## 2. Scope

### In Scope
- Migration router supporting 4 operational modes:
  - `python_primary`: 100% served by Python 1.0 (Legacy baseline).
  - `shadow`: 100% served by Python 1.0; requests mirrored to Rust 2.0 in background; diffs logged.
  - `canary`: Configurable percentage (`CANARY_PERCENT=10..100`) served by Rust 2.0; balance served by Python.
  - `rust_primary`: 100% served by Rust 2.0 with automated fallback to Python on unexpected errors.
- Shadow Diff Engine: compares destination names, coordinates (within 0.05° tolerance), and confidence levels.
- Real-time Prometheus anomaly alerts during canary rollouts.
- Full automated rollback drill.
- Archiving legacy Next.js web prototype into `legacy/web` (resolving DEBT-005).

### Out of Scope
- Destructive deletion of the Python 1.0 engine (remains available as warm standby).

---

## 3. Prerequisites

- Phase 8 (Testing & Reliability) and Phase 9 (Observability & Deployment) completed.
- Golden benchmark accuracy confirmed >= 95.7%.

---

## 4. Independently Verifiable Milestones & Implementation Tasks

```mermaid
graph TD
    M101["Milestone 10.1: Migration Router & Flags\n(MIGRATION_MODE State Controller)"]
    M102["Milestone 10.2: Shadow Traffic & Diff Logger\n(Asynchronous Request Mirroring)"]
    M103["Milestone 10.3: Canary Shifting Engine\n(10% -> 25% -> 50% -> 100%)"]
    M104["Milestone 10.4: Automated Rollback Drill\n(Sub-Second Failover Verification)"]
    M105["Milestone 10.5: Legacy web/ Cleanup\n(DEBT-005 Retirement)"]

    M101 --> M102
    M102 --> M103
    M103 --> M104
    M101 --> M105
```

### Milestone 10.1: Migration Router & Feature Flag Controller
- **Task 10.1.1:** Implement reverse-proxy migration router (in Rust Gateway or NGINX edge):
  - Evaluates environment variable `MIGRATION_MODE` (`python_primary`, `shadow`, `canary`, `rust_primary`).
  - Supports dynamic re-reading of config without service restart via `SIGHUP` or Redis pub/sub.
- **Parallelizable:** Independent start.

### Milestone 10.2: Shadow Traffic Mirroring & Diff Logger
- **Task 10.2.1:** In `shadow` mode:
  - Ingress request is processed and served synchronously by Python 1.0 engine.
  - Background Tokio task spawns identical request to Rust 2.0 engine.
  - Responses are compared:
    - Destination match: normalized string equality.
    - Coordinate match: distance < 5.0 km.
    - Confidence level match: exact tier match (`VERY_HIGH`, `HIGH`, etc.).
  - Discrepancies are logged as structured JSON diagnostics to `engine/assets/logs/shadow_diffs.jsonl`.
- **Task 10.2.2:** Execute shadow mode across 1,000 real or synthetic Reel requests; assert discrepancy rate < 0.5%.
- **Depends on:** Milestone 10.1.

### Milestone 10.3: Canary Shifting Controller
- **Task 10.3.1:** In `canary` mode:
  - Compute deterministic hash of `client_ip` + `url` to assign traffic to canary bucket (`CANARY_PERCENT`).
  - Step 1: Route 10% traffic to Rust 2.0 for 24 hours. Monitor error rate and P95 latency.
  - Step 2: Ramp to 25% traffic for 24 hours.
  - Step 3: Ramp to 50% traffic for 24 hours.
  - Step 4: Ramp to 100% traffic (`rust_primary`).
- **Task 10.3.2:** Automated Circuit Breaker: If canary error rate exceeds 2% or P95 exceeds 25s, canary immediately trips back to 0% (`python_primary`).
- **Depends on:** Milestone 10.2.

### Milestone 10.4: Automated Fallback & Rollback Drill
- **Task 10.4.1:** Implement inline fallback in `rust_primary` mode: if Rust encounters an unhandled 500 error, it catches the failure and proxies the request to Python 1.0 within a 200ms budget, logging an alert.
- **Task 10.4.2:** Conduct a simulated rollback drill: set `MIGRATION_MODE=python_primary`; verify 100% of subsequent requests route to Python 1.0 within <100ms.
- **Depends on:** Milestone 10.3.

### Milestone 10.5: Legacy `web/` Cleanup (DEBT-005)
- **Task 10.5.1:** Archive legacy Next.js 15 desktop prototype into `legacy/web/` or separate git branch, removing it from active root workspace dependencies.
- **Task 10.5.2:** Confirm root `npm run build` focuses exclusively on `landing` and `mobile`.
- **Parallelizable:** Can run in parallel with Milestone 10.1.

---

## 5. Expected File & Directory Changes

```text
rust/crates/travel-ai-gateway/src/
├── router/
│   ├── migration.rs                    # NEW: Traffic shifting & canary controller
│   └── shadow_diff.rs                  # NEW: Response comparison engine
legacy/                                 # NEW: Archived legacy surfaces
└── web/                                # MOVED: Retired web prototype (DEBT-005)
package.json                            # UPDATED: Removed web workspace entry
```

---

## 6. Architecture Decisions
- [ADR-001: Hybrid Architecture](file:///d:/CONNECT/travel-ai/docs/travel-ai-2.0/decisions/ADR-001-hybrid-architecture.md)

---

## 7. Dependencies
- Rust Crates: `rand = "0.8"`, `tokio`, `tracing`.

---

## 8. Testing Strategy
1. **Shadow Discrepancy Audit:** Run 500 requests in shadow mode; verify zero destination naming flips on ground truth.
2. **Canary Ratio Verification:** Send 1,000 requests at `CANARY_PERCENT=25`; assert exactly 25% (±2%) route to Rust 2.0.
3. **Rollback Drill Timing:** Time the switch from `rust_primary` to `python_primary`; assert zero dropped connections.

---

## 9. Benchmark Requirements
- Ingress routing decision overhead: `< 20 microseconds`.
- Shadow cloning overhead on user response: `0.0 milliseconds` (executed asynchronously in detached Tokio task).

---

## 10. Acceptance Criteria
- [ ] Shadow mode operates across 1,000 requests with zero impact on user latency.
- [ ] Canary progression completes 10% → 25% → 50% → 100% without triggering automated rollback circuit breakers.
- [ ] Emergency rollback switch tested and verified in <100ms.
- [ ] Legacy `web/` workspace cleaned up and archived cleanly.

---

## 11. Risks & Rollback Strategy
- **Risk:** Unexpected edge-case failure on an obscure reel during canary rollout.
  - **Mitigation:** In-flight automated fallback to Python 1.0 ensures the user never sees an error.
- **Rollback:** Set `MIGRATION_MODE=python_primary` immediately.

---

## 12. Deliverables
- Migration routing engine with shadow diff analyzer.
- Canary progression runbook and automated circuit breakers.
- Verified Phase 10 shadow migration report.

---

## 13. Definition of Done
100% traffic successfully handled by Travel AI 2.0 for 7 consecutive days with zero regressions, and phase sign-off completed.

