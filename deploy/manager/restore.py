"""priprava dat v oddelenem projektu pred prepnutim skoly."""

import contextlib
import secrets
import subprocess
from dataclasses import dataclass
from pathlib import Path
from typing import TYPE_CHECKING, TypedDict

from . import console
from .backup import Backup
from .files import read_env, runtime_files, write_env
from .release import Release
from .runtime import unpack

if TYPE_CHECKING:
    from .installation import Installation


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
