"""A place named only in the caption was skipped past the video, then rejected for having one source."""

from unittest.mock import MagicMock, patch

import pytest

from engine.app.pipelines.location_pipeline import LocationPipeline


def _run(tmp_path, statuses, score=70.0):
    video = tmp_path / "reel.mp4"
    video.write_bytes(b"x")
    winner = {
        "score": score,
        "place": {
            "travel_name": "Seongsan Ilchulbong",
            "country": "South Korea",
            "matched_sources": ["caption"],
            "matched_candidate": "seongsan ilchulbong",
        },
    }
    resolved = {"winner": winner, "ranked_places": [winner]}
    checks = [{"verification_status": status, "winner": winner} for status in statuses]
    pipeline = LocationPipeline()
    with patch.object(pipeline.resolver, "resolve", return_value=resolved), \
            patch.object(pipeline.frames, "extract", return_value=[]) as frames, \
            patch.object(pipeline.builder, "build_speech", return_value={"speech_text": ""}), \
            patch.object(pipeline, "verify_if_needed", side_effect=checks), \
            patch.object(pipeline, "build_response", MagicMock(return_value="found")) as build:
        result = pipeline.run(metadata={"caption": "Sunrise at Seongsan Ilchulbong"}, video_path=str(video))
    return result, frames.called, build


@pytest.mark.parametrize(("status", "score"), [("FAILED", 70.0), ("SKIPPED", 85.0)])
def test_unconfirmed_caption_place_gets_its_video_read(tmp_path, status, score):
    result, video_read, build = _run(tmp_path, [status, status], score)
    assert video_read
    assert result == "found"
    assert build.call_args.kwargs["stage"] == "multimodal"


def test_confirmed_caption_place_still_skips_the_video(tmp_path):
    result, video_read, build = _run(tmp_path, ["VERIFIED"])
    assert not video_read
    assert result == "found"
    assert build.call_args.kwargs["stage"] == "caption"
