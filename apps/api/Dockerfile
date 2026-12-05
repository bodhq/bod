# Stable build metadata allows identical dependency layers across profiles.
ARG SOURCE_DATE_EPOCH=0
ARG PYTHON_IMAGE=python:3.12-alpine3.22
FROM ${PYTHON_IMAGE} AS assembly
WORKDIR /workspace
ARG BOD_MODULES=all
COPY scripts/modules.py scripts/modules.py
COPY packages/modules packages/modules
COPY apps/api apps/api/
RUN python scripts/modules.py --kind api --root apps/api --modules "$BOD_MODULES"

FROM ${PYTHON_IMAGE} AS dependencies

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    UV_LINK_MODE=copy \
    UV_NO_CACHE=1 \
    PATH="/workspace/.venv/bin:$PATH"

COPY --from=ghcr.io/astral-sh/uv:0.11.0 /uv /uvx /bin/

WORKDIR /workspace/apps/api

COPY pyproject.toml uv.lock /workspace/
COPY apps/api/pyproject.toml apps/api/README.md ./
# Stable timestamps keep this shared layer identical across independent profile builds.
RUN uv sync --frozen --no-dev --package api --no-install-project \
    && find /workspace/.venv -exec touch -h -t 197001010000.00 {} +

# Keep build tools out of runtime and dependencies separate from agenda code.
FROM ${PYTHON_IMAGE}
ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PATH="/workspace/.venv/bin:$PATH"
WORKDIR /workspace/apps/api
COPY --from=dependencies /workspace/.venv /workspace/.venv
COPY --from=assembly /workspace/apps/api/server ./server

RUN addgroup -g 10001 appuser \
    && adduser -D -u 10001 -G appuser appuser \
    && mkdir -p /var/lib/bod/media \
    && chown -R appuser /var/lib/bod
USER appuser

EXPOSE 8000
CMD ["uvicorn", "server.main:app", "--host", "0.0.0.0", "--port", "8000"]
