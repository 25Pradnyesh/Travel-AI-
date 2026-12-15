# ADR-002: Inter-Process Communication (IPC) Mechanism — gRPC vs. Unix Domain Sockets vs. PyO3

- **Status:** Accepted
- **Date:** 2026-11-11
- **Deciders:** Principal Software Architect, Rust Systems Engineer, Performance Engineer
- **Consulted:** Phase 0 Engineering Discovery & Baseline Audit

---

## 1. Context and Problem Statement

In Travel AI 2.0 (ADR-001), the system is partitioned into a native Rust Core and a headless Python ML Sidecar (running PyTorch, Whisper, EasyOCR, and yt-dlp).

The communication mechanism between Rust and Python must be evaluated against performance, deployment simplicity, fault isolation, and cross-platform compatibility (Windows development environment + Linux production containers).

The candidate mechanisms are:
1. **PyO3 (In-Process FFI / Embedded Python interpreter inside Rust)**
2. **gRPC over HTTP/2 (Protobuf)**
3. **HTTP/JSON or Protobuf over Localhost TCP / Unix Domain Sockets (UDS)**

---

## 2. Decision Drivers

- **Process Isolation & Crash Resilience:** If PyTorch or OpenCV segfaults or leaks memory, the Rust core orchestrator must remain unaffected.
- **Cross-Platform Compatibility:** The developer workstation runs **Windows 11**, while production runs **Linux containers (Docker)**. Unix Domain Sockets on Windows have historical caveats, though `AF_UNIX` is supported on modern Windows 10/11.
- **Serialization Overhead:** IPC payload consists of metadata dictionaries, text strings, and small frame index arrays. Video bytes are written to ephemeral scratchpad disk storage (`engine/assets/downloads/`), so video streams do NOT cross the IPC wire.
- **Simplicity & Dependency Weight:** Avoid introducing bloated toolchains or complex code generation unless justified by strict performance requirements.

---

## 3. Comparative Evaluation

| Evaluation Criteria | Option 1: PyO3 In-Process FFI | Option 2: gRPC (HTTP/2 + Protobuf) | Option 3: Local HTTP/REST over Loopback & UDS |
| :--- | :--- | :--- | :--- |
| **Process Isolation** | ❌ **Poor.** Runs inside Rust process. A PyTorch C++ crash or segfault kills the entire Rust server. | ✅ **Complete.** Isolated OS process. Crash only affects sidecar. | ✅ **Complete.** Isolated OS process. Sidecar failure is caught as standard HTTP error. |
| **GIL Contention** | ❌ **High.** Rust threads acquiring Python GIL serialize each other. Defeats Tokio multi-threading. | ✅ **Zero.** Python runs in its own separate process event loop. | ✅ **Zero.** Python runs in its own separate process. |
| **Cross-Platform** | ⚠️ Complex build linking against Windows Python DLLs. | ✅ Fully cross-platform via standard network stack. | ✅ Fully cross-platform (Loopback TCP on Windows, UDS on Linux). |
| **Tooling & Overhead** | Requires `maturin` / `pyo3` build-time Python linking. | Heavy. Requires `protoc`, `tonic` (Rust), and `grpcio` (Python). | Lightweight. Uses standard `reqwest` in Rust and `fastapi`/`uvicorn` in Python. |
| **Latency Benchmark** | <0.1 ms (direct memory). | ~0.8–1.5 ms. | ~1.0–2.0 ms over Loopback; ~0.5 ms over UDS. |

---

## 4. Analysis of Payloads and Latencies

The data crossing between Rust and Python in Travel AI 2.0 is small:
1. **Request to Ingestion:** Reel URL (`"https://www.instagram.com/reel/..."`, ~50 bytes).
2. **Response from Ingestion:** Video metadata (caption, title, tags, video file path, ~2 KB JSON).
3. **Request to Neural Inference:** Video file path (`"/tmp/assets/video_123.mp4"`), frame budget (`count: 3`, ~100 bytes).
4. **Response from Neural Inference:** Extracted OCR text string and Whisper transcript text string (~1 KB JSON).

Because raw 30MB video streams are decoded directly from the ephemeral filesystem by OpenCV, network payload sizes are negligible (<5 KB). A 1ms IPC serialization overhead represents less than **0.01%** of a typical 14-second multimodal analysis.

Therefore, the microsecond advantage of PyO3 is vastly outweighed by the catastrophic risk of running unmanaged PyTorch memory and GIL contention inside the Rust binary.

Furthermore, gRPC adds substantial compilation complexity (`protoc`, code generation, stub maintenance) without tangible throughput benefits for <5 KB payloads at low request volumes.

---

## 5. Decision Outcome

**Chosen Mechanism:** **Tiered Local HTTP/REST over Loopback (Development) and Unix Domain Sockets (Production)**.

1. **Phase 1 to Phase 4 (Transition Period):**
   - The Rust Gateway communicates with the existing Python FastAPI engine via standard HTTP/1.1 over localhost (`http://127.0.0.1:8000`).
   - Requires zero code changes to the Python engine during early Rust phases.
2. **Phase 5 (Dedicated Sidecar):**
   - The Python ML Sidecar exposes a minimal internal FastAPI endpoint (`/internal/v1/extract-media` and `/internal/v1/extract-neural`).
   - On Linux containers, communication defaults to a local Unix Domain Socket (`/var/run/travel-ai/sidecar.sock`).
   - On Windows local development, it gracefully falls back to `127.0.0.1:8001`.
   - Data serialized via standard JSON (`serde_json` in Rust, `orjson` / `pydantic` in Python).

---

## 6. Consequences

### Positive
- Strict fault isolation: A Python out-of-memory or PyTorch segmentation fault is handled gracefully by Rust as a `502 Bad Gateway` or `504 Gateway Timeout` without bringing down the API gateway.
- Python sidecar can be restarted independently without dropping active Rust TCP connections.
- Identical code path runs seamlessly across Windows 11 and Linux Docker environments.
- Zero Protobuf build-step dependencies required.

### Negative / Trade-offs
- ~1.0ms latency overhead compared to in-process memory sharing (negligible in a 14,000ms pipeline).

