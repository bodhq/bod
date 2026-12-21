"""predani online aktualizace novejsimu spravci."""

import os
import platform
import re
import shutil
import subprocess
import sys
import tempfile
import urllib.request
from dataclasses import dataclass
from pathlib import Path

from . import console
from .files import checksum

RELEASES = "https://github.com/bodhq/bod/releases"


def version_number(tag: str) -> tuple[int, ...]:
    if not re.fullmatch(r"v[0-9]+\.[0-9]+\.[0-9]+", tag):
        raise ValueError("Vydání nemá platnou verzi.")
    return tuple(map(int, tag[1:].split(".")))


def manager_name() -> str:
    architecture = {"x86_64": "amd64", "aarch64": "arm64", "arm64": "arm64"}.get(
        platform.machine()
    )
    if architecture is None or sys.platform != "linux":
        raise ValueError("Automatická aktualizace podporuje Linux amd64 a arm64.")
    suffix = "-musl" if any(Path("/lib").glob("ld-musl-*.so.1")) else ""
    return f"bod-linux-{architecture}{suffix}"


@dataclass(frozen=True)
class ManagerRelease:
    version: str
    filename: str

    @property
    def url(self) -> str:
        return f"{RELEASES}/download/{self.version}/{self.filename}"

    def expected_checksum(self) -> str:
        with urllib.request.urlopen(self.url + ".sha256", timeout=30) as response:
            record: list[str] = response.read(1024).decode().split()
        if (
            len(record) != 2
            or record[1] != self.filename
            or not re.fullmatch(r"[0-9a-f]{64}", record[0])
        ):
            raise ValueError("Vydání nemá platný kontrolní součet.")
        return record[0]

    def download(self, candidate: Path) -> None:
        expected = self.expected_checksum()
        with (
            urllib.request.urlopen(self.url, timeout=60) as response,
            candidate.open("xb") as output,
        ):
            shutil.copyfileobj(response, output)
        if checksum(candidate) != expected:
            raise ValueError("Kontrolní součet nového správce nesouhlasí.")
        candidate.chmod(0o755)


def refresh(
    root: Path,
    modules: str | None,
    *,
    current_version: str,
    verbose: bool = False,
    json_mode: bool = False,
) -> int | None:
    with console.step("manager", "Kontrola správce"):
        with urllib.request.urlopen(
            f"{RELEASES}/latest/download/version.txt", timeout=30
        ) as response:
            version = response.read(128).decode().strip()
        if version_number(version) <= version_number(current_version):
            return None

    release = ManagerRelease(version, manager_name())
    target = Path(sys.executable).resolve()
    # pribalene knihovny noveho programu se musi rozbalit do vlastniho adresare
    env = os.environ | {"PYINSTALLER_RESET_ENVIRONMENT": "1"}
    with tempfile.TemporaryDirectory(prefix=".bod-", dir=target.parent) as directory:
        candidate = Path(directory) / release.filename
        release.download(candidate)
        actual = subprocess.check_output(
            [str(candidate), "--version"], env=env, text=True, timeout=30
        ).strip()
        if actual != f"bod {version}":
            raise ValueError("Verze staženého správce neodpovídá vybranému vydání.")

        command = [
            str(candidate),
            "--root",
            str(root),
            "update",
            "--use-installed-release",
        ]
        if modules is not None:
            command += ["--modules", modules]
        if verbose:
            command.append("--verbose")
        if json_mode:
            command.append("--json")

        # puvodni spravce zustane pouzitelny i pri selhani aktualizace skoly
        result = subprocess.run(command, env=env, check=False).returncode
        if result == 0:
            candidate.replace(target)
        return result
