"""One caller must not be able to use up the whole day's Gemini allowance."""

from unittest.mock import patch

import pytest
from fastapi.testclient import TestClient

from engine.app.api import analyze
from engine.app.main import app
from engine.core import security

REEL = {"reel_url": "https://www.instagram.com/reel/DaAiVGUx7Cf/"}


@pytest.fixture
def post(monkeypatch):
    monkeypatch.setenv("TRUSTED_PROXY_HOPS", "1")
    monkeypatch.setenv("ENGINE_BOT_KEY", "bot-key")
    monkeypatch.setattr(analyze, "rate_limiter", security.SlidingWindowRateLimiter(100, 100, True))
    monkeypatch.setattr(analyze, "daily_rate_limiter", security.SlidingWindowRateLimiter(2, 100, True, 86400))
    client = TestClient(app)

    def send(ip="203.0.113.7", **headers):
        return client.post("/analyze", json=REEL, headers={"X-Forwarded-For": ip, **headers})

    # Extraction stops right after the limits, so no Reel is downloaded.
    with patch.object(analyze, "get_provider", side_effect=ValueError("stop")):
        yield send


def test_daily_cap_stops_one_address_and_not_others(post):
    assert [post().status_code for _ in range(3)] == [400, 400, 429]
    assert int(post().headers["Retry-After"]) > 3600
    assert post(ip="203.0.113.8").status_code == 400


def test_only_the_right_bot_key_skips_the_limits(post):
    bot = {"X-Vamo-Bot-Key": "bot-key"}
    assert [post(**bot).status_code for _ in range(4)] == [400] * 4
    assert [post(**{"X-Vamo-Bot-Key": "wrong"}).status_code for _ in range(3)] == [400, 400, 429]


def test_bot_key_is_off_until_configured(monkeypatch):
    monkeypatch.delenv("ENGINE_BOT_KEY", raising=False)
    assert not security.is_bot_request("")
    assert not security.is_bot_request("anything")


def test_ipv6_callers_are_counted_by_network():
    first = security.get_client_ip("2001:db8:1:2::1", None)
    assert first == security.get_client_ip("2001:db8:1:2:ffff::9", None)
    assert first != security.get_client_ip("2001:db8:1:3::1", None)
    assert security.get_client_ip("::ffff:192.0.2.1", None) == "192.0.2.1"
    assert security.get_client_ip("::1", None) == "::1"
