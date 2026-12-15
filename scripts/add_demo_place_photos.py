"""Give every demo suggested place its own Wikipedia lead photo.

Reads mobile/lib/fixtures/demo-scenarios.json and, for each nearby place without photos,
takes the English Wikipedia article's lead image through the engine's Wikimedia client
(Commons license whitelist + relevance guard), then writes the file back.

Usage (APP_CONTACT is required by the Wikimedia User-Agent policy):
    APP_CONTACT=you@example.com PYTHONPATH=".;engine" .venv/Scripts/python.exe scripts/add_demo_place_photos.py [--dry-run]
"""

import json
import re
import sys
import urllib.parse
from pathlib import Path

from engine.app.services.places.wikimedia_client import WikimediaClient, haversine_km

FIXTURE = Path(__file__).resolve().parents[1] / "mobile/lib/fixtures/demo-scenarios.json"
MAX_ARTICLE_DISTANCE_KM = 5.0  # the article must be about this place, not a namesake elsewhere


def lead_photo(client: WikimediaClient, place: dict) -> dict | None:
    name, lat, lon = place["name"], place.get("latitude"), place.get("longitude")
    summary = client.get_wikipedia_summary(f"en:{name}")
    if not summary:
        return None
    coords = summary.get("coordinates") or {}
    if lat is not None and coords.get("lat") is not None:
        if haversine_km(lat, lon, coords["lat"], coords["lon"]) > MAX_ARTICLE_DISTANCE_KM:
            print(f"  skip {name}: article is about a different location")
            return None
    image = summary.get("originalimage") or summary.get("thumbnail") or {}
    source = image.get("source", "").split("?")[0]
    if not source:
        return None
    file_name = source.rsplit("/", 1)[-1]
    if re.match(r"^\d+px-", file_name):
        file_name = file_name.split("-", 1)[1]
    info = client.get_image_info(
        urllib.parse.unquote(file_name),
        destination_coords=(lat, lon) if lat is not None else None,
        place_name=name,
    )
    if info:
        info["photo_tier"] = "wikipedia_lead_image"
    return info


def main() -> int:
    dry_run = "--dry-run" in sys.argv
    data = json.loads(FIXTURE.read_text(encoding="utf-8"))
    client = WikimediaClient()
    missing = 0
    for scenario in data.values():
        for place in scenario["data"].get("nearby_places", []):
            if place.get("photos"):
                continue
            photo = lead_photo(client, place)
            if photo:
                place["photos"] = [photo]
                print(f"  {place['name']}: {photo['file_title']} ({photo.get('license')})")
            else:
                missing += 1
                print(f"  {place['name']}: no licensed Wikipedia photo")
    if not dry_run:
        FIXTURE.write_text(json.dumps(data, ensure_ascii=False, indent=2), encoding="utf-8")
    print(f"done; {missing} place(s) still without a photo")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
