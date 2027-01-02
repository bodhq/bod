#!/usr/bin/env python3
"""Shared checks; GitHub and local development call the same native tools."""

import argparse
import os
import subprocess
import sys
from pathlib import Path

if not __package__:
    sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from scripts.quality.coverage_policy import MAIN_MINIMUM, main_required
from scripts.quality.runner import (
    DEFAULT_SUITES,
    MESSAGES,
    PNPM,
    SERVICES,
    SUITES,
    UV,
    operation,
    run,
)


def infra() -> None:
    """Check deployment inputs without starting a school or loading its secrets."""
    run("infra.shell", "sh", "-n", "deploy/install.sh")
    # Bez interpolace nektere verze Compose ctou dvojtecku v povinne
    # promenne jako oddelovac svazku. Predame jen fiktivni hodnoty.
    with operation("infra.compose"):
        subprocess.run(
            [
                "docker",
                "compose",
                "--env-file",
                os.devnull,
                "-f",
                "deploy/compose.yml",
                "config",
                "--no-env-resolution",
                "--quiet",
            ],
            check=True,
            env={
                "PATH": os.getenv("PATH", os.defpath),
                "HOME": str(Path.home()),
                "BOD_PROJECT": "bod-check",
                "BOD_RUNTIME": "/tmp/bod-check/runtime",
                "SITE_ADDRESS": "school.invalid",
                "POSTGRES_USER": "example",
                "POSTGRES_DB": "example",
                "POSTGRES_PASSWORD": "unused",
                "DOCKER_DATABASE_URL": "postgresql://example@db:5432/example",
                "ALLOWED_ORIGINS": "https://school.invalid",
                "CREDENTIAL_ENCRYPTION_KEY": "unused",
                **{
                    f"{service.upper()}_IMAGE": f"registry.invalid/{service}:check"
                    for service in ("api", "caddy", "postgres", "redis", "clamav")
                },
            },
        )
    run(
        "infra.installer",
        "docker",
        "buildx",
        "build",
        "--check",
        "--target",
        "artifact",
        "-f",
        "deploy/Dockerfile",
        ".",
    )


def lint(api: bool, web: bool) -> None:
    run("style.config", sys.executable, "scripts/lint/config.py")
    run("style.repository", sys.executable, "scripts/lint/repository.py")
    if api:
        run("python.lint", *UV, "ruff", "check", "--output-format", "json-lines", ".")
        run("python.format", *UV, "ruff", "format", "--check", "--quiet", ".")
        run(
            "python.bandit",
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
        run("web.lint", *PNPM, "exec", "biome", "check", "--error-on-warnings", ".")
        run("style.css", *PNPM, "--silent", "lint:css")
        run("style.layout", *PNPM, "--silent", "lint:layout")
        run("style.docs", *PNPM, "--silent", "lint:docs")


def typecheck(api: bool, web: bool) -> None:
    if api:
        run("api.types", *UV, "mypy", "-O", "json")
    if web:
        run(
            "web.types",
            *PNPM,
            "--filter",
            "@bod/web",
            "typecheck",
            "--pretty",
            "false",
        )
        run(
            "client.types",
            *PNPM,
            "--filter",
            "@bod/api-client",
            "typecheck",
            "--pretty",
            "false",
        )


def selected_suites(api: bool, web: bool, suite: str | None) -> tuple[str, ...]:
    enabled = tuple(
        name
        for name in (DEFAULT_SUITES if suite is None else (suite,))
        if (web if name == "web" else api)
    )
    if not enabled:
        raise ValueError(MESSAGES["disabled_suite"])
    if suite == "integration":
        for key in SERVICES:
            if not os.getenv(key, "").strip():
                raise ValueError(MESSAGES["required_service"].format(name=key))
    return enabled


def unit(api: bool, web: bool, suite: str | None = None) -> None:
    for name in selected_suites(api, web, suite):
        command = SUITES[name]
        if main_required():
            if name == "web":
                command += (f"--coverage.thresholds.lines={MAIN_MINIMUM}",)
            elif name == "api" and "--api-part=" not in os.getenv("PYTEST_ADDOPTS", ""):
                # V CI se minimum počítá až po spojení obou částí.
                command += (f"--cov-fail-under={MAIN_MINIMUM}",)
        run(f"{name}.tests", *command)


def enabled_flag(name: str) -> bool:
    value = os.getenv(name, "true")
    if value not in ("true", "false"):
        raise ValueError(MESSAGES["invalid_flag"].format(name=name))
    return value == "true"


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("check", choices=("lint", "typecheck", "unit", "infra"))
    parser.add_argument(
        "--suite",
        choices=tuple(SUITES),
    )
    args = parser.parse_args()
    if args.suite and args.check != "unit":
        parser.error("--suite requires unit")
    if args.check == "infra":
        infra()
        sys.exit(0)
    try:
        api = enabled_flag("BOD_API")
        web = enabled_flag("BOD_WEB")
        if not (api or web):
            parser.error(MESSAGES["disabled_suite"])
        if args.check == "unit":
            unit(api, web, args.suite)
        else:
            {"lint": lint, "typecheck": typecheck}[args.check](api, web)
    except ValueError as error:
        parser.error(str(error))
