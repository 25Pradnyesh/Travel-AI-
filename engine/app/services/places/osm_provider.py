import logging
import os
import re
from collections import OrderedDict
from concurrent.futures import ThreadPoolExecutor, wait
from threading import Lock
from time import monotonic
from typing import Any

from engine.app.services.places.base import PlacesProvider
from engine.app.services.places.nominatim_client import NominatimClient, fold_name
from engine.app.services.places.open_meteo_client import OpenMeteoClient
from engine.app.services.places.overpass_client import OverpassClient
from engine.app.services.places.overview_builder import build_destination_overview, resolve_wikipedia_wikidata
from engine.app.services.places.wikimedia_client import WikimediaClient
from engine.observability.context import submit_with_context

logger = logging.getLogger(__name__)

# Nearby search runs inside the resolver's shared enrichment deadline (ENRICHMENT_TIMEOUT_SECONDS,
# default 4 s) together with Overpass, so photo lookups must finish well before it. Unfinished
# places keep photos=[] and are filled from the cache on the next analysis of the area.
_NEARBY_PHOTO_BUDGET_SECONDS = float(os.getenv("NEARBY_PHOTO_BUDGET_SECONDS", "2.5"))
_NEARBY_PHOTO_CACHE_SIZE = 512
_NEARBY_PHOTO_EXECUTOR = ThreadPoolExecutor(max_workers=4, thread_name_prefix="nearby-photos")
_NEARBY_PHOTO_CACHE_LOCK = Lock()
_NearbyPhotoKey = tuple[str, float, float]
_NearbyPhotoResult = tuple[list[dict[str, Any]], str | None]
_nearby_photo_cache: OrderedDict[_NearbyPhotoKey, _NearbyPhotoResult] = OrderedDict()
_NEARBY_WIKIMEDIA_TAGS = {
    "wikipedia": "_wikipedia",
    "wikidata": "_wikidata",
    "wikimedia_commons": "_commons",
}


class OsmProvider(PlacesProvider):
    """
    OpenStreetMap-based PlacesProvider delivering 100% keyless, zero-cost places intelligence.
    - Candidate Resolution: Open-Meteo Geocoding for city-level names + Nominatim for landmarks/POIs.
    - Photos: Wikipedia REST summary + Wikimedia Commons ImageInfo (strict CC whitelist) + geosearch fallback.
    - Nearby: Single Overpass query (~1500m) capped at 20 places, with slot checks and disk cache.
    - Historical Weather: Open-Meteo 5-year historical archive.
    """

    def __init__(self):
        self.nominatim = NominatimClient()
        self.open_meteo = OpenMeteoClient()
        self.wikimedia = WikimediaClient()
        self.overpass = OverpassClient()
        self._places_cache: dict[str, dict[str, Any]] = {}

    @property
    def name(self) -> str:
        return "osm"

    @property
    def is_available(self) -> bool:
        # Requires APP_CONTACT to be present
        return bool(os.getenv("APP_CONTACT", "").strip())

    def get_health(self) -> dict[str, Any]:
        """Distinguishes destination lookup health from nearby amenities health."""
        overpass_health = self.overpass.get_health() if hasattr(self.overpass, "get_health") else {"ready": True, "status": "ok"}
        return {
            "provider": "osm",
            "ready": self.is_available,
            "destination_lookup_ready": self.is_available,
            "nearby_amenities_ready": self.is_available and overpass_health.get("ready", True),
            "nearby_health": overpass_health,
        }

    # ==================================================
    # Candidate Resolution
    # ==================================================

    def search(
        self,
        query: str,
        countrycodes: str | None = None,
        featuretype: str | None = None,
        accept_language: str = "en",
        **kwargs: Any,
    ) -> list[dict[str, Any]]:
        """
        Resolves query to candidate places.
        If query looks like a pure city name without landmark keywords, tries Open-Meteo first.
        Otherwise or on fallback, queries Nominatim with 1 req/sec throttle and disk cache.
        """
        query_clean = query.strip()
        if not query_clean or len(query_clean) < 2:
            return []

        # Check if query is likely a bare country name
        if query_clean.lower() in ("korea", "south korea", "italy", "france", "japan", "spain", "germany") and not featuretype:
            featuretype = "country"

        # Check if query is likely a city name (single or two words, no POI keywords)
        words = query_clean.split()
        poi_indicators = {
            "temple", "church", "cathedral", "castle", "monument", "museum", "park",
            "garden", "falls", "waterfall", "bridge", "beach", "hotel", "resort",
            "palace", "tower", "shrine", "viewpoint", "lake", "mountain", "peak",
        }
        has_poi_word = any(w.lower() in poi_indicators for w in words)

        results = []
        city_results = []
        if not has_poi_word and len(words) <= 2 and not featuretype and not countrycodes:
            # Try Open-Meteo city search first
            city_results = self.open_meteo.search_city(query_clean, count=2)
            head = fold_name(query_clean.split(",")[0])
            # Two places with this exact name (Bāli, India and Bali, Indonesia): Open-Meteo can't tell which
            # is meant, Nominatim ranks them by how well known they are.
            if sum(fold_name(c.get("name")) == head for c in city_results) < 2:
                results.extend(city_results)

        # Query Nominatim for POIs or as comprehensive search
        if not results:
            nom_results = self.nominatim.search(
                query_clean,
                limit=3,
                accept_language=accept_language,
                countrycodes=countrycodes,
                featuretype=featuretype,
            )
            results.extend(nom_results or city_results)

        for p in results:
            if "id" in p:
                self._places_cache[p["id"]] = p
            if "place_id" in p:
                self._places_cache[p["place_id"]] = p

        return results

    # ==================================================
    # Details & Photos Enrichment
    # ==================================================

    def get_details(self, place_id: str, place_data: dict[str, Any] | None = None) -> dict[str, Any] | None:
        """
        Enriches a resolved place with Wikimedia CC-licensed photos and Wikipedia editorial summary.
        Ratings and reviews remain None (never invented).
        """
        data = place_data or self._places_cache.get(place_id, {})
        extratags = data.get("extratags") or {}
        if not extratags and (data.get("wikidata") or data.get("wikipedia")):
            extratags = {
                "wikidata": data.get("wikidata"),
                "wikipedia": data.get("wikipedia"),
            }

        lat = data.get("latitude") or data.get("lat")
        lon = data.get("longitude") or data.get("lon")
        if lat is not None:
            try:
                lat = float(lat)
            except (ValueError, TypeError):
                lat = None
        if lon is not None:
            try:
                lon = float(lon)
            except (ValueError, TypeError):
                lon = None

        place_name = data.get("name") or data.get("travel_name") or data.get("display_name")
        wikidata_id = extratags.get("wikidata") or data.get("wikidata")
        wikipedia_tag = extratags.get("wikipedia") or data.get("wikipedia")

        # Zero-cost lookup of English Wikipedia title and Wikidata QID when missing from geocoder extratags
        if (not wikidata_id or not re.match(r"^Q\d+$", str(wikidata_id).strip())) and not wikipedia_tag:
            res_title, res_qid = resolve_wikipedia_wikidata(name=place_name, latitude=lat, longitude=lon)
            if res_qid and not wikidata_id:
                wikidata_id = res_qid
            if res_title and not wikipedia_tag:
                wikipedia_tag = f"en:{res_title}"

        photos, editorial_summary = self.wikimedia.resolve_destination_photos(
            extratags=extratags,
            latitude=lat,
            longitude=lon,
            place_name=place_name,
            wikidata_id=wikidata_id,
            wikipedia_tag=wikipedia_tag,
        )

        if editorial_summary:
            data["editorial_summary"] = editorial_summary
        overview = build_destination_overview(
            wikidata_id=wikidata_id,
            wikipedia_tag=wikipedia_tag,
            place_data=data,
            climate_summary=data.get("climate_summary"),
        )
        if not editorial_summary and data.get("editorial_summary"):
            editorial_summary = data["editorial_summary"]

        details: dict[str, Any] = {
            "id": place_id,
            "place_id": place_id,
            "photos": photos,
            "overview": overview,
            "editorial_summary": editorial_summary or "",
            "rating": None,  # NEVER invent
            "user_rating_count": None,
            "user_ratings_total": None,
            "website": extratags.get("website") or extratags.get("contact:website"),
            "phone": extratags.get("phone") or extratags.get("contact:phone"),
            "opening_hours": extratags.get("opening_hours"),
            "wikidata": wikidata_id,
            "wikipedia": wikipedia_tag,
        }

        return details


    # ==================================================
    # Nearby POI Search
    # ==================================================

    def search_nearby(
        self,
        latitude: float,
        longitude: float,
        radius: int = 1500,
    ) -> dict[str, Any]:
        """Fetch nearby places and enrich them with subject-specific Wikimedia photos."""
        try:
            nearby = self.overpass.search_nearby(latitude, longitude, radius=radius).copy()
        except Exception as exc:
            logger.warning("[OSM] Nearby search failed: %s", exc)
            return self.overpass._empty_result("Nearby unavailable")

        deadline = monotonic() + _NEARBY_PHOTO_BUDGET_SECONDS
        pending: dict[_NearbyPhotoKey, tuple[dict[str, Any], list[dict[str, Any]]]] = {}
        for category, items in nearby.items():
            if not isinstance(items, list):
                continue
            public_items = []
            nearby[category] = public_items
            for original in items:
                item = original.copy()
                public_items.append(item)
                extratags = {
                    tag: value for tag, private_key in _NEARBY_WIKIMEDIA_TAGS.items()
                    if (value := item.pop(private_key, None))
                }
                if item.get("photos"):
                    continue
                item["photos"] = []
                try:
                    key = (
                        item["name"],
                        round(float(item["latitude"]), 5),
                        round(float(item["longitude"]), 5),
                    )
                except (KeyError, TypeError, ValueError) as exc:
                    logger.warning("[OSM] Invalid nearby photo lookup for '%s': %s", item.get("name"), exc)
                    continue
                # Overpass exposes several categories under both current and legacy names.
                if key in pending:
                    pending[key][1].append(item)
                else:
                    pending[key] = (extratags, [item])

        futures = {}
        for key, (extratags, items) in pending.items():
            with _NEARBY_PHOTO_CACHE_LOCK:
                cached = _nearby_photo_cache.get(key)
                if cached is not None:
                    _nearby_photo_cache.move_to_end(key)
            if cached is not None:
                self._attach_nearby_photos(items, cached)
                continue
            try:
                future = submit_with_context(_NEARBY_PHOTO_EXECUTOR, self._resolve_nearby_photos, items[0], extratags)
                futures[future] = key
            except RuntimeError as exc:
                logger.warning("[OSM] Could not schedule nearby photo lookup for '%s': %s", key[0], exc)

        done, unfinished = wait(futures, timeout=max(0.0, deadline - monotonic()))
        for future in unfinished:
            future.cancel()
        if unfinished:
            logger.debug("[OSM] Nearby photo budget expired with %d lookups unfinished", len(unfinished))

        for future in done:
            key = futures[future]
            try:
                result = future.result()
            except Exception as exc:
                logger.warning("[OSM] Nearby photo lookup failed for '%s': %s", key[0], exc)
                continue
            with _NEARBY_PHOTO_CACHE_LOCK:
                _nearby_photo_cache[key] = result
                _nearby_photo_cache.move_to_end(key)
                if len(_nearby_photo_cache) > _NEARBY_PHOTO_CACHE_SIZE:
                    _nearby_photo_cache.popitem(last=False)
            self._attach_nearby_photos(pending[key][1], result)

        return nearby

    def _resolve_nearby_photos(self, item: dict[str, Any], extratags: dict[str, Any]) -> _NearbyPhotoResult:
        name = item["name"]
        latitude = float(item["latitude"])
        longitude = float(item["longitude"])
        if not extratags:
            article = self.wikimedia.find_wikipedia_article_near(name, latitude, longitude)
            if article:
                extratags = {"wikipedia": article}

        return self.wikimedia.resolve_destination_photos(
            extratags=extratags,
            latitude=latitude,
            longitude=longitude,
            place_name=name,
            area_fallbacks=False,
            commons_text_search=item.get("category") == "Attraction",
        )

    @staticmethod
    def _attach_nearby_photos(items: list[dict[str, Any]], result: _NearbyPhotoResult) -> None:
        photos, summary = result
        for item in items:
            item["photos"] = [photo.copy() for photo in photos]
            if summary:
                item["editorial_summary"] = summary

    # ==================================================
    # Historical Weather
    # ==================================================

    def get_historical_weather(
        self,
        latitude: float,
        longitude: float,
    ) -> dict[str, Any] | None:
        """
        Fetches 5-year historical weather patterns for the destination from Open-Meteo.
        """
        return self.open_meteo.get_historical_best_months(latitude, longitude)
