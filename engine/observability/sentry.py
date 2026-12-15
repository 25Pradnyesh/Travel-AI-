"""Optional error reporting for the FastAPI engine."""

import os
import re

from engine.core.security import mask_secret
from engine.observability.redactor import redact_sensitive_data


_URL_QUERY = re.compile(r"(https?://[^\s?'\"<>]+)\?[^\s'\"<>]*", re.IGNORECASE)


def _mask_message(message: str) -> str:
    return mask_secret(_URL_QUERY.sub(r"\1", message))


def before_send(event, hint):
    request = event.get("request", {})
    request.pop("query_string", None)
    if isinstance(request.get("url"), str):
        request["url"] = request["url"].partition("?")[0]

    for exception in event.get("exception", {}).get("values", []):
        value = exception.get("value")
        if isinstance(value, str) and value:
            exception["value"] = _mask_message(value)
        for frame in exception.get("stacktrace", {}).get("frames", []):
            frame.pop("vars", None)

    # The logging integration can report an exception as part of a log message.
    logentry = event.get("logentry", {})
    for field in ("message", "formatted"):
        value = logentry.get(field)
        if isinstance(value, str) and value:
            logentry[field] = _mask_message(value)
    logentry.pop("params", None)

    for breadcrumb in event.get("breadcrumbs", {}).get("values", []):
        message = breadcrumb.get("message")
        if isinstance(message, str):
            breadcrumb["message"] = redact_sensitive_data(_URL_QUERY.sub(r"\1", message))
        data = breadcrumb.get("data", {})
        data.pop("query", None)
        data.pop("query_string", None)
        if isinstance(data.get("url"), str):
            data["url"] = data["url"].partition("?")[0]

    return event


def init_sentry() -> None:
    dsn = os.getenv("SENTRY_DSN", "").strip()
    if not dsn:
        return

    import sentry_sdk

    sentry_sdk.init(
        dsn=dsn,
        environment=os.getenv("ENVIRONMENT", "development").strip().lower(),
        # An empty release disables the SDK's automatic Git revision lookup.
        release=os.getenv("SENTRY_RELEASE", "").strip(),
        traces_sample_rate=float(os.getenv("SENTRY_TRACES_SAMPLE_RATE", "").strip() or "0.0"),
        send_default_pii=False,
        max_request_body_size="never",
        before_send=before_send,
    )
