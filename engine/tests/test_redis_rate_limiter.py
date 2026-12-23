from redis.exceptions import ConnectionError as RedisConnectionError

from engine.core import security


class FakeRedis:
    def __init__(self):
        self.history = {}
        self.now = 0
        self.unavailable = False

    def eval(self, script, key_count, key, quota, burst, member, window):
        if self.unavailable:
            raise RedisConnectionError("Redis unavailable in test")

        assert key_count == 1
        timestamps = self.history.setdefault(key, {})
        expired = [member for member, timestamp in timestamps.items() if timestamp < self.now - window]
        for expired_member in expired:
            del timestamps[expired_member]
        if len(timestamps) >= quota:
            return [0, int(min(timestamps.values()) + window - self.now) + 1]
        if sum(timestamp >= self.now - 2 for timestamp in timestamps.values()) >= burst:
            return [0, 2]
        timestamps[member] = self.now
        return [1, 0]


def test_redis_shares_minute_and_burst_limits_across_instances(monkeypatch):
    redis = FakeRedis()
    monkeypatch.setenv("REDIS_URL", "redis://example.invalid")
    monkeypatch.setenv("RATE_LIMIT_ENABLED", "true")
    monkeypatch.setenv("RATE_LIMIT_BURST", "1")
    monkeypatch.setattr(security.Redis, "from_url", lambda *args, **kwargs: redis)
    first = security.create_rate_limiter(requests_per_minute=2)
    second = security.create_rate_limiter(requests_per_minute=2)
    photos = security.create_rate_limiter(scope="photo", requests_per_minute=2)
    ip = "192.0.2.1"

    assert first.is_allowed(ip) == (True, 0)
    assert second.is_allowed(ip) == (False, 2)
    assert photos.is_allowed(ip) == (True, 0)

    redis.now = 3
    assert second.is_allowed(ip) == (True, 0)
    redis.now = 6
    assert first.is_allowed(ip) == (False, 55)
    redis.now = 61
    assert second.is_allowed(ip) == (True, 0)


def test_redis_error_uses_local_limits_and_warns_once(monkeypatch, caplog):
    monkeypatch.setattr(security, "_redis_warning_logged", False)
    redis = FakeRedis()
    redis.unavailable = True
    limiter = security.RedisRateLimiter(redis, requests_per_minute=1, burst=1, enabled=True)
    another_limiter = security.RedisRateLimiter(redis, enabled=True)
    ip = "192.0.2.1"

    assert limiter.is_allowed(ip) == (True, 0)
    allowed, retry_after = limiter.is_allowed(ip)
    assert not allowed and retry_after > 0
    assert another_limiter.is_allowed(ip) == (True, 0)
    assert caplog.text.count("Redis rate limiting unavailable") == 1

    redis.unavailable = False
    assert limiter.is_allowed(ip) == (True, 0)


def test_rate_limiter_is_local_by_default(monkeypatch):
    monkeypatch.delenv("REDIS_URL", raising=False)
    assert type(security.create_rate_limiter()) is security.SlidingWindowRateLimiter
