import concurrent.futures
import copy
import logging
import math
import os
import threading

import requests

from engine.app.services.maps.places_diagnostics import (
    log_places_diagnostic_error,
    sanitize_secret,
)
from engine.observability.context import submit_with_context

logger = logging.getLogger(__name__)

_nearby_cache: dict[tuple, dict] = {}
_nearby_cache_lock = threading.Lock()
MAX_NEARBY_CACHE_SIZE = 256


def clear_nearby_cache():
    """Clears the in-memory nearby places cache."""
    with _nearby_cache_lock:
        _nearby_cache.clear()


# ==========================================================
# Travel AI Categories
# ==========================================================

TRAVEL_CATEGORIES = {

    "must_visit": [

        "tourist_attraction",

        "historical_landmark",

        "monument",

        "museum",

    ],

    "food": [

        "restaurant",

        "cafe",

        "bakery",

    ],

    "stay": [

        "lodging",

    ],

    "transport": [

        "airport",

        "train_station",

        "bus_station",

    ],

    "shopping": [

        "shopping_mall",

        "market",

    ],

    "nature": [

        "park",

    ],

}


# ==========================================================
# Supported Google Types
# (Prevents invalid API requests)
# ==========================================================

SUPPORTED_PLACE_TYPES = {

    "airport",

    "bakery",

    "bus_station",

    "cafe",

    "historical_landmark",

    "lodging",

    "market",

    "monument",

    "museum",

    "park",

    "restaurant",

    "shopping_mall",

    "tourist_attraction",

    "train_station",

}


class NearbySearchService:

    def __init__(self):

        raw_key = os.getenv(
            "GOOGLE_PLACES_API_KEY"
        )
        self.api_key = raw_key.strip() if raw_key else None

        self.url = (
            "https://places.googleapis.com/v1/places:searchNearby"
        )

        self.radius = 10000

        self.max_results = 5

        self.timeout = 15

        # --------------------------------------------------

        # Request everything useful in ONE API call

        # --------------------------------------------------

        self.field_mask = ",".join(

            [

                "places.id",

                "places.displayName",

                "places.formattedAddress",

                "places.location",

                "places.primaryType",

                "places.types",

                "places.rating",

                "places.userRatingCount",

                "places.googleMapsUri",

                "places.editorialSummary",

                "places.photos",

                "places.currentOpeningHours",

                "places.priceLevel",

                "places.websiteUri",

            ]

        )

    @classmethod
    def clear_cache(cls):
        clear_nearby_cache()

    # ==========================================================
    # Distance (Haversine)
    # ==========================================================

    def distance_km(

        self,

        lat1,

        lon1,

        lat2,

        lon2,

    ):

        if None in (

            lat1,

            lon1,

            lat2,

            lon2,

        ):

            return None

        r = 6371

        d_lat = math.radians(

            lat2 - lat1

        )

        d_lon = math.radians(

            lon2 - lon1

        )

        a = (

            math.sin(d_lat / 2) ** 2

            +

            math.cos(

                math.radians(lat1)

            )

            *

            math.cos(

                math.radians(lat2)

            )

            *

            math.sin(d_lon / 2) ** 2

        )

        return round(

            r * 2 * math.atan2(

                math.sqrt(a),

                math.sqrt(1 - a),

            ),

            2,

        )

    # ==========================================================
    # Normalize Google Response
    # ==========================================================

    def normalize_place(

        self,

        place,

        latitude,

        longitude,

    ):

        location_obj = place.get(
            "location"
        )
        location = location_obj if isinstance(location_obj, dict) else {}

        raw_photos = place.get("photos")
        photos = raw_photos if isinstance(raw_photos, list) else []

        raw_opening = place.get("currentOpeningHours")
        opening = raw_opening if isinstance(raw_opening, dict) else {}

        display_obj = place.get("displayName")
        display_name = ""
        if isinstance(display_obj, dict):
            display_name = str(display_obj.get("text") or "").strip()

        editorial_obj = place.get("editorialSummary")
        editorial_summary = ""
        if isinstance(editorial_obj, dict):
            editorial_summary = str(editorial_obj.get("text") or "").strip()

        photo_ref = None
        if photos and isinstance(photos[0], dict):
            photo_ref = photos[0].get("name")

        raw_types = place.get("types")
        types = [str(t) for t in raw_types if t] if isinstance(raw_types, list) else []

        raw_weekday = opening.get("weekdayDescriptions")
        opening_hours = [str(d) for d in raw_weekday if d] if isinstance(raw_weekday, list) else []

        lat = location.get("latitude")
        lng = location.get("longitude")

        return {
            "id": place.get("id"),
            "name": display_name,
            "address": str(place.get("formattedAddress") or ""),
            "latitude": lat,
            "longitude": lng,
            "distance_km": self.distance_km(
                latitude,
                longitude,
                lat,
                lng,
            ),
            "primary_type": str(place.get("primaryType") or ""),
            "types": types,
            "rating": float(place.get("rating") or 0.0),
            "user_rating_count": int(place.get("userRatingCount") or 0),
            "google_maps_url": str(place.get("googleMapsUri") or ""),
            "website": str(place.get("websiteUri") or ""),
            "editorial_summary": editorial_summary,
            "opening_hours": opening_hours,
            "open_now": opening.get("openNow"),
            "price_level": str(place.get("priceLevel") or ""),
            "photo_reference": photo_ref,
        }


    # ==========================================================
    # Search One Google Place Type
    # ==========================================================

    def search_single_type(

        self,

        latitude: float,

        longitude: float,

        place_type: str,

    ):

        # --------------------------------------------------
        # Ignore unsupported types
        # --------------------------------------------------

        if place_type not in SUPPORTED_PLACE_TYPES:

            print(
                f"[WARN] Unsupported Google Place Type: {place_type}"
            )

            return []

        headers = {

            "Content-Type": "application/json",

            "X-Goog-Api-Key": self.api_key,

            "X-Goog-FieldMask": self.field_mask,

        }

        body = {

            "includedTypes": [

                place_type,

            ],

            "maxResultCount": self.max_results,

            "locationRestriction": {

                "circle": {

                    "center": {

                        "latitude": latitude,

                        "longitude": longitude,

                    },

                    "radius": self.radius,

                }

            },

        }

        print(
            f"[NEARBY] Searching Google Places -> {place_type}"
        )

        try:

            response = requests.post(

                self.url,

                headers=headers,

                json=body,

                timeout=self.timeout,

            )

        except requests.RequestException as e:
            err_resp = getattr(e, "response", None)
            if err_resp is not None:
                log_places_diagnostic_error(
                    service_name=f"NearbySearchService.{place_type}",
                    response=err_resp,
                    secret=self.api_key,
                    service_logger=logger,
                )
            else:
                status_code = "network_error"
                clean_err = sanitize_secret(str(e), self.api_key)
                logger.error(f"[ERROR] Nearby Search Network Error ({place_type}): %s", clean_err)
                print(
                    f"[ERROR] Nearby Search Network Error ({place_type}): {type(e).__name__} (status: {status_code})"
                )
            return []
        except Exception as e:
            logger.error(f"[ERROR] Nearby Search Error ({place_type}): %s", type(e).__name__)
            print(
                f"[ERROR] Nearby Search Error ({place_type}): {type(e).__name__}"
            )
            return []

        # --------------------------------------------------
        # API Error
        # --------------------------------------------------

        if not response.ok:
            log_places_diagnostic_error(
                service_name=f"NearbySearchService.{place_type}",
                response=response,
                secret=self.api_key,
                service_logger=logger,
            )
            return []

        data = response.json()

        places = data.get(

            "places",

            [],

        )

        normalized = []

        seen = set()

        for place in places:

            place_id = place.get(

                "id",

            )

            if not place_id:

                continue

            if place_id in seen:

                continue

            seen.add(

                place_id,

            )

            normalized.append(

                self.normalize_place(

                    place,

                    latitude,

                    longitude,

                )

            )

        # --------------------------------------------------
        # Highest Rated First
        # --------------------------------------------------

        normalized.sort(

            key=lambda x: (

                x.get(

                    "rating",

                    0,

                ),

                x.get(

                    "user_rating_count",

                    0,

                ),

            ),

            reverse=True,

        )

        print(

            f"   - Found {len(normalized)} place(s)"

        )

        return normalized

    # ==========================================================
    # Search One Travel Category
    # ==========================================================

    def search_category(
        self,
        latitude: float,
        longitude: float,
        category: str,
        place_types: list[str],
    ):
        print(f"\n[NEARBY] Category : {category}")

        if not place_types:
            return []

        # Bounded concurrency across place types within this category
        type_results = []
        if len(place_types) <= 1:
            for place_type in place_types:
                type_results.append(
                    self.search_single_type(
                        latitude,
                        longitude,
                        place_type,
                    )
                )
        else:
            with concurrent.futures.ThreadPoolExecutor(
                max_workers=min(4, len(place_types))
            ) as executor:
                future_to_type = {
                    submit_with_context(
                        executor,
                        self.search_single_type,
                        latitude,
                        longitude,
                        pt,
                    ): pt
                    for pt in place_types
                }
                results_by_type = {}
                for future in concurrent.futures.as_completed(future_to_type):
                    pt = future_to_type[future]
                    try:
                        results_by_type[pt] = future.result()
                    except Exception as exc:
                        print(f"[ERROR] Error searching place type '{pt}': {exc}")
                        results_by_type[pt] = []

                # Preserve deterministic place_types order
                for pt in place_types:
                    type_results.append(results_by_type.get(pt, []))

        merged = []
        seen = set()

        for results in type_results:
            for place in results:
                place_id = place.get("id")
                if not place_id or place_id in seen:
                    continue
                seen.add(place_id)
                place["travel_category"] = category
                merged.append(place)

        # --------------------------------------------------
        # Best first
        # --------------------------------------------------

        merged.sort(

            key=lambda place: (

                place.get(

                    "rating",

                    0,

                ),

                place.get(

                    "user_rating_count",

                    0,

                ),

                -(

                    place.get(

                        "distance_km",

                        9999,

                    )

                    or

                    9999

                ),

            ),

            reverse=True,

        )

        return merged

    # ==========================================================
    # Remove Duplicates Across Categories
    # ==========================================================

    def deduplicate(

        self,

        nearby: dict,

    ):

        global_seen = set()

        cleaned = {}

        for category, places in nearby.items():

            cleaned[category] = []

            for place in places:

                place_id = place["id"]

                if place_id in global_seen:

                    continue

                global_seen.add(

                    place_id,

                )

                cleaned[category].append(

                    place,

                )

        return cleaned

    # ==========================================================
    # Statistics
    # ==========================================================

    def build_statistics(

        self,

        nearby,

    ):

        total = 0

        for places in nearby.values():

            total += len(

                places,

            )

        return {

            "categories": len(

                nearby,

            ),

            "places_found": total,

        }

    # ==========================================================
    # Search Everything
    # ==========================================================

    def search(

        self,

        latitude: float,

        longitude: float,

    ):

        if latitude is None or longitude is None:

            return {

                "statistics": {},

                "must_visit": [],

                "food": [],

                "stay": [],

                "transport": [],

                "shopping": [],

                "nature": [],

            }

        cache_key = (round(float(latitude), 3), round(float(longitude), 3))
        with _nearby_cache_lock:
            if cache_key in _nearby_cache:
                return copy.deepcopy(_nearby_cache[cache_key])

        print(

            "\n"

            "=============================================\n"

            "        TRAVEL AI - NEARBY SEARCH\n"

            "=============================================\n"

        )

        nearby = {}

        # --------------------------------------------------
        # Search Travel Categories Concurrently
        # --------------------------------------------------
        category_results = {}
        with concurrent.futures.ThreadPoolExecutor(max_workers=6) as executor:
            future_to_cat = {
                submit_with_context(
                    executor,
                    self.search_category,
                    latitude,
                    longitude,
                    cat,
                    ptypes,
                ): cat
                for cat, ptypes in TRAVEL_CATEGORIES.items()
            }
            for future in concurrent.futures.as_completed(future_to_cat):
                cat = future_to_cat[future]
                try:
                    category_results[cat] = future.result()
                except Exception as exc:
                    print(f"[ERROR] Error searching category '{cat}': {exc}")
                    category_results[cat] = []

        # Preserve exact TRAVEL_CATEGORIES order
        for category in TRAVEL_CATEGORIES:
            nearby[category] = category_results.get(category, [])
            print(
                f" - {category:<15}"
                f"{len(nearby[category])} place(s)"
            )

        # --------------------------------------------------
        # Global Duplicate Removal
        # --------------------------------------------------

        nearby = self.deduplicate(

            nearby,

        )

        # --------------------------------------------------
        # Trim Results
        # --------------------------------------------------

        for category in nearby:

            nearby[category] = nearby[category][

                : self.max_results

            ]

        # --------------------------------------------------
        # Statistics
        # --------------------------------------------------

        statistics = self.build_statistics(

            nearby,

        )

        print(

            "\n============================================="

        )

        print(

            f"Categories     : {statistics['categories']}"

        )

        print(

            f"Places Found   : {statistics['places_found']}"

        )

        print(

            "=============================================\n"

        )

        # --------------------------------------------------
        # Final Payload
        # --------------------------------------------------

        result_payload = {

            "statistics": statistics,

            "must_visit": nearby.get(

                "must_visit",

                [],

            ),

            "food": nearby.get(

                "food",

                [],

            ),

            "stay": nearby.get(

                "stay",

                [],

            ),

            "transport": nearby.get(

                "transport",

                [],

            ),

            "shopping": nearby.get(

                "shopping",

                [],

            ),

            "nature": nearby.get(

                "nature",

                [],

            ),

        }

        with _nearby_cache_lock:
            if len(_nearby_cache) >= MAX_NEARBY_CACHE_SIZE:
                _nearby_cache.pop(next(iter(_nearby_cache)))
            _nearby_cache[cache_key] = copy.deepcopy(result_payload)

        return result_payload

