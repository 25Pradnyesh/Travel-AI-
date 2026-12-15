# ADR-006: Resilient Upstream Provider Rate Limiting via Token Buckets

- **Status:** Accepted
- **Date:** 2026-11-11
- **Deciders:** Principal Software Architect, Rust Systems Engineer

---

## 1. Context and Problem Statement

Travel AI operates 100% on keyless, zero-cost public data providers:
- **OpenStreetMap Nominatim:** Geocoding subject to a strict **1 request per second** Acceptable Use Policy (AUP). Violations result in automated IP address blocking.
- **Overpass API:** Shared public server clusters with slot queues and strict timeout aborts.
- **Open-Meteo & Wikimedia Commons:** Free tiers with fair-use throttling and mandatory contact `User-Agent` headers.

In the Python engine, rate limiting is implemented via blocking `time.sleep(1.0)` or coarse file locks, which serialize asynchronous worker threads.

---

## 2. Decision Outcome

We implement **Tokio-Native Rate-Limiting Token Buckets** in `crates/travel-ai-providers`:

1. **Nominatim Governor:**
   - Implemented via a thread-safe, asynchronous Token Bucket (`governor` or Tokio `mpsc` rate governor).
   - Rate: Exactly 1 token per 1,000 milliseconds with burst allowance of 1.
   - When multiple requests resolve candidates concurrently, Tokio tasks await tokens cooperatively without blocking OS threads.
2. **Mandatory User-Agent & Contact Enforcement:**
   - Compile-time and startup enforcement of `APP_CONTACT` in `crates/travel-ai-providers`.
   - Headers: `User-Agent: VAMO-TravelAI/2.0 ({APP_CONTACT})`.
3. **Overpass Circuit Breaker:**
   - 4.0-second individual request timeout cap.
   - Circuit breaker trips to open state if 3 consecutive queries fail, gracefully returning empty nearby amenities without failing the primary destination resolution.
4. **Zero-Cost Provider Fallback Hierarchy:**
   - If Nominatim is rate-limited or fails, seamlessly fall back to Open-Meteo Geocoding for city-level queries.

---

## 3. Consequences
- **Strict Compliance:** Zero risk of IP bans from OpenStreetMap Foundation.
- **Non-Blocking Throughput:** Tokio tasks yield execution cooperatively during rate-limit pauses, enabling other unrelated requests (such as photo proxies or cached queries) to execute uninterrupted.

