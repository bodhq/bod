#!/bin/sh
# Install only the manager. School services start explicitly with `bod install`.
set -eu
case "$(uname -s)/$(uname -m)" in
  Linux/x86_64) architecture=amd64 ;;
  *) echo 'Podporovaný server: Linux amd64, Debian 12+ nebo Ubuntu 24.04+.' >&2; exit 1 ;;
esac
command -v docker >/dev/null 2>&1 || { echo 'Nejdřív nainstaluj Docker s Compose.' >&2; exit 1; }
docker compose version >/dev/null 2>&1 || { echo 'Chybí Docker Compose plugin.' >&2; exit 1; }
docker info >/dev/null 2>&1 || { echo 'Tento účet nemá přístup k Dockeru.' >&2; exit 1; }
base=https://github.com/bodhq/bod/releases
version=${BOD_VERSION:-$(curl -fsSL "$base/latest/download/version.txt")}
case "$version" in v[0-9]*.[0-9]*.[0-9]*) ;; *) echo 'Neplatná verze vydání.' >&2; exit 1 ;; esac
# Allow only the tag characters used by the release pipeline.
case "$version" in *[!v0-9.]*) echo 'Neplatná verze vydání.' >&2; exit 1 ;; esac
name=bod-linux-$architecture
binary_dir=${BOD_BIN_DIR:-"$HOME/.local/bin"}
mkdir -p "$binary_dir"
temporary=$(mktemp -d "$binary_dir/.bod-install.XXXXXX")
trap 'rm -rf "$temporary"' EXIT
trap 'exit 1' HUP INT TERM
curl -fsSL "$base/download/$version/$name" -o "$temporary/$name"
curl -fsSL "$base/download/$version/$name.sha256" -o "$temporary/$name.sha256"
(cd "$temporary" && sha256sum -c "$name.sha256")
chmod 755 "$temporary/$name"
"$temporary/$name" --version
mv "$temporary/$name" "$binary_dir/bod"
printf '\nPřipraveno. Spusť:\n  %s install\n' "$binary_dir/bod"
