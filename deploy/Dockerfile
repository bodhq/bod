# Old glibc baseline supports Debian, Ubuntu, RHEL and compatible distributions.
# The musl build runs directly on Alpine; no host Python is required.
ARG BUILD_BASE=rockylinux:8-minimal
FROM ghcr.io/oras-project/oras:v1.4.0 AS oras
FROM ${BUILD_BASE} AS build
COPY --from=ghcr.io/astral-sh/uv:0.11.0 /uv /bin/uv
ENV PATH="/build-env/bin:$PATH"
RUN if command -v apk >/dev/null; then \
      apk add --no-cache binutils; \
    else \
      microdnf install -y binutils && microdnf clean all \
      && uv python install 3.12 && uv venv --python 3.12 --seed /build-env; \
    fi
RUN pip install --no-cache-dir pyinstaller==6.22.3
WORKDIR /build
COPY deploy/bod.py deploy/artifacts.py deploy/release.py deploy/compose.yml deploy/Caddyfile deploy/VERSION ./
COPY --from=oras /bin/oras ./oras
COPY packages/module-kit /module-kit
RUN pip install --no-cache-dir /module-kit
COPY dist/release.json ./release.json
COPY deploy/licenses/ORAS.txt ./ORAS-LICENSE.txt
COPY LICENSE ./
ARG BOD_VERSION
ARG BOD_LIBC=gnu
ARG TARGETARCH
RUN if [ -n "$BOD_VERSION" ]; then printf '%s\n' "$BOD_VERSION" > VERSION; fi
RUN cp "$(python -c 'import sysconfig; print(sysconfig.get_path("stdlib"))')/LICENSE.txt" Python-LICENSE.txt \
    && pyinstaller --onefile --name bod --distpath /output \
    --add-data compose.yml:. --add-data Caddyfile:. \
    --add-data release.json:. --add-binary oras:. --add-data ORAS-LICENSE.txt:. --add-data VERSION:. --add-data LICENSE:. \
    --add-data Python-LICENSE.txt:. bod.py \
    && case "$BOD_LIBC" in gnu) suffix= ;; musl) suffix=-musl ;; *) exit 1 ;; esac \
    && mv /output/bod /output/bod-linux-${TARGETARCH}${suffix}
FROM scratch AS artifact
COPY --from=build /output/ /
