# Travel AI 2.0 — Technical Debt Register & Retirement Ledger

> **Document Role:** Authoritative Technical Debt Tracking and Retirement Ledger  
> **Status:** Active Ledger | **Repository:** `travel-ai`  
> **Methodology:** Ponytail Debt Principles (every shortcut records ceiling, trigger, and retirement phase).

---

## 1. Technical Debt Ledger

The following technical debt items were identified and classified during the Phase 0 baseline audit (`docs/TRAVEL_AI_2_0_DISCOVERY_AUDIT.md`):

| Debt ID | Priority Group | File & Line Reference | Description & Root Cause | Ceiling (When It Breaks) | Upgrade / Retirement Trigger | Target Phase |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **DEBT-001** | **Must Fix** | `engine/tests/benchmark/results/latest.json` | File is corrupted (107,594 bytes of `\x00` NUL characters) from an un-flushed crash in a prior run. | Blocks reading benchmark regression history. | Re-run golden benchmark suite and flush output cleanly. | **Phase 1** |
| **DEBT-002** | **Should Fix** | `engine/core/security.py:L72` | Hardcoded in-memory semaphore `max_concurrent=4` drops 5th concurrent request with HTTP 503. | Breaks under burst user traffic (>4 requests). | Replace with Tokio queue & configurable concurrency limits in Rust. | **Phase 4** |
| **DEBT-003** | **Should Fix** | `engine/app/services/maps/` | In-memory dict LRU caches (`_places_search_cache`, `_nearby_cache`) are unshared across worker processes. | Multi-worker instances duplicate memory and issue redundant upstream API queries. | Migrate to lock-free Moka cache and optional Redis backend. | **Phase 2 & Phase 4** |
| **DEBT-004** | **Should Fix** | Root `package.json` / `node_modules` | 37 transitive npm vulnerabilities in dev packages (`@modelcontextprotocol/sdk`, `undici`, `zod`). | Security scanning flags vulnerabilities during CI. | Update root dev dependencies and deduplicate lockfile overrides. | **Phase 7** |
| **DEBT-005** | **Nice to Have** | `web/` directory | Legacy Next.js 15 desktop web prototype is unmaintained; mobile Expo client is the active surface. | Code rot and duplicate dependency maintenance in root workspace. | Formally archive or isolate `web/` into a separate standalone repository. | **Phase 10** |
| **DEBT-006** | **Nice to Have** | `docs/pipeline.md` | File exists in repository but is 0 bytes empty. | Incomplete documentation navigation. | Populate with Travel AI 2.0 pipeline reference or remove. | **Phase 1** |

---

## 2. Phase-by-Phase Debt Retirement Schedule

```mermaid
gantt
    title Technical Debt Retirement Schedule
    dateFormat  YYYY-MM
    section Phase 1
    DEBT-001 (Corrupted latest.json)      :active, 2026-11, 2026-11
    DEBT-006 (Empty docs/pipeline.md)     :active, 2026-11, 2026-11
    section Phase 2 & 4
    DEBT-003 (Unshared Dict Caches)       :2026-12, 2027-01
    DEBT-002 (Hardcoded Concurrency 4)    :2027-01, 2027-01
    section Phase 7
    DEBT-004 (Transitive npm CVEs)        :2027-01, 2027-02
    section Phase 10
    DEBT-005 (Legacy web/ Cleanup)        :2027-02, 2027-03
```

### Detailed Retirement Actions

1. **Phase 1 (Rust Foundation):**
   - Execute the 61-case benchmark runner under clean process supervisor to regenerate a healthy `engine/tests/benchmark/results/latest.json`.
   - Update `docs/pipeline.md` to reference `docs/travel-ai-2.0/ARCHITECTURE.md`.
2. **Phase 2 (Rust Provider Ecosystem):**
   - Replace Python dict-based places caches with `crates/travel-ai-cache` using `moka::future::Cache`.
3. **Phase 4 (Rust Orchestration & Gateway):**
   - Eliminate Python `ConcurrencyLimiter` from the ingress path. The Axum gateway handles concurrent requests via Tokio work-stealing threads, buffering neural requests through a Tokio permit queue with a 5.0-second watchdog.
4. **Phase 7 (Infrastructure & Hardening):**
   - Run dependency audit updates on root `package.json` to resolve transitive `undici` and `zod` advisories.
5. **Phase 10 (Controlled Migration):**
   - Archive `web/` into `legacy/web` or preserve as a separate branch, decluttering the root monorepo.

