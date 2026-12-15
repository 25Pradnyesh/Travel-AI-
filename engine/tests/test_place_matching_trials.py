"""Regressions from the 13-Reel bot trials (docs/benchmark/bot-trials-2026-12-15.md)."""

from unittest.mock import patch

from engine.app.services.location.candidate_service import CandidateService
from engine.app.services.location.location_formatter import LocationFormatter
from engine.app.services.location.location_resolver import LocationResolver
from engine.app.services.places.nominatim_client import NominatimClient
from engine.app.services.scoring.scoring_service import ScoringService


def test_nominatim_keeps_lakes_and_parks_but_not_gyms(tmp_path):
    client = NominatimClient(cache_dir=tmp_path)
    assert client.is_place_like({"category": "water", "type": "lake"})  # Lago di Como
    assert client.is_place_like({"category": "leisure", "type": "nature_reserve"})  # Bryce Canyon NP
    assert not client.is_place_like({"category": "leisure", "type": "fitness_centre"})
    assert not client.is_place_like({"category": "shop", "type": "stationery"})


def test_head_name_is_retried_alone_last():
    resolver = LocationResolver()
    assert resolver._generate_query_fallbacks("Gaztelugatxe, Spain's Basque Country")[-1] == "Gaztelugatxe"
    assert resolver._generate_query_fallbacks("Varenna, Lake Como")[-1] == "Varenna"
    assert resolver._generate_query_fallbacks("Matera") == []


def test_caption_hashtags_lose_promo_wrappers_and_split_landmarks():
    found = {c.lower() for c in CandidateService().extract_compound_locations(
        "Lovely village #visitcotswolds #castlecombe #lakecomoitaly #italytravel", source="caption")}
    assert {"cotswolds", "castle combe", "lake como", "italy"} <= found
    assert not found & {"visitcotswolds", "castlecombe", "lakecomoitaly", "lake comoitaly", "italytravel"}


def test_bare_hashtag_ignores_obscure_namesakes():
    resolver = LocationResolver()
    obscure = {"id": "osm_node_1", "display_name": "Rockies, Philippines", "formatted_address": "Rockies, Philippines",
               "country": "Philippines", "latitude": 9.0, "longitude": 124.0, "importance": 0.000055}
    with patch.object(resolver.candidates, "generate", return_value=["rockies"]), \
            patch.object(resolver.provider, "search", return_value=[obscure]):
        assert resolver.resolve({"caption": "#rockies", "metadata": {"caption": "#rockies"}}) is None


def test_places_near_other_clues_get_support():
    def place(clue, lat, lon):
        return {"place": {"matched_candidate": clue, "latitude": lat, "longitude": lon}}
    banff_ca, banff_uk = place("banff", 51.18, -115.57), place("banff", 57.67, -2.52)
    lake_louise = place("Lake Louise", 51.43, -116.18)
    places = [banff_ca, banff_uk, lake_louise]
    assert ScoringService._nearby_support(banff_ca["place"], places) == 1
    assert ScoringService._nearby_support(banff_uk["place"], places) == 0
    # A namesake from the same clue is not support.
    assert ScoringService._nearby_support(lake_louise["place"], [lake_louise, place("Lake Louise", 51.4, -116.1)]) == 0


def test_hashtag_clue_shows_the_maps_spelling():
    formatted = LocationFormatter().format(query="banff", place={
        "display_name": "Banff, Alberta, Canada", "formatted_address": "Banff, Alberta, Canada"})
    assert formatted["travel_name"].startswith("Banff")


def test_grader_fails_the_right_name_in_the_wrong_country():
    from engine.tests.benchmark.evaluator import match_single_target

    alaska = {"name": "Lake Louise, United States", "country": "United States"}
    canada = {"name": "Lake Louise, Canada", "country": "Canada"}
    assert not match_single_target("Lake Louise, Canada", alaska)[0]
    assert match_single_target("Lake Louise, Canada", canada)[0]
    assert match_single_target("Castle Combe, England", {"name": "Castle Combe", "country": "United Kingdom"})[0]
    assert not match_single_target("Varenna, Lake Como, Italy", {"name": "Lake Como, United States", "country": "United States"})[0]
    # Right country, different place: Banff is not Lake Louise.
    assert not match_single_target("Lake Louise, Canada", {"name": "Banff, Canada", "country": "Canada"})[0]


def test_card_region_has_no_postcode_or_repeated_country():
    fmt = LocationFormatter()
    gaztelugatxe = fmt.format(query="Gaztelugatxe", place={
        "display_name": "Gaztelugatxe", "formatted_address": "Gaztelugatxe, Bermeo, Biscay, Basque Country, 48130, Spain"})
    assert gaztelugatxe["country"] == "Spain" and gaztelugatxe["state"] == "Basque Country"
    varenna = fmt.format(query="Varenna, Lake Como, Italy", place={
        "display_name": "Varenna", "formatted_address": "Varenna, Lombardy, Italy"})
    assert varenna["region"] == "Lake Como"


def test_town_inside_a_lake_takes_the_lake_as_region_without_the_country():
    varenna = {"travel_name": "Varenna, Italy", "name": "Varenna", "country": "Italy", "matched_candidate": "Varenna",
               "latitude": 46.01, "longitude": 9.28, "boundingbox": ["46.00", "46.03", "9.27", "9.30"]}
    lake = {"travel_name": "Lake Como, Italy", "name": "Lake Como", "country": "Italy", "matched_candidate": "Lake Como",
            "latitude": 46.0, "longitude": 9.26, "boundingbox": ["45.8", "46.2", "9.2", "9.4"], "primary_type": "lake"}
    ScoringService().rank_places([varenna, lake], {"caption": "Varenna on Lake Como"})
    assert varenna["region"] == "Lake Como"
