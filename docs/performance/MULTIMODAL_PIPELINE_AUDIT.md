  # Travel AI — Multimodal Pipeline Performance Audit (Phase 1)

  - **Audit Scope:** Read-only performance, concurrency, sampling, model lifecycle, and observability audit of the Travel AI backend (`engine/`).
  - **Constraints:** Optimize existing Python/FastAPI/PyTorch stack (no Rust migration, no backend rewrite, no API contract changes, no accuracy/extraction degradation).
  - **Runtime Inspected:** Python 3.12.10 (`engine/` + `.venv`), 16 logical CPUs, `torch 2.14.0+cpu` (`cuda=False`, `num_threads=8`), `easyocr 1.7.2`, `openai-whisper 20250625` (`WHISPER_MODEL=base`), `opencv-python 5.0.0`, `yt-dlp 2026.8.19`, `ffmpeg 8.1.2`, `PLACES_PROVIDER=osm`, `GOOGLE_PLACES_ENABLED=false`, `MAX_CONCURRENT_ANALYSIS=4`.

  ---

  ## 1. Pipeline Architecture and Execution Flow

  ### 1.1 High-Level Request Lifecycle (`POST /analyze`)

  ```text
  Client POST /analyze {reel_url | url}
    │
    ├─► Middlewares (engine/app/main.py)
    │     ├─ security_headers_middleware (async)
    │     ├─ body_size_limit_middleware (async, 100KB cap)
    │     └─ tracing_middleware (async, start_request_context)
    │
    ├─► analyze() [SYNC def in engine/app/api/analyze.py -> AnyIO threadpool]
    │     ├─ SlidingWindowRateLimiter.is_allowed(client_ip)
    │     ├─ ConcurrencyLimiter.acquire(timeout=2.0)  [max_concurrent=4]
    │     │
    │     ├─ Stage 0: Video Download & Metadata Extraction
    │     │     └─ ProviderManager.extract() -> InstagramYtDlpProvider.extract()
    │     │           └─ yt_dlp.YoutubeDL.extract_info(url, download=True) -> .mp4 + metadata
    │     │              (fallback: _extract_metadata_without_video() for photo/carousel posts)
    │     │
    │     └─ LocationPipeline.run() [engine/app/pipelines/location_pipeline.py]
    │           ├─ Stage 1: Caption Fast Path
    │           │     ├─ EvidenceBuilder.build_caption(metadata) + combine()
    │           │     └─ LocationResolver.resolve(evidence)
    │           │           ├─ CandidateService.generate()
    │           │           ├─ OsmProvider.search() [OpenMeteo -> Nominatim 1req/s]
    │           │           ├─ LocationFormatter.format() + GeoEnrichmentService.enrich()
    │           │           ├─ ScoringService.rank_places() [rapidfuzz + containment]
    │           │           └─ _enrich_candidate(ranked[0]) [ThreadPool(3), 4s timeout each]
    │           │                 ├─ OsmProvider.get_details() [Wikipedia/Wikidata/Commons]
    │           │                 ├─ OverpassClient.search_nearby() [1500m, 4s timeout]
    │           │                 └─ TravelIntelligenceService.enrich() [OpenMeteo + Frankfurter]
    │           │     └─ Early Exit Check: score >= 65.0 and not _is_country_only() -> skip video
    │           │
    │           ├─ Stages 2 & 3: Multimodal Video Processing (if not early_exit and has_video)
    │           │     ├─ FrameExtractor.extract(video_path, frames_dir)
    │           │     │     └─ cv2.VideoCapture -> seek 12..50 frames -> score -> keep <=3 JPEGs
    │           │     ├─ ThreadPoolExecutor(max_workers=2):
    │           │     │     ├─ _do_ocr(): EvidenceBuilder.build_ocr() -> OCRService.extract_text()
    │           │     │     │     -> get_ocr_reader().readtext() [EasyOCR CRAFT+CRNN]
    │           │     │     │     -> OCRCleaner.clean() -> OCRAggregator.aggregate() [early stop]
    │           │     │     └─ _do_speech(): EvidenceBuilder.build_speech() -> SpeechService.extract()
    │           │     │           -> get_whisper_model().transcribe(video_path) [ffmpeg + Whisper]
    │           │     │           -> SpeechCleaner.clean_segments() -> SpeechAggregator.aggregate()
    │           │     ├─ Merge OCR + Speech -> EvidenceBuilder.combine()
    │           │     └─ LocationResolver.resolve(evidence) [2nd full resolution + enrichment]
    │           │
    │           ├─ Stage 4: Verification
    │           │     └─ LocationPipeline.verify_if_needed() -> GeminiVerifier.verify()
    │           │           ├─ should_verify()
    │           │           ├─ run_text_verification() -> GeminiService.generate_json()
    │           │           └─ run_vision_verification(frame_paths[0]) -> GeminiVisionService.verify()
    │           │                 └─ SceneClassifier.classify() [currently broken/silent exception]
    │           │
    │           └─ Stage 5: Finalize & Serialize
    │                 ├─ _is_credible_destination()
    │                 ├─ LocationPipeline.build_response()
    │                 │     ├─ (optional) _enrich_candidate() if Gemini switched winner
    │                 │     └─ ResponseBuilder.build() -> AnalysisResponse.model_dump()
    │                 └─ finally: _cleanup_temp_files(video_path, frame_paths)
    │
    └─► finally: concurrency_limiter.release() + fallback temp video cleanup
  ```

  ### 1.2 Stage-to-Symbol Mapping

  | Pipeline Stage | Entry Function / Method | File | Key Dependencies |
  |---|---|---|---|
  | **HTTP Entry & Guards** | `analyze()` | `engine/app/api/analyze.py` | `FastAPI`, `SlidingWindowRateLimiter`, `ConcurrencyLimiter` |
  | **Video Download & Metadata** | `ProviderManager.extract()`, `InstagramYtDlpProvider.extract()` | `engine/providers/manager.py`, `engine/providers/instagram/provider.py` | `yt_dlp.YoutubeDL`, `ffmpeg` (muxing) |
  | **Caption Evidence** | `EvidenceBuilder.build_caption()`, `combine()` | `engine/app/services/extraction/evidence_builder.py` | Pure Python |
  | **Frame Extraction & Scene Diff** | `FrameExtractor.extract()`, `_extract_with_cap()`, `frame_difference()`, `score_frame()` | `engine/app/services/extraction/frame_extractor.py`, `engine/app/services/ocr/ocr_service.py` | `cv2` (OpenCV 5.0), `numpy` |
  | **Audio Extraction & Transcription** | `EvidenceBuilder.build_speech()`, `SpeechService.extract()`, `get_whisper_model()` | `engine/app/services/speech/speech_service.py`, `speech_cleaner.py`, `speech_aggregator.py` | `openai-whisper`, `torch`, `ffmpeg` subprocess |
  | **OCR & Text Aggregation** | `EvidenceBuilder.build_ocr()`, `OCRService.extract_text()`, `get_ocr_reader()` | `engine/app/services/ocr/ocr_service.py`, `ocr_cleaner.py`, `ocr_aggregator.py` | `easyocr`, `torch`, `torchvision`, `cv2` |
  | **Destination Candidate Extraction** | `CandidateService.generate()`, `extract_compound_locations()` | `engine/app/services/location/candidate_service.py` | `re`, `difflib` |
  | **Evidence Merging** | `LocationPipeline.run()` (L658-666), `EvidenceBuilder.combine()` | `engine/app/pipelines/location_pipeline.py`, `evidence_builder.py` | Pure Python |
  | **Geocoding / Place Search** | `LocationResolver.resolve()`, `OsmProvider.search()` | `engine/app/services/location/location_resolver.py`, `engine/app/services/places/osm_provider.py` | `OpenMeteoClient`, `NominatimClient`, `requests` |
  | **Relevance Scoring & Deduplication** | `ScoringService.rank_places()`, `_check_containment()` | `engine/app/services/scoring/scoring_service.py`, `location_resolver.py` | `rapidfuzz`, `math`, `re` |
  | **External Verification** | `GeminiVerifier.verify()`, `GeminiService.generate_json()`, `GeminiVisionService.verify()` | `engine/app/services/gemini/gemini_verifier.py`, `gemini_service.py`, `gemini_vision_service.py`, `client_adapter.py` | `google-generativeai` (REST), `PIL.Image`, `SceneClassifier` |
  | **Winner Enrichment** | `LocationResolver._enrich_candidate()`, `OsmProvider.get_details()`, `OverpassClient.search_nearby()`, `TravelIntelligenceService.enrich()` | `location_resolver.py`, `osm_provider.py`, `wikimedia_client.py`, `overview_builder.py`, `overpass_client.py`, `travel_intelligence_service.py`, `season_service.py`, `budget_estimator.py` | `requests`, `timezonefinder`, `pycountry` |
  | **Response Serialization** | `LocationPipeline.build_response()`, `ResponseBuilder.build()`, `build_unresolved()` | `location_pipeline.py`, `engine/app/services/response/response_builder.py`, `engine/domain/schemas/responses.py` | `pydantic` v2 |

  ---

  ## 2. Stage-by-Stage Timing Breakdown & Observability Gaps

  ### 2.1 Existing Instrumentation Assessment

  Existing instrumentation lives in `engine/observability/context.py` (`RequestContext`, `measure_stage`), `engine/observability/metrics.py` (`MetricsAggregator`), and `engine/app/pipelines/location_pipeline.py` (`timings` dict + `performance.stages`).

  **What existing instrumentation can measure:**
  - Total request duration (`total_seconds`, `total_request_duration_seconds`).
  - `provider` (`instagram_download`), `evidence_caption`, `frame_extraction`, `candidate_generation`, `scoring`, `google_places_search`, `google_places_details`, `enrichment`, `gemini_verification`, `response_construction`.
  - External latencies for `nominatim`, `overpass`, `wikimedia_commons`, `wikipedia_summary`, `wikidata_entity`, `open_meteo_geocode`, `open_meteo_weather`, `frankfurter_ecb`, `gemini_verification`.

  **Critical instrumentation gaps & telemetry bugs observed during Phase 1 profiling:**
  1. **`ContextVar` lost across `ThreadPoolExecutor` workers:** In `location_pipeline.py` (L642-648), `_do_ocr` and `_do_speech` run in worker threads where `get_current_context()` returns `None` (Python `ContextVar` is not copied by `ThreadPoolExecutor`). Consequently, `ctx.stage_durations` **never records `evidence_ocr` or `evidence_speech`** in multimodal requests (verified in `profile_e2e_multimodal.py` output). Similarly, `_fetch_details`, `_fetch_nearby`, and `_fetch_travel` in `location_resolver.py` (L385-388) lose `RequestContext` for inner `wikimedia_commons`, `wikipedia_summary`, `wikidata_entity`, `overpass`, `open_meteo_weather`, and `frankfurter_ecb` calls!
  2. **Double-counting of `instagram_extraction`:** `analyze.py` L113 uses `with measure_stage(PipelineStage.INSTAGRAM_EXTRACTION)` AND `LocationPipeline.run()` L550 calls `ctx.record_stage_duration(PipelineStage.INSTAGRAM_EXTRACTION, provider_duration)`. In `stage10_baseline.json`, `sd_instagram_extraction` (`13.28s` avg) is **exactly 2×** `ext_instagram_download` (`6.64s` avg).
  3. **`performance.stages["location_extraction"]` is misleading:** `location_pipeline.py` L690 computes `caption_sec + ocr_sec + speech_sec` (adding concurrent OCR and Speech linearly instead of wall time, while **excluding `frame_extraction`**).
  4. **`photos` duration omitted from `performance.stages`:** `build_response()` records `nearby_places` and `travel_intelligence`, but omits `photos` (`GOOGLE_PLACES_DETAILS` / Wikimedia). On `Korean-caption reel` in `benchmark_baseline.py`, `total_seconds` was `5.13s` while reported `stages` summed to `2.07s` (~`3.06s` unaccounted in `photos`).
  5. **No CPU, RAM, frame-count, queue-wait, or sub-stage timing:** `RequestContext` has no fields for process CPU time, RSS/peak memory, frames sampled vs. kept vs. OCR-evaluated, `ConcurrencyLimiter` acquire wait time, `NominatimClient._throttle()` sleep time, or model cold-start duration.
  6. **Corrupted `latest.json` and missing test/benchmark runner deps:** `engine/tests/benchmark/results/latest.json` (107,594 bytes) consists of null bytes (`\x00`), and `.venv` lacks `pytest` and `httpx` (required by `fastapi.testclient.TestClient` used in `engine/tests/benchmark/runner.py`).

  ### 2.2 Sub-Stage Breakdown (Observed Measurements)

  From `profile_micro.py` (`FrameExtractor` breakdown on 4 local MP4s) and `profile_pipeline.py` (cold start + 6 local MP4s):

  - **Cold-start overhead** (fresh Python subprocess):
    - Module imports (lazy): `0.011s` wall, `0.016s` CPU, RSS `36.83 MB -> 36.94 MB`.
    - EasyOCR `Reader(["en"], gpu=False)`: **`6.81s–7.84s`** wall (`7.02s–7.75s` CPU), RSS `+451.2 MB` (`-> 488.12 MB`).
    - Whisper `base` (`whisper.load_model("base")`): **`1.11s–1.28s`** wall (`4.19s–4.31s` CPU), RSS `+326.5 MB` (`488.12 -> 814.62 MB`, peak `869.87 MB`).
    - Combined first-video cold overhead: **~8.0s–9.1s** and **~815 MB** base RSS.
  - **`FrameExtractor` sub-operations** (`profile_micro.py`):
    - `sample.mp4` (37.07s, 720x1280, 20 sampled): total `1.847s` — `seek+read: 1.470s` (79.6%), `sharpness: 0.170s`, `text_density: 0.091s`, `frame_diff: 0.055s`, `brightness: 0.030s`, `copy: 0.021s`, `resize+imwrite: 0.010s`.
    - `aa64c2e...mp4` (13.37s, 12 sampled): total `4.910s` — `seek+read: 4.492s` (**91.5%**).
    - `90a809ab...mp4` (54.73s, 3284 frames @ 60fps, 35 sampled): total **`24.016s`** — `seek+read: 22.207s` (**92.5%**), `sharpness: 0.896s`, `text_density: 0.275s`, `frame_diff: 0.267s`, `brightness: 0.196s`, `copy: 0.142s`, `resize+imwrite: 0.034s`.
  - **Pure CPU NLP / Scoring** (`profile_micro.py`):
    - `CandidateService.generate()`: **`11.69 ms`** avg (100 runs).
    - `ScoringService.rank_places()` (10 places): **`11.41 ms`** avg (50 runs).

  ---

  ## 3. Performance Bottlenecks Ranked by Measured Impact

  | Rank | Bottleneck | Measured Impact | Evidence / Location |
  |---|---|---|---|
  | **1** | **Whisper full-audio decoding & transcription beyond 25s cap** | Up to **26.84s seq / 28.95s conc** (`206.3s` CPU) on a 37s reel; avg `7.15s` seq / `10.05s` conc | `speech_service.py` L60-77 transcribes all frames (3,708 frames on `sample.mp4`) before discarding `start > 25.0`. |
  | **2** | **Unbounded frame height & large inputs to EasyOCR on CPU** | Avg **11.50s** seq (P95 **23.97s**, `187.8s` CPU); up to **13.24s for 1 frame** | `frame_extractor.py` L391-395 only checks `w > 960`; vertical `1080x1920` / `1440x2560` reels stay `960x1706` (1.64M px). `ocr_service.py` runs `readtext` on CPU (`pin_memory=True` warning). |
  | **3** | **PyTorch intra-op thread oversubscription in concurrent OCR + Speech** | Whisper slows **+49% to +164%**; OCR slows **up to +47%**; CPU jumps **up to +59%**; peak RSS hits **2.48 GB** | `location_pipeline.py` L643-648 runs EasyOCR (`num_threads=8`) and Whisper (`num_threads=8`) simultaneously in `ThreadPoolExecutor(2)`, saving only ~13% wall time vs sequential. |
  | **4** | **Random keyframe seeking (`CAP_PROP_POS_FRAMES`) & 5x grayscale conversions in `FrameExtractor`** | **0.85s–24.02s** (`seek+read` = **80%–92.5%** of `FrameExtractor` time on 60fps/high-res MP4s) | `frame_extractor.py` L258-297 seeks N=12..50 times via `cap.set()`, runs 5 full-res `cvtColor` calls per frame, and `scene_threshold=12.0` is never enforced. |
  | **5** | **External API blocking, timeouts & uncached calls (Gemini, Overpass, Frankfurter, Nominatim, Wikimedia)** | **5.13s–18.54s** even on **caption-only** reels (`Gemini` 10.4s ReadTimeout; `Overpass` 4.8–5.8s timeout; `Frankfurter` ~2.0s uncached; `Nominatim` 1.0s/query sequential) | `gemini_verifier.py` L64-72 (runs Gemini on score 99.1 because country candidate creates gap < 10); `overpass_client.py` + `ThreadPoolExecutor` `shutdown(wait=True)` block; `budget_estimator.py` L224 unused `_rates_cache`; `location_resolver.py` L698-702 sequential search; `overview_builder.py` duplicate Wikidata/Wikipedia calls. |
  | **6** | **Cold-start EasyOCR + Whisper model initialization** | **7.9s–9.1s** one-time latency on first multimodal request (`+778 MB` RSS) | `ocr_service.py` L29 (`6.81s–7.84s`), `speech_service.py` L25 (`1.11s–1.28s`). |
  | **7** | **Video download (`yt-dlp`) network I/O** | Historical Stage 10 avg **6.64s**, P95 **12.60s**, max **17.96s** (live IG not re-run in Phase 1) | `engine/providers/instagram/provider.py` L162-166 (`yt_dlp` single-stream/merged mp4 download + up to 2 attempts + 3 retries). |

  ---

  ## 4. Redundant Work Identified

  1. **Duplicate `LocationResolver.resolve()` and search calls across Stage 1 and Stage 3:** When Stage 1 (caption) does not early-exit, `location_pipeline.py` L669 calls `self.resolver.resolve(evidence)` a second time, re-running `CandidateService.generate()`, re-querying `OpenMeteoClient.search_city()` (which has **no disk or memory cache**, unlike Nominatim!), and re-scoring all caption candidates.
  2. **Transcribing audio beyond 25 seconds then discarding it:** `SpeechService.extract()` L60-77 decodes and transcribes the entire video via Whisper, then drops all segments with `start > 25.0`.
  3. **5× full-resolution `BGR -> GRAY` conversions per sampled frame:** `FrameExtractor.frame_difference()` converts `frame1` and `frame2` on every step (`2×`), and `score_frame()` calls `estimate_text_density()`, `calculate_sharpness()`, and `calculate_brightness()`, each converting `frame` to grayscale again (`3×`), plus `frame.copy()` twice per candidate.
  4. **Dead-code `budget` oversampling in `FrameExtractor`:** `determine_frame_budget()` asks for `max_frames = 5, 7, 9` and `sample_count = 20, 35, 50` on longer videos, runs segment selection for `max_frames` segments, and then `frame_extractor.py` L379 unconditionally truncates `selected = selected[:3]`.
  5. **Broken/wasted `SceneClassifier` invocation on every Vision call:** `GeminiVisionService.__init__()` instantiates `SceneClassifier()` (initializing an extra `GeminiClientAdapter`), and `verify()` calls `self.scene.classify()`, which always raises `NameError: name 'genai' is not defined` (`scene_classifier.py` L101) and is swallowed.
  6. **Duplicate Wikidata / Wikipedia fetches in `OsmProvider.get_details()`:**
    - `OsmProvider.get_details()` calls `resolve_wikipedia_wikidata()` (up to 2–4 Wikipedia API calls), then `WikimediaClient.resolve_destination_photos()` fetches `Special:EntityData/{QID}.json` and Wikipedia REST summary, and then `build_destination_overview()` fetches `Special:EntityData/{QID}.json` **a second time** (`overview_builder.py` L142-146) because the entity JSON is not passed or cached!
  7. **Uncached live exchange-rate lookup on every request:** `BudgetEstimator.__init__()` defines `self._rates_cache` (`budget_estimator.py` L224), which is never read or written in `get_exchange_rates()`, causing a fresh HTTP call to `api.frankfurter.app` on every resolution (~2s observed in `benchmark_baseline.py`).
  8. **Duplicate `OCRAggregator.aggregate()` calls inside `build_ocr()`:** `evidence_builder.py` L123 re-aggregates all accumulated `results` on every frame (minor CPU at N≤3, scales O(N²) if N grows).
  9. **Repeated regex filtering and non-cached `extract_compound_locations`:** `CandidateService.is_valid_candidate()` runs `normalize_candidate()` inside `extract_compound_locations()` and again for each element in the normalization loop (`candidate_service.py` L951, L1329-1330), and scans `CATCHPHRASES` linearly.
  10. **Leaked temporary downloads:** `engine/assets/downloads/` currently holds **78 uncleaned `.mp4` files** (2.6–56.2 MB each) left over from prior runs/failures.

  ---

  ## 5. Concurrency Analysis

  ### 5.1 Current Execution Model
  - **FastAPI Route (`engine/app/api/analyze.py` L68):** `analyze()` is a synchronous `def` endpoint, so FastAPI/Starlette dispatches each request onto AnyIO's worker threadpool (up to 40 threads). `ConcurrencyLimiter(max_concurrent=4)` uses a `threading.Semaphore(4)` with `timeout=2.0`.
  - **`health()` (`engine/app/api/health.py` L50):** Synchronous `def`, executing up to 3 sequential blocking `requests` calls (`Overpass`, `Wikimedia`, `Open-Meteo`, 2s timeout each = up to 6s).
  - **Inside `LocationPipeline.run()`:**
    - Sequential: Stage 0 (`yt-dlp`) -> Stage 1 (Caption + Resolver) -> Stage 2 (`FrameExtractor`) -> Stage 3a/3b (`ThreadPoolExecutor(2)` for OCR + Speech) -> Stage 3c (`LocationResolver.resolve`) -> Stage 4 (`GeminiVerifier`: text then vision sequentially) -> Stage 5 (`ResponseBuilder`).
    - Inside `LocationResolver.resolve()`:
      - Candidate search loop (`location_resolver.py` L698-702) is **sequential** (`for idx, cand in enumerate(search_candidates)`), despite comments/docs referencing parallel search. (Note: Nominatim enforces a global `threading.Lock()` 1 req/sec sleep in `nominatim_client.py` L110-118, so parallelizing Nominatim HTTP calls alone would still serialize on `_nominatim_throttle_lock` unless cache hits or Open-Meteo calls run first.)
      - Winner enrichment `_enrich_candidate()` (`location_resolver.py` L385-403) uses `ThreadPoolExecutor(max_workers=3)` for `details`, `nearby`, and `travel`.

  ### 5.2 Measured GIL, Thread Contention, and Memory Explosion
  - **PyTorch CPU Oversubscription (`OCR` + `Speech`):**
    - Default `torch.get_num_threads()` is **8** on this 16-logical-core machine. Running EasyOCR and Whisper concurrently in two Python threads launches two PyTorch CPU threadpools simultaneously (`8 + 8 = 16+` worker threads + OpenMP/MKL barriers + Python DataLoader threads in EasyOCR).
    - Measured across 6 videos (`profile_pipeline.py`):
      - Sequential sum (`OCR_seq + SP_seq`) avg = `18.64s` (`11.50s + 7.15s`); Concurrent wall avg = `16.18s` (only `2.46s` / `13%` saved, and on 4 of 6 videos wall saving was `< 1.0s`!).
      - Whisper wall time **more than doubled** on 4/6 videos (`1.27s -> 2.58s`, `2.65s -> 5.42s`, `3.35s -> 8.83s`, `3.72s -> 7.02s`).
      - Total process CPU time jumped from `59.1s -> 93.8s` (**+59%**) on `409ca70e...` and from `127.8s -> 168.9s` (**+32%**) on `07637d...`.
      - Process RSS peaked at **2,482.64 MB** (vs `938.6 MB` after `sample.mp4`), creating severe OOM risk if `MAX_CONCURRENT_ANALYSIS=4` runs 4 multimodal requests simultaneously (~4 × 1.5–2.5 GB!).
  - **`ThreadPoolExecutor.__exit__` Blocking on Timed-Out Futures:**
    - In `LocationResolver._enrich_candidate()` (L385-403), `future_nearby.result(timeout=4.0)` times out at 4.0s, **but `with ThreadPoolExecutor(max_workers=3) as executor:` calls `executor.shutdown(wait=True)`**, forcing the request thread to wait for the underlying `requests.post(..., timeout=4.0)` failover loop (2 mirrors × 4.0s = up to 8s+) to finish anyway. That is why `benchmark_baseline.py` recorded `nearby_places: 5.78s` despite the 4.0s future timeout.
  - **What Can Safely Run Concurrently:**
    - Network I/O stages **can** run concurrently with low RAM/CPU cost:
      - `GeminiVerifier` text verification + vision verification (two independent REST calls, currently sequential!).
      - `OpenMeteoClient.search_city()` / cached Nominatim lookups vs uncached Nominatim lookups.
      - Inside `OsmProvider.get_details()`: Wikipedia summary / Wikidata entity / Wikimedia Commons vs Overpass vs Open-Meteo weather (already in `ThreadPoolExecutor(3)`, just needs `shutdown(wait=False)` or hard HTTP timeouts + ContextVar propagation).
      - **Stage 0 / Stage 2 overlap opportunity:** Downloading audio/video (`yt-dlp`) cannot overlap with OCR/Speech until file completes, *unless* metadata-only pre-check runs via `yt-dlp --dump-json` / `extract_info(download=False)` first—HOWEVER, calling `extract_info` twice adds an extra Instagram HTTP roundtrip, so single `extract_info(download=True)` remains faster when video is needed.
    - CPU-bound PyTorch inference (`EasyOCR` and `Whisper`) should **NOT** both run with `torch.set_num_threads(8)` simultaneously: either run sequentially (or with partitioned/capped `torch.set_num_threads` / `OMP_NUM_THREADS`, benchmarked carefully) and limit `MAX_CONCURRENT_ANALYSIS` / model semaphores appropriately for available RAM.

  ---

  ## 6. Frame Sampling Analysis

  Inspected in `engine/app/services/extraction/frame_extractor.py`:

  | Metric | Current Implementation | Observed Behavior |
  |---|---|---|
  | **Sampling budget (`determine_frame_budget`)** | `<=15s`: keep 3, sample 12<br>`<=45s`: keep 5, sample 20<br>`<=90s`: keep 7, sample 35<br>`>90s`: keep 9, sample 50 | Hard-capped at **`[:3]`** on L379 (`selected = selected[:3]`), wasting temporal-segment work for `max_frames > 3`. |
  | **Sampling positions** | Uniform linear spacing: `int(i * (total_frames - 1) / (sample_count - 1))` | Uses random `cap.set(CAP_PROP_POS_FRAMES, frame_no)` per frame; on 60fps/long-GOP MP4s, seeking takes **22.21s** for 35 frames (`90a809ab...mp4`). |
  | **Scene-change detection** | `frame_difference()`: full-res `BGR2GRAY` + `cv2.absdiff` + `np.mean` (`self.scene_threshold = 12.0`) | **`scene_threshold = 12.0` is never used to filter frames!** `409ca70e...` had 5/20 frames with `diff < 12.0` yet all were scored & retained as candidates. Near-identical frames in different temporal segments can still all be selected. |
  | **Frame quality scoring** | `score_frame()`: `brightness < 20` or `> 240` or `sharpness < 12` rejected; weighted `scene*25 + text_density*35 + sharpness*25 + brightness*15` | Runs Canny + Laplacian `CV_64F` + mean on **full native resolution** (e.g. `1440x2560` = 3.69M px) with 5 redundant `BGR2GRAY` conversions per frame. |
  | **Output frame resolution** | `if w > 960: resize(960, h * 960/w)` right before `cv2.imwrite(..., JPEG q80)` | **Height is unchecked!** Vertical 9:16 Reels (`1080x1920`, `1440x2560`) become `960x1706` (1.64M px), causing EasyOCR to take `3.8–13.2s/frame` instead of `~1.5s`. `720x1280` is never resized. |
  | **Evidence risk** | Sorts kept 3 frames by `(text_density, score)` descending so OCR sees text-heavy frames first | Good for early-stop, **but** Canny edge density (`estimate_text_density`) mistakes high-frequency foliage/water ripples for text! On `sample.mp4`, Frames 1 & 2 (highest Canny density) yielded **0 OCR detections** (`~5.6s` wasted) before Frame 3 yielded `HIGH (0.941)`. Also `verify_if_needed()` only sends `frame_paths[0]` (the Canny-top frame, not necessarily best landmark visual) to Gemini Vision. |

  **Recommended Sampling Strategy (Audit Recommendation — Not Implemented Yet):**
  1. **Sequential/Forward Decode instead of Random Seeking:** Either step sequentially with `cap.grab()` (decoding only target frames, or using `ffmpeg` / single sequential pass when `sample_count / total_frames` is dense or GOP seek is slow) or downsample sampling count (`10–16` frames max) with monotonic forward `grab()`.
  2. **Downscale Once Immediately After Decode:** Resize to `max(w, h) <= 960` (or `<= 1024` for OCR legibility, `<= 320px` thumbnail for scoring/diff) *before* grayscale conversion, scene-diff, sharpness, and text-density scoring. Reuse a **single** grayscale buffer per frame.
  3. **Deduplicate Near-Identical Frames:** Compute thumbnail L1 diff / histogram diff against previously **selected** frames and enforce `scene_threshold` (or perceptual hash / cosine distance) so 3 near-identical talking-head frames are not all sent to EasyOCR.
  4. **Adaptive Budget Aligned with Cap:** Sample `8–16` frames (scaled sub-linearly by duration) and pick `<= 3` diverse, high-text/high-sharpness keyframes; keep raw BGR images in memory only for the top-3 running candidates instead of copying all 50 frames.

  ---

  ## 7. Model Lifecycle Analysis

  | Model / Component | Initialization & Location | Load Time (Measured) | Memory Footprint (Measured) | Concurrency & Lifecycle Findings |
  |---|---|---|---|---|
  | **EasyOCR (`en`, CPU)** | Lazy thread-safe singleton `get_ocr_reader()` in `ocr_service.py` L16-31 | **6.81s–7.84s** (`7.02s–7.75s` CPU) | **+451.2 MB** RSS (`36.9 -> 488.1 MB`) | `OCRService()` init is fast (`0.01s`). Once loaded, `_ocr_reader` is shared across all requests/threads. Runs `DataLoader(..., pin_memory=True)` on CPU. EasyOCR `Reader.readtext()` is **not explicitly lock-guarded** for concurrent multi-request calls; `torch` uses `num_threads=8` per call. |
  | **OpenAI Whisper (`base`, CPU)** | Lazy thread-safe singleton `get_whisper_model()` in `speech_service.py` L11-27 | **1.11s–1.28s** (`4.19s–4.31s` CPU) | **+326.5 MB** RSS (`488.1 -> 814.6 MB`, peak `869.9 MB`) | Loaded on demand via `WHISPER_MODEL` (default `"base"`). **CRITICAL:** PyTorch Whisper `model.transcribe()` uses stateful decoder/KV caches and `fp16=False` on `torch` (`num_threads=8`). Concurrent calls from multiple `/analyze` requests share the same `_whisper_model` instance without a per-model lock! |
  | **PyTorch Runtime** | `torch 2.14.0+cpu`, `torchvision 0.29.0` | Included in EasyOCR import | Peaks up to **2,482.64 MB** during multimodal video runs | `num_threads=8`, `cuda=False`. No warm-up hook on FastAPI startup (`main.py` has no `lifespan` warm-up), so the first multimodal request pays **~8–9s** cold penalty. |
  | **Gemini Text & Vision** | `GeminiService`, `GeminiVisionService`, `SceneClassifier` (`GeminiClientAdapter`) | Instantiated once inside `LocationPipeline.__init__()` singleton | Minimal | Uses `google.generativeai 0.8.6` REST transport (`google.genai` not installed) with `timeout=10.0s` (0 retries). `SceneClassifier` creates a 3rd `GeminiClientAdapter` on init that never works (`genai` undefined). |

  **Model Concurrency Risk:** `ConcurrencyLimiter(max_concurrent=4)` permits 4 simultaneous `/analyze` requests. Because neither `get_ocr_reader()` nor `get_whisper_model()` has an inference lock or per-model semaphore, 4 concurrent multimodal requests can invoke `whisper_model.transcribe()` and `ocr_reader.readtext()` concurrently on shared model objects while spawning 4×2×8 = 64 PyTorch threads and spiking RAM past 2.5–4 GB.

  ---

  ## 8. Baseline Benchmark Results

  ### 8.1 Measurement Sources
  1. **Cold Start & 6-Video Multimodal Micro-Benchmark (`profile_pipeline.py`):** Executed in `.venv` against `engine/assets/sample.mp4` + 5 real reels from `engine/assets/downloads/` (durations `12.77s–44.87s`, resolutions `720x1280`, `960x720`, `1080x1920`, `1440x2560`).
  2. **End-to-End Local Video Multimodal Run (`profile_e2e_multimodal.py`):** Executed `LocationPipeline.run()` on 3 local video copies with empty captions (forcing Stage 2/3 OCR + Speech + CandidateGen + OSM Nominatim).
  3. **Caption-Only Live Baseline (`python -m engine.tests.benchmark_baseline`):** Executed against `OsmProvider` + live Gemini + Overpass + Open-Meteo + Frankfurter.
  4. **Historical Stage 10 Benchmark (`engine/tests/benchmark/results/stage10_baseline.json`):** Used solely for historical `instagram_download` (`yt-dlp`) reference, as live Instagram scraping was not invoked in Phase 1.

  ### 8.2 Baseline Performance Table

  | Stage | Avg | P95 | CPU (Avg / Max) | RAM (RSS / Peak) | Notes / Source |
  |---|---|---|---|---|---|
  | **Cold Start: EasyOCR Init** | `7.18s` (n=3: 6.81–7.84s) | `7.84s` | `7.34s / 7.75s` | `+451.2 MB` (`488.1 MB`) | `profile_pipeline.py cold` (`easyocr.Reader(["en"], gpu=False)`) |
  | **Cold Start: Whisper `base` Init** | `1.21s` (n=3: 1.11–1.28s) | `1.28s` | `4.27s / 4.31s` | `+326.5 MB` (`814.6 / 869.9 MB`) | `profile_pipeline.py cold` (`whisper.load_model("base")`) |
  | **Video Download (`yt-dlp`)** | `6.64s` *(hist.)* | `12.60s` *(hist.)* | *Not instrumented* | *Not instrumented* | Historical Stage 10 (25 cases); current stack not live-scraped in Phase 1 |
  | **Caption Stage (`build_caption`)** | `<0.001s` | `<0.001s` | `<0.001s` | Baseline | Measured in `profile_e2e_multimodal.py` & `benchmark_baseline.py` |
  | **Frame Extraction (6-video sample)** | `3.34s` | `7.54s` | `14.70s / 33.28s` | Within `939–2,483 MB` | `profile_pipeline.py videos 6` (`90a809ab` 60fps outlier took **`24.02s`** in `profile_micro.py`) |
  | **OCR (Sequential, up to 3 frames)** | `11.50s` | `23.97s` | `90.69s / 187.78s` | `~939 MB` after `sample.mp4` | `profile_pipeline.py videos 6`; `1.58–13.24s/frame` depending on resolution & box count |
  | **Speech / Whisper (Sequential)** | `7.15s` | `26.84s` | `55.51s / 206.33s` | `+326 MB` model | `profile_pipeline.py videos 6`; `sample.mp4` (37s Hindi) = `26.84s` |
  | **OCR + Speech (Current Concurrent)** | `16.18s` wall (`OCR 12.94s`, `Speech 10.05s`) | `28.95s` | `169.87s / 290.23s` | `1,405 MB` avg / **`2,482.6 MB` peak** | `profile_pipeline.py videos 6`; thread contention slows Whisper +49–164% |
  | **Candidate Gen + Scoring (CPU)** | `0.023s` (`11.7ms + 11.4ms`) | `0.054s` | `~0.02s` | Negligible | `profile_micro.py` (100/50 iters) + `profile_e2e_multimodal.py` |
  | **Place Search (`OsmProvider` / Nominatim)** | `0.69s` (cap) / `4.03s` (4 uncached) | `4.03s` | Minimal (I/O wait) | Negligible | `benchmark_baseline.py` (`0.03–1.14s`) & `profile_e2e_multimodal.py` (`3.40s` Nominatim) |
  | **Gemini Verification** | `6.94s` (n=3: 0s, 10.38s, 10.44s) | `10.44s` | Minimal (I/O wait) | Negligible | `benchmark_baseline.py`; 2/3 hit `10s ReadTimeout` |
  | **Nearby Places (`OverpassClient`)** | `3.53s` (n=3: 0s, 4.82s, 5.78s) | `5.78s` | Minimal (I/O wait) | Negligible | `benchmark_baseline.py`; uncached queries timed out / HTTP 502 |
  | **Travel Intelligence + Photos** | `2.30s` (`travel`) + `~3.0s` (`photos` unlogged) | `2.46s` (`travel`) | Minimal (I/O wait) | Negligible | `benchmark_baseline.py` (`2.04–2.46s`); `photos` missing from `stages` |
  | **Response Serialization (`Pydantic`)** | `<0.005s` | `0.005s` | `<0.005s` | Negligible | `profile_e2e_multimodal.py` (`response_construction: 0.004s`) |
  | **End-to-End Caption-Only (`benchmark_baseline.py`)** | `13.66s` | `18.54s` | *Not collected* | *Not collected* | Live run: Varenna `18.54s`, Jeju `17.31s`, Korean `5.13s` |
  | **End-to-End Multimodal Local (`profile_e2e_multimodal.py`)** | `23.38s` (excl. download) | `41.25s` | `204.4s / 353.9s` | `971–2,031 MB` | 3 local videos: `41.25s`, `8.72s`, `20.17s` (warm models, 0s download) |

  **Unit Test Suite Status (`python -m unittest discover -s engine/tests -p "test_*.py"`):**
  - Ran 172 discovered tests in `33.82s`: **163 passed, 9 import/loader errors** (because `pytest` and `httpx` are missing from `.venv`).

  ---

  ## 9. Recommended Optimization Order

  1. **Opt #1 — Fix `RequestContext` Propagation, Stage Timing Accounting, & `shutdown(wait=False)` on Timed-Out Enrichment Futures** *(Observability + Tail Latency)*
  2. **Opt #2 — Trim Audio to First 25 Seconds Before Whisper + Pre-Decode WAV via `ffmpeg` + Tune Whisper Decoding (`beam_size` / `best_of` only after eval)** *(Highest Multimodal CPU/Latency Win)*
  3. **Opt #3 — Fix `FrameExtractor` Resolution Cap (`max(w, h) <= 960`), Single Grayscale Pass, Forward-Seek / `grab()` Strategy, and `scene_threshold` Deduplication** *(High OCR + Frame Extraction Win)*
  4. **Opt #4 — Fix PyTorch CPU Thread Oversubscription (`torch.set_num_threads` / Sequential or Partitioned OCR & Speech + Inference Lock)** *(Major Tail Latency, CPU, & Peak RAM Win)*
  5. **Opt #5 — Eliminate Redundant/Uncached External Calls (`BudgetEstimator._rates_cache`, Wikidata/Wikipedia shared cache, `OpenMeteoClient` cache, remove broken `SceneClassifier`)** *(High Caption-Path & Enrichment Win)*
  6. **Opt #6 — Parallelize Gemini Text + Vision Verification, Refine `should_verify()` Against Country-Only Runners-Up, & Skip Stage 3 Re-Search of Already-Resolved Caption Candidates** *(External Latency Win)*
  7. **Opt #7 — Model Pre-Warming (Optional Lifespan Hook) & Bounded Concurrency / Memory Guardrails** *(Cold-Start & Stability Win)*

  ---

  ## 10. Detailed Optimization Specifications & Risk Assessment

  ### Optimization #1: Fix `RequestContext` Thread Propagation, Timing Bugs, & Non-Blocking Enrichment Executor
  - **Problem:** `evidence_ocr` and `evidence_speech` are missing from `ctx.stage_durations`; `instagram_extraction` is double-counted; `location_extraction` sums parallel stages; `photos` is missing from `performance.stages`; and `ThreadPoolExecutor.__exit__` in `_enrich_candidate()` blocks past the 4.0s timeout (`5.78s` observed).
  - **Root Cause:** `ContextVar` does not auto-propagate into `ThreadPoolExecutor` workers; `LocationPipeline.run()` re-records `provider_duration`; `with ThreadPoolExecutor(...)` enforces `shutdown(wait=True)`.
  - **Proposed Fix:** Capture `contextvars.copy_context()` before submitting to `ThreadPoolExecutor` (`executor.submit(ctx.run, fn)`); remove duplicate `INSTAGRAM_EXTRACTION` recording; record wall-clock `location_extraction` + separate `frame_extraction` + `photos`; use explicit `executor.shutdown(wait=False, cancel_futures=True)` on timeout in `_enrich_candidate()`.
  - **Expected Performance Impact:** Saves `0.5s–4.0s+` on Overpass/Wikimedia timeouts immediately; unlocks accurate per-stage benchmarking for all subsequent optimizations.
  - **Risk:** **Very Low** (no extraction or scoring logic touched; telemetry dict keys remain backward-compatible).
  - **How to Benchmark:** Run `benchmark_baseline.py` and `profile_e2e_multimodal.py`; verify `evidence_ocr`, `evidence_speech`, `photos` appear in `metrics.stage_durations` and `nearby_places` caps tightly at `~4.0s`.
  - **How to Validate Accuracy:** Run `unittest` suite (`test_stage10_observability.py`, `test_phase4_hardening.py`, `test_phase7_performance.py`).
  - **Rollback Strategy:** Single-commit revert of `location_pipeline.py` and `location_resolver.py` telemetry/executor lines.

  ### Optimization #2: Pre-Trim Audio to 25 Seconds (`ffmpeg`) Before Whisper Inference
  - **Problem:** `SpeechService.extract()` decodes and transcribes entire 30–90s videos (`26.84s` / `206.3s` CPU on 37s `sample.mp4`), then discards all segments with `start > 25.0`.
  - **Root Cause:** `self.model.transcribe(video_path)` passes the raw MP4 directly to Whisper, which decodes full audio and runs the Transformer across all 30s windows.
  - **Proposed Fix:** Extract first `25.0s` (`-t 25`) of 16kHz mono float32 PCM (or temp `.wav`) via a single `ffmpeg` call (or `ffmpeg` stdout pipe directly into numpy array, matching `whisper.audio.load_audio` signature!) and pass the `np.ndarray` directly to `self.model.transcribe(audio_array, ...)`.
  - **Expected Performance Impact:** **30%–65% reduction** in Whisper latency & CPU on videos >25s (e.g., `sample.mp4`: `26.8s -> ~15–18s`; 60s reels: `~50%–60%` faster), plus zero `ffmpeg` spawn inside Whisper.
  - **Risk:** **Low**. Needs exact audio format parity (`16000 Hz`, mono, `float32` normalized `/ 32768.0`) and handling videos with no audio stream (`-map 0:a:0?` -> graceful empty transcript without crashing).
  - **How to Benchmark:** Measure `SpeechService.extract()` wall & CPU time on `sample.mp4` and >30s local videos before vs. after.
  - **How to Validate Accuracy:** Compare transcript text (`segments` with `start <= 25.0`) on `sample.mp4` and all local `.mp4`s with speech; word-for-word parity on `<=25s` segments.
  - **Rollback Strategy:** Revert `speech_service.py` to pass `video_path` directly to `self.model.transcribe()`.

  ### Optimization #3: `FrameExtractor` Bounding (`max(w, h) <= 960`), Single Grayscale Pass, Forward Seek, & Scene Deduplication
  - **Problem:** Vertical Reels (`1080x1920`, `1440x2560`) are resized only by width (`-> 960x1706`), making EasyOCR take `3.8s–13.2s/frame`; 5× full-res `BGR2GRAY` conversions run per frame; `cap.set(POS_FRAMES)` takes up to `22.2s` on 60fps MP4s; `scene_threshold=12.0` is ignored.
  - **Root Cause:** `if w > 960:` omits height; scoring helpers each call `cv2.cvtColor`; random seeks reset FFmpeg GOP decoding; `scene_threshold` is never checked.
  - **Proposed Fix:**
    1. Resize decoded frame immediately if `max(w, h) > 960` (or test `max(w, h) <= 960` vs `<= 720` for OCR accuracy!), and resize to a `<= 320px` thumbnail for scoring/diff.
    2. Convert to grayscale **once** per sampled frame and pass gray array to diff/Canny/Laplacian/brightness.
    3. Replace random `cap.set(POS_FRAMES)` with monotonic `cap.grab()` stepping + `cap.retrieve()` only at target indices (keeping `cap.set` fallback only if `total_frames` > threshold where `grab` is slower, benchmarked on `90a809ab...`).
    4. Enforce `scene_threshold` against previously kept candidates and drop `max_frames > 3` dead logic.
  - **Expected Performance Impact:** **50%–75% reduction** in `FrameExtractor` time (especially on 60fps/4K MP4s: `24s -> ~2–4s`) and **35%–60% reduction** in EasyOCR time on vertical `1080x1920` / `1440x2560` reels (`12.5s–24.0s -> ~4–8s`).
  - **Risk:** **Medium** — aggressive downscaling (`< 960px` max dim) or aggressive scene-thresholding could hurt small-font OCR text or skip a brief text overlay card.
  - **How to Benchmark:** Run `profile_micro.py` and `profile_pipeline.py` across all 6+ local videos (especially `1080x1920`, `1440x2560`, and `90a809ab`).
  - **How to Validate Accuracy:** Run OCR extraction + `CandidateService.generate()` across all local MP4s with text overlays (e.g., `sample.mp4`, `07637d...`, `1b0343...`, `5d29c8...`, `a1fbc8...`) and verify zero loss of extracted destination tokens / OCR confidence, plus full `dataset.json` OCR cases (#3, #5, #21).
  - **Rollback Strategy:** Revert `frame_extractor.py` (keep `ocr_service.py` untouched).

  ### Optimization #4: Eliminate PyTorch Thread Oversubscription & Add Model Concurrency Controls
  - **Problem:** Concurrent OCR + Speech in `ThreadPoolExecutor(2)` oversubscribes PyTorch (`8 + 8` threads), slowing Whisper `+49%–164%`, spiking CPU `+32%–59%`, and spiking RSS to `2.48 GB`. Concurrent `/analyze` requests share unguarded `EasyOCR` and `Whisper` singletons.
  - **Root Cause:** Default `torch.get_num_threads() == 8` with no partitioning or serialization between EasyOCR and Whisper.
  - **Proposed Fix:** Benchmark two safe configurations on the 16-core host:
    - **(A) Sequential OCR -> Whisper** in `LocationPipeline.run()` (with early-exit if OCR alone yields a high-confidence destination? *Note: only if accuracy rules allow; otherwise keep both signals and run sequentially with full `8` threads!*). Look at our measurements: sequential sum was `18.64s` vs concurrent `16.18s`, and **after Opt #2 + Opt #3**, OCR (~5s) + Speech (~6s) sequentially avoids `2.48 GB` RAM spikes and cuts CPU time by ~30–40%!
    - **(B) Thread-partitioned concurrent (`OMP_NUM_THREADS` / `torch.set_num_threads` or separate `ProcessPoolExecutor` / inference `Lock`)** — note `torch.set_num_threads()` is process-global, so two threads in one process cannot independently set `4` and `4` without affecting each other; therefore **sequential execution with a per-model lock** (or a 2-worker process pool if RAM allows) is cleaner and safer for PyTorch state!
    - Also pass `pin_memory=False` or configure PyTorch/EasyOCR cleanly if supported, and tune `MAX_CONCURRENT_ANALYSIS` (e.g. `2` per worker process) to stay within host RAM.
  - **Expected Performance Impact:** Eliminates **+49%–164%** Whisper slowdown under contention, cuts peak RSS by **~600–1,000 MB**, and prevents multi-request OOM / CPU thrashing.
  - **Risk:** **Low–Medium** — running OCR then Speech sequentially adds `~1–2s` on single isolated requests compared to concurrent, *unless* paired with Opt #2 + Opt #3 (where total latency drops dramatically anyway) or high-confidence OCR early exit (which carries accuracy risk on multi-location reels like Case #5!). **Do NOT skip Speech when OCR succeeds** unless validated on multi-location benchmark cases.
  - **How to Benchmark:** Run `profile_pipeline.py` (single-stream and 2–4 concurrent simulated requests) measuring wall latency, P95, CPU seconds, and peak RSS.
  - **How to Validate Accuracy:** Verify 100% identical OCR + Speech outputs when run sequentially (deterministic).
  - **Rollback Strategy:** Toggle flag / restore `ThreadPoolExecutor(max_workers=2)` in `location_pipeline.py`.

  ### Optimization #5: Cache Redundant Enrichment Lookups (`BudgetEstimator`, Wikidata/Wikipedia, `OpenMeteoClient`) & Remove Broken `SceneClassifier`
  - **Problem:** Every request makes an uncached Frankfurter ECB call (`~2.0s`), fetches Wikidata entity JSON twice (`WikimediaClient` + `overview_builder.py`), queries `OpenMeteoClient.search_city()` uncached, and fails silently in `SceneClassifier.classify()`.
  - **Root Cause:** Dead `_rates_cache` in `BudgetEstimator`; lack of shared request/LRU cache across `WikimediaClient` and `overview_builder.py`; missing disk/LRU cache in `OpenMeteoClient.search_city()`; missing `genai` import in `SceneClassifier`.
  - **Proposed Fix:** Wire `_rates_cache` (24h TTL + lock) in `BudgetEstimator`; add bounded LRU/disk cache (or pass entity dict) between `WikimediaClient` and `overview_builder.py`; add LRU cache to `OpenMeteoClient.search_city()`; remove or fix `SceneClassifier` (or fold scene context into the single `GeminiVisionService.verify()` prompt so no extra API call is needed).
  - **Expected Performance Impact:** Saves **~2.0s–3.5s** per resolved request (especially visible on caption-only fast path: `5.13s -> ~1–2s`).
  - **Risk:** **Low**. Exchange rates cached for 24h match ECB daily updates.
  - **How to Benchmark:** Run `benchmark_baseline.py` (warm & cold) and inspect `external_calls` + `stages.travel_intelligence` + `photos`.
  - **How to Validate Accuracy:** Verify identical `budget_model`, `overview`, `photos`, and `travel_intelligence` fields via `test_budget_model.py`, `test_osm_provider.py`, `test_response_builder.py`.
  - **Rollback Strategy:** Revert individual cache/client edits.

  ### Optimization #6: Parallelize Gemini Text + Vision Calls & Avoid Duplicate Stage 3 Search
  - **Problem:** `GeminiVerifier.verify()` calls `run_text_verification()` then `run_vision_verification()` sequentially; `should_verify()` triggers Gemini on `99.1` caption winners when a country candidate (`93.3`) narrows the gap `< 10`; Stage 3 re-searches caption candidates already searched in Stage 1.
  - **Root Cause:** Sequential execution in `gemini_verifier.py` L433-448; `should_verify()` compares `ranked[0]` against country-only `ranked[1]`; `location_pipeline.py` calls `self.resolver.resolve(evidence)` from scratch in Stage 3.
  - **Proposed Fix:** Run `run_text_verification` and `run_vision_verification` concurrently in `ThreadPoolExecutor(2)` (I/O-bound REST calls); exclude `_is_country_only` candidates from blocking `should_verify` fast-exit when `top_score >= 95` (requires accuracy check!); deduplicate Stage 3 candidate searches against Stage 1 search cache.
  - **Expected Performance Impact:** Halves Gemini verification wall latency when both text & vision run; eliminates unnecessary `10s` timeouts on obvious caption winners.
  - **Risk:** **Medium** — changing `should_verify()` thresholds or passing up to 3 frames to Gemini Vision can affect `verification_status` and accuracy on ambiguous reels.
  - **How to Benchmark:** Measure `stages.verification` across `benchmark_baseline.py` and `dataset.json`.
  - **How to Validate Accuracy:** Run `test_gemini_verifier.py`, `test_destination_resolution_accuracy_eval.py`, `test_accuracy_regression_fixtures.py`, and full scored `dataset.json` cases.
  - **Rollback Strategy:** Revert `should_verify()` / `verify()` edits in `gemini_verifier.py`.

  ### Optimization #7: Optional Startup Model Pre-Warming & Worker Tuning
  - **Problem:** First multimodal request pays `~8.0s–9.1s` cold model load (`EasyOCR` + `Whisper`).
  - **Root Cause:** Models load lazily on first request; no FastAPI `lifespan` warm-up option.
  - **Proposed Fix:** Add opt-in `PREWARM_MODELS=true` FastAPI `lifespan` hook (background or startup load, disabled in unit tests) and tune `MAX_CONCURRENT_ANALYSIS` based on available RAM (`2` per worker when running CPU PyTorch).
  - **Expected Performance Impact:** Eliminates `8–9s` cold spike on first user request in production.
  - **Risk:** **Low** (opt-in env var; keeps tests fast when unset).
  - **How to Benchmark:** Hit `/analyze` right after server boot with `PREWARM_MODELS=true` vs `false`.
  - **How to Validate Accuracy:** No behavioral change.
  - **Rollback Strategy:** Set `PREWARM_MODELS=false`.

  ---

  ## 11. Accuracy Risks & Required Validation

  - **Do NOT shrink Whisper model (`base` -> `tiny`) or EasyOCR languages/thresholds before measuring accuracy.** Changing Whisper to `tiny` can degrade non-English/accented place-name transcription (e.g., Hindi/European/Asian landmarks).
  - **Do NOT early-exit after OCR without running Speech** on reels unless proven safe on multi-location reels (e.g., `dataset.json` Case #5 expects 4 places across OCR + Speech).
  - **Required validation suite before & after every phase:**
    1. Unit/integration suite: `test_destination_resolution_accuracy_eval.py`, `test_phase4_hardening.py`, `test_phase5_hardening.py`, `test_phase7_performance.py`, `test_stage10_observability.py`, `test_stage11_performance.py`, `test_stage12_security.py`, `test_stage13_release_candidate.py`, `test_osm_provider.py`, `test_gemini_verifier.py`, `test_budget_model.py`, `test_response_builder.py` (plus install `pytest` and `httpx` in `.venv` so the 9 skipped test modules and `benchmark/runner.py` also execute).
    2. Offline multimodal regression check against local `.mp4` corpus (`engine/assets/sample.mp4` + `engine/assets/downloads/`): assert exact or improved OCR token recall and Whisper transcript recall (`<=25s` window).
    3. Scored `dataset.json` benchmark (`python -m engine.tests.benchmark.runner`).

  ---

  ## 12. Phased Implementation Plan

  - **Phase 2A (Observability & Executor Fix — Opt #1):** Fix `ContextVar` propagation in threadpools, remove double `INSTAGRAM_EXTRACTION` counting, fix `location_extraction` + `photos` stage metrics, add `shutdown(wait=False)` on timed-out enrichment futures.
  - **Phase 2B (Speech & Frame Extraction CPU Wins — Opt #2 & Opt #3):** Pre-trim audio to 25s via `ffmpeg` before Whisper; bound `max(w, h) <= 960` before frame scoring, deduplicate grayscale conversion, enforce `scene_threshold`, and optimize monotonic frame decoding.
  - **Phase 2C (PyTorch Threading & Concurrency — Opt #4):** Benchmark sequential vs thread-capped OCR+Speech and add inference serialization / RAM guardrails.
  - **Phase 2D (External API Caching & Parallel Gemini — Opt #5 & Opt #6):** Activate `BudgetEstimator._rates_cache`, deduplicate Wikidata/Wikipedia calls, cache `OpenMeteoClient.search_city()`, fix/remove `SceneClassifier`, parallelize Gemini text+vision, and verify `should_verify()` accuracy.
  - **Phase 2E (Startup Warm-up & Validation — Opt #7):** Add opt-in `PREWARM_MODELS` lifespan hook and run full regression + benchmark validation.


  ---

  ## 13. Optimization #1 Implementation Report — Telemetry Accuracy, Context Propagation & Timeout Isolation

  ### 13.1 Original Problem
  1. **Lost Worker Telemetry:** `RequestContext` (`ContextVar`) was not propagated into `ThreadPoolExecutor` workers (`LocationPipeline` OCR/Speech and `LocationResolver._enrich_candidate` / `NearbySearchService`), silently dropping `evidence_ocr`, `evidence_speech`, and nested external call latencies from `metrics.stage_durations`.
  2. **Duplicate & Distorted Stage Accounting:**
    - `INSTAGRAM_EXTRACTION` was recorded twice (`analyze.py` `measure_stage` + `LocationPipeline.run` `record_stage_duration`).
    - `google_places_nearby` external call was recorded twice per enrichment (`_enrich_candidate` + `LocationResolver.resolve`).
    - `performance.stages["location_extraction"]` summed concurrent `ocr_sec + speech_sec` linearly while omitting `frame_extraction`.
    - `photos` stage timing was omitted from `performance.stages`, and failed runs omitted `external_calls` and `candidate_resolution` durations.
    - Sequential direct `LocationPipeline.run()` calls in the same thread reused an unsealed `RequestContext`, accumulating timings across requests.
  3. **Timeout Blocking & Redundant Enrichment:**
    - `LocationResolver._enrich_candidate()` created a per-call `ThreadPoolExecutor(3)`, waited sequentially on 3 `future.result(timeout=4.0)` calls (up to `12s`), and then blocked in `executor.shutdown(wait=True)` on `__exit__` until timed-out Overpass/Wikimedia HTTP calls finished (`4.82s–5.78s` observed).
    - When Gemini confirmed the same winning `place_id` (returning a `deepcopy` with `verification_status`) after an Overpass timeout left `place["nearby"] == {}`, `LocationPipeline.build_response()` misidentified it as a different candidate (`gemini_winner != resolver_winner`) and re-ran `_enrich_candidate()`, adding another `4.0s` block and doubling `photos` to `8.0s`.

  ### 13.2 Root Cause
  - Python `ContextVar` is not automatically copied across `ThreadPoolExecutor.submit()`.
  - `RequestContext` lacked a lock and completion seal (`mark_completed()`), leaving it vulnerable to concurrent dict mutations and late-task writes.
  - `LocationPipeline.run()` unconditionally re-recorded `INSTAGRAM_EXTRACTION` and summed `ocr_sec + speech_sec`, and `build_response()` checked object inequality instead of candidate identity (`place_id`) before re-enriching.
  - `LocationResolver._enrich_candidate()` used `with ThreadPoolExecutor(3):` (`shutdown(wait=True)`) instead of a bounded shared pool with a single `concurrent.futures.wait(..., timeout=...)` deadline and detached late-future cleanup.

  ### 13.3 Changes Implemented
  1. **Thread-Safe `RequestContext` & `copy_context()` Propagation (`engine/observability/context.py`, `engine/observability/__init__.py`):**
    - Added `threading.RLock()` and `_completed` / `mark_completed()` / `is_completed` / `has_stage()` to `RequestContext`; sealed contexts reject late mutations from timed-out tasks and freeze `total_request_duration_seconds`.
    - Added `submit_with_context(executor, fn, *args, **kwargs)`, creating a fresh `contextvars.copy_context()` per submitted task so concurrent tasks never share a `Context` object, nested executors inherit cleanly, and worker threads do not leak context.
  2. **Telemetry & Same-Candidate Deduplication Fixes (`engine/app/api/analyze.py`, `engine/app/main.py`, `engine/app/pipelines/location_pipeline.py`):**
    - Sealed `RequestContext` and cleared thread-local context on request completion (`tracing_middleware`, `analyze.py`, `LocationPipeline.run()`).
    - Guarded `INSTAGRAM_EXTRACTION` with `not ctx.has_stage(...)` so it is recorded once.
    - Propagated context into OCR/Speech `ThreadPoolExecutor(2)` via `submit_with_context`; computed `location_extraction` as non-overlapping wall time (`caption_sec + frame_sec + multimodal_wall_sec`); added `frame_extraction`, `evidence_ocr`, `evidence_speech`, and `photos` to `performance.stages`, and `external_calls` + `candidate_resolution` to unresolved responses.
    - Fixed `build_response()` to skip redundant on-demand enrichment when `gemini_winner` and `resolver_winner` have the same `place_id` / `id`.
  3. **Bounded Shared Enrichment Pool & Timeout Isolation (`engine/app/services/location/location_resolver.py`, `engine/app/services/maps/nearby_search_service.py`):**
    - Replaced per-request `with ThreadPoolExecutor(3):` in `_enrich_candidate()` with a bounded shared pool (`ENRICHMENT_MAX_WORKERS=12`, `ENRICHMENT_MAX_INFLIGHT=24` semaphore) and `atexit.register(shutdown_enrichment_executor)` (`wait=False, cancel_futures=True`).
    - Used a single shared `concurrent.futures.wait(..., timeout=enrichment_timeout_seconds)` deadline, `pending.cancel()`, `place.copy()` input snapshot, and a done-callback that releases the semaphore and consumes late exceptions.
    - Removed duplicate `google_places_nearby` call recording in `LocationResolver.resolve()` and added `photos` to `abstain` `stage_timings`.
    - Propagated `RequestContext` in `NearbySearchService` (`search()` and `search_category()`) via `submit_with_context`.

  ### 13.4 Files Modified
  - `engine/observability/context.py`
  - `engine/observability/__init__.py`
  - `engine/app/api/analyze.py`
  - `engine/app/main.py`
  - `engine/app/pipelines/location_pipeline.py`
  - `engine/app/services/location/location_resolver.py`
  - `engine/app/services/maps/nearby_search_service.py`
  - `engine/tests/test_optimization1_telemetry_timeout.py` *(new regression test file)*
  - `docs/performance/MULTIMODAL_PIPELINE_AUDIT.md`

  ### 13.5 Tests Executed and Results
  - **Full `engine/tests` suite** (`C:\Users\pradn\AppData\Local\Programs\Python\Python312\python.exe -m pytest engine/tests -q`, run after final edit):
    - **319 passed, 25 subtests passed, 0 failures** in `96.71s`.
    - Includes `test_optimization1_telemetry_timeout.py` (9 tests), `test_stage10_observability.py`, `test_phase4_hardening.py`, `test_phase5_hardening.py`, `test_phase7_performance.py`, `test_stage11_performance.py`, `test_stage12_security.py`, `test_destination_resolution_accuracy_eval.py`, `test_accuracy_regression_fixtures.py`, `test_master_execution_regression.py`, `test_osm_provider.py`, `test_gemini_verifier.py`, `test_budget_model.py`, `test_response_builder.py`, and all other tests in `engine/tests/`.
  - Note on `.venv` vs global Python: `.venv` lacks `pytest` and `httpx` (`httpx2`), so `pytest` was executed using the system Python 3.12 environment where `pytest 9.1.1` and `httpx2 2.12.0` are installed alongside the same ML stack (`torch 2.14.0`, `easyocr 1.7.2`, `openai-whisper 20250625`).

  ### 13.6 Before / After Benchmark Comparison

  **A. Controlled Timeout-Isolation Benchmark (`benchmark_opt1.py`, 20 iterations, `0.25s` timeout cap vs `0.60s` simulated hung upstream):**
  - **Expected pre-fix blocking:** `~0.60s` per call (`~12.0s` total) due to `shutdown(wait=True)`.
  - **Measured post-Opt #1:** `avg = 0.2552s`, `P50 = 0.2524s`, `P95 = 0.2645s`, `P99 = 0.2654s`, `max = 0.2654s`, throughput = `3.92 req/s` (`5.105s` total, `0.031s` CPU, `123.93 MB` RSS / `124.02 MB` peak RSS).

  **B. Live 3-Reel Caption Baseline (`python -m engine.tests.benchmark_baseline`):**

  | Reel | Before Opt #1 | After Opt #1 | Notes |
  |---|---|---|---|
  | **Varenna / Lake Como** | `18.544s` (`FAILED` Gemini timeout, `nearby=4.82s`) | **`7.163s`** (`VERIFIED`, `nearby=4.00s`, `photos=4.00s`, `response_building=0.00s`) | Eliminated `shutdown(wait=True)` overrun & redundant same-candidate re-enrichment; Gemini responded in `2.34s` vs prior `10.44s` network timeout |
  | **Jeju Island** | `17.309s` (`FAILED` Gemini timeout, `nearby=5.78s`) | **`6.571s`** (`VERIFIED`, `nearby=1.51s`, `photos=3.63s`, `response_building=0.00s`) | Accurate `photos` & `response_building` reporting |
  | **Korean-caption reel** | `5.129s` (`SKIPPED`, `photos` unlogged) | **`3.340s`** (`SKIPPED`, `photos=3.34s`, `travel=1.59s`, `response_building=0.00s`) | Full time now accounted for in `performance.stages` |
  | **3-Reel Average** | `13.661s` | **`5.691s`** (`-58.3%` in live run; accuracy `3/3` preserved) | |

  **C. End-to-End Local Video Multimodal (`profile_e2e_multimodal.py`, 3 local videos, warm models, 0s download):**

  | Video | Before Opt #1 (Wall / Reported `location_extraction` / `request_id` state) | After Opt #1 (Wall / Reported `location_extraction` / `request_id` state) | Telemetry & RAM Impact |
  |---|---|---|---|
  | **`sample.mp4`** (37.1s) | `41.251s` / `45.57s` (`ocr+speech` sum; `ocr`/`speech` missing from `stage_durations`) | **`31.057s`** / **`31.06s`** (wall; `frame_extraction=2.31s`, `evidence_ocr=12.22s`, `evidence_speech=28.74s` recorded) | Isolated `request_id`; `rss=971 MB` before vs `~971+ MB` |
  | **`409ca70e...mp4`** (21.7s) | `8.722s` / `13.43s` (leaked `request_id` from `sample.mp4`, cumulative `stage_durations`) | **`10.300s`** / **`10.30s`** (`frame=0.98s`, `ocr=9.31s`, `speech=9.26s`, fresh `request_id`) | Zero cross-request accumulation; `rss=1287 MB -> 1422 MB` |
  | **`aa64c2e7...mp4`** (13.4s) | `20.168s` / `18.28s` (omitted `frame_extraction=4.78s`, leaked `request_id`) | **`19.908s`** / **`19.90s`** (`frame=4.19s`, `ocr=15.71s`, `speech=4.13s`, fresh `request_id`) | `rss=2031.25 MB` before -> **`1362.09 MB`** after |

  ### 13.7 CPU and Memory Impact
  - Overhead of `copy_context()`, `RLock`, and shared enrichment pool is negligible (`0.031s` CPU across 20 enrichment calls in `benchmark_opt1.py`, `124.02 MB` peak RSS).
  - Reusing a single bounded enrichment pool (`max_workers=12`, inflight cap `24`) prevents unbounded thread creation when external APIs hang.
  - Multimodal PyTorch CPU contention (`OCR` + `Speech` running concurrently) and peak RSS remain unchanged by design (reserved for Optimization #2–#4).

  ### 13.8 Remaining Limitations
  - **Python thread cancellation limitation:** Python's `Future.cancel()` only cancels futures that have not yet started executing. Once an underlying `requests.get`/`requests.post` call is running inside a worker thread, that thread cannot be forcibly killed and continues running until its socket timeout (`3s–12s`) expires. Mitigation: `ENRICHMENT_MAX_INFLIGHT` (`24` slots) bounds total outstanding tasks, timed-out requests detach immediately without `shutdown(wait=True)`, late exceptions are consumed safely, and `ctx.mark_completed()` prevents post-request mutation.
  - **Per-call `requests` timeouts inside `OverpassClient` / `WikimediaClient` / `OpenMeteoClient`:** Still bounded by their own socket timeouts (e.g. `4s` per Overpass mirror, `10s` Wikimedia, `12s` Open-Meteo archive).

  ### 13.9 Unresolved Issues (Deferred to Later Phases)
  - Whisper full-audio transcription past 25s (up to `28.74s` on `sample.mp4`) — **Optimization #2**.
  - `FrameExtractor` random-seek overhead and unbounded vertical frame height (`960x1706`) causing slow EasyOCR (`9.3s–15.7s`) — **Optimization #3**.
  - PyTorch `num_threads=8` contention between concurrent OCR & Speech — **Optimization #4**.
  - Uncached `BudgetEstimator` Frankfurter calls, duplicate Wikidata fetches, uncached `OpenMeteoClient.search_city()`, broken `SceneClassifier` — **Optimization #5**.
  - `.venv` missing dev-only `pytest` and `httpx` packages; `engine/tests/benchmark/results/latest.json` remains null-byte corrupted from prior runs (not touched per Phase 1 rules).

  ### 13.10 Recommendation for Optimization #2
  Proceed with **Optimization #2: Pre-Trim Audio to 25 Seconds via `ffmpeg` Before Whisper Inference** (`engine/app/services/speech/speech_service.py`), which targets the #1 measured multimodal bottleneck (`26.8s–28.7s` on `sample.mp4`) with low risk and direct word-for-word parity on `start <= 25.0s` segments.
