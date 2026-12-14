"""Regression tests for the 2026-12 audit fixes (docs/AUDIT_2026_12.md)."""

import os
import time
import unittest
from unittest.mock import MagicMock, patch

from fastapi.testclient import TestClient

from engine.app.main import app
from engine.app.services.gemini.gemini_counter import GeminiCallCounter
from engine.app.services.places.wikimedia_client import WikimediaClient
from engine.core.security import get_client_ip


class TestClientIp(unittest.TestCase):
    """S7: the rate-limit key must not be spoofable through X-Forwarded-For."""

    def test_no_proxy_hops_ignores_forwarded_header(self):
        with patch.dict(os.environ, {"TRUSTED_PROXY_HOPS": "0"}):
            self.assertEqual(get_client_ip("203.0.113.9", "127.0.0.1"), "203.0.113.9")

    def test_one_hop_uses_rightmost_entry(self):
        with patch.dict(os.environ, {"TRUSTED_PROXY_HOPS": "1"}):
            # Client prepends a fake IP; the proxy appends the real one.
            self.assertEqual(get_client_ip("10.0.0.1", "1.2.3.4, 198.51.100.7"), "198.51.100.7")

    def test_forwarded_loopback_is_not_exempt(self):
        with patch.dict(os.environ, {"TRUSTED_PROXY_HOPS": "1"}):
            self.assertEqual(get_client_ip("10.0.0.1", "127.0.0.1"), "forwarded-loopback")

    def test_bad_hops_value_falls_back_to_peer(self):
        with patch.dict(os.environ, {"TRUSTED_PROXY_HOPS": "abc"}):
            self.assertEqual(get_client_ip("203.0.113.9", "1.1.1.1"), "203.0.113.9")


class TestWikipediaHostGuard(unittest.TestCase):
    """S10: an OSM wikipedia tag must not choose an arbitrary request host."""

    def _requested_url(self, tag: str) -> str:
        resp = MagicMock(status_code=404)
        with patch("engine.app.services.places.wikimedia_client.requests.get", return_value=resp) as get:
            WikimediaClient().get_wikipedia_summary(tag)
        return get.call_args[0][0]

    def test_valid_language_prefix(self):
        self.assertTrue(self._requested_url("fr:Tour Eiffel").startswith("https://fr.wikipedia.org/"))

    def test_malicious_prefix_stays_on_english_wikipedia(self):
        url = self._requested_url("x/@:evil")
        self.assertTrue(url.startswith("https://en.wikipedia.org/api/rest_v1/page/summary/"), url)

    def test_title_slash_is_encoded(self):
        self.assertIn("AC%2FDC", self._requested_url("en:AC/DC"))


class TestGeminiQuotaFlag(unittest.TestCase):
    """C8: an upstream 429 must not disable Gemini forever."""

    def test_exhausted_flag_expires(self):
        with patch.dict(os.environ, {"GEMINI_QUOTA_BACKOFF_SECONDS": "0.05"}):
            counter = GeminiCallCounter(counter_file=MagicMock(exists=lambda: False))
        counter.get_count = lambda: 0
        counter.mark_quota_exhausted()
        self.assertTrue(counter.is_quota_exhausted())
        time.sleep(0.1)
        self.assertFalse(counter.is_quota_exhausted())


class TestEndpoints(unittest.TestCase):
    def setUp(self):
        self.client = TestClient(app)

    def test_livez_is_local_only(self):
        """M1: liveness answers without probing upstream services."""
        with patch("engine.app.api.health.check_service_reachability") as probe:
            resp = self.client.get("/livez")
        self.assertEqual(resp.status_code, 200)
        probe.assert_not_called()

    def test_chunked_oversized_body_rejected(self):
        """S8: bodies without Content-Length are still capped."""

        def body():
            for _ in range(200):
                yield b"x" * 1024

        resp = self.client.post("/analyze", content=body(), headers={"Content-Type": "application/json"})
        self.assertEqual(resp.status_code, 413)

    def test_413_carries_cors_headers(self):
        """M2: CORS wraps early middleware responses."""
        origin = "http://localhost:3000"  # always in the allowed dev origins
        resp = self.client.post(
            "/analyze",
            content=b"x" * (200 * 1024),
            headers={"Content-Type": "application/json", "Origin": origin},
        )
        self.assertEqual(resp.status_code, 413)
        self.assertIn("access-control-allow-origin", {k.lower() for k in resp.headers})


class TestFramesDirIgnoresRequestId(unittest.TestCase):
    """S1: the frames directory never derives from the client X-Request-ID."""

    def test_source_does_not_use_request_id_for_paths(self):
        from pathlib import Path

        src = Path("engine/app/pipelines/location_pipeline.py").read_text(encoding="utf-8")
        self.assertIn("req_folder = uuid.uuid4().hex", src)
        self.assertNotIn("ctx.request_id if (ctx and ctx.request_id) else", src)


if __name__ == "__main__":
    unittest.main()
