#!/usr/bin/env bash
# pouze pro jednorazovy linuxovy runner bez skolnich dat
set -euo pipefail
[[ ${GITHUB_ACTIONS:-} == true && ${RUNNER_ENVIRONMENT:-} == github-hosted ]]
registry=localhost:5000/bod

publish_image() {
  local needs
  needs=$(python3 -m tests.deploy.release_gate "$1") || return 1
  BOD_NEEDS="$needs" python3 -m scripts.ci gate || return 1
  scripts/run python3 -m scripts.packages publish-image --registry "$registry" --arch "$ARCH"
}

verify_origin() {
  local api subject proof layer
  api="$registry/api"
  oras manifest fetch "$api@$(cat dist/api.digest)" > dist/index.json
  subject=$(jq -er --arg arch "$ARCH" '.manifests[] |
    select(.platform.os == "linux" and .platform.architecture == $arch) | .digest' dist/index.json)
  proof=$(jq -er --arg subject "$subject" '.manifests[] |
    select(.annotations["vnd.docker.reference.digest"] == $subject) | .digest' dist/index.json)
  layer=$(oras manifest fetch "$api@$proof" | jq -er '.layers[] |
    select(.annotations["in-toto.io/predicate-type"] | startswith("https://slsa.dev/provenance/")) | .digest')
  oras blob fetch --output dist/provenance.json "$api@$layer"
  jq -e --arg digest "${subject#sha256:}" '
    if any(.subject[]; .digest.sha256 == $digest) then true
    else error("Očekávaný otisk obrazu " + $digest + ", doložené otisky " +
      ([.subject[].digest.sha256] | tostring)) end' dist/provenance.json
  for record in dist/metadata/*.json; do
    oras manifest fetch "$(jq -er .artifact "$record")" |
      jq -e --arg revision "$GITHUB_SHA" '.annotations["org.opencontainers.image.revision"] == $revision'
  done
}

stage() {
  docker run -d --name bod-registry -p 127.0.0.1:5000:5000 registry:2
  curl -fsS --retry 10 --retry-connrefused http://127.0.0.1:5000/v2/
  # pojmenovany vystup umozni BuildKit zapsat predmet dokladu o puvodu
  docker buildx build --tag "$registry/api:$(cat deploy/VERSION)-$ARCH" --provenance=mode=max --sbom=true --platform "linux/$ARCH" -f apps/api/Dockerfile \
    --output type=oci,dest=dist/api.tar --metadata-file dist/image.json .
  jq -er '."containerimage.digest"' dist/image.json > dist/api.digest
  python3 -m scripts.release.verify_image dist/api.tar "$(cat dist/api.digest)" "$ARCH" \
    --source "$GITHUB_SERVER_URL/$GITHUB_REPOSITORY" --revision "$GITHUB_SHA"
  oras manifest fetch --oci-layout "dist/api.tar@$(cat dist/api.digest)" >/dev/null
  for name in core-web school rooms; do
    scripts/run python3 -m scripts.packages build "$name" --arch "$ARCH"
  done

  # zaporne vysledky musi zastavit skutecny prikaz pred prvnim zapisem
  for status in failure cancelled skipped; do
    if publish_image "$status"; then exit 1; fi
    curl -fsS http://127.0.0.1:5000/v2/_catalog | jq -e '.repositories == []'
  done
  publish_image success
  cp "dist/api-$ARCH.digest" dist/partial.digest
  docker stop bod-registry
  if scripts/run python3 -m scripts.packages publish core-web --registry "$registry"; then exit 1; fi
  test ! -f dist/metadata/core-web.json
  docker start bod-registry
  curl -fsS --retry 10 --retry-connrefused http://127.0.0.1:5000/v2/

  # po prvnim prenosu zahodime jen mistni potvrzeni a zopakujeme publikaci
  for attempt in 1 2; do
    publish_image success
    cmp dist/partial.digest "dist/api-$ARCH.digest"
    for name in core-web school rooms; do
      scripts/run python3 -m scripts.packages publish "$name" --registry "$registry" --arch "$ARCH"
    done
    if [[ $attempt == 1 ]]; then
      mv dist/metadata dist/first
      mv "dist/api-$ARCH.digest" dist/first.digest
    fi
  done
  verify_origin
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

def catalog(path, source, core, module, rooms=None):
    modules = {"school": read(source / "modules/school/module.json") | module}
    if rooms:
        modules["rooms"] = read(source / "modules/rooms/module.json") | rooms
    data = dict(format=1, core=core, modules=modules, services=SERVICE_IMAGES)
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
catalog(dist, Path("."), dict(version=web["version"], api=f"{registry}/api@{api}", web=web["artifact"]),
        school, read(dist / f"metadata/rooms-{arch}.json"))
PY
}

manager() {
  docker run --rm --pull never --network "$network" "${manager_options[@]}" \
    -e LOGIN_MAX_FAILURES=999 -e SESSION_IDLE_DAYS=999 -e COOKIE_SECURE=false \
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
    '[.[] | select(.id == "school" and .installed and .version == $v)] | length == 1'
  curl -fsS --retry 5 --retry-connrefused http://127.0.0.1:8080/health | jq -e '.status == "ok"'
  curl -fsS "http://127.0.0.1:8080/modules/school/$version/mf-manifest.json" |
    jq -e --arg v "$version" '.metaData.buildInfo.buildVersion == $v'
}

school_exec() {
  local project
  project=$(sed -n 's/^BOD_PROJECT=//p' "$school/config.env")
  [[ $project == bod-* ]]
  docker compose -p "$project" --env-file "$school/config.env" --env-file "$school/images.env" \
    -f "$school/compose.yml" exec -T "$@"
}

check_settings() {
  school_exec api python - "$1" < tests/deploy/check_settings.py
}

check_schema() {
  # cteme revize z balicku bez spusteni migraci
  school_exec api python - "$@" < tests/deploy/check_schema.py
}

check_data() {
  test "$(school_exec db psql -U bod -d bod -Atc "SELECT convert_from(lo_get($object_id), 'UTF8')")" = before
  test "$(school_exec api cat /var/lib/bod/media/rehearsal.txt)" = before
}

interrupt_update() {
  # pozastavime pouze posledni prikaz Compose v kontejneru zkouseneho spravce
  local pid result=0 snapshot previous running
  previous=$(sed -n 's/^BOD_PROJECT=//p' "$school/config.env")
  [[ $previous == bod-* ]]
  mkdir "$data/control"
  cat > "$data/control/docker" <<'SH'
#!/bin/sh
set -eu
if [ "$1" = compose ] && [ -s "$REHEARSAL_ROOT/.pending-update" ]; then
  for arg do
    if [ "$arg" = up ]; then
      touch "$REHEARSAL_ROOT/ready"
      exec sleep 180
    fi
  done
fi
exec /usr/local/bin/docker "$@"
SH
  chmod 755 "$data/control/docker"
  manager_options=(--cidfile "$data/update.cid" -e "REHEARSAL_ROOT=$school"
    -e "PATH=$data/control:/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin")
  manager update --bundle "$data/new" > "$data/update.log" 2>&1 &
  pid=$!
  for ((i=0; i<1800; i++)); do
    [[ -f "$school/ready" ]] && break
    kill -0 "$pid" 2>/dev/null || break
    sleep 0.1
  done
  if [[ ! -f "$school/ready" ]]; then
    cat "$data/update.log" >&2
    return 1
  fi
  docker kill "$(cat "$data/update.cid")"
  wait "$pid" || result=$?
  test "$result" = 137
  manager_options=()
  snapshot=$(cat "$school/.pending-update")
  [[ $snapshot == "$school/backups/"* ]]
  manager verify "$snapshot" --max-age-hours 1
  if manager update --bundle "$data/new" --json > "$data/blocked.json"; then return 1; fi
  jq -e --arg snapshot "$snapshot" '.status == "error" and
    .error.code == "invalid_request" and (.error.recovery_command | endswith($snapshot))' "$data/blocked.json"
  manager restore "$snapshot" --bundle "$data/old" --yes
  running=$(docker ps --filter "label=com.docker.compose.project=$previous" --format '{{.Names}}')
  if [[ -n $running ]]; then
    printf 'Po obnově stále běží služby původního projektu: %s\n' "$running" >&2
    return 1
  fi
  test ! -e "$school/.pending-update"
  cmp "$snapshot/release.json" "$school/release.json"
  check_school "$data/old"
  check_settings custom
  check_schema school > "$data/recovered.json"
  cmp "$data/original.json" "$data/recovered.json"
  check_data
}

check_dependencies() {
  local version
  manager modules add --bundle "$data/new" rooms
  version=$(jq -er '.modules.rooms.version' "$data/new/release.json")
  manager modules list --json | jq -e --arg v "$version" \
    'length == 2 and all(.[]; .installed) and any(.[]; .id == "rooms" and .version == $v and .requires == ["school"])'
  curl -fsS "http://127.0.0.1:8080/modules/rooms/$version/mf-manifest.json" |
    jq -e --arg v "$version" '.metaData.buildInfo.buildVersion == $v'
  check_settings custom
  check_schema school rooms | tee "$data/expanded.json"
  if manager modules remove school --yes --bundle "$data/new" --json > "$data/refused.json"; then return 1; fi
  jq -e '.error.code == "invalid_request" and (.error.message | contains("rooms"))' "$data/refused.json"
  manager modules remove rooms --yes --bundle "$data/new"
  manager modules list --json | jq -e 'any(.[]; .id == "rooms" and .installed == false)'
  check_school "$data/new"
  check_settings custom
  check_schema school > "$data/reduced.json"
  cmp "$data/expanded.json" "$data/reduced.json"
  check_data
}

activate() {
  (cd dist && sha256sum -c "$BINARY.sha256")
  docker build --target exporter --build-arg BUILD_BASE="$BASE" -t bod-rehearsal - < deploy/Dockerfile
  data=$(mktemp -d "$RUNNER_TEMP/rehearsal-XXXXXXXX")
  school="$data/school"
  manager_options=()
  network=host
  manager export "$data/old" --release /previous.json --modules school
  manager export "$data/new" --modules all
  docker stop bod-registry
  network=none
  manager install --bundle "$data/old" --modules none --domain localhost --proxy --yes
  check_settings default
  # pridani agendy znovu vytvori API s vlastnimi volbami skoly
  cat >> "$school/config.env" <<'ENV'
LOGIN_MAX_FAILURES=4
LOGIN_IP_MAX_FAILURES=80
LOGIN_LOCK_MINUTES=10
SESSION_IDLE_DAYS=5
SESSION_REFRESH_THRESHOLD_DAYS=1
SESSION_ACTIVITY_INTERVAL_SECONDS=160
REQUIRE_PRIVILEGED_MFA=true
ENV
  manager modules add --bundle "$data/old" school
  check_school "$data/old"
  check_settings custom
  check_schema school | tee "$data/original.json"
  object_id=$(school_exec db psql -U bod -d bod -Atc "SELECT lo_from_bytea(0, convert_to('before', 'UTF8'))")
  [[ $object_id =~ ^[0-9]+$ ]]
  school_exec api sh -c 'printf before > /var/lib/bod/media/rehearsal.txt'
  check_data
  manager backup "$data/snapshot"
  manager verify "$data/snapshot" --max-age-hours 1
  interrupt_update
  manager update --bundle "$data/new"
  check_school "$data/new"
  check_settings custom
  manager update --bundle "$data/new" --json | jq -e '.changed == false'
  check_schema school
  check_dependencies
  school_exec db psql -U bod -d bod -Atc "SELECT lo_unlink($object_id)" | grep -x 1
  school_exec api sh -c 'printf after > /var/lib/bod/media/rehearsal.txt'
  manager uninstall --purge --yes
  school="$data/restored"
  manager restore "$data/snapshot" --bundle "$data/old" --yes
  cmp "$data/snapshot/release.json" "$school/release.json"
  check_school "$data/old"
  check_settings custom
  check_schema school > "$data/recovered.json"
  cmp "$data/original.json" "$data/recovered.json"
  check_data
  manager modules list --json | jq -e 'length == 1 and .[0].id == "school"'
  manager uninstall --purge --yes
}

case "$1" in
  stage) stage ;;
  activate) activate ;;
  *) exit 2 ;;
esac
