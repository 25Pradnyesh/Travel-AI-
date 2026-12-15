# Travel AI 2.0 — Phase 5: Python ML Sidecar Isolation

> **Phase:** 5 of 11 | **Status:** Planned  
> **Document Role:** Detailed Execution Plan  
> **Author:** Principal Software Architect, Rust Systems Engineer

---

## 1. Objective

Decouple the existing Python codebase (`engine/`) into a dedicated, headless **Python ML Sidecar** (`travel-ai-ml`):
- Strip public HTTP routing, CORS, security headers, rate limiting, and places providers from Python.
- Expose a minimal, private IPC interface running over Unix Domain Sockets (Linux) or Loopback TCP (Windows):
  - `POST /internal/v1/extract-media` (yt-dlp video downloading and caption parsing).
  - `POST /internal/v1/extract-neural` (OpenCV keyframe extraction, EasyOCR text mining, Whisper speech transcription).
  - `POST /internal/v1/cleanup` (Safe unlinking of temporary video and frame scratchpads).
- Integrate the Rust Core Orchestrator with the Python ML Sidecar, establishing complete end-to-end multimodal execution.

---

## 2. Scope

### In Scope
- Creation of `engine/sidecar/` containing the stripped, headless FastAPI server.
- Implementation of the 3 internal IPC endpoints adhering strictly to [API_CONTRACTS.md](file:///d:/CONNECT/travel-ai/docs/travel-ai-2.0/API_CONTRACTS.md).
- Cross-platform socket listener: Unix Domain Socket (`/var/run/travel-ai/sidecar.sock`) on Linux, `127.0.0.1:8001` on Windows.
- PyTorch memory optimization: explicit tensor cleanup and lazy singleton model loading.
- Implementation of `SidecarClient` in `crates/travel-ai-pipeline` to communicate with the sidecar.
- Dual-process integration test verifying complete multimodal analysis of complex Reels.

### Out of Scope
- Rewriting Whisper or EasyOCR in Rust.
- Modifying OpenCV frame sampling algorithms.

---

## 3. Prerequisites

- Phase 4 completed (Rust Gateway and Orchestrator available).
- Existing Python dependencies installed in `engine/.venv` (`torch`, `whisper`, `easyocr`, `opencv-python`, `yt-dlp`).

---

## 4. Independently Verifiable Milestones & Implementation Tasks

```mermaid
graph TD
    M51["Milestone 5.1: Headless Sidecar Entrypoint\n(engine/sidecar/main.py)"]
    M52["Milestone 5.2: Ingestion & Neural IPC Handlers\n(Media Extraction & Neural Extraction)"]
    M53["Milestone 5.3: Cross-Platform Socket Binding\n(AF_UNIX on Linux / TCP on Windows)"]
    M54["Milestone 5.4: Rust Sidecar Client\n(crates/travel-ai-pipeline)"]
    M55["Milestone 5.5: Dual-Process Integration Test\n(End-to-End Multimodal Execution)"]

    M51 --> M52
    M51 --> M53
    M52 & M53 --> M54
    M54 --> M55
```

### Milestone 5.1: Headless Sidecar Server Entrypoint
- **Task 5.1.1:** Create `engine/sidecar/main.py` configuring a stripped Uvicorn/FastAPI instance.
- **Task 5.1.2:** Exclude all public routers (`engine/app/api/analyze.py`, `health.py`, `test_routes.py`), places services, and static file proxies.
- **Task 5.1.3:** Configure health check `GET /health` returning sidecar model readiness (`whisper_loaded`, `easyocr_loaded`).
- **Parallelizable:** Independent start.

### Milestone 5.2: Ingestion & Neural IPC Handlers
- **Task 5.2.1:** Implement `POST /internal/v1/extract-media` delegating to `engine/providers/instagram/provider.py` (`yt-dlp`), returning metadata JSON and ephemeral video path.
- **Task 5.2.2:** Implement `POST /internal/v1/extract-neural` running OpenCV keyframe sampling, EasyOCR text extraction, and Whisper audio transcription concurrently via `ThreadPoolExecutor(max_workers=2)`.
- **Task 5.2.3:** Implement `POST /internal/v1/cleanup` executing unlinking with Windows retry safety.
- **Depends on:** Milestone 5.1.

### Milestone 5.3: Cross-Platform Transport Configuration
- **Task 5.3.1:** Implement transport detection in `engine/sidecar/server.py`:
  - If running in Docker / Linux and `SIDECAR_UDS_PATH` is set, bind to Unix Domain Socket (`/var/run/travel-ai/sidecar.sock`).
  - If running on Windows or unset, bind to `127.0.0.1:8001`.
- **Task 5.3.2:** Configure socket file permissions (`chmod 0660`) to secure IPC communication.
- **Depends on:** Milestone 5.1.

### Milestone 5.4: Rust Sidecar Client (`crates/travel-ai-pipeline`)
- **Task 5.4.1:** Implement `SidecarClient` in `crates/travel-ai-pipeline/src/sidecar.rs`.
- **Task 5.4.2:** Use `hyper` / `reqwest` with custom `UnixConnector` on Linux, falling back to standard HTTP on Windows.
- **Task 5.4.3:** Implement circuit breaker: if the Python sidecar fails or crashes, Rust catches the error and reports `MEDIA_UNAVAILABLE` or `EXTRACTION_FAILURE` without dying.
- **Depends on:** Milestones 5.2 & 5.3.

### Milestone 5.5: Dual-Process Integration Test
- **Task 5.5.1:** Launch Rust Gateway (`localhost:8000`) and Python ML Sidecar (`localhost:8001`).
- **Task 5.5.2:** Execute full multimodal Reel analysis (e.g. Stage 8 Case #1 Varenna, Lake Como); assert complete, verified response returned through Rust gateway in <14 seconds.
- **Depends on:** Milestone 5.4.

---

## 5. Expected File & Directory Changes

```text
engine/
├── sidecar/                            # NEW: Headless Python sidecar
│   ├── __init__.py
│   ├── main.rs / main.py
│   ├── routes/
│   │   ├── __init__.py
│   │   ├── media.py
│   │   ├── neural.py
│   │   └── cleanup.py
│   └── transport.py
rust/crates/travel-ai-pipeline/src/
├── sidecar.rs                          # NEW: Rust IPC client
└── orchestrator.rs                     # UPDATED: Invokes sidecar for media/neural
```

---

## 6. Architecture Decisions
- [ADR-001: Hybrid Architecture](file:///d:/CONNECT/travel-ai/docs/travel-ai-2.0/decisions/ADR-001-hybrid-architecture.md)
- [ADR-002: Inter-Process Communication Mechanism](file:///d:/CONNECT/travel-ai/docs/travel-ai-2.0/decisions/ADR-002-ipc-mechanism.md)

---

## 7. Dependencies
- Python: `fastapi`, `uvicorn`, `torch`, `openai-whisper`, `easyocr`, `opencv-python`, `yt-dlp`.
- Rust Crates: `reqwest`, `tokio-uds` (conditional Linux), `hyper`.

---

## 8. Testing Strategy
1. **Sidecar Isolation Test:** Execute `pytest engine/tests/test_sidecar_ipc.py` asserting all 3 internal endpoints work independently.
2. **Crash Resilience Test:** Kill the Python sidecar mid-request; assert Rust gateway catches socket disconnection and returns clean HTTP 502 with error category `SERVICE_UNAVAILABLE`.
3. **Memory Test:** Verify Python sidecar RSS remains <200MB at boot, scaling to ~1.4GB only when EasyOCR/Whisper are active.

---

## 9. Benchmark Requirements
- IPC roundtrip serialization overhead: `< 2.0 ms`.
- Full multimodal analysis through Rust gateway: `< 14.0 seconds`.

---

## 10. Acceptance Criteria
- [ ] Python sidecar starts in <2.0s in headless mode.
- [ ] Rust Gateway successfully triggers `POST /internal/v1/extract-media` and `POST /internal/v1/extract-neural`.
- [ ] End-to-end multimodal Reel analysis successfully resolves destination and nearby POIs.
- [ ] Python process crash does not crash the Rust Gateway.

---

## 11. Risks & Rollback Strategy
- **Risk:** Socket permission issues on Linux container environments.
  - **Mitigation:** Fallback to localhost TCP loopback (`127.0.0.1:8001`) via environment toggle `SIDECAR_TRANSPORT=tcp|uds`.
- **Rollback:** Direct Rust Gateway to proxy to existing monolithic Python engine (`localhost:8000`).

---

## 12. Deliverables
- Headless Python ML Sidecar (`engine/sidecar/`).
- Native Rust IPC client in `travel-ai-pipeline`.
- Dual-process automated integration test suite.

---

## 13. Definition of Done
All integration tests pass, memory isolation is verified, and phase sign-off is completed.

