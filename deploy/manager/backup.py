"""obsah zalohy na disku nezavisi na tom, zda skola prave bezi."""

import json
import os
import tarfile
from dataclasses import dataclass
from pathlib import Path

from .files import checksum, read_env, runtime_files, write_file
from .images import LEGACY_SERVICE_KEYS, SERVICE_IMAGES

BACKUP = (
    "config.env",
    "images.env",
    "database.dump",
    "media.tar.gz",
    "runtime.tar.gz",
    "release.json",
)


@dataclass(frozen=True)
class Backup:
    folder: Path

    def _names(self) -> tuple[str, ...]:
        templates = runtime_files(self.folder)
        return (*BACKUP, *(path.name for path in templates))

    def seal(self) -> None:
        # znacka dokoncene zalohy smi vzniknout az po zapisu vsech souboru na disk
        digests = {}
        for name in self._names():
            path = self.folder / name
            path.chmod(0o600)
            with path.open("rb") as source:
                os.fsync(source.fileno())
            digests[name] = checksum(path)
        manifest = {"format": 1, "sha256": digests}
        write_file(self.folder / ".complete", json.dumps(manifest).encode())

    def validate(self) -> tuple[dict[str, str], bool]:
        source = self.folder
        if not (source / ".complete").is_file():
            raise ValueError("Záloha není dokončená.")
        for name in BACKUP:
            path = source / name
            if path.is_symlink() or not path.is_file() or not path.stat().st_size:
                raise ValueError(f"Chybí platná část zálohy: {name}")
        names = self._names()
        marker = (source / ".complete").read_text()
        # starsi zalohy maji prazdny soubor bez kontrolnich souctu
        if marker:
            try:
                manifest = json.loads(marker)
            except json.JSONDecodeError:
                raise ValueError(
                    "Záloha má neplatný záznam kontrolních součtů."
                ) from None
            expected = set(names)
            if (
                not isinstance(manifest, dict)
                or manifest.get("format") != 1
                or not isinstance(manifest.get("sha256"), dict)
                or set(manifest["sha256"]) != expected
                or any(
                    checksum(source / name) != digest
                    for name, digest in manifest["sha256"].items()
                )
            ):
                raise ValueError(
                    "Kontrolní součty zálohy nesouhlasí. Použij nepoškozenou zálohu."
                )
        for archive_name in ("media.tar.gz", "runtime.tar.gz"):
            self._validate_archive(source / archive_name)
        images = read_env(source / "images.env")
        required = {"API_IMAGE", "BOD_RUNTIME"}
        if set(images) not in (
            required,
            required | LEGACY_SERVICE_KEYS,
            required | SERVICE_IMAGES.keys(),
        ):
            raise ValueError("Záloha obsahuje neplatné odkazy na obrazy.")
        return read_env(source / "config.env"), bool(marker)

    @staticmethod
    def _validate_archive(path: Path) -> None:
        with tarfile.open(path) as archive:
            for member in archive:
                if (
                    member.name.startswith("/")
                    or ".." in Path(member.name).parts
                    or not (member.isfile() or member.isdir())
                ):
                    raise ValueError("Záloha obsahuje nebezpečnou cestu nebo odkaz.")
