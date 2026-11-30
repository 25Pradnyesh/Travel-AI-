# ADR-005: Concurrency Control and Sliding-Window Rate Limiting

- **Status:** Accepted
- **Date:** 2026-11-11
- **Deciders:** Principal Software Architect, Rust Systems Engineer

---

## 1. Context and Problem Statement

The existing Python engine protects itself from CPU exhaustion and memory overload by enforcing two strict in-memory guards in `engine/core/security.py`:
1. `RateLimiter`: 60 requests per minute with burst of 15, keyed by client IP.
2. `ConcurrencyLimiter`: Hardcoded `max_concurrent=4` semaphore. Any 5th concurrent request immediately receives `HTTP 503 Service Unavailable`.

Under Travel AI 2.0, the native Rust orchestrator operates at vastly higher efficiency and can comfortably handle 50+ concurrent I/O workflows. However, the downstream Python ML sidecar remains bounded by available CPU cores and GPU/RAM memory.

---

## 2. Decision Outcome

We implement a **Two-Tiered Concurrency and Rate Limiting Architecture** in Rust:

### 1. Ingress Rate Limiting (Tower Middleware in Rust)
- Implemented as a Tower service layer using atomic counters and `DashMap` (concurrent hash table).
- Sliding-window algorithm: 60 requests per minute per IP, burst capacity of 15.
- Emits standard RFC 6585 headers: `Retry-After`, `X-RateLimit-Limit`, `X-RateLimit-Remaining`.

### 2. Differentiated Concurrency Limiting
- **Global Ingress Concurrency:** Tokio semaphore sized to `MAX_GATEWAY_CONCURRENCY` (default: 64 concurrent requests).
- **ML Sidecar Concurrency Guard:** A dedicated Tokio semaphore in `crates/travel-ai-pipeline` sized to `MAX_ML_CONCURRENCY` (default: 4 concurrent neural inference tasks, configurable via env).
- **Request Queuing with Watchdog Timeout:** Instead of instantly failing with 503 when the 5th request arrives, requests acquire a permit with a bounded 5.0-second queue timeout. If an active neural task completes within 5 seconds, the queued request proceeds without error. Only if the queue timeout expires does the gateway emit `HTTP 503 Service Unavailable`.

---

## 3. Consequences
- **Elasticity:** Eliminates false-positive 503 errors during brief bursts of multimodal analysis.
- **Sidecar Protection:** Prevents PyTorch from running out of RAM or thrashing CPU cores, while allowing the Rust gateway to serve hundreds of concurrent cached or caption-only requests.

