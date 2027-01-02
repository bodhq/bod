"""obsah zalohy na disku a priprava obnovy v oddelenem projektu."""

import contextlib
import json
import os
import secrets
import shutil
import subprocess
import tarfile
import time
from dataclasses import dataclass
from pathlib import Path
from typing import TYPE_CHECKING, TypedDict

from . import console
from .files import checksum, read_env, runtime_files, write_env, write_file
from .images import LEGACY_SERVICE_KEYS, SERVICE_IMAGES
from .release import Release
from .runtime import unpack

if TYPE_CHECKING:
    from .installation import Installation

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

    def prepare(self, school: "Installation", *, offline: bool) -> Path:
        destination = self.folder
        images = read_env(school.images)
        runtime = Path(images["BOD_RUNTIME"]).resolve()
        if destination.is_relative_to(runtime):
            raise ValueError("Zálohu ukládej mimo aktivní runtime aplikace.")
        if offline:
            # zaloha pouziva dosavadni obraz i pri prechodu na jinou verzi jadra
            image = images["API_IMAGE"]
            if console.run(
                ["docker", "image", "inspect", image], capture_output=True
            ).returncode:
                raise ValueError(
                    "Pro zálohu médií chybí obraz stávajícího API. "
                    "Před aktualizací jej obnov z původního vydání."
                )
        destination.mkdir(parents=True, exist_ok=True, mode=0o700)
        if any(destination.iterdir()):
            raise ValueError("Cílový adresář zálohy musí být prázdný.")
        os.chmod(destination, 0o700)
        return runtime

    def capture(self, school: "Installation", runtime: Path, *, offline: bool) -> None:
        started = int(time.time())
        destination = self.folder
        for name in ("config.env", "images.env", "release.json"):
            shutil.copyfile(school.root / name, destination / name)
        templates = runtime_files(school.root)
        for path in templates:
            shutil.copyfile(path, destination / path.name)
        with (destination / "database.dump").open("wb") as output:
            school.compose(
                "exec",
                "-T",
                "db",
                "sh",
                "-c",
                'exec pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB" -Fc',
                stdout=output,
            )
        with (destination / "media.tar.gz").open("wb") as output:
            school.compose(
                "run",
                *(["--pull", "never"] if offline else []),
                "--rm",
                "--no-deps",
                "-T",
                "--entrypoint",
                "tar",
                "api",
                "-C",
                "/var/lib/bod/media",
                "-czf",
                "-",
                ".",
                stdout=output,
            )
        with tarfile.open(destination / "runtime.tar.gz", "w:gz") as archive:
            archive.add(runtime, arcname=".")
        self.seal(started)

    def seal(self, started: int) -> None:
        # znacka dokoncene zalohy smi vzniknout az po zapisu vsech souboru na disk
        digests = {}
        for name in self._names():
            path = self.folder / name
            if path.is_symlink() or not path.is_file() or not path.stat().st_size:
                raise ValueError(f"Chybí platná část zálohy: {name}")
            path.chmod(0o600)
            with path.open("rb") as source:
                os.fsync(source.fileno())
            digests[name] = checksum(path)
        manifest = {"format": 1, "sha256": digests, "started_at": started}
        write_file(self.folder / ".complete", json.dumps(manifest).encode())

    def validate(
        self, *, max_age_hours: int | None = None
    ) -> tuple[dict[str, str], bool]:
        source = self.folder
        if (source / ".complete").is_symlink() or not (source / ".complete").is_file():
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
        if max_age_hours is not None:
            # cas kopirovani souboru neni cas porizeni snimku
            started = manifest.get("started_at") if marker else None
            if type(started) is not int or started <= 0:
                raise ValueError("Záloha nemá platný čas pořízení.")
            age = int(time.time()) - started
            if age < 0:
                raise ValueError(
                    "Čas zálohy je v budoucnosti. Zkontroluj hodiny serveru."
                )
            if max_age_hours <= 0 or age > max_age_hours * 3600:
                raise ValueError("Záloha překročila povolené stáří.")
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


class ProjectOptions(TypedDict):
    project: str
    config: Path
    images: Path
    definition: Path | None


@dataclass(frozen=True)
class RestoreCandidate:
    source: Path
    config: dict[str, str]
    images: dict[str, str]
    templates: list[Path]
    offline: bool

    @classmethod
    def prepare(
        cls, root: Path, source: Path, bundle: Path | None
    ) -> "RestoreCandidate":
        source = source.resolve()
        config, _ = Backup(source).validate()
        release = Release(source / "release.json")
        images = release.restore_images(read_env(source / "images.env"), bundle)
        runtime = root / "runtimes" / ("restore-" + secrets.token_hex(8))
        unpack(source / "runtime.tar.gz", runtime)
        images["BOD_RUNTIME"] = str(runtime)
        write_env(runtime / "restore-images.env", images)

        # vlastni jmeno projektu zabrani prepsani puvodni databaze a medii
        project = config["BOD_PROJECT"][:30] + "-r-" + secrets.token_hex(6)
        config["BOD_PROJECT"] = project
        return cls(source, config, images, runtime_files(source), bundle is not None)

    @property
    def project(self) -> str:
        return self.config["BOD_PROJECT"]

    @property
    def options(self) -> ProjectOptions:
        return {
            "project": self.project,
            "config": self.source / "config.env",
            "images": Path(self.images["BOD_RUNTIME"]) / "restore-images.env",
            "definition": self.source / "compose.yml" if self.templates else None,
        }

    @property
    def pull_policy(self) -> tuple[str, ...]:
        return ("--pull", "never") if self.offline else ()

    def restore_data(self, school: "Installation") -> None:
        console.field("restored_project", self.project, "Obnova")
        try:
            if not self.offline:
                school.compose("pull", "--policy", "missing", **self.options)
            school.compose(
                "up", "-d", "--wait", *self.pull_policy, "db", "redis", **self.options
            )
            self._database(school)
            self._media(school)
        except BaseException:
            with contextlib.suppress(
                OSError, subprocess.CalledProcessError, subprocess.TimeoutExpired
            ):
                school.compose("stop", "db", "redis", **self.options)
            raise

    def _database(self, school: "Installation") -> None:
        with (self.source / "database.dump").open("rb") as data:
            school.compose(
                "exec",
                "-T",
                "db",
                "sh",
                "-c",
                'exec pg_restore -U "$POSTGRES_USER" -d "$POSTGRES_DB" '
                "--exit-on-error --no-owner",
                stdin=data,
                **self.options,
            )

    def _media(self, school: "Installation") -> None:
        with (self.source / "media.tar.gz").open("rb") as data:
            school.compose(
                "run",
                *self.pull_policy,
                "--rm",
                "--no-deps",
                "-T",
                "--entrypoint",
                "tar",
                "api",
                "-C",
                "/var/lib/bod/media",
                "-xzf",
                "-",
                stdin=data,
                **self.options,
            )
