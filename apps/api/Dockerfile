# syntax=docker/dockerfile:1.20
ARG SOURCE_DATE_EPOCH=0
ARG PYTHON_IMAGE=python:3.12-slim-bookworm@sha256:44cf1793efa7c7a476bb0f2cff81443f4a072c90c1cb127e2924933daa3e8c64
FROM ${PYTHON_IMAGE} AS dependencies
COPY --from=ghcr.io/astral-sh/uv:0.11.0@sha256:e49fde5daf002023f0a2e2643861ce9ca8a8da5b73d0e6db83ef82ff99969baf /uv /bin/uv
ENV UV_LINK_MODE=copy UV_COMPILE_BYTECODE=0 \
    PYTHONDONTWRITEBYTECODE=1 SOURCE_DATE_EPOCH=0
WORKDIR /workspace
COPY pyproject.toml uv.lock ./
COPY --parents apps/api/pyproject.toml apps/api/README.md \
    packages/core-api/pyproject.toml packages/module-kit/pyproject.toml \
    modules/*/api/pyproject.toml ./
# Install only third-party runtime dependencies. Agenda source is never copied.
RUN --mount=type=cache,target=/root/.cache/uv uv sync --frozen --no-dev --package bod-api --no-install-workspace \
    && .venv/bin/python -m ensurepip --upgrade

FROM dependencies AS wheels
COPY apps/api/server/ apps/api/server/
COPY packages/core-api/bod_core/ packages/core-api/bod_core/
COPY packages/module-kit/ packages/module-kit/
RUN --mount=type=cache,target=/root/.cache/uv uv build --package bod-api --wheel --out-dir /wheels \
    && uv build --package bod-core --wheel --out-dir /wheels \
    && uv build --package bod-module-kit --wheel --out-dir /wheels

FROM ${PYTHON_IMAGE}
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1 \
    PATH="/workspace/.venv/bin:$PATH" PYTHONPATH=/extensions/python
WORKDIR /workspace
# Dependencies form a reusable layer across core updates and module installations.
COPY --from=dependencies /workspace/.venv /workspace/.venv
COPY LICENSE /usr/share/licenses/bod/LICENSE
RUN --mount=type=bind,from=wheels,source=/wheels,target=/tmp/wheels \
    python -m pip install --no-deps --no-index --no-compile --no-cache-dir /tmp/wheels/*.whl \
    && python -m pip check \
    && groupadd --gid 10001 appuser && useradd --uid 10001 --gid appuser --no-create-home appuser \
    && mkdir -p /var/lib/bod/media && chown -R appuser:appuser /var/lib/bod
USER appuser
EXPOSE 8000
CMD ["python", "-m", "uvicorn", "server.main:app", "--host", "0.0.0.0", "--port", "8000"]
