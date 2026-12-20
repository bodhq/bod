#!/bin/sh
# Install only the manager. School services start explicitly with `bod install`.
set -eu
case "$(uname -s)/$(uname -m)" in
  Linux/x86_64) architecture=amd64 ;;
  Linux/aarch64|Linux/arm64) architecture=arm64 ;;
  *) echo 'Podporovaný server: Linux amd64 nebo arm64 s Dockerem a Compose.' >&2; exit 1 ;;
esac
command -v docker >/dev/null 2>&1 || { echo 'Nejdřív nainstaluj Docker s Compose.' >&2; exit 1; }
docker compose version >/dev/null 2>&1 || { echo 'Chybí Docker Compose plugin.' >&2; exit 1; }
docker info >/dev/null 2>&1 || { echo 'Tento účet nemá přístup k Dockeru.' >&2; exit 1; }
if ! command -v curl >/dev/null 2>&1 && ! command -v wget >/dev/null 2>&1; then
  echo 'Pro stažení potřebuješ curl nebo wget.' >&2
  exit 1
fi
fetch() {
  if command -v curl >/dev/null 2>&1; then curl -fsSL "$1"; else wget -qO- "$1"; fi
}
base=https://github.com/bodhq/bod/releases
version=${BOD_VERSION:-$(fetch "$base/latest/download/version.txt")}
case "$version" in v[0-9]*.[0-9]*.[0-9]*) ;; *) echo 'Neplatná verze vydání.' >&2; exit 1 ;; esac
# Allow only the tag characters used by the release pipeline.
case "$version" in *[!v0-9.]*) echo 'Neplatná verze vydání.' >&2; exit 1 ;; esac
suffix=
for loader in /lib/ld-musl-*.so.1; do
  if [ -f "$loader" ]; then suffix=-musl; break; fi
done
name=bod-linux-$architecture$suffix
binary_dir=${BOD_BIN_DIR:-"$HOME/.local/bin"}
mkdir -p "$binary_dir"
temporary=$(mktemp -d "$binary_dir/.bod-install.XXXXXX")
trap 'rm -rf "$temporary"' EXIT
trap 'exit 1' HUP INT TERM
fetch "$base/download/$version/$name" > "$temporary/$name"
fetch "$base/download/$version/$name.sha256" > "$temporary/$name.sha256"
(cd "$temporary" && sha256sum -c "$name.sha256")
chmod 755 "$temporary/$name"
installed_version=$("$temporary/$name" --version)
if [ "$installed_version" != "bod $version" ]; then
  echo 'Verze staženého správce neodpovídá vybranému vydání.' >&2
  exit 1
fi
printf '%s\n' "$installed_version"
mv "$temporary/$name" "$binary_dir/bod"
printf '\nPřipraveno. Spusť:\n  %s install\n' "$binary_dir/bod"
