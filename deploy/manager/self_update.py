import os
import platform
import re
import shutil
import subprocess
import sys
import tempfile
import urllib.request
from pathlib import Path

from . import console
from .installation import checksum

RELEASES = "https://github.com/bodhq/bod/releases"


def refresh(root, modules, *, current_version, verbose=False, json_mode=False):
    """Use the latest manager for online updates; keep the old binary on failure."""
    with console.step("manager", "Kontrola správce"):
        with urllib.request.urlopen(
            f"{RELEASES}/latest/download/version.txt", timeout=30
        ) as response:
            version = response.read(128).decode().strip()
        if not re.fullmatch(r"v[0-9]+\.[0-9]+\.[0-9]+", version):
            raise ValueError("Vydání nemá platnou verzi.")
    if tuple(map(int, version[1:].split("."))) <= tuple(
        map(int, current_version[1:].split("."))
    ):
        return None
    architecture = {"x86_64": "amd64", "aarch64": "arm64", "arm64": "arm64"}.get(
        platform.machine()
    )
    if architecture is None or sys.platform != "linux":
        raise ValueError("Automatická aktualizace podporuje Linux amd64 a arm64.")
    suffix = "-musl" if any(Path("/lib").glob("ld-musl-*.so.1")) else ""
    name = f"bod-linux-{architecture}{suffix}"
    url = f"{RELEASES}/download/{version}/{name}"
    target = Path(sys.executable).resolve()
    with urllib.request.urlopen(url + ".sha256", timeout=30) as response:
        record = response.read(1024).decode().split()
    if len(record) != 2 or record[1] != name:
        raise ValueError("Vydání nemá platný kontrolní součet.")
    expected = record[0]
    if not re.fullmatch(r"[0-9a-f]{64}", expected):
        raise ValueError("Vydání nemá platný kontrolní součet.")
    descriptor, temporary = tempfile.mkstemp(prefix=".bod-", dir=target.parent)
    candidate = Path(temporary)
    try:
        with (
            os.fdopen(descriptor, "wb") as output,
            urllib.request.urlopen(url, timeout=60) as response,
        ):
            shutil.copyfileobj(response, output)
        if checksum(candidate) != expected:
            raise ValueError("Kontrolní součet nového správce nesouhlasí.")
        candidate.chmod(0o755)
        command = [
            str(candidate),
            "--root",
            str(root),
            "update",
            "--use-installed-release",
        ]
        if modules:
            command += ["--modules", modules]
        if verbose:
            command.append("--verbose")
        if json_mode:
            command.append("--json")
        env = os.environ | {"PYINSTALLER_RESET_ENVIRONMENT": "1"}
        # pribalene knihovny nepredavame novemu procesu ani hostitelskemu dockeru
        if "LD_LIBRARY_PATH_ORIG" in env:
            env["LD_LIBRARY_PATH"] = env["LD_LIBRARY_PATH_ORIG"]
        else:
            env.pop("LD_LIBRARY_PATH", None)
        result = subprocess.run(command, env=env, check=False).returncode
        if result == 0:
            candidate.replace(target)
        return result
    finally:
        candidate.unlink(missing_ok=True)
