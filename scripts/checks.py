#!/usr/bin/env python3
"""Shared checks; GitHub and local development call the same native tools."""

import argparse
import os
import subprocess
from pathlib import Path

UV = ["uv", "run", "--locked", "--all-packages"]
PNPM = ["corepack", "pnpm"]


def run(*command):
    subprocess.run(command, check=True)


def lint(api, web):
    if api:
        run(*UV, "ruff", "check", ".")
        run(*UV, "ruff", "format", "--check", ".")
        run(
            *UV,
            "bandit",
            "-r",
            "apps/api/server",
            "packages/core-api",
            "packages/module-kit",
            *sorted(map(str, Path("modules").glob("*/api"))),
            "-c",
            "apps/api/pyproject.toml",
        )
    if web:
        run(*PNPM, "exec", "biome", "check", "--error-on-warnings", ".")


def typecheck(api, web):
    if api:
        run(*UV, "mypy")
    if web:
        run(*PNPM, "--filter", "@bod/web", "typecheck")
        run(*PNPM, "--filter", "@bod/api-client", "typecheck")


def unit(api, web):
    if api:
        run(*UV, "pytest")
        for suite in ("tests/deploy", "tests/tooling"):
            run(*UV, "python", "-m", "unittest", "discover", "-s", suite, "-v")
    if web:
        run(*PNPM, "--filter", "@bod/web", "test")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("check", choices=("lint", "typecheck", "unit"))
    args = parser.parse_args()
    commands = {"lint": lint, "typecheck": typecheck, "unit": unit}
    commands[args.check](
        os.environ.get("BOD_API", "true") == "true",
        os.environ.get("BOD_WEB", "true") == "true",
    )
