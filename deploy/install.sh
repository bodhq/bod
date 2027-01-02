#!/bin/sh
# stahujeme pouze spravce. skolu spusti az samostatny prikaz bod install
set -eu

releases=https://github.com/bodhq/bod/releases

fail() {
  printf 'Instalace správce  Selhalo  %s\n' "$1" >&2
  exit "${2:-1}"
}

check_host() {
  command -v sha256sum >/dev/null 2>&1 || fail 'Pro ověření správce potřebuješ sha256sum.'
  command -v docker >/dev/null 2>&1 || fail 'Nejdřív nainstaluj Docker s Compose.'
  docker compose version >/dev/null 2>&1 || fail 'Chybí Docker Compose plugin.'
  docker info >/dev/null 2>&1 || fail 'Tento účet nemá přístup k Dockeru.'
  if ! command -v curl >/dev/null 2>&1 && ! command -v wget >/dev/null 2>&1; then
    fail 'Pro stažení potřebuješ curl nebo wget.'
  fi
}

manager_name() {
  case "$(uname -s)/$(uname -m)" in
    Linux/x86_64|Linux/amd64) architecture=amd64 ;;
    Linux/aarch64|Linux/arm64) architecture=arm64 ;;
    *) fail 'Podporovaný server: Linux amd64 nebo arm64 s Dockerem a Compose.' ;;
  esac

  # stejne procesory mohou na Alpine vyzadovat jiny zavadec
  for loader in /lib/ld-musl-*.so.1; do
    if [ -f "$loader" ]; then
      printf 'bod-linux-%s-musl\n' "$architecture"
      return
    fi
  done
  printf 'bod-linux-%s\n' "$architecture"
}

fetch() {
  if command -v curl >/dev/null 2>&1; then
    curl -fsL "$1" 2>/dev/null
  else
    wget -qO- "$1" 2>/dev/null
  fi
}

release_version() {
  # verzi vybereme jednou, aby se behem stahovani nezmenilo vydani
  version=${BOD_VERSION:-}
  if [ -z "$version" ]; then
    version=$(fetch "$releases/latest/download/version.txt") ||
      fail 'Nelze zjistit poslední vydání. Zkontroluj připojení ke GitHubu.' "$?"
  fi
  case "$version" in
    *[!v0-9.]*) fail 'Neplatná verze vydání.' ;;
  esac
  printf '%s\n' "$version" | grep -Eq '^v[0-9]+\.[0-9]+\.[0-9]+$' || fail 'Neplatná verze vydání.'
  printf '%s\n' "$version"
}

download_manager() {
  url="$releases/download/$version/$name"
  fetch "$url" > "$temporary/$name" || fail 'Správce se nepodařilo stáhnout. Ověř dostupnost vydání.' "$?"
  fetch "$url.sha256" > "$temporary/$name.sha256" || fail 'Chybí kontrolní součet správce.' "$?"
  expected=$(cat "$temporary/$name.sha256")
  actual=$(cd "$temporary" && sha256sum "$name")
  [ "$actual" = "$expected" ] || fail 'Kontrolní součet správce nesouhlasí.'

  chmod 755 "$temporary/$name"
  installed_version=$("$temporary/$name" --version 2>/dev/null) || fail 'Staženého správce nelze spustit.' "$?"
  [ "$installed_version" = "bod $version" ] || fail 'Verze staženého správce neodpovídá vybranému vydání.'
}

install_manager() {
  name=$(manager_name)
  check_host
  version=$(release_version)

  # soubor pripravime na stejnem disku, puvodniho spravce nahradi az posledni mv
  binary_dir=${BOD_BIN_DIR:-"$HOME/.local/bin"}
  [ ! -d "$binary_dir/bod" ] || fail 'Cílová cesta správce je adresář.'
  mkdir -p "$binary_dir"
  temporary=$(mktemp -d "$binary_dir/.bod-install.XXXXXX")
  trap 'rm -rf "$temporary"' EXIT
  trap 'exit 1' HUP INT TERM

  printf 'Instalace správce  Ověřování  %s  %s\n' "$version" "$name" >&2
  download_manager
  mv "$temporary/$name" "$binary_dir/bod"
  printf 'Instalace správce  Hotovo  %s\nDalší krok  %s install\n' "$installed_version" "$binary_dir"
}

install_manager
