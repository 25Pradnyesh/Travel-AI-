"""
Request and Trace Context for Travel AI Observability.

Provides an async-safe, thread-local execution context tracking stage durations,
external API latencies, retry counts, candidate progression, confidence scores,
and failure categorization throughout the request lifecycle.
"""

import concurrent.futures
from contextlib import contextmanager
from contextvars import ContextVar, copy_context
from dataclasses import dataclass, field
import threading
import time
from typing import Any, Callable, Generator, TypeVar
import uuid

from engine.observability.errors import ErrorCategory, categorize_error
from engine.observability.events import StructuredEvent
from engine.observability.redactor import redact_sensitive_data, sanitize_url
from engine.observability.stages import PipelineStage


@dataclass
class RequestContext:
    """
    Maintains end-to-end execution context for an individual analysis request.
    """
    request_id: str
    url: str = ""
    start_time: float = field(default_factory=time.perf_counter)
    stage_durations: dict[str, float] = field(default_factory=dict)
    stage_start_times: dict[str, float] = field(default_factory=dict)
    external_latencies: dict[str, float] = field(default_factory=dict)
    retry_counts: dict[str, int] = field(default_factory=dict)
    external_call_counts: dict[str, int] = field(default_factory=dict)
    evidence_sources: list[str] = field(default_factory=list)
    candidate_count: int = 0
    attempted_candidates: list[str] = field(default_factory=list)
    resolver_error: str | None = None
    selected_candidate: str | None = None
    confidence: float | int | None = None
    confidence_level: str | None = None
    places_resolution_status: str | None = None
    gemini_verification_status: str | None = None
    final_stage: str | None = None
    success: bool = False
    failure_stage: str | None = None
    error_category: str | None = None
    error_message: str | None = None
    events: list[StructuredEvent] = field(default_factory=list)
    _lock: threading.RLock = field(default_factory=threading.RLock, init=False, repr=False, compare=False)
    _completed: bool = field(default=False, init=False, repr=False, compare=False)
    _final_duration: float | None = field(default=None, init=False, repr=False, compare=False)

    @property
    def is_completed(self) -> bool:
        with self._lock:
            return self._completed

    def mark_completed(self) -> None:
        """
        Seals the request context upon completion so late-running background tasks
        cannot mutate stage durations, external latencies, events, or failure state.
        """
        with self._lock:
            if not self._completed:
                self._final_duration = round(time.perf_counter() - self.start_time, 3)
                self._completed = True

    def has_stage(self, stage: str | PipelineStage) -> bool:
        stage_str = str(stage)
        with self._lock:
            return stage_str in self.stage_durations

    def record_stage_start(self, stage: str | PipelineStage) -> None:
        stage_str = str(stage)
        with self._lock:
            if self._completed:
                return
            self.stage_start_times[stage_str] = time.perf_counter()

    def record_stage_end(self, stage: str | PipelineStage) -> float:
        stage_str = str(stage)
        with self._lock:
            if self._completed:
                return 0.0
            start = self.stage_start_times.pop(stage_str, None)
            if start is not None:
                duration = time.perf_counter() - start
                self.stage_durations[stage_str] = round(duration, 3)
                return duration
            return 0.0

    def record_stage_duration(self, stage: str | PipelineStage, duration: float) -> None:
        stage_str = str(stage)
        with self._lock:
            if self._completed:
                return
            # Accumulate if stage already recorded, otherwise set
            current = self.stage_durations.get(stage_str, 0.0)
            self.stage_durations[stage_str] = round(current + duration, 3)

    def record_external_call(self, service: str, latency: float, retries: int = 0) -> None:
        with self._lock:
            if self._completed:
                return
            current = self.external_latencies.get(service, 0.0)
            self.external_latencies[service] = round(current + latency, 3)
            self.external_call_counts[service] = self.external_call_counts.get(service, 0) + 1
            if retries > 0:
                self.retry_counts[service] = self.retry_counts.get(service, 0) + retries

    def record_event(self, stage: str | PipelineStage, event_name: str, **kwargs: Any) -> None:
        with self._lock:
            if self._completed:
                return
            event = StructuredEvent(
                timestamp=time.time(),
                request_id=self.request_id,
                stage=str(stage),
                event_name=event_name,
                data=redact_sensitive_data(kwargs),
            )
            self.events.append(event)

    def record_failure(
        self,
        stage: str | PipelineStage,
        error_category: str | ErrorCategory,
        error_message: str,
    ) -> None:
        with self._lock:
            if self._completed:
                return
            self.success = False
            self.failure_stage = str(stage)
            self.error_category = str(error_category)
            self.error_message = redact_sensitive_data(str(error_message))
            self.record_event(
                stage=stage,
                event_name="stage_failure",
                error_category=self.error_category,
                error_message=self.error_message,
            )

    def get_total_duration(self) -> float:
        with self._lock:
            if self._final_duration is not None:
                return self._final_duration
            return round(time.perf_counter() - self.start_time, 3)

    def get_telemetry_dict(self) -> dict[str, Any]:
        """
        Produces the standardized stage-level execution and reliability telemetry dictionary.
        """
        with self._lock:
            return {
                "request_id": self.request_id,
                "total_request_duration_seconds": self.get_total_duration(),
                "stage_durations": dict(self.stage_durations),
                "success": self.success,
                "failure_stage": self.failure_stage,
                "error_category": self.error_category,
                "external_service_latency": dict(self.external_latencies),
                "retry_counts": dict(self.retry_counts),
                "evidence_sources_used": list(self.evidence_sources),
                "candidate_count": self.candidate_count,
                "selected_candidate": self.selected_candidate,
                "confidence": self.confidence,
                "confidence_level": self.confidence_level,
                "google_places_resolution_status": self.places_resolution_status,
                "gemini_verification_status": self.gemini_verification_status,
                "final_pipeline_stage": self.final_stage,
            }


# Async and thread-safe context variable
_context_var: ContextVar[RequestContext | None] = ContextVar("request_context", default=None)


def get_current_context() -> RequestContext | None:
    """Retrieves the active RequestContext for this thread/async task, or None."""
    return _context_var.get()


def set_current_context(ctx: RequestContext | None) -> None:
    """Sets or clears the active RequestContext."""
    _context_var.set(ctx)


def start_request_context(request_id: str | None = None, url: str = "") -> RequestContext:
    """
    Initializes and activates a new RequestContext with an explicit or generated request_id.
    """
    if not request_id:
        request_id = str(uuid.uuid4())
    ctx = RequestContext(
        request_id=request_id,
        url=sanitize_url(url),
    )
    set_current_context(ctx)
    return ctx


T = TypeVar("T")


def submit_with_context(
    executor: concurrent.futures.Executor,
    fn: Callable[..., T],
    *args: Any,
    **kwargs: Any,
) -> concurrent.futures.Future[T]:
    """
    Submits `fn` to `executor` with an isolated copy of the caller's ContextVar state.
    Creates a fresh `contextvars.copy_context()` per task so concurrent tasks never
    enter the same Context object and worker threads never leak request context.
    Nested executor submissions inside `fn` copy from the active worker context.
    """
    ctx_copy = copy_context()
    return executor.submit(ctx_copy.run, fn, *args, **kwargs)


@contextmanager
def measure_stage(
    stage_name: str | PipelineStage,
    error_category: ErrorCategory | None = None,
) -> Generator[RequestContext | None, None, None]:
    """
    Context manager that records execution timing, stage transitions, and failure
    categorization for a pipeline stage.
    """
    stage_str = str(stage_name)
    ctx = get_current_context()
    t0 = time.perf_counter()

    if ctx:
        ctx.record_stage_start(stage_str)
        ctx.record_event(stage_str, "stage_start")

    try:
        yield ctx
    except Exception as exc:
        duration = time.perf_counter() - t0
        if ctx:
            ctx.record_stage_duration(stage_str, duration)
            cat = error_category or categorize_error(exc, stage=stage_str)
            ctx.record_failure(stage=stage_str, error_category=cat, error_message=str(exc))
        raise
    else:
        duration = time.perf_counter() - t0
        if ctx:
            ctx.record_stage_duration(stage_str, duration)
            ctx.record_event(stage_str, "stage_complete", duration=round(duration, 3))
