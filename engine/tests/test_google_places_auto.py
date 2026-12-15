"""Google Places switches itself on once billing works, and OpenStreetMap covers it until then."""

from unittest.mock import MagicMock

import pytest

from engine.app.services.places import auto_provider
from engine.app.services.places.auto_provider import AutoPlacesProvider
from engine.app.services.places.google_provider import google_places_enabled


@pytest.fixture(autouse=True)
def google_key(monkeypatch):
    monkeypatch.setenv("GOOGLE_PLACES_API_KEY", "test-key")
    monkeypatch.delenv("GOOGLE_PLACES_ENABLED", raising=False)
    monkeypatch.setattr(auto_provider, "_google_paused_until", 0.0)


def test_google_is_on_whenever_a_key_is_set_unless_switched_off(monkeypatch):
    assert google_places_enabled()
    monkeypatch.setenv("GOOGLE_PLACES_ENABLED", "false")
    assert not google_places_enabled()
    monkeypatch.setenv("GOOGLE_PLACES_ENABLED", "true")
    monkeypatch.delenv("GOOGLE_PLACES_API_KEY")
    assert not google_places_enabled()


def _provider(google_results):
    p = AutoPlacesProvider()
    p.google.search_service = MagicMock(last_error=None)
    p.google.search_service.search.return_value = google_results
    p.osm = MagicMock()
    p.osm.search.return_value = [{"id": "osm_relation_1", "name": "Varenna"}]
    return p


def test_google_answers_while_billing_works():
    p = _provider([{"id": "ChIJvarenna", "name": "Varenna"}])
    assert p.search("Varenna")[0]["id"] == "ChIJvarenna"
    p.osm.search.assert_not_called()
    assert p.name == "google"


def test_billing_off_falls_back_to_openstreetmap_and_pauses_google():
    p = _provider([])
    p.google.search_service.last_error = {"diagnostic_category": "BILLING_OR_PROJECT_PERMISSION"}
    assert p.search("Varenna")[0]["id"] == "osm_relation_1"
    assert p.search("Lake Como")[0]["id"] == "osm_relation_1"
    assert p.google.search_service.search.call_count == 1  # paused after the billing error
    assert p.name == "osm"
    assert AutoPlacesProvider().name == "osm"  # the pause is shared with new instances (health check)


def test_google_finding_nothing_is_not_an_outage():
    p = _provider([])
    p.search("skiing")
    p.search("Varenna")
    assert p.google.search_service.search.call_count == 2


def test_open_data_places_get_wikimedia_details_and_google_places_without_photos_get_wikimedia_photos():
    p = AutoPlacesProvider()
    p.google.get_details = MagicMock(return_value={"place_id": "ChIJx", "photos": [], "rating": 4.7})
    p.osm = MagicMock()
    p.osm.get_details.return_value = {"photos": [{"url": "https://upload.wikimedia.org/a.jpg"}]}

    assert p.get_details("osm_node_1")["photos"][0]["url"].startswith("https://upload.wikimedia.org/")
    p.google.get_details.assert_not_called()

    details = p.get_details("ChIJx")
    assert details["rating"] == 4.7 and details["photos"][0]["url"].startswith("https://upload.wikimedia.org/")
