#!/usr/bin/env bash
# pouze pro jednorazovy linuxovy runner bez skolnich dat
set -euo pipefail
[[ ${GITHUB_ACTIONS:-} == true && ${RUNNER_ENVIRONMENT:-} == github-hosted ]]
registry=localhost:5000/bod

stage() {
  docker run -d --name bod-registry -p 127.0.0.1:5000:5000 registry:2
  curl -fsS --retry 10 --retry-connrefused http://127.0.0.1:5000/v2/
  docker buildx build --platform "linux/$ARCH" -f apps/api/Dockerfile \
    --output type=oci,dest=dist/api.tar --metadata-file dist/image.json .
  jq -er '."containerimage.digest"' dist/image.json > dist/api.digest
  oras manifest fetch --oci-layout "dist/api.tar@$(cat dist/api.digest)" >/dev/null
  for name in core-web school; do
    scripts/run python3 -m scripts.packages build "$name" --arch "$ARCH"
  done

  # po prvnim prenosu zahodime jen mistni potvrzeni a zopakujeme publikaci
  for attempt in 1 2; do
    scripts/run python3 -m scripts.packages publish-image --registry "$registry" --arch "$ARCH"
    for name in core-web school; do
      scripts/run python3 -m scripts.packages publish "$name" --registry "$registry" --arch "$ARCH"
    done
    if [[ $attempt == 1 ]]; then
      mv dist/metadata dist/first
      mv "dist/api-$ARCH.digest" dist/first.digest
    fi
  done
  diff -r dist/first dist/metadata
  cmp dist/first.digest "dist/api-$ARCH.digest"

  # oba katalogy pouzivaji aktualni provozni sluzby vcetne ClamAV
  python3 - "$ARCH" "$registry" <<'PY'
import json
import sys
from pathlib import Path
from deploy.manager.images import SERVICE_IMAGES

arch, registry = sys.argv[1:]
dist = Path("dist")
def read(path):
    return json.loads(Path(path).read_text())

def catalog(path, source, core, module):
    school = read(source / "modules/school/module.json") | module
    data = dict(format=1, core=core, modules={"school": school}, services=SERVICE_IMAGES)
    (path / "release.json").write_text(json.dumps(data, indent=2))

catalog(dist / "previous", dist / "previous", {
    "version": "0.2.1",
    "api": "ghcr.io/bodhq/bod/api@sha256:ceb5481d88f369d6282a08919d524c3f3f70697160c9b55a448ad11f886ec71c",
    "web": "ghcr.io/bodhq/bod/web@sha256:eccccfcfbf361301b417577941c8d92d623a0883a5659abc3672fdd3689818b4",
}, {
    "version": "0.2.1",
    "artifact": "ghcr.io/bodhq/bod/web@sha256:0f2a54f797e89d8d8cb6deee2ddcfe33f6ef021fc64af8124f3e3d6bfc1d9c43",
})
web = read(dist / "metadata/core-web.json")
api = (dist / f"api-{arch}.digest").read_text().strip()
school = read(dist / f"metadata/school-{arch}.json")
if tuple(map(int, school["version"].split("."))) <= (0, 2, 1):
    raise SystemExit("Zkouška vyžaduje novější verzi agendy Škola.")
catalog(dist, Path("."), dict(version=web["version"], api=f"{registry}/api@{api}", web=web["artifact"]), school)
PY
}

manager() {
  docker run --rm --pull never --network "$network" \
    --user "$(id -u):$(id -g)" --group-add "$(stat -c %g /var/run/docker.sock)" \
    -v /var/run/docker.sock:/var/run/docker.sock \
    -v "$PWD/dist/$BINARY:/usr/local/bin/bod:ro" \
    -v "$PWD/dist/previous/release.json:/previous.json:ro" \
    -v "$data:$data" bod-rehearsal --root "$school" "$@"
}

check_school() {
  local version
  version=$(jq -er '.modules.school.version' "$1/release.json")
  manager modules list --json | jq -e --arg v "$version" \
    'length == 1 and .[0].id == "school" and .[0].installed and .[0].version == $v'
  curl -fsS --retry 5 --retry-connrefused http://127.0.0.1:8080/health | jq -e '.status == "ok"'
  curl -fsS "http://127.0.0.1:8080/modules/school/$version/mf-manifest.json" |
    jq -e --arg v "$version" '.metaData.buildInfo.buildVersion == $v'
}

activate() {
  (cd dist && sha256sum -c "$BINARY.sha256")
  docker build --target exporter --build-arg BUILD_BASE="$BASE" -t bod-rehearsal - < deploy/Dockerfile
  data=$(mktemp -d "$RUNNER_TEMP/rehearsal-XXXXXXXX")
  school="$data/school"
  network=host
  manager export "$data/old" --release /previous.json --modules school
  manager export "$data/new" --modules school
  docker stop bod-registry
  network=none
  manager install --bundle "$data/old" --modules none --domain localhost --proxy --yes
  manager modules add --bundle "$data/old" school
  check_school "$data/old"
  manager backup "$data/snapshot"
  manager verify "$data/snapshot" --max-age-hours 1
  manager update --bundle "$data/new"
  check_school "$data/new"
  manager update --bundle "$data/new" --json | jq -e '.changed == false'
  manager uninstall --purge --yes
  school="$data/restored"
  manager restore "$data/snapshot" --bundle "$data/old" --yes
  cmp "$data/snapshot/release.json" "$school/release.json"
  check_school "$data/old"
  manager uninstall --purge --yes
}

case "$1" in
  stage) stage ;;
  activate) activate ;;
  *) exit 2 ;;
esac
