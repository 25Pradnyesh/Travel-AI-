import logging
import time
from typing import Any

from engine.app.services.places.base import PlacesProvider
from engine.app.services.places.google_provider import GooglePlacesProvider
from engine.app.services.places.osm_provider import OsmProvider

logger = logging.getLogger(__name__)

# Google errors the next request won't fix (billing off, API disabled, bad or restricted key, quota):
# pause Google instead of paying for a failed call on every lookup.
PAUSING_ERRORS = {
    "API_NOT_ENABLED",
    "INVALID_CREDENTIALS",
    "API_KEY_RESTRICTIONS",
    "BILLING_OR_PROJECT_PERMISSION",
    "QUOTA_OR_RATE_LIMIT",
}
PAUSE_SECONDS = 600
_google_paused_until = 0.0  # module-wide: the health check builds its own provider


def is_open_data_id(place_id: Any) -> bool:
    """Places found through OpenStreetMap or Open-Meteo, as opposed to Google Places."""
    return str(place_id or "").startswith(("osm_", "openmeteo_"))


class AutoPlacesProvider(PlacesProvider):
    """
    Google Places while its key works, OpenStreetMap otherwise.

    With GOOGLE_PLACES_API_KEY set, turning on billing in Google Cloud needs no setting change: until then
    Google answers with a billing error, is paused for PAUSE_SECONDS, and OpenStreetMap answers instead.
    Places without a Google photo get a Wikimedia one.
    """

    def __init__(self):
        self.google = GooglePlacesProvider()
        self.osm = OsmProvider()

    @property
    def name(self) -> str:
        return "google" if self.google_ready() else "osm"

    @property
    def is_available(self) -> bool:
        return self.osm.is_available or self.google_ready()

    @property
    def _places_cache(self) -> dict:
        # The resolver stores each place here before asking for its details; the OSM fallback reads it.
        return self.osm._places_cache

    def get_health(self) -> dict[str, Any]:
        return self.osm.get_health()

    def google_ready(self) -> bool:
        return self.google.is_available and time.monotonic() >= _google_paused_until

    def _note_failure(self, service: Any) -> None:
        global _google_paused_until
        category = (getattr(service, "last_error", None) or {}).get("diagnostic_category")
        if category in PAUSING_ERRORS:
            _google_paused_until = time.monotonic() + PAUSE_SECONDS
            logger.warning("[PLACES] Google Places unavailable (%s); using OpenStreetMap for %d min.", category, PAUSE_SECONDS // 60)

    def search(self, query: str) -> list[dict[str, Any]]:
        if self.google_ready():
            results = self.google.search(query)
            if results:
                return results
            self._note_failure(self.google.search_service)
        return self.osm.search(query)

    def get_details(self, place_id: str, place_data: dict[str, Any] | None = None) -> dict[str, Any] | None:
        details = None
        if not is_open_data_id(place_id) and self.google_ready():
            details = self.google.get_details(place_id, place_data)
            if details is None:
                self._note_failure(self.google.details_service)
        if details and details.get("photos"):
            return details
        fallback = self.osm.get_details(place_id, place_data)
        if not details:
            return fallback
        if fallback and fallback.get("photos"):
            details["photos"] = fallback["photos"]
        return details

    def search_nearby(self, latitude: float, longitude: float, radius: int = 1500) -> dict[str, Any]:
        if self.google_ready():
            nearby = self.google.search_nearby(latitude, longitude, radius=radius)
            if nearby:
                return nearby
        return self.osm.search_nearby(latitude, longitude, radius=radius)

    def get_historical_weather(self, latitude: float, longitude: float) -> dict[str, Any] | None:
        return self.osm.get_historical_weather(latitude, longitude)
