"""Send one concurrent burst of POST /analyze requests."""

import argparse
import asyncio
from collections import Counter
from dataclasses import dataclass
from itertools import cycle, islice
from math import isfinite
from pathlib import Path
from time import perf_counter

import httpx


@dataclass(frozen=True)
class RequestResult:
    latency_seconds: float
    status_code: int | None = None
    error: str | None = None


@dataclass(frozen=True)
class LoadSummary:
    status_counts: dict[int, int]
    transport_errors: dict[str, int]
    back_pressure: int
    other_5xx: int
    p50_seconds: float | None
    p95_seconds: float | None
    max_seconds: float | None

    @property
    def exit_code(self) -> int:
        return int(bool(self.other_5xx or self.transport_errors))


def percentile(sorted_values: list[float], fraction: float) -> float | None:
    if not sorted_values:
        return None
    index = fraction * (len(sorted_values) - 1)
    lower = int(index)
    upper = min(lower + 1, len(sorted_values) - 1)
    return sorted_values[lower] + (sorted_values[upper] - sorted_values[lower]) * (index - lower)


def summarize(results: list[RequestResult]) -> LoadSummary:
    statuses = Counter(result.status_code for result in results if result.status_code is not None)
    errors = Counter(result.error for result in results if result.error is not None)
    latencies = sorted(result.latency_seconds for result in results if result.status_code is not None)
    return LoadSummary(
        status_counts=dict(sorted(statuses.items())),
        transport_errors=dict(sorted(errors.items())),
        back_pressure=statuses[503],
        other_5xx=sum(count for code, count in statuses.items() if 500 <= code < 600 and code != 503),
        p50_seconds=percentile(latencies, 0.50),
        p95_seconds=percentile(latencies, 0.95),
        max_seconds=latencies[-1] if latencies else None,
    )


async def post_analyze(client: httpx.AsyncClient, reel_url: str) -> RequestResult:
    started = perf_counter()
    try:
        response = await client.post("analyze", json={"reel_url": reel_url})
    except httpx.RequestError as exc:
        return RequestResult(perf_counter() - started, error=type(exc).__name__)
    return RequestResult(perf_counter() - started, status_code=response.status_code)


async def run_load(
    client: httpx.AsyncClient, reel_urls: list[str], concurrency: int
) -> LoadSummary:
    targets = islice(cycle(reel_urls), concurrency)
    results = await asyncio.gather(*(post_analyze(client, url) for url in targets))
    return summarize(results)


async def run_burst(
    base_url: httpx.URL, reel_urls: list[str], concurrency: int, timeout: float
) -> LoadSummary:
    limits = httpx.Limits(max_connections=concurrency)
    async with httpx.AsyncClient(base_url=base_url, timeout=timeout, limits=limits) as client:
        return await run_load(client, reel_urls, concurrency)


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--base-url", required=True, help="Engine base URL")
    source = parser.add_mutually_exclusive_group(required=True)
    source.add_argument("--urls-file", type=Path, help="Text file with one Reel URL per line")
    source.add_argument("--url", action="append", help="Reel URL, repeatable")
    parser.add_argument("--concurrency", type=int, default=20, help="Requests in the burst (default: 20)")
    parser.add_argument("--timeout", type=float, default=120, help="HTTP timeout in seconds (default: 120)")
    args = parser.parse_args(argv)

    if args.concurrency < 1:
        parser.error("--concurrency must be positive")
    if not isfinite(args.timeout) or args.timeout <= 0:
        parser.error("--timeout must be finite and positive")
    try:
        base_url = httpx.URL(args.base_url)
    except httpx.InvalidURL:
        parser.error("--base-url must be a valid HTTP(S) URL")
    if base_url.scheme not in {"http", "https"} or not base_url.host:
        parser.error("--base-url must be a valid HTTP(S) URL")

    lines = args.url
    if args.urls_file is not None:
        try:
            lines = args.urls_file.read_text(encoding="utf-8-sig").splitlines()
        except (OSError, UnicodeError) as exc:
            parser.error(f"could not read --urls-file ({type(exc).__name__})")
    reel_urls = [url for line in lines if (url := line.strip())]
    if not reel_urls:
        parser.error("provide at least one Reel URL")

    summary = asyncio.run(run_burst(base_url, reel_urls, args.concurrency, args.timeout))
    statuses = ", ".join(f"{code}={count}" for code, count in summary.status_counts.items())
    errors = ", ".join(f"{name}={count}" for name, count in summary.transport_errors.items())
    print(f"Requests: {args.concurrency}")
    print(f"HTTP status counts: {statuses or 'none'}")
    print(f"503 back-pressure: {summary.back_pressure}")
    print(f"Other 5xx: {summary.other_5xx}")
    print(f"Transport errors: {errors or 'none'}")
    if summary.p50_seconds is None:
        print("HTTP latency: no responses")
    else:
        print(
            f"HTTP latency (seconds): p50={summary.p50_seconds:.3f}, "
            f"p95={summary.p95_seconds:.3f}, max={summary.max_seconds:.3f}"
        )
    return summary.exit_code


if __name__ == "__main__":
    raise SystemExit(main())
