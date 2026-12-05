#!/usr/bin/env python3
"""Validate pull request metadata and select the affected CI jobs."""

import argparse
import json
import os
import re
import subprocess
from pathlib import Path


def metadata():
    branch = os.environ["BOD_BRANCH"]
    title = os.environ["BOD_TITLE"]
    exempt = branch in {"main", "develop"} or branch.startswith("dependabot/")
    valid = 5 <= len(branch) <= 50 and re.fullmatch(
        r"(feat|fix|docs|chore|refactor|test|infra)/[a-z0-9-]+", branch
    )
    if not exempt and not valid:
        raise SystemExit("Use feat/name or refactor/name (5–50 characters).")
    title_pattern = (
        r"(build|chore|ci|docs|feat|fix|perf|refactor|revert|style|test)"
        r"\((api|web|e2e|deps|deps-dev|chore|docs|infra)\)!?: [^A-Z].*"
    )
    if not re.fullmatch(title_pattern, title):
        raise SystemExit("Use a title such as feat(web): add timetable.")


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
                ["git", "diff", "--name-only", base, "HEAD"], text=True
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

    shared = changed(
        "package.json",
        ".npmrc",
        ".nvmrc",
        ".python-version",
        "tsconfig.base.json",
        "biome.json",
        "pnpm-",
        "uv.lock",
        "pyproject.toml",
        "scripts/",
        "deploy/",
        ".github/",
    )
    names = [
        "core-web",
        *sorted(path.parent.name for path in Path("modules").glob("*/module.json")),
    ]
    manifests = tuple(f"modules/{name}/module.json" for name in names[1:])
    api = shared or changed(
        "apps/api/",
        "packages/core-api/",
        "packages/module-kit/",
        "tests/api/",
        "tests/deploy/",
        *manifests,
        *(f"modules/{name}/api/" for name in names[1:]),
    )
    web_shared = shared or changed(
        "apps/web/", "apps/api/schema/", "packages/core-web/", "packages/api-client/"
    )
    web = web_shared or changed(
        "tests/web/",
        "tests/e2e/",
        *manifests,
        *(f"modules/{name}/web/" for name in names[1:]),
    )
    packages = (
        names
        if web_shared
        else [name for name in names[1:] if changed(f"modules/{name}/")]
    )
    architectures = ["amd64", "arm64"] if release else ["amd64"]
    runners = {"amd64": "ubuntu-24.04", "arm64": "ubuntu-24.04-arm"}
    values = {
        "api": api,
        "web": web,
        "release": release,
        "packages": {"name": packages},
        "build_packages": bool(packages),
        "images": {
            "include": [
                {"arch": arch, "runner": runners[arch]} for arch in architectures
            ]
        },
        "installers": {
            "include": [
                {"arch": arch, "runner": runners[arch], "libc": libc}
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
