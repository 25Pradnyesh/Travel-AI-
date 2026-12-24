import logging
import os
import subprocess
import threading
from typing import Any

import numpy as np

logger = logging.getLogger(__name__)

MAX_AUDIO_SECONDS = 25.0
WHISPER_SAMPLE_RATE = 16000
DEFAULT_FFMPEG_TIMEOUT_SECONDS = 15.0

_model_lock = threading.Lock()
# Whisper's decoder installs per-call forward hooks/kv-cache on the shared model: not thread-safe.
_inference_lock = threading.Lock()
_whisper_model: Any = None


def get_whisper_model() -> Any:
    """
    Lazy-loads the Whisper model on first invocation to prevent
    slow server startup and high initial memory overhead.
    Uses 'base' (or 'tiny') model for rapid inference.
    """
    global _whisper_model
    if _whisper_model is None:
        with _model_lock:
            if _whisper_model is None:
                import os
                import whisper
                model_name = os.getenv("WHISPER_MODEL", "base")
                logger.info("[WHISPER] Loading Whisper '%s' model on-demand...", model_name)
                _whisper_model = whisper.load_model(model_name)
                logger.info("[WHISPER] ✅ Whisper model loaded successfully.")
    return _whisper_model


class SpeechService:

    def __init__(self):
        pass

    @property
    def model(self):
        return get_whisper_model()

    # ==================================================
    # Audio Preprocessing (First 25s via FFmpeg)
    # ==================================================

    def _extract_audio_array(
        self,
        video_path: str,
        max_seconds: float = MAX_AUDIO_SECONDS,
    ) -> np.ndarray | None:
        """
        Extracts up to `max_seconds` of mono 16kHz float32 PCM audio directly from
        `video_path` via FFmpeg pipe, matching Whisper's waveform normalization.
        Returns None when the media container has no audio stream or zero samples;
        raises RuntimeError on FFmpeg errors, timeouts, or invalid sample data.
        """
        timeout_sec = float(os.getenv("FFMPEG_AUDIO_TIMEOUT_SECONDS", str(DEFAULT_FFMPEG_TIMEOUT_SECONDS)))
        cmd = [
            "ffmpeg",
            "-nostdin",
            "-v",
            "error",
            "-threads",
            "0",
            "-i",
            str(video_path),
            "-t",
            str(max_seconds),
            "-map",
            "0:a:0?",
            "-f",
            "s16le",
            "-acodec",
            "pcm_s16le",
            "-ac",
            "1",
            "-ar",
            str(WHISPER_SAMPLE_RATE),
            "pipe:1",
        ]

        try:
            proc = subprocess.run(
                cmd,
                capture_output=True,
                shell=False,
                timeout=timeout_sec,
            )
        except subprocess.TimeoutExpired as exc:
            raise RuntimeError(f"FFmpeg audio extraction timed out after {timeout_sec}s") from exc

        stderr_text = (proc.stderr or b"").decode("utf-8", errors="replace").strip()
        if proc.returncode != 0:
            lowered_err = stderr_text.lower()
            if (
                not proc.stdout
                and (
                    "does not contain any stream" in lowered_err
                    or "matches no streams" in lowered_err
                )
            ):
                logger.info("[WHISPER] No audio stream found in media; returning empty transcript.")
                return None
            raise RuntimeError(
                f"FFmpeg audio extraction failed (exit {proc.returncode}): {stderr_text or 'unknown error'}"
            )

        raw_bytes = proc.stdout or b""
        if not raw_bytes:
            return None

        # Ensure even byte count for int16 PCM samples
        aligned_len = len(raw_bytes) - (len(raw_bytes) % 2)
        if aligned_len <= 0:
            return None

        audio = np.frombuffer(raw_bytes[:aligned_len], dtype=np.int16).flatten().astype(np.float32) / 32768.0
        if audio.size == 0:
            return None

        if not np.all(np.isfinite(audio)):
            raise RuntimeError("Extracted audio waveform contains non-finite values.")

        max_samples = int(max_seconds * WHISPER_SAMPLE_RATE)
        if audio.size > max_samples:
            audio = audio[:max_samples]

        return audio

    # ==================================================
    # Speech Extraction
    # ==================================================

    def extract(
        self,
        video_path: str,
        language: str | None = None,
    ):

        print(
            f"🎤 Transcribing: {video_path}"
        )

        audio = self._extract_audio_array(video_path)
        if audio is None:
            return {
                "text": "",
                "segments": [],
                "language": language or "unknown",
                "confidence": 0.0,
                "segment_count": 0,
            }

        transcribe_kwargs = {
            "fp16": False,
            "verbose": False,
        }
        if language and language != "unknown":
            transcribe_kwargs["language"] = language

        with _inference_lock:
            result = self.model.transcribe(
                audio,
                **transcribe_kwargs,
            )

        segments = []

        total_probability = 0.0

        probability_count = 0

        for segment in result.get(
            "segments",
            [],
        ):
            # Limit transcription to first 25s of audio as per speed budget
            if segment.get("start", 0.0) > 25.0:
                continue

            probability = 1.0 - abs(
                segment.get(
                    "avg_logprob",
                    -1.0,
                )
            )

            probability = max(
                0.0,
                min(
                    probability,
                    1.0,
                ),
            )

            total_probability += probability

            probability_count += 1

            segments.append(
                {
                    "id": segment.get("id"),
                    "start": round(
                        segment.get(
                            "start",
                            0,
                        ),
                        2,
                    ),
                    "end": round(
                        segment.get(
                            "end",
                            0,
                        ),
                        2,
                    ),
                    "text": segment.get(
                        "text",
                        "",
                    ).strip(),
                    "confidence": round(
                        probability,
                        3,
                    ),
                }
            )

        average_confidence = 0.0

        if probability_count:

            average_confidence = round(
                total_probability
                / probability_count,
                3,
            )

        transcript = " ".join(

            segment["text"]

            for segment in segments

        ).strip()

        return {

            "text": transcript,

            "segments": segments,

            "language": result.get(
                "language",
                "unknown",
            ),

            "confidence": average_confidence,

            "segment_count": len(
                segments,
            ),

        }