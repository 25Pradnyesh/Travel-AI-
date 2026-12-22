"""
Optimization #1 Regression Tests:
- ContextVar propagation across ThreadPoolExecutor & nested executors
- Concurrent request isolation & zero context leakage
- Duplicate stage/external-call recording prevention (INSTAGRAM_EXTRACTION, google_places_nearby)
- Accurate concurrent stage accounting (location_extraction wall time, frame_extraction, evidence_ocr, evidence_speech, photos)
- Timeout isolation without blocking on ThreadPoolExecutor.shutdown(wait=True)
- Late-running task exception handling & completed RequestContext immutability
- Bounded shared enrichment executor limits & graceful shutdown
- API response contract compatibility
"""

import concurrent.futures
import threading
import time
import unittest
from unittest.mock import MagicMock, patch

from fastapi.testclient import TestClient

from engine.app.main import app
from engine.app.pipelines.location_pipeline import LocationPipeline
from engine.app.services.location import location_resolver as resolver_module
from engine.app.services.location.location_resolver import (
    ENRICHMENT_MAX_INFLIGHT,
    LocationResolver,
    get_enrichment_executor,
    shutdown_enrichment_executor,
)
from engine.app.services.maps.nearby_search_service import NearbySearchService
from engine.domain.schemas.responses import AnalysisResponse
from engine.observability import (
    PipelineStage,
    get_current_context,
    measure_stage,
    set_current_context,
    start_request_context,
    submit_with_context,
)


class TestContextPropagationAndIsolation(unittest.TestCase):

    def tearDown(self):
        set_current_context(None)

    def test_submit_with_context_propagates_and_does_not_leak(self):
        """Each submitted task gets an isolated copy_context(); worker thread retains no leaked context."""
        ctx = start_request_context(request_id="req-prop-1")

        def worker(stage_name: str):
            active = get_current_context()
            self.assertIs(active, ctx)
            with measure_stage(stage_name):
                time.sleep(0.01)
            return active.request_id

        with concurrent.futures.ThreadPoolExecutor(max_workers=2) as pool:
            f1 = submit_with_context(pool, worker, "stage_a")
            f2 = submit_with_context(pool, worker, "stage_b")
            self.assertEqual(f1.result(), "req-prop-1")
            self.assertEqual(f2.result(), "req-prop-1")

            # Raw submit without context copy on the same reused pool must see None (no leakage)
            raw_fut = pool.submit(lambda: get_current_context())
            self.assertIsNone(raw_fut.result())

        self.assertIn("stage_a", ctx.stage_durations)
        self.assertIn("stage_b", ctx.stage_durations)

    def test_concurrent_requests_remain_strictly_isolated(self):
        """Concurrent simulated requests maintain distinct RequestContexts with zero cross-talk."""
        barrier = threading.Barrier(4)
        results = {}

        def run_simulated_request(req_num: int):
            req_id = f"concurrent-req-{req_num}"
            ctx = start_request_context(request_id=req_id)
            try:
                barrier.wait(timeout=2.0)
                with concurrent.futures.ThreadPoolExecutor(max_workers=2) as pool:
                    def sub_task(idx: int):
                        active = get_current_context()
                        self.assertIsNotNone(active)
                        self.assertEqual(active.request_id, req_id)
                        active.record_external_call(f"svc_{req_num}", 0.01 * idx)
                        return active.request_id

                    fa = submit_with_context(pool, sub_task, 1)
                    fb = submit_with_context(pool, sub_task, 2)
                    self.assertEqual(fa.result(), req_id)
                    self.assertEqual(fb.result(), req_id)
                results[req_num] = ctx.get_telemetry_dict()
            finally:
                ctx.mark_completed()
                set_current_context(None)

        threads = [threading.Thread(target=run_simulated_request, args=(i,)) for i in range(4)]
        for t in threads:
            t.start()
        for t in threads:
            t.join(timeout=5.0)

        self.assertEqual(len(results), 4)
        for i, telemetry in results.items():
            self.assertEqual(telemetry["request_id"], f"concurrent-req-{i}")
            self.assertEqual(list(telemetry["external_service_latency"].keys()), [f"svc_{i}"])

    def test_nested_executor_context_propagation(self):
        """Nested ThreadPoolExecutors (e.g. NearbySearchService) preserve active RequestContext."""
        ctx = start_request_context(request_id="req-nested-99")
        service = NearbySearchService()

        observed_ids = []

        def fake_single(lat, lng, ptype):
            active = get_current_context()
            if active:
                observed_ids.append(active.request_id)
                active.record_external_call("nested_type", 0.01)
            return [{"id": f"id_{ptype}", "name": ptype, "rating": 4.5, "user_rating_count": 10, "distance_km": 0.5}]

        with patch.object(service, "search_single_type", side_effect=fake_single):
            res = service.search(46.0, 9.2)

        self.assertIn("must_visit", res)
        self.assertTrue(len(observed_ids) > 0)
        self.assertTrue(all(rid == "req-nested-99" for rid in observed_ids))
        self.assertEqual(ctx.external_call_counts.get("nested_type"), len(observed_ids))


class TestTelemetryAccuracyAndDeduplication(unittest.TestCase):

    def tearDown(self):
        set_current_context(None)

    def test_no_duplicate_instagram_extraction_via_analyze_endpoint(self):
        """INSTAGRAM_EXTRACTION must be recorded exactly once when invoked through /analyze."""
        client = TestClient(app)

        mock_cand = {
            "place": {
                "id": "p_como",
                "place_id": "p_como",
                "travel_name": "Varenna, Italy",
                "display_name": "Varenna, Italy",
                "country": "Italy",
                "latitude": 46.01,
                "longitude": 9.28,
                "types": ["locality"],
                "matched_sources": ["caption"],
                "nearby": {},
            },
            "score": 95.0,
            "confidence": "VERY_HIGH",
        }

        def slow_extract(url):
            time.sleep(0.05)
            return {"metadata": {"caption": "Varenna, Italy", "title": "", "tags": []}, "video_path": None}

        mock_provider = MagicMock()
        mock_provider.extract.side_effect = slow_extract

        mock_pipeline = LocationPipeline(places_provider=MagicMock(is_available=True))
        mock_pipeline.builder.build_caption = MagicMock(return_value={"caption": "Varenna, Italy", "title": "", "hashtags": []})
        mock_pipeline.builder.combine = MagicMock(side_effect=lambda e: e)
        mock_pipeline.resolver.resolve = MagicMock(return_value={
            "winner": mock_cand,
            "ranked_places": [mock_cand],
            "stage_timings": {
                "candidate_resolution": 0.10,
                "photos": 0.08,
                "nearby_places": 0.05,
                "travel_intelligence": 0.02,
            },
        })
        mock_pipeline.gemini.verify = MagicMock(return_value={
            "winner": mock_cand,
            "verification_status": "SKIPPED",
            "confidence": 0.0,
            "reason": "High score",
            "vision": None,
        })

        with patch("engine.app.api.analyze.get_provider", return_value=mock_provider), \
             patch("engine.app.api.analyze.get_pipeline", return_value=mock_pipeline):
            resp = client.post("/analyze", json={"reel_url": "https://www.instagram.com/reel/DaAiVGUx7Cf/"})

        self.assertEqual(resp.status_code, 200)
        body = resp.json()
        # Validate API schema contract compatibility
        AnalysisResponse(**body)

        perf = body["performance"]
        stages = perf["stages"]
        metrics = perf["metrics"]
        ig_dur = metrics["stage_durations"]["instagram_extraction"]
        prov_dur = stages["provider"]

        # Must NOT be 2x provider_duration
        self.assertAlmostEqual(ig_dur, prov_dur, delta=0.03)
        self.assertIn("photos", stages)
        self.assertEqual(stages["photos"], 0.08)

    def test_concurrent_ocr_and_speech_telemetry_and_wall_accounting(self):
        """
        Concurrent OCR (~0.08s) and Speech (~0.10s) must:
        1. Record both evidence_ocr and evidence_speech in ctx.stage_durations.
        2. Report location_extraction as non-overlapping wall time (~max, not sum).
        """
        pipeline = LocationPipeline(places_provider=MagicMock(is_available=True))

        mock_cand = {
            "place": {
                "id": "p_seebensee",
                "place_id": "p_seebensee",
                "travel_name": "Seebensee, Austria",
                "country": "Austria",
                "latitude": 47.368,
                "longitude": 10.923,
                "types": ["lake"],
                "matched_sources": ["ocr", "speech"],
                "nearby": {},
            },
            "score": 92.0,
            "confidence": "VERY_HIGH",
        }

        def fake_frames(vpath, outdir):
            time.sleep(0.02)
            return ["f1.jpg"]

        def fake_ocr(ev, frames):
            time.sleep(0.08)
            return {**ev, "ocr_text": "Seebensee", "ocr_confidence": 0.95}

        def fake_speech(ev, vpath):
            time.sleep(0.10)
            return {**ev, "speech_text": "Seebensee Austria", "speech_confidence": 0.90}

        pipeline.frames.extract = MagicMock(side_effect=fake_frames)
        pipeline.builder.build_ocr = MagicMock(side_effect=fake_ocr)
        pipeline.builder.build_speech = MagicMock(side_effect=fake_speech)
        pipeline.resolver.resolve = MagicMock(side_effect=[
            None,
            {
                "winner": mock_cand,
                "ranked_places": [mock_cand],
                "stage_timings": {
                    "candidate_resolution": 0.04,
                    "photos": 0.03,
                    "nearby_places": 0.02,
                    "travel_intelligence": 0.01,
                },
            },
        ])
        pipeline.gemini.verify = MagicMock(return_value={
            "winner": mock_cand,
            "verification_status": "VERIFIED",
            "confidence": 0.95,
            "reason": "Matched",
            "vision": None,
        })

        with patch("engine.app.pipelines.location_pipeline.Path.exists", return_value=True), \
             patch.object(pipeline, "_cleanup_temp_files"):
            resp = pipeline.run(metadata={"caption": "", "title": "", "tags": []}, video_path="dummy.mp4")

        self.assertTrue(resp["success"])
        perf = resp["performance"]
        stages = perf["stages"]
        sd = perf["metrics"]["stage_durations"]

        # Both OCR and Speech durations must be present in RequestContext stage_durations
        self.assertIn("frame_extraction", sd)
        self.assertIn("evidence_ocr", sd)
        self.assertIn("evidence_speech", sd)
        self.assertGreaterEqual(sd["evidence_ocr"], 0.06)
        self.assertGreaterEqual(sd["evidence_speech"], 0.08)

        # location_extraction must reflect wall time (~0.12s), NOT ocr + speech + frame (~0.20s)
        self.assertLess(stages["location_extraction"], stages["evidence_ocr"] + stages["evidence_speech"])
        self.assertIn("frame_extraction", stages)
        self.assertIn("evidence_ocr", stages)
        self.assertIn("evidence_speech", stages)
        self.assertIn("photos", stages)

    def test_no_duplicate_nearby_external_call_in_resolver(self):
        """LocationResolver.resolve() must record google_places_nearby external call count == 1."""
        ctx = start_request_context(request_id="req-dedup-nearby")
        resolver = LocationResolver(provider=MagicMock(is_available=True, name="mock"))
        cand = {
            "place": {
                "id": "p1",
                "travel_name": "Hallstatt",
                "country": "Austria",
                "latitude": 47.56,
                "longitude": 13.64,
            },
            "score": 92.0,
            "confidence": "VERY_HIGH",
        }
        resolver.candidates.generate = MagicMock(return_value=["Hallstatt"])
        resolver.search.search = MagicMock(return_value=[{"id": "p1", "display_name": "Hallstatt", "latitude": 47.56, "longitude": 13.64}])
        resolver.formatter.format = MagicMock(return_value=dict(cand["place"]))
        resolver.geo.enrich = MagicMock(return_value=dict(cand["place"]))
        resolver.scorer.rank_places = MagicMock(return_value=[cand])
        resolver.details.get_details = MagicMock(return_value={"photos": []})
        resolver.nearby.search = MagicMock(return_value={"must_visit": [], "statistics": {}})
        resolver.travel.enrich = MagicMock(side_effect=lambda p: p)

        res = resolver.resolve({"caption": "Hallstatt"})
        self.assertIsNotNone(res)
        self.assertEqual(ctx.external_call_counts.get("google_places_nearby"), 1)
        self.assertIn("photos", res["stage_timings"])

    def test_build_response_skips_redundant_enrichment_when_gemini_confirms_same_place(self):
        """When Gemini confirms the same place_id (even with empty nearby after timeout), do not re-enrich."""
        pipeline = LocationPipeline(places_provider=MagicMock(is_available=True))
        cand_resolver = {
            "place": {"id": "p_same", "place_id": "p_same", "travel_name": "Varenna", "nearby": {}},
            "score": 95.0,
            "confidence": "VERY_HIGH",
        }
        # Gemini returns a deepcopy with verification metadata (not identical dict, same place_id)
        cand_gemini = {
            "place": {
                "id": "p_same",
                "place_id": "p_same",
                "travel_name": "Varenna",
                "nearby": {},
                "verification_status": "VERIFIED",
            },
            "score": 99.0,
            "confidence": "VERIFIED",
        }
        resolver_result = {
            "winner": cand_resolver,
            "ranked_places": [cand_resolver],
            "stage_timings": {"candidate_resolution": 0.5, "photos": 4.0, "nearby_places": 4.0, "travel_intelligence": 0.2},
        }
        gemini_result = {"winner": cand_gemini, "verification_status": "VERIFIED", "confidence": 0.95, "reason": "Confirmed"}

        with patch.object(pipeline.resolver, "_enrich_candidate") as mock_enrich:
            resp = pipeline.build_response(
                stage="caption",
                evidence={"caption": "Varenna"},
                resolver_result=resolver_result,
                gemini_result=gemini_result,
                total_start=time.perf_counter(),
            )
            mock_enrich.assert_not_called()
            self.assertEqual(resp["performance"]["stages"]["photos"], 4.0)


class TestTimeoutIsolationAndBoundedExecutor(unittest.TestCase):

    def tearDown(self):
        set_current_context(None)
        shutdown_enrichment_executor(wait=True)

    def test_enrichment_timeout_isolation_does_not_block_and_protects_completed_ctx(self):
        """
        Slow enrichment calls (> timeout) must return promptly without waiting for
        ThreadPoolExecutor.shutdown(wait=True), consume late exceptions, and never
        mutate a sealed RequestContext.
        """
        ctx = start_request_context(request_id="req-timeout-iso")
        resolver = LocationResolver(provider=MagicMock(is_available=True, name="mock"))
        resolver.enrichment_timeout_seconds = 0.08

        late_finished = threading.Event()

        def slow_nearby_then_crash(lat, lng):
            time.sleep(0.35)
            # Attempt late context mutation after timeout & completion
            active = get_current_context()
            if active:
                active.record_external_call("late_overpass", 99.0)
                active.record_failure("enrichment", "TIMEOUT", "late crash")
            late_finished.set()
            raise RuntimeError("Late simulated upstream socket crash")

        resolver.details.get_details = MagicMock(return_value={"photos": [{"url": "https://img/a.jpg"}]})
        resolver.nearby.search = MagicMock(side_effect=slow_nearby_then_crash)
        resolver.travel.enrich = MagicMock(side_effect=lambda p: {**p, "category": "Lake"})

        candidate = {
            "place": {
                "id": "p_slow",
                "travel_name": "Lago di Braies",
                "latitude": 46.69,
                "longitude": 12.08,
            }
        }

        t0 = time.perf_counter()
        enriched, _, nb_sec, tr_sec = resolver._enrich_candidate(candidate)
        elapsed = time.perf_counter() - t0

        # Must return near 0.08s, NOT 0.35s!
        self.assertLess(elapsed, 0.25)
        self.assertAlmostEqual(nb_sec, 0.08, delta=0.03)
        self.assertEqual(enriched["place"]["photos"], [{"url": "https://img/a.jpg"}])

        # Seal context as request completes
        ctx.mark_completed()
        snapshot_before = ctx.get_telemetry_dict()

        # Wait for late-running background thread to finish & crash
        self.assertTrue(late_finished.wait(timeout=2.0))
        time.sleep(0.02)

        snapshot_after = ctx.get_telemetry_dict()
        self.assertEqual(snapshot_before, snapshot_after)
        self.assertNotIn("late_overpass", snapshot_after["external_service_latency"])
        self.assertIsNone(snapshot_after["failure_stage"])

    def test_shared_bounded_executor_reuse_and_saturation_guard(self):
        """Shared enrichment executor is reused across requests and bounds saturated tasks cleanly."""
        ex1 = get_enrichment_executor()
        ex2 = get_enrichment_executor()
        self.assertIs(ex1, ex2)

        resolver = LocationResolver(provider=MagicMock(is_available=True, name="mock"))
        resolver.enrichment_timeout_seconds = 0.05

        release_event = threading.Event()

        def blocking_call(*args, **kwargs):
            release_event.wait(timeout=2.0)
            return {}

        resolver.details.get_details = MagicMock(side_effect=blocking_call)
        resolver.nearby.search = MagicMock(side_effect=blocking_call)
        resolver.travel.enrich = MagicMock(side_effect=blocking_call)

        # Saturate beyond ENRICHMENT_MAX_INFLIGHT without hanging
        t0 = time.perf_counter()
        for i in range((ENRICHMENT_MAX_INFLIGHT // 3) + 4):
            cand = {"place": {"id": f"p_{i}", "travel_name": f"Place {i}", "latitude": 45.0, "longitude": 9.0}}
            enriched, _, _, _ = resolver._enrich_candidate(cand)
            self.assertIn("place", enriched)
        total = time.perf_counter() - t0

        # Only the first batch up to saturation sleeps 0.05s; saturated batches skip immediately
        self.assertLess(total, 1.5)
        release_event.set()
        shutdown_enrichment_executor(wait=True)
        self.assertIsNone(resolver_module._enrichment_executor)


if __name__ == "__main__":
    unittest.main()
