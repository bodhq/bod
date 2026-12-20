# syntax=docker/dockerfile:1.20
# Old glibc baseline supports Debian, Ubuntu, RHEL and compatible distributions.
# The musl build runs directly on Alpine; no host Python is required.
ARG BUILD_BASE=rockylinux:8-minimal@sha256:860ad920951eb014f5d6edb12187df5d201ad0f37e76cc5dcc3a57b4f1567db0
FROM ghcr.io/oras-project/oras:v1.4.0@sha256:5fabb4e523de1781443c227fca62782a51aeacd044413c07f54dc64935d7f013 AS oras
FROM ${BUILD_BASE} AS build
COPY --from=ghcr.io/astral-sh/uv:0.11.0@sha256:e49fde5daf002023f0a2e2643861ce9ca8a8da5b73d0e6db83ef82ff99969baf /uv /bin/uv
ENV PATH="/build-env/bin:$PATH"
RUN if command -v apk >/dev/null; then \
      apk add --no-cache binutils; \
    else \
      microdnf install -y binutils && microdnf clean all \
      && uv python install 3.12 && uv venv --python 3.12 --seed /build-env; \
    fi
RUN pip install --no-cache-dir pyinstaller==6.22.3
WORKDIR /build
COPY packages/module-kit /module-kit
RUN pip install --no-cache-dir /module-kit
COPY deploy/ ./deploy/
COPY --from=oras /bin/oras ./oras
COPY dist/release.json ./deploy/release.json
COPY deploy/licenses/ORAS.txt ./ORAS-LICENSE.txt
COPY LICENSE ./
ARG BOD_VERSION
ARG BOD_LIBC=gnu
ARG TARGETARCH
RUN if [ -n "$BOD_VERSION" ]; then printf '%s\n' "$BOD_VERSION" > deploy/VERSION; fi
RUN cp "$(python -c 'import sysconfig; print(sysconfig.get_path("stdlib"))')/LICENSE.txt" Python-LICENSE.txt \
    && pyinstaller --onefile --name bod --distpath /output \
    --add-data deploy/compose.yml:deploy --add-data deploy/Caddyfile:deploy \
    --add-data deploy/release.json:deploy --add-binary oras:. --add-data ORAS-LICENSE.txt:. --add-data deploy/VERSION:deploy --add-data LICENSE:. \
    --add-data Python-LICENSE.txt:. deploy/__main__.py \
    && case "$BOD_LIBC" in gnu) suffix= ;; musl) suffix=-musl ;; *) exit 1 ;; esac \
    && mv /output/bod /output/bod-linux-${TARGETARCH}${suffix} \
    && cp deploy/install.sh /output/install.sh \
    && cp deploy/VERSION /output/version.txt \
    && cd /output \
    && sha256sum bod-linux-${TARGETARCH}${suffix} > bod-linux-${TARGETARCH}${suffix}.sha256

# Verify the shipped binary on a clean baseline, without the build toolchain.
FROM ${BUILD_BASE} AS verify
ARG BOD_LIBC=gnu
ARG TARGETARCH
COPY --from=build /output/ /output/
RUN --network=none case "$BOD_LIBC" in gnu) suffix= ;; musl) suffix=-musl ;; *) exit 1 ;; esac \
    && actual=$(/output/bod-linux-${TARGETARCH}${suffix} --version) \
    && expected=$(cat /output/version.txt) \
    && [ "$actual" = "bod $expected" ] \
    && /output/bod-linux-${TARGETARCH}${suffix} --root /tmp/bod modules list

FROM scratch AS artifact
COPY --from=verify /output/ /
