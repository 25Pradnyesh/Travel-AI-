# ADR-004: Multi-Level Caching Strategy — Moka In-Memory and Redis

- **Status:** Accepted
- **Date:** 2026-11-11
- **Deciders:** Principal Software Architect, Performance Engineer

---

## 1. Context and Problem Statement

In the existing Python engine, caching is handled via fragmented, process-bound Python dictionaries (`_places_search_cache`, `_nearby_cache`) and an uncoordinated SQLite file for Nominatim geocoding.

Under high concurrency or horizontal container scaling:
- In-memory dict caches cannot be shared across multiple workers.
- Process restarts completely flush the cache, resulting in cold-start latency spikes.
- SQLite disk caching introduces file locking contention across threads and processes on Windows and Linux.

---

## 2. Decision Outcome

We establish a **Two-Tier Multi-Level Cache Architecture**:

1. **L1 Local Cache (Moka in Rust):**
   - Implemented using the `moka` crate (a high-performance, concurrent cache library inspired by Java's Caffeine).
   - Features: lock-free reads, TinyLFU admission policy, bounded capacity, thread-safe, sub-microsecond access times.
   - Configured with domain-specific TTLs:
     - Geocoding Results (Nominatim/Open-Meteo): TTL 7 days, max 2,048 entries.
     - Overpass POI Amenities: TTL 24 hours, max 1,024 entries.
     - Climate Normals: TTL 30 days, max 4,096 entries.
     - Wikimedia Photos & Overviews: TTL 7 days, max 2,048 entries.
2. **L2 Remote Cache (Redis — Optional / Production Distributed):**
   - Abstracted behind the `CacheStore` trait.
   - When configured via `REDIS_URL`, acts as a shared backing store across horizontally scaled Rust container replicas.
   - If Redis is absent or unreachable, the system degrades seamlessly to L1 Moka without error.

---

## 3. Cache Key Normalization Standard

To maximize cache hits across diverse creator captions:
- Search Queries: Lowercased, leading/trailing whitespace stripped, punctuation removed (`rome, italy` == `Rome Italy`).
- Coordinate Queries: Rounded to 3 decimal places (~110m precision), collapsing nearby queries to identical cache entries.

---

## 4. Consequences
- **Zero Lock Contention:** `moka` uses lock-free striped ring buffers, preventing thread starvation under high concurrency.
- **Upstream Protection:** Eliminates >90% of redundant queries to free, rate-limited public APIs (OpenStreetMap Nominatim and Overpass).

