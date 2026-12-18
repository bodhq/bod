"""OCI transport shared by release tooling and the school installer.

ORAS owns registry authentication, digest verification, concurrent transfers and
its content-addressed cache. Application code only selects pinned artifacts.
"""

import os
import platform
import re
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

from . import DEPLOY_ROOT, console

DIGEST = re.compile(r"sha256:[0-9a-f]{64}")


def linux_platform() -> str:
    architecture = {
        "x86_64": "amd64",
        "amd64": "amd64",
        "aarch64": "arm64",
        "arm64": "arm64",
    }.get(platform.machine().lower())
    if architecture is None:
        raise ValueError("Podporované architektury jsou amd64 a arm64.")
    return f"linux/{architecture}"


def oras_binary() -> str:
    root = Path(getattr(sys, "_MEIPASS", DEPLOY_ROOT))
    bundled = root / "oras"
    if bundled.is_file():
        return str(bundled)
    binary = shutil.which("oras")
    if not binary:
        raise ValueError("ORAS není dostupný. Použij vydaný instalátor bod.")
    return binary


class Artifacts:
    def __init__(self, cache: Path):
        self.cache = cache.resolve()
        self.cache.mkdir(parents=True, exist_ok=True)

    def run(self, *args: str, cwd: Path | None = None) -> None:
        env = dict(os.environ, ORAS_CACHE=str(self.cache))
        console.run([oras_binary(), *args], cwd=cwd, env=env, check=True)

    def pull(
        self,
        reference: str,
        destination: Path,
        *,
        layout: Path | None = None,
        platform: str | None = None,
    ) -> None:
        """Pull a digest pinned release, from a registry or the same offline layout."""
        repository, separator, digest = reference.rpartition("@")
        if not separator or not repository or not DIGEST.fullmatch(digest):
            raise ValueError("Balíček musí být připnutý pomocí @sha256:…")
        if destination.exists():
            raise ValueError(f"Cíl balíčku již existuje: {destination}")
        destination.parent.mkdir(parents=True, exist_ok=True)
        with tempfile.TemporaryDirectory(
            prefix=".pull-", dir=destination.parent
        ) as temp:
            staging = Path(temp) / "package"
            staging.mkdir()
            source = f"{layout.resolve()}@{digest}" if layout is not None else reference
            flags = ["--oci-layout"] if layout is not None else []
            if platform:
                flags += ["--platform", platform]
            self.run("pull", *flags, source, "--output", str(staging))
            staging.rename(destination)

    def resolve(self, reference: str, platform: str) -> str:
        digest = subprocess.check_output(
            [oras_binary(), "resolve", "--platform", platform, reference], text=True
        ).strip()
        if not DIGEST.fullmatch(digest):
            raise ValueError("Registry nevrátila platný digest platformy.")
        return reference.rpartition("@")[0] + "@" + digest

    def export(self, reference: str, layout: Path, tag: str) -> None:
        """Export into a shared OCI layout; existing blobs are reused by ORAS."""
        if not DIGEST.fullmatch(reference.rpartition("@")[2]):
            raise ValueError("Export vyžaduje připnutý digest.")
        if not re.fullmatch(r"[a-zA-Z0-9_][a-zA-Z0-9_.-]{0,127}", tag):
            raise ValueError("Neplatný OCI tag.")
        self.run("copy", reference, "--to-oci-layout", f"{layout.resolve()}:{tag}")
