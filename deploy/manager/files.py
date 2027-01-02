"""cteni a atomicky zapis souboru jedne instalace."""

import hashlib
import os
import tempfile
from pathlib import Path

TEMPLATES = ("compose.yml", "Caddyfile")


def write_file(path: Path, data: bytes) -> None:
    # po vypadku musi zustat dostupna bud stara, nebo cela nova verze
    descriptor, temporary = tempfile.mkstemp(prefix=f".{path.name}-", dir=path.parent)
    try:
        with os.fdopen(descriptor, "wb") as output:
            output.write(data)
            output.flush()
            os.fsync(output.fileno())
        os.replace(temporary, path)
        sync_directory(path.parent)
    finally:
        Path(temporary).unlink(missing_ok=True)


def sync_directory(path: Path) -> None:
    descriptor = os.open(path, os.O_RDONLY | os.O_DIRECTORY)
    try:
        os.fsync(descriptor)
    finally:
        os.close(descriptor)


def checksum(path: Path) -> str:
    with path.open("rb") as source:
        return hashlib.file_digest(source, "sha256").hexdigest()


def read_env(path: Path) -> dict[str, str]:
    result = {}
    for line in path.read_text().splitlines():
        if line and not line.startswith("#"):
            if "=" not in line:
                raise ValueError("Neplatný konfigurační soubor.")
            key, value = line.split("=", 1)
            if key in result:
                raise ValueError("Konfigurace obsahuje opakovaný klíč.")
            result[key] = value
    return result


def write_env(path: Path, values: dict[str, str]) -> None:
    write_file(
        path, "".join(f"{key}={value}\n" for key, value in values.items()).encode()
    )


def runtime_files(folder: Path) -> list[Path]:
    paths = [folder / name for name in TEMPLATES]
    if not any(path.exists() for path in paths):
        return []  # starsi zalohy a aktualizace neobsahovaly sablony
    if any(
        path.is_symlink() or not path.is_file() or not path.stat().st_size
        for path in paths
    ):
        raise ValueError("Vydání musí obsahovat platné compose.yml i Caddyfile.")
    return paths
