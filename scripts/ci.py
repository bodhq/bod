#!/usr/bin/env python3
"""kontrola metadat pull requestu a vyber uloh CI."""

import argparse
import json
import os
import re
import subprocess
from dataclasses import dataclass
from pathlib import Path

from deploy.manager.images import INSTALLER_IMAGES
from scripts.commit_conventions import validate_message


def metadata() -> None:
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


@dataclass(frozen=True)
class ChangeSet:
    files: tuple[str, ...] | None
    modules: tuple[str, ...]

    @classmethod
    def from_git(cls, base: str | None) -> "ChangeSet":
        modules = tuple(
            sorted(path.parent.name for path in Path("modules").glob("*/module.json"))
        )
        # bez spolehliveho porovnani musi probehnout vsechny kontroly
        if not base:
            return cls(None, modules)
        try:
            diff = subprocess.check_output(
                ["git", "diff", "--no-renames", "--name-only", base, "HEAD", "--"],
                text=True,
            )
        except subprocess.CalledProcessError:
            return cls(None, modules)
        return cls(tuple(diff.splitlines()), modules)

    def touches(self, *prefixes: str) -> bool:
        return self.files is None or any(
            path.startswith(prefixes) for path in self.files
        )

    @property
    def manifests(self) -> tuple[str, ...]:
        return tuple(f"modules/{name}/module.json" for name in self.modules)

    def removed_module(self) -> bool:
        # po odebrani modulu musime overit i zbyvajici zavislosti
        return any(
            path.startswith("modules/")
            and path.endswith("/module.json")
            and path not in self.manifests
            for path in self.files or ()
        )

    def tooling_changed(self) -> bool:
        return self.touches(
            "scripts/run",
            "scripts/checks.py",
            "scripts/ci.py",
            "scripts/packages.py",
            "scripts/wheels.py",
            "LICENSE",
            ".github/actions/setup-env/",
            ".github/workflows/ci.yml",
        )

    def api_changed(self) -> bool:
        if self.touches(
            ".python-version",
            "uv.lock",
            "pyproject.toml",
            "deploy/",
            "scripts/demo_school.py",
            "scripts/extract_registry_ss026_codes.py",
            "scripts/commit_conventions.py",
        ):
            return True
        return self.touches(
            "apps/api/",
            "packages/core-api/",
            "packages/module-kit/",
            "tests/api/",
            "tests/deploy/",
            "tests/tooling/",
            *self.manifests,
            *(f"modules/{name}/api/" for name in self.modules),
        )

    def api_image_changed(self) -> bool:
        return self.touches(
            "apps/api/Dockerfile",
            "apps/api/pyproject.toml",
            "apps/api/README.md",
            "apps/api/server/",
            "packages/core-api/",
            "packages/module-kit/",
            "uv.lock",
            "pyproject.toml",
            ".dockerignore",
            *(f"modules/{name}/api/pyproject.toml" for name in self.modules),
        )

    def node_changed(self) -> bool:
        return self.touches(
            "package.json",
            ".npmrc",
            ".nvmrc",
            "tsconfig.base.json",
            "biome.json",
            "pnpm-",
            "scripts/serve_modules.py",
        )

    def docs_changed(self) -> bool:
        return self.touches(
            "apps/docs/",
            "docs/content/",
            "apps/web/public/",
            "docs/assets/",
            "packages/core-web/src/ui/styles/",
            "packages/core-web/src/ui/actions/button-interactions.ts",
        )

    def web_shared_changed(self) -> bool:
        return self.touches(
            "apps/web/",
            "apps/api/schema/",
            "packages/core-web/",
            "packages/api-client/",
        )

    def web_changed(self) -> bool:
        return self.touches(
            "scripts/lint/",
            "tests/web/",
            "tests/e2e/",
            *self.manifests,
            *(f"modules/{name}/web/" for name in self.modules),
        )

    def packages(self, shared: bool) -> list[str]:
        if shared or self.touches("uv.lock", "packages/module-kit/", "pyproject.toml"):
            return ["core-web", *self.modules]
        return [name for name in self.modules if self.touches(f"modules/{name}/")]

    def jobs(self, release: bool) -> dict[str, object]:
        tooling = self.tooling_changed()
        removed = self.removed_module()
        node = tooling or self.node_changed()
        shared = node or removed or self.web_shared_changed()
        packages = self.packages(shared)
        return {
            "api": tooling or removed or self.api_changed(),
            "api_image": tooling or removed or self.api_image_changed(),
            "docs": node or self.docs_changed(),
            "web": shared or self.web_changed(),
            "release": release,
            "build_packages": bool(packages),
            **build_matrices(packages, release),
        }


def build_matrices(packages: list[str], release: bool) -> dict[str, object]:
    runners = {"amd64": "ubuntu-24.04", "arm64": "ubuntu-24.04-arm"}
    architectures = list(runners) if release else ["amd64"]
    images = [{"arch": arch, "runner": runners[arch]} for arch in architectures]
    # stejne kombinace pro sestaveni spravce a overeni jeho offline exportu
    installers = [
        {
            "arch": arch,
            "runner": runner,
            "libc": libc,
            "base": base,
            "binary": f"bod-linux-{arch}" + ("" if libc == "gnu" else f"-{libc}"),
        }
        for arch, runner in runners.items()
        for libc, base in INSTALLER_IMAGES.items()
    ]
    # staticky web jadra je spolecny, balicky agend mohou obsahovat nativni knihovny
    package_jobs = [
        {
            "name": name,
            "arch": arch,
            "runner": runners["amd64" if arch == "any" else arch],
        }
        for name in packages
        for arch in (["any"] if name == "core-web" else architectures)
    ]
    return {
        "packages": {"include": package_jobs},
        "images": {"include": images},
        "installers": {"include": installers},
        "deployments": {"include": [*images, *installers]},
    }


def write_outputs(values: dict[str, object]) -> None:
    records = "".join(
        key + "=" + json.dumps(value, separators=(",", ":")) + "\n"
        for key, value in values.items()
    )
    if os.environ.get("GITHUB_OUTPUT"):
        with open(os.environ["GITHUB_OUTPUT"], "a") as output:
            output.write(records)
    else:
        print(records, end="")


def scope() -> None:
    release = os.environ.get("BOD_RELEASE") == "true"
    if (
        release
        and os.environ.get("BOD_VERSION", "")
        != Path("deploy/VERSION").read_text().strip()
    ):
        raise SystemExit("Release tag must match deploy/VERSION")
    changes = ChangeSet.from_git(None if release else os.environ.get("BOD_BASE"))
    write_outputs(changes.jobs(release))


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("command", choices=("metadata", "scope"))
    {"metadata": metadata, "scope": scope}[parser.parse_args().command]()
