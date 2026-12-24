"""One resolver serves every request: one user's failed search must never show in another user's response."""

import threading
from concurrent.futures import ThreadPoolExecutor
from unittest.mock import MagicMock, patch

from engine.app.pipelines.location_pipeline import LocationPipeline
from engine.app.services.places.base import PlacesProvider


def test_two_failed_searches_at_once_keep_their_own_details():
    provider = MagicMock(spec=PlacesProvider)
    provider.name = "osm"
    provider.is_available = True
    both_searching = threading.Barrier(2, timeout=10)

    def search(query, **_kwargs):
        both_searching.wait()
        raise (RuntimeError if query == "Paris" else ValueError)("down")

    provider.search.side_effect = search
    pipeline = LocationPipeline(places_provider=provider)

    def run(place):
        return pipeline.run(metadata={"caption": place}, request_id=place)

    def generate(metadata, **_kwargs):
        return [metadata["caption"]]

    unresolved = MagicMock(side_effect=lambda **kwargs: MagicMock(model_dump=lambda: kwargs))
    with patch.object(pipeline.resolver.candidates, "generate", side_effect=generate), \
            patch.object(pipeline.resolver, "_generate_query_fallbacks", return_value=[]), \
            patch.object(pipeline.response_builder, "build_unresolved", unresolved), \
            ThreadPoolExecutor(2) as pool:
        paris, bali = pool.map(run, ["Paris", "Bali"])

    assert "Paris" in str(paris) and "RuntimeError" in str(paris)
    assert "Bali" not in str(paris) and "ValueError" not in str(paris)
    assert "Bali" in str(bali) and "ValueError" in str(bali)
    assert "Paris" not in str(bali) and "RuntimeError" not in str(bali)
