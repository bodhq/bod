# syntax=docker/dockerfile:1.20
# glibc sestavujeme na nejnizsi podporovane verzi, pro musl predava CI Alpine
ARG BUILD_BASE=rockylinux:8-minimal@sha256:860ad920951eb014f5d6edb12187df5d201ad0f37e76cc5dcc3a57b4f1567db0

FROM ghcr.io/oras-project/oras:v1.4.0@sha256:5fabb4e523de1781443c227fca62782a51aeacd044413c07f54dc64935d7f013 AS oras
FROM ghcr.io/astral-sh/uv:0.11.0@sha256:e49fde5daf002023f0a2e2643861ce9ca8a8da5b73d0e6db83ef82ff99969baf AS uv

# spravce pri exportu pouziva Docker, pri aktivaci take Compose
FROM docker:28-cli@sha256:625d9431a9f54c5a2bc90f24f0e1c3d55b1349fd857dd85035f98c2c9acbdd4d AS docker-client
FROM ${BUILD_BASE} AS exporter
COPY --from=docker-client /usr/local/bin/docker /usr/local/bin/docker
COPY --from=docker-client /usr/local/libexec/docker/cli-plugins/docker-compose /usr/local/libexec/docker/cli-plugins/docker-compose
ENV HOME=/tmp
ENTRYPOINT ["/usr/local/bin/bod"]

# Alpine uz obsahuje Python, v Rocky Linuxu ho pripravi uv
FROM ${BUILD_BASE} AS toolchain
COPY --from=uv /uv /bin/uv
ENV PATH="/build-env/bin:$PATH"
RUN <<'SH'
set -eu
if command -v apk >/dev/null; then
    apk add --no-cache binutils
else
    microdnf install -y binutils
    microdnf clean all
    uv python install 3.12
    uv venv --python 3.12 --seed /build-env
fi
SH
RUN pip install --no-cache-dir pyinstaller==6.22.3
COPY packages/module-kit /module-kit
RUN pip install --no-cache-dir /module-kit

# katalog se meni s kazdym vydanim, proto ho kopirujeme az za nastroji
FROM toolchain AS build
WORKDIR /build
# do balicku patri jen kod a sablony, nikoli stav lokalni instalace
COPY deploy/__init__.py deploy/__main__.py deploy/VERSION ./deploy/
COPY deploy/compose.yml deploy/Caddyfile deploy/install.sh ./deploy/
COPY deploy/manager/*.py ./deploy/manager/
COPY --from=oras /bin/oras ./oras
COPY dist/release.json ./deploy/release.json
COPY deploy/licenses/ORAS.txt ./ORAS-LICENSE.txt
COPY LICENSE ./
ARG BOD_VERSION
ARG BOD_LIBC=gnu
ARG TARGETARCH
RUN <<'SH'
set -eu
name=$(python -m deploy.manager.platforms "$TARGETARCH" "$BOD_LIBC")
if [ -n "${BOD_VERSION:-}" ]; then
    printf '%s\n' "$BOD_VERSION" > deploy/VERSION
fi

stdlib=$(python -c 'import sysconfig; print(sysconfig.get_path("stdlib"))')
cp "$stdlib/LICENSE.txt" Python-LICENSE.txt
pyinstaller --onefile --name bod --distpath /output \
    --add-data deploy/compose.yml:deploy \
    --add-data deploy/Caddyfile:deploy \
    --add-data deploy/release.json:deploy \
    --add-data deploy/VERSION:deploy \
    --add-binary oras:. \
    --add-data ORAS-LICENSE.txt:. \
    --add-data Python-LICENSE.txt:. \
    --add-data LICENSE:. \
    deploy/__main__.py

cp deploy/install.sh /output/install.sh
cp deploy/VERSION /output/version.txt
cd /output
mv bod "$name"
sha256sum "$name" > "$name.sha256"
SH

# kontrola na cistem zakladu odhali zavislost na souborech sestavovaciho obrazu
FROM ${BUILD_BASE} AS verify
WORKDIR /output
COPY --from=build /output/ ./
RUN --network=none <<'SH'
set -eu
set -- bod-linux-*.sha256
[ "$#" -eq 1 ]
sha256sum -c "$1"
binary="./${1%.sha256}"
actual=$("$binary" --version)
expected=$(cat version.txt)
[ "$actual" = "bod $expected" ]
"$binary" --root /tmp/bod modules list
SH

FROM scratch AS artifact
COPY --from=verify /output/ /
