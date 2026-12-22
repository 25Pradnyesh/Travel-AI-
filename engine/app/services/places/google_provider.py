import logging
import os
from typing import Any

from engine.app.services.maps.google_place_details_service import GooglePlaceDetailsService
from engine.app.services.maps.google_places_service import GooglePlacesService
from engine.app.services.maps.nearby_search_service import NearbySearchService
from engine.app.services.places.base import PlacesProvider

logger = logging.getLogger(__name__)


def google_places_enabled() -> bool:
    """On whenever GOOGLE_PLACES_API_KEY is set, unless GOOGLE_PLACES_ENABLED says false."""
    has_key = bool(os.getenv("GOOGLE_PLACES_API_KEY", "").strip())
    return has_key and os.getenv("GOOGLE_PLACES_ENABLED", "auto").strip().lower() not in ("false", "0", "no")


class GooglePlacesProvider(PlacesProvider):
    """
    Google Places API provider wrapper.
    Disabled without GOOGLE_PLACES_API_KEY, or with GOOGLE_PLACES_ENABLED=false.
    """

    def __init__(self):
        self.search_service = GooglePlacesService()
        self.details_service = GooglePlaceDetailsService()
        self.nearby_service = NearbySearchService()

    @property
    def name(self) -> str:
        return "google"

    @property
    def is_available(self) -> bool:
        return google_places_enabled()

    def search(self, query: str) -> list[dict[str, Any]]:
        if not self.is_available:
            logger.info("[GOOGLE_PLACES] Google Places provider disabled; search skipped.")
            return []
        return self.search_service.search(query)

    def get_details(self, place_id: str, place_data: dict[str, Any] | None = None) -> dict[str, Any] | None:
        if not self.is_available:
            return None
        return self.details_service.get_details(place_id)

    def search_nearby(
        self,
        latitude: float,
        longitude: float,
        radius: int = 1500,
    ) -> dict[str, Any]:
        if not self.is_available:
            return {}
        return self.nearby_service.search(latitude, longitude, radius=radius)
