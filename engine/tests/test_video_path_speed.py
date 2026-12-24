"""The video path (caption names only a country, so frames and speech run) wasted time:
a repeat lookup when frames and speech added no words, and two Gemini calls run back to back."""

import threading
import time
from unittest.mock import MagicMock, patch

from engine.app.pipelines.location_pipeline import LocationPipeline
from engine.app.services.gemini.gemini_verifier import GeminiVerifier

AUSTRIA = {"place": {"travel_name": "Austria", "country": "Austria", "primary_type": "country"}, "score": 97.3}


def _run_video_reel(tmp_path, speech_text):
    video = tmp_path / "reel.mp4"
    video.write_bytes(b"x")
    pipeline = LocationPipeline()
    resolve = MagicMock(return_value={"winner": AUSTRIA, "ranked_places": [AUSTRIA]})
    with patch.object(pipeline.resolver, "resolve", resolve), \
            patch.object(pipeline.frames, "extract", return_value=[]), \
            patch.object(pipeline.builder, "build_speech", return_value={"speech_text": speech_text}), \
            patch.object(pipeline, "verify_if_needed", return_value=None), \
            patch.object(pipeline, "_is_credible_destination", return_value=False):
        pipeline.run(metadata={"caption": "Skiing #zellamsee Austria"}, video_path=str(video))
    return resolve


def test_no_new_words_means_no_repeat_lookup(tmp_path):
    assert _run_video_reel(tmp_path, speech_text="").call_count == 1


def test_spoken_place_reaches_the_lookup(tmp_path):
    resolve = _run_video_reel(tmp_path, speech_text="We spent a week in Hallstatt")
    assert resolve.call_count == 2
    second_evidence = resolve.call_args_list[1].args[0]
    assert second_evidence["speech_text"] == "We spent a week in Hallstatt"
    assert "Hallstatt" in second_evidence["combined_text"]


def test_gemini_text_and_vision_checks_run_side_by_side(tmp_path):
    frame = tmp_path / "frame.jpg"
    frame.write_bytes(b"x")
    verifier = GeminiVerifier()
    verifier.text_model = MagicMock(available=True)
    verifier.vision_model = MagicMock(available=True)
    both_running = threading.Barrier(2, timeout=5)

    def slow(*_args, **_kwargs):
        both_running.wait()  # raises BrokenBarrierError if the other call never starts alongside
        time.sleep(0.2)
        return None

    verifier.text_model.verify_location.side_effect = slow
    verifier.vision_model.verify.side_effect = slow
    places = [AUSTRIA, {"place": {"travel_name": "Austria, Mexico", "country": "Mexico"}, "score": 11.0}]
    with patch("engine.app.services.gemini.gemini_counter.gemini_counter.is_quota_exhausted", return_value=False):
        result = verifier.verify(evidence={"caption": "Skiing Austria"}, ranked_places=places, image_path=str(frame))

    assert verifier.text_model.verify_location.call_count == 1
    assert verifier.vision_model.verify.call_count == 1
    assert not both_running.broken
    assert result["winner"] is not None


def test_models_warm_in_the_background_in_production_only():
    import importlib
    import os

    import engine.app.main as main
    from engine.app.services.ocr import ocr_service
    from engine.app.services.speech import speech_service

    loads = []
    with patch.object(ocr_service, "get_ocr_reader", lambda: loads.append("ocr")), \
            patch.object(speech_service, "get_whisper_model", lambda: loads.append("whisper")), \
            patch.dict(os.environ, {"ENVIRONMENT": "production", "APP_CONTACT": "ops@example.com"}), \
            patch("threading.Thread.start", lambda self: self.run()):
        importlib.reload(main)
    importlib.reload(main)  # back to the test environment's app
    assert loads == ["ocr", "whisper"]
