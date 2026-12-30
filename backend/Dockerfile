FROM python:3.12-slim

# Baked-in content fingerprint of this service's tracked source — see
# scripts/service_content_hash.py and PRODUCTION_GAPS.md §22.
ARG SOURCE_HASH=unknown
LABEL source.hash=$SOURCE_HASH

WORKDIR /app

# uv gives us reproducible, lockfile-pinned installs -- matches the rest of
# the monorepo's Python packages (integrity-sdk, integrity-cli, bcc_middleware).
# git is required: uv must clone the git-pinned xibalba-auth0 dependency.
RUN apt-get update && apt-get install -y --no-install-recommends git \
    && rm -rf /var/lib/apt/lists/* \
    && pip install --no-cache-dir uv

COPY pyproject.toml uv.lock ./
RUN uv sync --frozen --no-dev

COPY app ./app
COPY migrations ./migrations

# docker-compose.yml's userapi service sets DATABASE_URL / ORACLE_URL and
# maps port 8090 -- see docs/INTERFACE_CONTRACT.md §2 and §13. This service
# never gets an RPC_URL/CHAIN_ID -- it never talks to a chain directly.
ENV DATABASE_URL=postgres://integrity:integrity_dev_only@userapi-postgres:5432/integrity_userapi \
    ORACLE_URL=http://oracle-backend:8080

ENV PORT=8090
EXPOSE 8090

# Liveness probe of this service's public /health (see app/main.py parity note).
HEALTHCHECK --interval=30s --timeout=5s --start-period=30s --retries=3 \
    CMD python3 -c "import urllib.request; urllib.request.urlopen('http://127.0.0.1:8090/health', timeout=4)" || exit 1

CMD ["sh", "-c", "uv run uvicorn app.main:app --host 0.0.0.0 --port ${PORT}"]
