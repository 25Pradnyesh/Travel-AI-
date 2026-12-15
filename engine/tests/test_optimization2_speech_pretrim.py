"""
Optimization #2 Regression Tests:
Whisper 25-second FFmpeg audio pre-trimming in SpeechService.
"""

from pathlib import Path
import subprocess
import tempfile
import unittest
from unittest.mock import MagicMock, patch

import numpy as np

from engine.app.services.speech.speech_aggregator import SpeechAggregator
from engine.app.services.speech.speech_cleaner import SpeechCleaner
from engine.app.services.speech.speech_service import (
    MAX_AUDIO_SECONDS,
    SpeechService,
    WHISPER_SAMPLE_RATE,
)


class TestSpeechAudioPreTrimming(unittest.TestCase):

    def test_ffmpeg_command_flags_and_float32_mono_16khz_output(self):
        """Verifies FFmpeg uses 25s limit, mono 16kHz, shell=False, and float32 normalized output."""
        svc = SpeechService()
        # 1 second of 16kHz int16 sine/ramp samples
        pcm_int16 = np.array([0, 16384, -16384, 32767, -32768] * 3200, dtype=np.int16)
        fake_proc = MagicMock(returncode=0, stdout=pcm_int16.tobytes(), stderr=b"")

        with patch("engine.app.services.speech.speech_service.subprocess.run", return_value=fake_proc) as mock_run:
            audio = svc._extract_audio_array("dummy_video.mp4")

        mock_run.assert_called_once()
        cmd = mock_run.call_args[0][0]
        kwargs = mock_run.call_args[1]
        self.assertEqual(cmd[0], "ffmpeg")
        self.assertIn("-t", cmd)
        self.assertEqual(cmd[cmd.index("-t") + 1], str(MAX_AUDIO_SECONDS))
        self.assertIn("-ac", cmd)
        self.assertEqual(cmd[cmd.index("-ac") + 1], "1")
        self.assertIn("-ar", cmd)
        self.assertEqual(cmd[cmd.index("-ar") + 1], str(WHISPER_SAMPLE_RATE))
        self.assertIn("-map", cmd)
        self.assertEqual(cmd[cmd.index("-map") + 1], "0:a:0?")
        self.assertFalse(kwargs.get("shell", True))
        self.assertTrue(kwargs.get("capture_output"))
        self.assertGreater(kwargs.get("timeout", 0), 0)

        self.assertIsInstance(audio, np.ndarray)
        self.assertEqual(audio.dtype, np.float32)
        self.assertEqual(audio.ndim, 1)
        self.assertEqual(audio.size, pcm_int16.size)
        self.assertTrue(np.all(np.isfinite(audio)))
        self.assertAlmostEqual(float(audio[1]), 0.5, places=5)
        self.assertAlmostEqual(float(audio[2]), -0.5, places=5)
        self.assertAlmostEqual(float(audio[4]), -1.0, places=5)
        self.assertTrue(audio.flags.writeable)

    def test_max_25_second_sample_cap_enforced(self):
        """Even if FFmpeg outputs slightly over 25s of samples, output is capped at 25s."""
        svc = SpeechService()
        over_samples = int((MAX_AUDIO_SECONDS + 1.0) * WHISPER_SAMPLE_RATE)
        pcm_int16 = np.zeros(over_samples, dtype=np.int16)
        fake_proc = MagicMock(returncode=0, stdout=pcm_int16.tobytes(), stderr=b"")

        with patch("engine.app.services.speech.speech_service.subprocess.run", return_value=fake_proc):
            audio = svc._extract_audio_array("long_video.mp4")

        self.assertIsNotNone(audio)
        self.assertEqual(audio.size, int(MAX_AUDIO_SECONDS * WHISPER_SAMPLE_RATE))

    def test_short_video_preserves_actual_length(self):
        """Videos shorter than 25s retain their exact sample count without padding."""
        svc = SpeechService()
        short_samples = 8 * WHISPER_SAMPLE_RATE
        pcm_int16 = np.ones(short_samples, dtype=np.int16) * 1000
        fake_proc = MagicMock(returncode=0, stdout=pcm_int16.tobytes(), stderr=b"")

        with patch("engine.app.services.speech.speech_service.subprocess.run", return_value=fake_proc):
            audio = svc._extract_audio_array("short_video.mp4")

        self.assertIsNotNone(audio)
        self.assertEqual(audio.size, short_samples)

    def test_missing_audio_stream_returns_empty_without_calling_whisper(self):
        """Missing audio stream returns empty transcript dict and never invokes Whisper."""
        svc = SpeechService()
        fake_proc = MagicMock(
            returncode=1,
            stdout=b"",
            stderr=b"[out#0/s16le] Output file does not contain any stream\n",
        )
        mock_model = MagicMock()

        with patch("engine.app.services.speech.speech_service.subprocess.run", return_value=fake_proc), \
             patch("engine.app.services.speech.speech_service.get_whisper_model", return_value=mock_model):
            res = svc.extract("no_audio.mp4", language="en")

        mock_model.transcribe.assert_not_called()
        self.assertEqual(
            res,
            {
                "text": "",
                "segments": [],
                "language": "en",
                "confidence": 0.0,
                "segment_count": 0,
            },
        )

    def test_empty_stdout_returns_empty_without_calling_whisper(self):
        """Empty FFmpeg stdout returns empty transcript representation without invoking Whisper."""
        svc = SpeechService()
        fake_proc = MagicMock(returncode=0, stdout=b"", stderr=b"")
        mock_model = MagicMock()

        with patch("engine.app.services.speech.speech_service.subprocess.run", return_value=fake_proc), \
             patch("engine.app.services.speech.speech_service.get_whisper_model", return_value=mock_model):
            res = svc.extract("empty_audio.mp4")

        mock_model.transcribe.assert_not_called()
        self.assertEqual(res["text"], "")
        self.assertEqual(res["segments"], [])
        self.assertEqual(res["segment_count"], 0)
        self.assertEqual(res["language"], "unknown")

    def test_genuine_ffmpeg_error_not_masked_as_missing_audio(self):
        """Non-zero FFmpeg exit for missing/corrupt input must raise RuntimeError."""
        svc = SpeechService()
        fake_proc = MagicMock(
            returncode=1,
            stdout=b"",
            stderr=b"Error opening input: No such file or directory",
        )

        with patch("engine.app.services.speech.speech_service.subprocess.run", return_value=fake_proc):
            with self.assertRaises(RuntimeError) as ctx:
                svc.extract("missing_file.mp4")

        self.assertIn("FFmpeg audio extraction failed", str(ctx.exception))

    def test_ffmpeg_timeout_raises_runtime_error(self):
        """FFmpeg timeout must raise RuntimeError cleanly."""
        svc = SpeechService()
        with patch(
            "engine.app.services.speech.speech_service.subprocess.run",
            side_effect=subprocess.TimeoutExpired(cmd=["ffmpeg"], timeout=15.0),
        ):
            with self.assertRaises(RuntimeError) as ctx:
                svc.extract("hanging_video.mp4")

        self.assertIn("timed out", str(ctx.exception).lower())

    def test_invalid_single_byte_ffmpeg_output_returns_none(self):
        """Malformed 1-byte output cannot form an int16 sample and safely returns None."""
        svc = SpeechService()
        fake_proc = MagicMock(returncode=0, stdout=b"\x01", stderr=b"")
        with patch("engine.app.services.speech.speech_service.subprocess.run", return_value=fake_proc):
            self.assertIsNone(svc._extract_audio_array("weird.mp4"))

    def test_whisper_receives_numpy_array_and_preserves_kwargs_and_cleaning(self):
        """Whisper.transcribe receives float32 ndarray (never video_path) and downstream cleaning/aggregation work identically."""
        svc = SpeechService()
        pcm = (np.sin(np.linspace(0, 100, WHISPER_SAMPLE_RATE)) * 10000).astype(np.int16)
        fake_proc = MagicMock(returncode=0, stdout=pcm.tobytes(), stderr=b"")

        mock_model = MagicMock()
        mock_model.transcribe.return_value = {
            "language": "en",
            "segments": [
                {"id": 0, "start": 0.5, "end": 3.2, "text": " Hey guys welcome to Lake Como ", "avg_logprob": -0.1},
                {"id": 1, "start": 26.0, "end": 28.0, "text": " should be filtered ", "avg_logprob": -0.1},
            ],
        }

        with patch("engine.app.services.speech.speech_service.subprocess.run", return_value=fake_proc), \
             patch("engine.app.services.speech.speech_service.get_whisper_model", return_value=mock_model):
            raw = svc.extract("some_reel.mp4", language="en")

        mock_model.transcribe.assert_called_once()
        pos_arg = mock_model.transcribe.call_args[0][0]
        kw = mock_model.transcribe.call_args[1]
        self.assertIsInstance(pos_arg, np.ndarray)
        self.assertEqual(pos_arg.dtype, np.float32)
        self.assertEqual(kw, {"fp16": False, "verbose": False, "language": "en"})

        self.assertEqual(raw["segment_count"], 1)
        self.assertEqual(raw["segments"][0]["start"], 0.5)
        self.assertEqual(raw["segments"][0]["end"], 3.2)

        cleaned = SpeechCleaner().clean_segments(raw["segments"])
        aggregated = SpeechAggregator().aggregate(cleaned)
        self.assertIn("lake como", aggregated["text"])

    def test_real_ffmpeg_integration_sample_and_synthetic_no_audio_and_silent(self):
        """Integration check with real FFmpeg on sample.mp4, synthetic no-audio MP4, and synthetic silent MP4."""
        svc = SpeechService()
        sample_path = Path("engine/assets/sample.mp4")
        if sample_path.exists():
            audio = svc._extract_audio_array(str(sample_path))
            self.assertIsNotNone(audio)
            self.assertEqual(audio.dtype, np.float32)
            # sample.mp4 is ~37.2s, so pre-trim must cap at exactly 25s (400,000 samples)
            self.assertEqual(audio.size, int(MAX_AUDIO_SECONDS * WHISPER_SAMPLE_RATE))
            self.assertTrue(np.all(np.isfinite(audio)))

        with tempfile.TemporaryDirectory() as td:
            no_aud = Path(td) / "no_audio.mp4"
            silent_aud = Path(td) / "silent.mp4"
            subprocess.run(
                ["ffmpeg", "-y", "-v", "error", "-f", "lavfi", "-i", "color=c=black:s=64x64:d=2", "-c:v", "libx264", str(no_aud)],
                check=True,
            )
            subprocess.run(
                ["ffmpeg", "-y", "-v", "error", "-f", "lavfi", "-i", "color=c=black:s=64x64:d=2", "-f", "lavfi", "-i", "anullsrc=r=16000:cl=mono", "-t", "2", "-c:v", "libx264", "-c:a", "aac", str(silent_aud)],
                check=True,
            )

            self.assertIsNone(svc._extract_audio_array(str(no_aud)))
            silent_arr = svc._extract_audio_array(str(silent_aud))
            self.assertIsNotNone(silent_arr)
            self.assertEqual(silent_arr.dtype, np.float32)
            self.assertGreater(silent_arr.size, 0)
            self.assertLessEqual(float(np.max(np.abs(silent_arr))), 1e-4)


if __name__ == "__main__":
    unittest.main()
