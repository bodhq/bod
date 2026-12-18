"""Build a module wheelhouse from the shared lock for the production runtime."""

import os
import subprocess
import tomllib
from pathlib import Path

from deploy.manager.images import PYTHON_IMAGE


def export(*arguments: str) -> str:
    return subprocess.check_output(
        [
            "uv",
            "export",
            "--frozen",
            "--no-dev",
            "--no-emit-workspace",
            "--no-header",
            *arguments,
        ],
        text=True,
    )


def bundle(name: str, target: Path, architecture: str) -> None:
    # format PEP 751 je standardni; neparsujeme interni uv.lock.
    # podminene zavislosti jadra mohou byt v linuxovem runtime nepristupne.
    core = tomllib.loads(export("--package", "bod-api", "--format", "pylock.toml"))
    exclusions = [
        flag
        for package in core["packages"]
        if "marker" not in package
        for flag in ("--no-emit-package", package["name"])
    ]
    requirements = export("--package", f"bod-{name}", "--no-annotate", *exclusions)
    (target / "requirements.txt").write_text(requirements)
    if not requirements.strip():
        return
    subprocess.run(
        [
            "docker",
            "run",
            "--rm",
            "--platform",
            f"linux/{architecture}",
            "--user",
            f"{os.getuid()}:{os.getgid()}",
            "--mount",
            f"type=bind,source={target},target=/wheels",
            "--env",
            "PIP_NO_CACHE_DIR=1",
            "--env",
            "PIP_DISABLE_PIP_VERSION_CHECK=1",
            PYTHON_IMAGE,
            "python",
            "-m",
            "pip",
            "download",
            "--only-binary=:all:",
            "--require-hashes",
            "--no-deps",
            "--dest",
            "/wheels",
            "--requirement",
            "/wheels/requirements.txt",
        ],
        check=True,
    )
