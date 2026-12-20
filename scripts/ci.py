#!/usr/bin/env python3
"""Validate pull request metadata and select the affected CI jobs."""

import argparse
import json
import os
import re
import subprocess
from pathlib import Path

from deploy.manager.images import INSTALLER_IMAGES
from scripts.commit_conventions import validate_message


def metadata():
    branch = os.environ["BOD_BRANCH"]
    title = os.environ["BOD_TITLE"]
    exempt = branch in {"main", "develop"} or branch.startswith("dependabot/")
    valid = 5 <= len(branch) <= 50 and re.fullmatch(
        r"(feat|fix|refactor|docs|test|chore|ci|perf|build|infra)/[a-z0-9-]+", branch
    )
    if not exempt and not valid:
        raise SystemExit("Use feat/name or refactor/name (5–50 characters).")
    try:
        validate_message(title + "\n\n" + os.environ.get("BOD_BODY", ""))
    except ValueError as error:
        raise SystemExit(f"Invalid PR metadata: {error}") from error


def scope():
    release = os.environ.get("BOD_RELEASE") == "true"
    if (
        release
        and os.environ.get("BOD_VERSION", "")
        != Path("deploy/VERSION").read_text().strip()
    ):
        raise SystemExit("Release tag must match deploy/VERSION")
    base = os.environ.get("BOD_BASE")
    try:
        files = (
            subprocess.check_output(
                ["git", "diff", "--no-renames", "--name-only", base, "HEAD", "--"],
                text=True,
            ).splitlines()
            if base
            else None
        )
    except subprocess.CalledProcessError:
        files = None

    def changed(*prefixes):
        return (
            release or files is None or any(path.startswith(prefixes) for path in files)
        )

    tooling = changed(
        "scripts/run",
        "scripts/checks.py",
        "scripts/ci.py",
        "scripts/packages.py",
        "scripts/wheels.py",
        "LICENSE",
        ".github/actions/setup-env/",
        ".github/workflows/ci.yml",
    )
    python = tooling or changed(
        ".python-version",
        "uv.lock",
        "pyproject.toml",
        "deploy/",
        "scripts/demo_school.py",
        "scripts/extract_registry_ss026_codes.py",
        "scripts/commit_conventions.py",
    )
    node = tooling or changed(
        "package.json",
        ".npmrc",
        ".nvmrc",
        "tsconfig.base.json",
        "biome.json",
        "pnpm-",
        "scripts/serve_modules.py",
    )
    names = [
        "core-web",
        *sorted(path.parent.name for path in Path("modules").glob("*/module.json")),
    ]
    manifests = tuple(f"modules/{name}/module.json" for name in names[1:])
    removed = any(
        path.startswith("modules/")
        and path.endswith("/module.json")
        and path not in manifests
        for path in files or []
    )
    docs = node or changed(
        "apps/docs/",
        "docs/content/",
        "apps/web/public/",
        "docs/assets/",
        "packages/core-web/src/ui/styles/",
        "packages/core-web/src/ui/actions/button-interactions.ts",
    )
    api = (
        python
        or removed
        or changed(
            "apps/api/",
            "packages/core-api/",
            "packages/module-kit/",
            "tests/api/",
            "tests/deploy/",
            "tests/tooling/",
            *manifests,
            *(f"modules/{name}/api/" for name in names[1:]),
        )
    )
    web_shared = (
        node
        or removed
        or changed(
            "apps/web/",
            "apps/api/schema/",
            "packages/core-web/",
            "packages/api-client/",
        )
    )
    web = web_shared or changed(
        "scripts/lint/",
        "tests/web/",
        "tests/e2e/",
        *manifests,
        *(f"modules/{name}/web/" for name in names[1:]),
    )
    packages = (
        names
        if web_shared or changed("uv.lock", "packages/module-kit/", "pyproject.toml")
        else [name for name in names[1:] if changed(f"modules/{name}/")]
    )
    architectures = ["amd64", "arm64"] if release else ["amd64"]
    runners = {"amd64": "ubuntu-24.04", "arm64": "ubuntu-24.04-arm"}
    package_jobs = [
        {
            "name": name,
            "arch": arch,
            "runner": runners["amd64" if arch == "any" else arch],
        }
        for name in packages
        for arch in (["any"] if name == "core-web" else architectures)
    ]
    values = {
        "api": api,
        "docs": docs,
        "api_image": tooling
        or removed
        or changed(
            "apps/api/Dockerfile",
            "apps/api/pyproject.toml",
            "apps/api/README.md",
            "apps/api/server/",
            "packages/core-api/",
            "packages/module-kit/",
            "uv.lock",
            "pyproject.toml",
            ".dockerignore",
            *(f"modules/{name}/api/pyproject.toml" for name in names[1:]),
        ),
        "web": web,
        "release": release,
        "packages": {"include": package_jobs},
        "build_packages": bool(packages),
        "images": {
            "include": [
                {"arch": arch, "runner": runners[arch]} for arch in architectures
            ]
        },
        "installers": {
            "include": [
                {
                    "arch": arch,
                    "runner": runners[arch],
                    "libc": libc,
                    "base": INSTALLER_IMAGES[libc],
                }
                for arch in ["amd64", "arm64"]
                for libc in ["gnu", "musl"]
            ]
        },
    }
    records = "".join(
        key + "=" + json.dumps(value, separators=(",", ":")) + "\n"
        for key, value in values.items()
    )
    if os.environ.get("GITHUB_OUTPUT"):
        with open(os.environ["GITHUB_OUTPUT"], "a") as output:
            output.write(records)
    else:
        print(records, end="")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("command", choices=("metadata", "scope"))
    {"metadata": metadata, "scope": scope}[parser.parse_args().command]()
