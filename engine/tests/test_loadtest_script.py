import asyncio
from collections import Counter

from fastapi import FastAPI, Response
import httpx
import pytest

from scripts.loadtest.analyze_load import RequestResult, run_load, summarize


def test_summary_interpolates_http_latencies_and_allows_back_pressure():
    results = [RequestResult(seconds, 200) for seconds in range(20, 1, -1)]
    results.append(RequestResult(1, 503))

    summary = summarize(results)

    assert summary.status_counts == {200: 19, 503: 1}
    assert summary.back_pressure == 1
    assert summary.other_5xx == 0
    assert summary.p50_seconds == 10.5
    assert summary.p95_seconds == pytest.approx(19.05)
    assert summary.max_seconds == 20
    assert summary.exit_code == 0


def test_summary_fails_on_transport_errors_without_http_responses():
    summary = summarize([RequestResult(120, error="ReadTimeout")])

    assert summary.status_counts == {}
    assert summary.transport_errors == {"ReadTimeout": 1}
    assert summary.p50_seconds is summary.p95_seconds is summary.max_seconds is None
    assert summary.exit_code == 1


def test_load_posts_concurrently_to_fake_server():
    async def exercise():
        app = FastAPI()
        statuses = {
            "https://www.instagram.com/reel/caption/": 200,
            "https://www.instagram.com/reel/busy/": 503,
            "https://www.instagram.com/reel/failure/": 502,
        }
        received = []
        all_requests_arrived = asyncio.Event()

        @app.post("/analyze")
        async def analyze(payload: dict[str, str]):
            reel_url = payload["reel_url"]
            assert payload == {"reel_url": reel_url}
            received.append(reel_url)
            if len(received) == 4:
                all_requests_arrived.set()
            await all_requests_arrived.wait()
            return Response(status_code=statuses[reel_url])

        async with httpx.AsyncClient(
            transport=httpx.ASGITransport(app=app), base_url="http://staging.test"
        ) as client:
            summary = await asyncio.wait_for(run_load(client, list(statuses), 4), timeout=5)

        assert Counter(received) == dict(zip(statuses, (2, 1, 1)))
        assert summary.status_counts == {200: 2, 502: 1, 503: 1}
        assert summary.back_pressure == 1
        assert summary.other_5xx == 1
        assert summary.transport_errors == {}
        assert 0 <= summary.p50_seconds <= summary.p95_seconds <= summary.max_seconds
        assert summary.exit_code == 1

    asyncio.run(exercise())
