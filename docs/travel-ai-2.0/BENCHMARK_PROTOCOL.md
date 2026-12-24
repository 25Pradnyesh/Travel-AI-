# Travel AI 2.0 — Authoritative Benchmark & Measurement Protocol

> **Document Role:** Official Performance Testing & Verification Protocol  
> **Status:** Accepted Protocol | **Repository:** `travel-ai`  
> **Standard:** Strict Epistemic Honesty. Baseline figures are historical empirical measurements, not targets or estimates.

---

## 1. Verified Current Baseline

The Phase 0 discovery audit (`docs/TRAVEL_AI_2_0_DISCOVERY_AUDIT.md`) established the following verified baseline measurements for the Python FastAPI engine (`engine/`):

| Measurement Dimension | Baseline Value (Stage 11 Validated) | Historical Unoptimized (Stage 8/10) | Measurement Scope / Conditions |
| :--- | :--- | :--- | :--- |
| **Caption Fast-Path Latency** | **3.7s – 6.5s** | 6.3s – 12.0s | High confidence caption (`score >= 65`), video stages bypassed |
| **Full Multimodal Average Latency** | **13.8s – 17.5s** | 86.7s – 102.4s | 61-case full regression suite, EasyOCR + Whisper executing |
| **Full Multimodal P95 Tail Latency**| **35.5s** | 66.1s – 134.8s | 95th percentile over 61 diverse real-world travel Reels |
| **Cold Start Latency** | **25.0s – 35.5s** | **~94.0s** | First request loading PyTorch EasyOCR + Whisper weights on CPU |
| **Process Resident Memory (RSS)** | **1.2 GB – 2.4 GB** | 1.8 GB – 2.6 GB | Idle FastAPI ~85MB; Whisper ~750MB; EasyOCR loaded ~1.8GB |
| **Concurrency Ceiling** | **4 concurrent requests** | 4 concurrent requests | Hardcoded semaphore; 5th request receives HTTP 503 |
| **Scored Location Accuracy** | **95.7% (45/47 passed)** | 89.4% (42/47 passed) | 47 scored cases in `engine/tests/benchmark/dataset.json` |

---

## 2. Benchmark Suite Infrastructure

### 2.1 The 61-Case Golden Benchmark Suite
- **Location:** `engine/tests/benchmark/dataset.json`
- **Runner:** `engine/tests/benchmark/runner.py`
- **Evaluator:** `engine/tests/benchmark/evaluator.py`
- **Dataset Composition:**
  - **47 Scored Cases:** Objectively scorable ground truth across diverse geographical entities (e.g. Varenna Lake Como, Itoya Tokyo, Houtouwan China, Meghalaya India, Rome, Kyoto, Cinque Terre, Enshi Grand Canyon).
  - **14 Untested / Negative Cases:** Unambiguous negative controls (e.g., non-travel footage) and ambiguous broad regional descriptions where truthful abstention is required.
- **Accuracy Pass Criteria:**
  - Scored location accuracy must be **>= 95.7%** (minimum 45/47 passing).
  - Caption accuracy must be **>= 95.2%**.
  - OCR accuracy must be **100.0%**.
  - Speech accuracy must be **100.0%**.
  - Multi-location accuracy must be **100.0%**.

---

## 3. Rust Systems Microbenchmark Protocols (Criterion.rs)

In Phase 6, micro-benchmarks are established using `criterion` in `rust/benches/`:

### 3.1 Scoring Engine Microbenchmarks
- **Test:** Candidate tokenization, regex entity extraction, stopword stripping, and RapidFuzz/SIMD string distance calculation across 1,000 real-world caption variations.
- **Target:** < 500 microseconds per reel text payload (vs. 15–30 ms in Python).

### 3.2 Moka Cache Concurrency Microbenchmarks
- **Test:** 10,000 read operations and 1,000 write operations executed concurrently across 16 Tokio worker threads.
- **Target:** P99 read latency < 2 microseconds; zero lock contention.

---

## 4. End-to-End Load & Concurrency Testing Protocol

### 4.1 Test Harness (`k6` / `locust`)
A standardized load-testing script simulates realistic travel discovery workloads:
- **Workload Mix:**
  - 60% Caption fast-path requests (e.g., reels with clean captions).
  - 30% Full multimodal requests (reels requiring neural OCR and speech).
  - 10% Repeated cached destination lookups.
- **Concurrency Steps:**
  - Step 1: 4 concurrent users (Baseline parity check).
  - Step 2: 16 concurrent users (4x baseline capacity).
  - Step 3: 32 concurrent users (8x baseline capacity).
  - Step 4: 64 concurrent users (Stress boundary).

### 4.2 Acceptance Gates for Travel AI 2.0

```text
Travel AI 2.0 Acceptance Gate Thresholds:
┌──────────────────────────────────────┬───────────────────────────────┐
│ Metric                               │ Travel AI 2.0 Required Gate   │
├──────────────────────────────────────┼───────────────────────────────┤
│ Caption Fast-Path Average Latency    │ < 2.0 seconds (vs. 3.7s–6.5s) │
│ Full Multimodal Average Latency      │ < 10.0 seconds (vs. 13.8s)    │
│ P95 Tail Latency                     │ < 20.0 seconds (vs. 35.5s)    │
│ Rust Core Orchestrator RSS           │ < 50 MB (vs. 2,400 MB)        │
│ Stable Concurrency Capacity          │ >= 32 concurrent requests     │
│ 503 Concurrency Drop Rate at 20 RPS  │ 0.0%                          │
│ Golden Benchmark Accuracy            │ >= 95.7% (zero regressions)   │
└──────────────────────────────────────┴───────────────────────────────┘
```

---

## 5. Statistical Rigor Rules

1. **No Outlier Discarding Without Forensic Note:** Every failed or slow run must be diagnosed (e.g. upstream Nominatim throttle vs internal lock contention).
2. **Cold vs. Warm Isolation:** Cold start runs (fresh container boot) are recorded in an isolated test tier and never blended into warm run medians.
3. **Hardware Parity:** All benchmark runs comparing Python vs. Rust must execute on identical host hardware and network connectivity.

