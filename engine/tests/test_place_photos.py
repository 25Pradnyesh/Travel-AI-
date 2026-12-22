"""Every place card gets its photo: slow photo lookups still land, and Wikidata records are fetched once."""

import time
from unittest.mock import MagicMock, patch

from engine.app.services.location.location_resolver import LocationResolver
from engine.app.services.places import wikimedia_client


def test_slow_photos_still_reach_the_card_but_slow_nearby_is_not_waited_for():
    resolver = LocationResolver(provider=MagicMock(is_available=True, name="mock"))
    resolver.enrichment_timeout_seconds = 0.1

    def slow_photos(_place_id):
        time.sleep(0.15)  # past the shared limit, inside twice it
        return {"photos": [{"url": "https://img/late.jpg"}]}

    resolver.details.get_details = MagicMock(side_effect=slow_photos)
    resolver.nearby.search = MagicMock(side_effect=lambda *a, **k: time.sleep(0.5) or {})
    resolver.travel.enrich = MagicMock(side_effect=lambda p: p)
    candidate = {"place": {"id": "p1", "travel_name": "Varenna", "latitude": 46.0, "longitude": 9.28}}

    t0 = time.perf_counter()
    enriched = resolver._enrich_candidate(candidate)[0]
    assert time.perf_counter() - t0 < 0.35
    assert enriched["place"]["photos"] == [{"url": "https://img/late.jpg"}]


def test_wikidata_record_is_downloaded_once_and_failures_are_retried(monkeypatch):
    monkeypatch.setattr(wikimedia_client, "_entity_cache", {})
    ok = MagicMock(status_code=200)
    ok.json.return_value = {"entities": {"Q42776": {"sitelinks": {"enwiki": {"title": "Varenna"}}}}}
    with patch.object(wikimedia_client.requests, "get", return_value=ok) as get:
        assert wikimedia_client.fetch_wikidata_entity("Q42776")["sitelinks"]["enwiki"]["title"] == "Varenna"
        wikimedia_client.fetch_wikidata_entity("Q42776")
        assert get.call_count == 1
    with patch.object(wikimedia_client.requests, "get", side_effect=TimeoutError) as get:
        assert wikimedia_client.fetch_wikidata_entity("Q1") is None
        assert wikimedia_client.fetch_wikidata_entity("Q1") is None
        assert get.call_count == 2
