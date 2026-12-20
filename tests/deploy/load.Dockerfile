ARG CORE_IMAGE
FROM ${CORE_IMAGE}
USER root
RUN --mount=type=bind,source=.,target=/wheels \
    python -m pip install --no-cache-dir --no-compile --no-deps --require-hashes -r /wheels/requirements.txt \
    && python -m pip install --no-cache-dir --no-compile --no-index --no-deps /wheels/*.whl \
    && python -m pip check
USER appuser
