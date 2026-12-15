from unittest.mock import patch

from engine.observability.sentry import before_send, init_sentry


def test_sentry_does_not_initialize_without_dsn(monkeypatch):
    monkeypatch.delenv("SENTRY_DSN", raising=False)

    with patch("sentry_sdk.init") as init:
        init_sentry()

    init.assert_not_called()


def test_sentry_initializes_with_engine_settings(monkeypatch):
    dsn = "https://public@example.invalid/1"
    monkeypatch.setenv("SENTRY_DSN", dsn)
    monkeypatch.setenv("ENVIRONMENT", "staging")
    monkeypatch.setenv("SENTRY_RELEASE", "test-revision")
    monkeypatch.delenv("SENTRY_TRACES_SAMPLE_RATE", raising=False)

    with patch("sentry_sdk.init") as init:
        init_sentry()
        assert init.call_args.kwargs["traces_sample_rate"] == 0.0
        monkeypatch.setenv("SENTRY_TRACES_SAMPLE_RATE", "0.25")
        init_sentry()

    settings = init.call_args.kwargs
    assert settings["dsn"] == dsn
    assert settings["environment"] == "staging"
    assert settings["release"] == "test-revision"
    assert settings["traces_sample_rate"] == 0.25
    assert settings["send_default_pii"] is False
    assert settings["before_send"] is before_send


def test_before_send_masks_exception_and_strips_queries():
    fake_key = "fake-key-for-testing-only"
    event = {
        "exception": {"values": [{
            "type": "RuntimeError",
            "value": f"Invalid API key: {fake_key}",
            "stacktrace": {"frames": [{"vars": {"api_key": fake_key}}]},
        }]},
        "request": {
            "url": f"https://example.invalid/analyze?key={fake_key}",
            "query_string": "page=1",
        },
        "logentry": {
            "message": "Invalid API key: %s",
            "formatted": f"Invalid API key: {fake_key}",
            "params": [fake_key],
        },
        "breadcrumbs": {"values": [{"data": {
            "url": f"https://example.invalid/places?key={fake_key}",
            "query": f"key={fake_key}",
        }}]},
    }

    sanitized = before_send(event, {})

    assert fake_key not in str(sanitized)
    assert sanitized["exception"]["values"][0]["value"] == "Inva...only"
    assert sanitized["logentry"]["formatted"] == "Inva...only"
    assert sanitized["request"] == {"url": "https://example.invalid/analyze"}
    assert sanitized["breadcrumbs"]["values"][0]["data"] == {
        "url": "https://example.invalid/places"
    }
