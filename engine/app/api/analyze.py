import logging
import os
from pathlib import Path
import time
import urllib.parse
from fastapi import APIRouter, HTTPException, Request, Response, status
import requests

from engine.observability.context import (
    get_current_context,
    set_current_context,
    start_request_context,
    measure_stage,
)
from engine.observability.stages import PipelineStage
from engine.observability.errors import ErrorCategory, categorize_error
from engine.observability.logger import get_logger
from engine.observability.metrics import get_metrics_aggregator
from engine.observability.redactor import sanitize_url
from engine.domain.schemas.request import AnalyzeRequest
import threading

from engine.core.security import (
    SlidingWindowRateLimiter,
    validate_place_photo_name,
    get_client_ip,
    rate_limiter,
    concurrency_limiter,
)
from engine.core.exceptions import TravelAIException

logger = logging.getLogger(__name__)
obs_logger = get_logger("engine.app.api.analyze")

router = APIRouter(tags=["Analysis"])

_provider = None
_places_provider = None
_pipeline = None


def get_provider():
    global _provider
    if _provider is None:
        from engine.providers.manager import ProviderManager
        _provider = ProviderManager()
    return _provider


def get_places_provider_instance():
    global _places_provider
    if _places_provider is None:
        from engine.app.services.places.factory import get_places_provider
        _places_provider = get_places_provider()
    return _places_provider


def get_pipeline():
    global _pipeline
    if _pipeline is None:
        from engine.app.pipelines.location_pipeline import LocationPipeline
        places_prov = get_places_provider_instance()
        _pipeline = LocationPipeline(places_provider=places_prov)
    return _pipeline



# ==================================================
# Full Pipeline Analysis
# ==================================================

@router.post("/analyze")
def analyze(payload: AnalyzeRequest, request: Request = None):
    # 1. Extract Client IP and enforce rate limiting
    client_ip = "127.0.0.1"
    if request is not None:
        client_ip = get_client_ip(
            request.client.host if request.client else None,
            request.headers.get("X-Forwarded-For"),
        )

    allowed, retry_after = rate_limiter.is_allowed(client_ip)
    if not allowed:
        obs_logger.warning("security", f"Rate limit exceeded for IP: {client_ip}")
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail=f"Rate limit exceeded. Please try again in {retry_after} seconds.",
            headers={"Retry-After": str(retry_after)},
        )

    # 2. Concurrency Protection
    slot_acquired = concurrency_limiter.acquire(timeout=2.0)
    if not slot_acquired:
        obs_logger.warning("security", "Server concurrency limit reached on /analyze")
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Server is currently processing maximum concurrent analyses. Please try again shortly.",
            headers={"Retry-After": "5"},
        )

    url = payload.target_url

    total_start = time.perf_counter()
    provider_duration = None
    provider_output = None
    video_path = None

    ctx = get_current_context()
    created_local_ctx = False
    if ctx is None or ctx.is_completed:
        ctx = start_request_context(url=url)
        created_local_ctx = True

    obs_logger.info("analyze", "Starting reel analysis", url=sanitize_url(url))

    try:
        try:
            provider_start = time.perf_counter()
            with measure_stage(PipelineStage.INSTAGRAM_EXTRACTION):
                provider = get_provider()
                provider_output = provider.extract(url)
            provider_duration = time.perf_counter() - provider_start
            ctx.record_external_call("instagram_download", provider_duration)
            video_path = provider_output.get("video_path") if isinstance(provider_output, dict) else None
        except TravelAIException as e:
            obs_logger.warning("instagram_extraction", f"Reel extraction domain error ({type(e).__name__}): {e.message}")
            ctx.record_failure(PipelineStage.INSTAGRAM_EXTRACTION, e.category, e.message)
            get_metrics_aggregator().record_request(ctx.get_telemetry_dict())
            raise HTTPException(
                status_code=e.status_code,
                detail=e.message,
            )
        except ValueError as e:
            obs_logger.warning("instagram_extraction", f"Validation error: {type(e).__name__}")
            ctx.record_failure(PipelineStage.INSTAGRAM_EXTRACTION, ErrorCategory.EXTRACTION_FAILURE, str(e))
            get_metrics_aggregator().record_request(ctx.get_telemetry_dict())
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Enter a valid public Instagram Reel URL.",
            )
        except (RuntimeError, FileNotFoundError) as e:
            obs_logger.warning("instagram_extraction", f"Reel download error: {type(e).__name__}")
            ctx.record_failure(PipelineStage.INSTAGRAM_EXTRACTION, ErrorCategory.MEDIA_UNAVAILABLE, str(e))
            get_metrics_aggregator().record_request(ctx.get_telemetry_dict())
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
                detail="This Reel couldn't be accessed. Make sure it's publicly available.",
            )
        except HTTPException:
            raise
        except Exception as e:
            obs_logger.error("instagram_extraction", f"Unexpected error during extraction: {type(e).__name__}")
            cat = categorize_error(e, stage=PipelineStage.INSTAGRAM_EXTRACTION)
            ctx.record_failure(PipelineStage.INSTAGRAM_EXTRACTION, cat, str(e))
            get_metrics_aggregator().record_request(ctx.get_telemetry_dict())
            raise HTTPException(
                status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
                detail="Travel AI couldn't analyze this Reel.",
            )

        try:
            pipeline = get_pipeline()
            return pipeline.run(
                metadata=provider_output["metadata"],
                video_path=video_path,
                total_start=total_start,
                provider_duration=provider_duration,
                request_id=ctx.request_id,
            )
        except HTTPException:
            raise
        except Exception as e:
            obs_logger.error("pipeline", f"Pipeline execution error: {type(e).__name__}")
            cat = categorize_error(e, stage="pipeline")
            ctx.record_failure("pipeline", cat, str(e))
            get_metrics_aggregator().record_request(ctx.get_telemetry_dict())
            raise HTTPException(
                status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
                detail="Travel AI couldn't complete the analysis.",
            )
    finally:
        # Seal request context so late-running background tasks cannot mutate telemetry
        if ctx is not None:
            ctx.mark_completed()
            if created_local_ctx:
                set_current_context(None)

        # Guarantee concurrency slot is released
        concurrency_limiter.release()

        # Guarantee video cleanup if not already unlinked by pipeline
        if video_path:
            try:
                vp = Path(video_path)
                file_stem = vp.stem
                if file_stem and vp.parent.exists():
                    for sibling in vp.parent.glob(f"{file_stem}*"):
                        if sibling.is_file():
                            for attempt in range(3):
                                try:
                                    sibling.unlink(missing_ok=True)
                                    break
                                except (PermissionError, OSError):
                                    if attempt < 2:
                                        time.sleep(0.05)
                elif vp.is_file():
                    vp.unlink(missing_ok=True)
            except Exception as exc:
                logger.warning("[API] Failed to cleanup temp video %s: %s", video_path, type(exc).__name__)


# ==================================================
# Google Places Photo Proxy
# ==================================================

# Upstream photo fetches cost Places quota: cap per-IP misses and concurrent fetches.
_photo_rate_limiter = SlidingWindowRateLimiter(
    requests_per_minute=int(os.getenv("PHOTO_RATE_LIMIT_PER_MINUTE", "120"))
)
_photo_fetch_slots = threading.BoundedSemaphore(int(os.getenv("PHOTO_MAX_CONCURRENT_FETCHES", "4")))


@router.get("/places/photo")
def get_place_photo(name: str, request: Request = None):
    """
    Proxies Google Places photo media server-side so that
    GOOGLE_PLACES_API_KEY is never exposed to client bundles or browser logs.
    Enforces strict format validation to prevent path traversal or SSRF.
    """
    clean_name = (name or "").strip()
    clean_name = urllib.parse.unquote(clean_name)

    if not validate_place_photo_name(clean_name):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid photo reference name.",
        )

    places_enabled = os.getenv("GOOGLE_PLACES_ENABLED", "false").strip().lower() in ("true", "1", "yes")
    if not places_enabled:
        logger.info("[API] Photo proxy blocked: GOOGLE_PLACES_ENABLED is false.")
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Place lookup is unavailable right now",
        )

    import hashlib
    photo_cache_dir = Path("engine/assets/cache/photos")
    photo_cache_dir.mkdir(parents=True, exist_ok=True)
    cache_key = hashlib.sha256(clean_name.encode("utf-8")).hexdigest()
    cached_file = photo_cache_dir / f"{cache_key}.jpg"

    if cached_file.exists() and cached_file.is_file():
        try:
            cached_data = cached_file.read_bytes()
            if cached_data:
                return Response(
                    content=cached_data,
                    media_type="image/jpeg",
                    headers={
                        "Cache-Control": "public, max-age=604800, immutable",
                        "X-Cache": "HIT",
                    },
                )
        except Exception as e:
            logger.warning("[API] Failed to read cached photo: %s", e)

    api_key = os.getenv("GOOGLE_PLACES_API_KEY", "")
    if not api_key:
        logger.warning("[API] GOOGLE_PLACES_API_KEY missing for photo proxy.")
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Google Places service not configured.",
        )

    client_ip = get_client_ip(
        request.client.host if (request is not None and request.client) else None,
        request.headers.get("X-Forwarded-For") if request is not None else None,
    )
    allowed, retry_after = _photo_rate_limiter.is_allowed(client_ip)
    if not allowed:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail="Too many photo requests. Please try again shortly.",
            headers={"Retry-After": str(retry_after)},
        )
    if not _photo_fetch_slots.acquire(timeout=2.0):
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Photo service is busy. Please try again shortly.",
            headers={"Retry-After": "2"},
        )

    target_url = f"https://places.googleapis.com/v1/{clean_name}/media"
    params = {"maxHeightPx": 1000, "maxWidthPx": 1000, "skipHttpRedirect": "true"}

    try:
        # Key goes in a header so it never appears in a logged URL. skipHttpRedirect returns the
        # image URI as JSON, so the key is not forwarded to the image host on a redirect.
        meta = requests.get(target_url, params=params, headers={"X-Goog-Api-Key": api_key}, timeout=10)
        photo_uri = meta.json().get("photoUri") if meta.ok else None
        if not photo_uri or not str(photo_uri).startswith("https://"):
            logger.warning("[API] Google Places photo lookup failed with status %d", meta.status_code)
            raise HTTPException(
                status_code=meta.status_code if not meta.ok else status.HTTP_502_BAD_GATEWAY,
                detail="Could not retrieve photo from Google Places.",
            )
        resp = requests.get(photo_uri, timeout=10)
        if not resp.ok:
            logger.warning("[API] Google Places photo fetch failed with status %d", resp.status_code)
            raise HTTPException(
                status_code=resp.status_code,
                detail="Could not retrieve photo from Google Places.",
            )

        content_type = resp.headers.get("content-type", "image/jpeg")
        try:
            cached_file.write_bytes(resp.content)
        except Exception as e:
            logger.warning("[API] Failed to write photo to disk cache: %s", e)

        return Response(
            content=resp.content,
            media_type=content_type,
            headers={
                "Cache-Control": "public, max-age=604800, immutable",
                "X-Cache": "MISS",
            },
        )
    except (requests.RequestException, ValueError) as e:
        logger.error("[API] Error fetching place photo from upstream: %s", type(e).__name__)
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail="Failed to fetch image from upstream provider.",
        )
    finally:
        _photo_fetch_slots.release()
