"""Places that share a name with a place elsewhere ("Bali": Indonesia, India, Nigeria) resolve to the one people mean."""

from unittest.mock import MagicMock, patch

from engine.app.services.places.nominatim_client import NominatimClient
from engine.app.services.places.osm_provider import OsmProvider


def _nominatim_item(name, display, importance, osm_id):
    return {"osm_type": "relation", "osm_id": osm_id, "category": "boundary", "type": "administrative",
            "name": name, "display_name": display, "importance": importance, "lat": "0", "lon": "0",
            "namedetails": {"name": name}, "address": {}}


def test_a_famous_place_matched_only_through_a_foreign_spelling_does_not_win(tmp_path):
    # Paris is "Bālí" in pinyin, so Nominatim returns it for "Bali" with a higher importance.
    resp = MagicMock(status_code=200)
    resp.json.return_value = [
        _nominatim_item("Bali", "Bali, Indonesia", 0.646, 1615621),
        _nominatim_item("Paris", "Paris, France", 0.897, 71525),
    ]
    with patch("requests.get", return_value=resp):
        results = NominatimClient(cache_dir=tmp_path).search("Bali")
    assert [r["name"] for r in results] == ["Bali", "Paris"]


def _city(name, country, place_id):
    return {"id": place_id, "place_id": place_id, "name": name, "travel_name": name, "country": country}


def test_two_different_towns_with_the_same_name_are_settled_by_notability():
    p = OsmProvider()
    p.open_meteo = MagicMock()
    p.open_meteo.search_city.return_value = [_city("Bāli", "India", "openmeteo_1"), _city("Bali", "Indonesia", "openmeteo_2")]
    p.nominatim = MagicMock()
    p.nominatim.search.return_value = [_city("Bali", "Indonesia", "osm_relation_1615621")]

    assert p.search("Bali")[0]["country"] == "Indonesia"


def test_an_unambiguous_town_does_not_cost_a_second_lookup():
    p = OsmProvider()
    p.open_meteo = MagicMock()
    p.open_meteo.search_city.return_value = [_city("Varenna", "Italy", "openmeteo_1"), _city("Varese", "Italy", "openmeteo_2")]
    p.nominatim = MagicMock()

    assert p.search("Varenna")[0]["name"] == "Varenna"
    p.nominatim.search.assert_not_called()
