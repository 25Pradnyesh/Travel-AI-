# Travel AI Engine — Production Dockerfile
FROM python:3.12-slim

# Prevent Python from buffering stdout/stderr and writing .pyc files
ENV PYTHONUNBUFFERED=1 \
    PYTHONDONTWRITEBYTECODE=1 \
    PYTHONPATH="/app:/app/engine" \
    PORT=8000 \
    ENVIRONMENT=production \
    TRUSTED_PROXY_HOPS=1

# Install OS-level dependencies (ffmpeg for media extraction, curl for health checks)
RUN apt-get update && apt-get install -y --no-install-recommends \
    ffmpeg \
    curl \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app

# Copy dependency requirements first to leverage Docker layer caching
COPY engine/requirements.txt requirements.txt
RUN pip install --no-cache-dir -r requirements.txt

# Copy engine application code
COPY engine/ engine/

EXPOSE 8000

# Production Healthcheck Probe
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD curl -f http://localhost:8000/livez || exit 1

# Client IP for rate limiting comes from TRUSTED_PROXY_HOPS (engine/core/security.py)
# One worker by default: each holds ~0.9 GB of frame-reading and speech models, so 4 overflowed a 2 GiB
# Cloud Run instance. More traffic gets more instances; on a bigger machine set WEB_CONCURRENCY.
CMD ["uvicorn", "engine.app.main:app", "--host", "0.0.0.0", "--port", "8000"]
