# Python AI/analytics backend. Receives requests only from the BFF
# (gated by X-Internal-Token). yfinance + pandas pull in a lot of native
# libs, so we use the slim Debian base rather than alpine.

FROM python:3.12-slim-bookworm

WORKDIR /app
ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PORT=8000

# System deps. libgomp1 is needed by some scipy wheels; curl for healthchecks.
RUN apt-get update && apt-get install -y --no-install-recommends \
      libgomp1 curl ca-certificates \
    && rm -rf /var/lib/apt/lists/*

COPY requirements.txt ./
# Drop playwright + pip-audit from the runtime image — they are dev-only.
RUN sed -i -E '/^(playwright|pip-audit)([=<>!~ ]|$)/d' requirements.txt \
    && pip install --no-cache-dir -r requirements.txt

COPY . .

# Run unprivileged: a bug in a parser or library can't touch the rest of the container as root.
RUN useradd --create-home --uid 10001 app && chown -R app:app /app
USER app

EXPOSE 8000
CMD ["sh", "-c", "uvicorn main:app --host 0.0.0.0 --port ${PORT}"]
