import json
from collections import OrderedDict
from threading import Event
from unittest.mock import Mock

import pytest
import requests

from engine.app.services.places import osm_provider
from engine.app.services.places.overpass_client import OverpassClient
from engine.app.services.places.wikimedia_client import WikimediaClient


LATITUDE, LONGITUDE = 45.99, 9.28
PRIVATE_TAGS = {"_wikipedia", "_wikidata", "_commons"}


@pytest.fixture(autouse=True)
def offline_requests(monkeypatch):
    monkeypatch.setenv("APP_CONTACT", "test@example.com")
    monkeypatch.setattr(requests.Session, "request", Mock(side_effect=AssertionError("Unexpected network request")))


@pytest.fixture
def provider(monkeypatch, tmp_path):
    monkeypatch.setattr(osm_provider, "_nearby_photo_cache", OrderedDict())
    monkeypatch.setattr(osm_provider, "OverpassClient", lambda: OverpassClient(tmp_path))
    return osm_provider.OsmProvider()


def osm_node(node_id, name, **tags):
    return {
        "type": "node",
        "id": node_id,
        "lat": LATITUDE + node_id / 10000,
        "lon": LONGITUDE,
        "tags": {"name": name, **tags},
    }


def test_overpass_carries_wikimedia_tags_without_using_page_as_image(tmp_path):
    client = OverpassClient(tmp_path)
    node = osm_node(
        1, "Villa Monastero", tourism="attraction", wikipedia="en:Villa Monastero",
        wikidata="Q123", wikimedia_commons="File:Villa Monastero.jpg",
    )

    item = client._process_elements([node], LATITUDE, LONGITUDE)["attractions"][0]

    assert item["photos"] == []
    assert item["_wikipedia"] == "en:Villa Monastero"
    assert item["_wikidata"] == "Q123"
    assert item["_commons"] == "File:Villa Monastero.jpg"


def test_overpass_recovers_commons_tag_from_legacy_cache(tmp_path):
    client = OverpassClient(tmp_path)
    cache_path = tmp_path / client._get_cache_key(LATITUDE, LONGITUDE)
    cache_path.write_text(json.dumps({"attractions": [{"name": "Villa Monastero", "photos": [{
        "url": "https://commons.wikimedia.org/wiki/File:Villa Monastero.jpg",
        "author": "Wikimedia Commons",
    }]}]}), encoding="utf-8")
    with pytest.MonkeyPatch.context() as monkeypatch:
        post = Mock()
        monkeypatch.setattr(requests, "post", post)
        item = client.search_nearby(LATITUDE, LONGITUDE)["attractions"][0]

    assert item["photos"] == []
    assert item["_commons"] == "File:Villa Monastero.jpg"
    post.assert_not_called()


@pytest.mark.parametrize(("title", "expected"), [
    ("abcdefghijklmnopqxyz", "fr:abcdefghijklmnopqxyz"),  # 85
    ("abcdefghijklmnopwxyz", None),  # 80
])
def test_wikipedia_geosearch_requires_name_score_of_at_least_85(monkeypatch, title, expected):
    get = Mock(return_value=Mock(**{"json.return_value": {
        "query": {"geosearch": [{"title": "Unrelated area"}, {"title": title}]},
    }}))
    monkeypatch.setattr(requests, "get", get)

    assert WikimediaClient().find_wikipedia_article_near("abcdefghijklmnopqrst", LATITUDE, LONGITUDE, "fr") == expected

    get.assert_called_once_with(
        "https://fr.wikipedia.org/w/api.php",
        params={
            "action": "query", "list": "geosearch", "gscoord": "45.99|9.28",
            "gsradius": 300, "gslimit": 10, "format": "json",
        },
        headers={"User-Agent": "TravelAI/1.0 (test@example.com)"},
        timeout=4,
    )


def test_resolver_skips_area_geosearch_for_nearby_only(monkeypatch):
    client = WikimediaClient()
    geosearch = Mock(return_value=[{"url": "https://upload.wikimedia.org/area.jpg"}])
    text_search = Mock(return_value=[])
    monkeypatch.setattr(client, "geosearch_photos", geosearch)
    monkeypatch.setattr(client, "search_commons_text", text_search)

    assert client.resolve_destination_photos(
        {}, LATITUDE, LONGITUDE, "Example Museum", area_fallbacks=False,
    ) == ([], None)
    geosearch.assert_not_called()
    text_search.assert_called_once()
    assert text_search.call_args.kwargs["require_subject_match"] is True

    text_search.reset_mock()
    assert client.resolve_destination_photos(
        {}, LATITUDE, LONGITUDE, "Example Cafe", area_fallbacks=False, commons_text_search=False,
    ) == ([], None)
    text_search.assert_not_called()

    photos, _ = client.resolve_destination_photos({}, LATITUDE, LONGITUDE, "Example Town")
    geosearch.assert_called_once_with(LATITUDE, LONGITUDE, radius=25000, limit=4)
    assert photos[0]["photo_tier"] == "commons_geosearch"


def test_nearby_commons_text_search_rejects_geotagged_area_photos(monkeypatch):
    def page(title, url):
        return {
            "title": title,
            "coordinates": [{"lat": LATITUDE, "lon": LONGITUDE}],
            "imageinfo": [{"url": url, "width": 1600, "height": 900,
                           "extmetadata": {"LicenseShortName": {"value": "CC BY 4.0"}}}],
        }

    museum_url = "https://upload.wikimedia.org/museum.jpg"
    response = Mock()
    response.json.return_value = {"query": {"pages": {
        "1": page("File:Town panorama.jpg", "https://upload.wikimedia.org/area.jpg"),
        "2": page("File:Example_Museum exterior.jpg", museum_url),
    }}}
    monkeypatch.setattr(requests, "get", Mock(return_value=response))

    photos, _ = WikimediaClient().resolve_destination_photos(
        {}, LATITUDE, LONGITUDE, "Example Museum", area_fallbacks=False,
    )

    assert [photo["url"] for photo in photos] == [museum_url]


def test_nearby_enriches_all_categories_and_strips_private_tags(provider, monkeypatch):
    nodes = [
        osm_node(1, "Example Museum", tourism="museum", wikidata="Q123"),
        osm_node(2, "Example Restaurant", amenity="restaurant", wikipedia="en:Example Restaurant"),
        osm_node(3, "Example Cafe", amenity="cafe"),
        osm_node(4, "Example Hotel", tourism="hotel", wikimedia_commons="File:Example Hotel.jpg"),
    ]
    raw = provider.overpass._process_elements(nodes, LATITUDE, LONGITUDE)
    monkeypatch.setattr(provider.overpass, "search_nearby", Mock(return_value=raw))
    find_article = Mock(return_value="en:Example Cafe")
    monkeypatch.setattr(provider.wikimedia, "find_wikipedia_article_near", find_article)

    def resolve(place_name, **kwargs):
        return [{"url": f"https://upload.wikimedia.org/{place_name}.jpg"}], f"About {place_name}"

    resolve_photos = Mock(side_effect=resolve)
    monkeypatch.setattr(provider.wikimedia, "resolve_destination_photos", resolve_photos)

    nearby = provider.search_nearby(LATITUDE, LONGITUDE)

    assert resolve_photos.call_count == len(nodes)
    calls = {call.kwargs["place_name"]: call.kwargs for call in resolve_photos.call_args_list}
    find_article.assert_called_once_with("Example Cafe", nodes[2]["lat"], LONGITUDE)
    assert calls["Example Museum"]["extratags"] == {"wikidata": "Q123"}
    assert calls["Example Restaurant"]["extratags"] == {"wikipedia": "en:Example Restaurant"}
    assert calls["Example Cafe"]["extratags"] == {"wikipedia": "en:Example Cafe"}
    assert calls["Example Hotel"]["extratags"] == {"wikimedia_commons": "File:Example Hotel.jpg"}
    for name, kwargs in calls.items():
        assert kwargs["area_fallbacks"] is False
        assert kwargs["commons_text_search"] == (name == "Example Museum")
    for category in ("must_visit", "food", "stay", "attractions", "dining", "cafes", "hotels"):
        for item in nearby[category]:
            name = item["name"]
            assert PRIVATE_TAGS.isdisjoint(item)
            assert item["editorial_summary"] == f"About {name}"
            assert item["photos"] == [{"url": f"https://upload.wikimedia.org/{name}.jpg"}]
            assert calls[name]["latitude"] == item["latitude"]
            assert calls[name]["longitude"] == item["longitude"]
    assert raw["hotels"][0]["_commons"] == "File:Example Hotel.jpg"
    assert raw["hotels"][0]["photos"] == []


def test_nearby_timeout_and_lookup_failure_leave_empty_photos(provider, monkeypatch, caplog):
    nodes = [
        osm_node(1, "Slow Site", tourism="attraction", wikipedia="en:Slow Site"),
        osm_node(2, "Failed Site", tourism="attraction", wikipedia="en:Failed Site"),
        osm_node(3, "Ready Site", tourism="attraction", wikipedia="en:Ready Site"),
    ]
    raw = provider.overpass._process_elements(nodes, LATITUDE, LONGITUDE)
    monkeypatch.setattr(provider.overpass, "search_nearby", Mock(return_value=raw))
    monkeypatch.setattr(osm_provider, "_NEARBY_PHOTO_BUDGET_SECONDS", 0.25)
    slow_started = Event()
    release_slow = Event()
    slow_finished = Event()
    photo = {"url": "https://upload.wikimedia.org/ready.jpg"}

    def resolve(place_name, **kwargs):
        if place_name == "Slow Site":
            slow_started.set()
            release_slow.wait(5)
            slow_finished.set()
        if place_name == "Failed Site":
            raise requests.Timeout("Wikimedia timed out")
        return [photo], None

    monkeypatch.setattr(provider.wikimedia, "resolve_destination_photos", resolve)

    try:
        nearby = provider.search_nearby(LATITUDE, LONGITUDE)
        assert slow_started.is_set() and not slow_finished.is_set()
    finally:
        release_slow.set()
        slow_finished.wait(1)

    items = {item["name"]: item for item in nearby["attractions"]}
    assert items["Slow Site"]["photos"] == []
    assert items["Failed Site"]["photos"] == []
    assert items["Ready Site"]["photos"] == [photo]
    assert all(PRIVATE_TAGS.isdisjoint(item) for item in items.values())
    assert "Nearby photo lookup failed for 'Failed Site'" in caplog.text


def test_nearby_cache_reuses_photos_and_summary_across_provider_instances(provider, monkeypatch):
    node = osm_node(1, "Cached Cafe", amenity="cafe")
    raw = provider.overpass._process_elements([node], LATITUDE, LONGITUDE)
    monkeypatch.setattr(provider.overpass, "search_nearby", Mock(return_value=raw))
    monkeypatch.setattr(provider.wikimedia, "find_wikipedia_article_near", Mock(return_value="en:Cached Cafe"))
    photo = {"url": "https://upload.wikimedia.org/cafe.jpg"}
    monkeypatch.setattr(provider.wikimedia, "resolve_destination_photos", Mock(return_value=([photo], "Cafe summary")))

    first_item = provider.search_nearby(LATITUDE, LONGITUDE)["cafes"][0]
    assert first_item["photos"] == [photo]
    first_item["photos"][0]["url"] = "changed by caller"

    node["lat"] += 0.000001
    second_provider = osm_provider.OsmProvider()
    second_raw = second_provider.overpass._process_elements([node], LATITUDE, LONGITUDE)
    monkeypatch.setattr(second_provider.overpass, "search_nearby", Mock(return_value=second_raw))
    find_article = Mock()
    resolve_photos = Mock()
    monkeypatch.setattr(second_provider.wikimedia, "find_wikipedia_article_near", find_article)
    monkeypatch.setattr(second_provider.wikimedia, "resolve_destination_photos", resolve_photos)

    second_item = second_provider.search_nearby(LATITUDE, LONGITUDE)["cafes"][0]

    assert second_item["photos"] == [photo]
    assert second_item["editorial_summary"] == "Cafe summary"
    find_article.assert_not_called()
    resolve_photos.assert_not_called()
