# Travel AI 2.0 — Phase 9: Deployment, Observability & Telemetry

> **Phase:** 9 of 11 | **Status:** Planned  
> **Document Role:** Detailed Execution Plan  
> **Author:** Principal Software Architect, Rust Systems Engineer

---

## 1. Objective

Instrument Travel AI 2.0 with production-grade observability and automated deployment pipelines:
- Implement a Prometheus-compatible metrics endpoint (`GET /metrics`) in the Axum gateway.
- Integrate OpenTelemetry distributed tracing propagating trace contexts across Rust and the Python ML sidecar.
- Define Grafana dashboards and alerting rules for latency, error rates, and upstream provider saturation.
- Build automated GitHub Actions CI/CD pipelines compiling multi-stage container images and running automated regression gates.
- Create authoritative operational runbooks and disaster recovery procedures.

---

## 2. Scope

### In Scope
- Prometheus metrics exporter in `crates/travel-ai-gateway`:
  - `travel_ai_requests_total{status, stage, error_category}`
  - `travel_ai_request_duration_seconds{stage}` (histogram)
  - `travel_ai_concurrency_in_flight` (gauge)
  - `travel_ai_cache_hits_total{cache_type}`
  - `travel_ai_sidecar_ipc_duration_seconds` (histogram)
- OpenTelemetry W3C trace context propagation (`traceparent`, `X-Request-ID`) between Rust and Python.
- Grafana dashboard definition (`deploy/monitoring/grafana-dashboard.json`).
- Prometheus alerting rules (`deploy/monitoring/alerts.yml`) for P95 latency > 25s, error rate > 5%, and Nominatim 429 warnings.
- GitHub Actions workflow (`.github/workflows/ci.yml`).
- Operational runbook and troubleshooting diagnostics guide.

### Out of Scope
- Direct deployment to third-party cloud hosting before Phase 10 shadow verification.

---

## 3. Prerequisites

- Phase 7 (Infrastructure & Docker) and Phase 8 (Testing & Reliability) completed.

---

## 4. Independently Verifiable Milestones & Implementation Tasks

```mermaid
graph TD
    M91["Milestone 9.1: Prometheus Metrics Exporter\n(GET /metrics in Axum Gateway)"]
    M92["Milestone 9.2: OpenTelemetry Tracing\n(W3C Traceparent Propagation)"]
    M93["Milestone 9.3: Grafana Dashboard & Alerts\n(SLO Dashboards & Alert Rules)"]
    M94["Milestone 9.4: Automated CI/CD Pipelines\n(GitHub Actions Multi-Stage Builds)"]
    M95["Milestone 9.5: Operational Runbook\n(Diagnostics & Recovery Runbook)"]

    M91 --> M93
    M92 --> M93
    M93 --> M94
    M94 --> M95
```

### Milestone 9.1: Prometheus Metrics Exporter
- **Task 9.1.1:** Add `metrics` and `metrics-exporter-prometheus` to `crates/travel-ai-gateway`.
- **Task 9.1.2:** Expose `GET /metrics` reporting request counts, stage duration histograms, cache hit ratios, and active concurrency permits.
- **Task 9.1.3:** Verify metrics scraping via Prometheus test agent.
- **Parallelizable:** Independent start.

### Milestone 9.2: OpenTelemetry Distributed Tracing
- **Task 9.2.1:** Configure `tracing-opentelemetry` in Rust, exporting spans to Jaeger / OpenTelemetry Collector over OTLP gRPC/HTTP.
- **Task 9.2.2:** Inject W3C `traceparent` headers into IPC requests to the Python sidecar.
- **Task 9.2.3:** Configure Python sidecar to extract `traceparent` using `opentelemetry-instrumentation-fastapi`, creating unified traces across Rust and Python.
- **Depends on:** Phase 5 completion.

### Milestone 9.3: Grafana Dashboard & Alerting Rules
- **Task 9.3.1:** Create `deploy/monitoring/grafana-dashboard.json` visualizing:
  - Request rate (RPS) and error rate (% 4xx, 5xx).
  - P50, P90, P95, P99 request latency percentiles.
  - Stage-level waterfall timings (Ingestion, OCR, Speech, Nominatim, Overpass, Gemini).
  - Cache hit ratios and sidecar concurrency queue depths.
- **Task 9.3.2:** Create `deploy/monitoring/alerts.yml` with alert thresholds:
  - High Latency: P95 > 25.0s for 5 minutes.
  - High Error Rate: 5xx errors > 3% for 2 minutes.
  - Upstream Throttling: Nominatim 429 responses > 0 in 1 minute.
- **Depends on:** Milestone 9.1.

### Milestone 9.4: Automated CI/CD Pipeline
- **Task 9.4.1:** Create `.github/workflows/travel-ai-2.0-ci.yml`:
  - Job 1: Rust `cargo fmt --check`, `cargo clippy -- -D warnings`, `cargo test`.
  - Job 2: Python `pytest engine/tests/` and sidecar tests.
  - Job 3: Mobile `npx tsc --noEmit` and contract tests.
  - Job 4: Golden benchmark regression validation (47 scored cases).
  - Job 5: Multi-stage Docker build and image vulnerability scanning via Trivy.
- **Depends on:** Milestones 9.1 through 9.3.

### Milestone 9.5: Operational Runbook
- **Task 9.5.1:** Create `docs/travel-ai-2.0/OPERATIONAL_RUNBOOK.md` covering:
  - Service health verification commands.
  - Emergency rollback to Python 1.0 engine.
  - Handling upstream provider rate limits and bans.
  - Memory leak diagnosis and sidecar restart procedures.
- **Depends on:** Milestone 9.4.

---

## 5. Expected File & Directory Changes

```text
rust/crates/travel-ai-gateway/src/
├── routes/metrics.rs                   # NEW: Prometheus metrics handler
└── telemetry.rs                        # UPDATED: OpenTelemetry exporter
deploy/monitoring/
├── grafana-dashboard.json              # NEW: Grafana dashboard
└── alerts.yml                          # NEW: Prometheus alert rules
.github/workflows/
└── travel-ai-2.0-ci.yml                # NEW: GitHub Actions workflow
docs/travel-ai-2.0/
└── OPERATIONAL_RUNBOOK.md              # NEW: Operational runbook
```

---

## 6. Architecture Decisions
- [ADR-001: Hybrid Architecture](file:///d:/CONNECT/travel-ai/docs/travel-ai-2.0/decisions/ADR-001-hybrid-architecture.md)

---

## 7. Dependencies
- Rust Crates: `metrics = "0.22"`, `metrics-exporter-prometheus = "0.14"`, `tracing-opentelemetry = "0.23"`, `opentelemetry = "0.22"`.

---

## 8. Testing Strategy
1. **Metrics Scraping Test:** Send 10 analysis requests; scrape `GET /metrics`; assert `travel_ai_requests_total` equals 10.
2. **Trace Continuity Test:** Query Jaeger trace; assert single trace contains spans from Rust gateway, Nominatim client, and Python sidecar.
3. **CI Pipeline Drill:** Trigger GitHub Actions workflow; assert all 5 jobs complete successfully in <8 minutes.

---

## 9. Benchmark Requirements
- Metrics recording overhead: `< 5 microseconds` per HTTP request.
- Trace propagation overhead: `< 10 microseconds` per span.

---

## 10. Acceptance Criteria
- [ ] `GET /metrics` conforms to Prometheus text format.
- [ ] End-to-end trace context successfully connects Rust Gateway to Python Sidecar.
- [ ] Grafana dashboard imports without syntax errors.
- [ ] Automated CI workflow passes on pull request.

---

## 11. Risks & Rollback Strategy
- **Risk:** High volume of OpenTelemetry spans overwhelming trace storage.
  - **Mitigation:** Implement probabilistic trace sampling (`OTEL_SAMPLE_RATE=0.1` in production; `1.0` in dev).
- **Rollback:** Disable OpenTelemetry tracing via environment toggle `ENABLE_TRACING=false`.

---

## 12. Deliverables
- Prometheus metrics exporter and `/metrics` route.
- Grafana dashboard JSON and alert configurations.
- GitHub Actions CI workflow.
- Operational runbook.

---

## 13. Definition of Done
Metrics scraping verified, CI/CD pipeline operational, runbook reviewed, and phase sign-off recorded.

