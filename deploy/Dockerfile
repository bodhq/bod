# The school server downloads the resulting executable; Python stays in CI.
# Build against Debian 12 so the executable also runs on newer glibc systems.
FROM python:3.12-slim-bookworm AS build
RUN apt-get update && apt-get install -y --no-install-recommends binutils \
    && rm -rf /var/lib/apt/lists/*
RUN pip install --no-cache-dir pyinstaller==6.22.3
WORKDIR /build
COPY deploy/bod.py deploy/compose.yml deploy/Caddyfile deploy/VERSION ./
COPY packages/modules/manifest.json module-manifest.json
COPY packages/modules/module_registry.py ./
COPY LICENSE ./
ARG BOD_VERSION
ARG TARGETARCH
RUN if [ -n "$BOD_VERSION" ]; then printf '%s\n' "$BOD_VERSION" > VERSION; fi
RUN pyinstaller --onefile --name bod --distpath /output \
    --add-data compose.yml:. --add-data Caddyfile:. \
    --add-data module-manifest.json:. --add-data VERSION:. --add-data LICENSE:. \
    --add-data /usr/local/lib/python3.12/LICENSE.txt:. bod.py \
    && mv /output/bod /output/bod-linux-${TARGETARCH}
FROM scratch AS artifact
COPY --from=build /output/ /
