# Staging `/analyze` load test

From the repo root in PowerShell, set `$stagingUrl` to the staging engine's base URL. Prepare two UTF-8 text files with one public Instagram Reel URL per line. Use reels known to resolve from the caption in one file and reels known to reach video OCR and speech in the other.

```powershell
.venv/Scripts/python.exe scripts/loadtest/analyze_load.py --base-url $stagingUrl --urls-file caption-reels.txt
.venv/Scripts/python.exe scripts/loadtest/analyze_load.py --base-url $stagingUrl --urls-file multimodal-reels.txt
```

The default is one burst of 20 concurrent requests with no retries. Use `--concurrency` to change the burst size, `--timeout` to change the HTTP timeout in seconds, or repeat `--url` once per reel in place of `--urls-file`. The script cycles through the URLs in order if there are fewer URLs than requests and uses the first 20 when there are more than 20 at the default concurrency.

The engine selects the analysis path from the reel. Confirm caption early exits and multimodal processing in the staging logs. The per-IP rate limiter runs before the concurrency limiter. If you see HTTP 429, let the rate window reset between bursts and raise `RATE_LIMIT_PER_MINUTE`, `RATE_LIMIT_PER_DAY` and `RATE_LIMIT_BURST` on staging so 20 requests from the test client get through.

## Phase 3 load-test pass criteria

- Send 20 concurrent `POST /analyze` requests against staging for each path.
- Allow deliberate HTTP 503 back-pressure. Confirm the source of any 503 in the staging logs and require zero other 5xx responses.
- Record p95 for each burst. Phase 3 specifies no p95 threshold.

See the [Phase 3 launch plan](../../docs/LAUNCH_PLAN.md#phase-3-hardening--load-week-34).

The report shows status counts, 503s, other 5xx, transport errors, and p50, p95, and max latency in seconds. The percentiles use linear interpolation and include every HTTP response, including 503s. The script exits with status 1 on any other 5xx or transport error. Review the status counts and staging logs to confirm both analysis paths were exercised even when the script exits with status 0.
