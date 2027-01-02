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
from deploy.manager.platforms import ARCHITECTURES, installer_name
from deploy.manager.self_update import version_number
from scripts.commit_conventions import validate_message
from scripts.quality.coverage_policy import main_required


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
                [
                    "git",
                    "diff",
                    "--no-renames",
                    "--name-only",
                    "-z",
                    base,
                    "HEAD",
                    "--",
                ],
                text=True,
            )
        except (subprocess.CalledProcessError, UnicodeDecodeError):
            return cls(None, modules)
        # oddeleni nulou zachova diakritiku i nazvy se zalomenim radku
        return cls(tuple(path for path in diff.split("\0") if path), modules)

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
            "scripts/ci.py",
            "scripts/quality/coverage_policy.py",
            "scripts/quality/runner.py",
            "scripts/build.py",
            "scripts/packages.py",
            "scripts/release/artifacts.py",
            "scripts/release/verify_image.py",
            "scripts/release/verify_registry.py",
            "scripts/release/wheels.py",
            "LICENSE",
            ".github/actions/setup-env/",
            ".github/workflows/ci.yml",
        )

    def api_changed(self) -> bool:
        return self.touches(
            ".python-version",
            "uv.lock",
            "pyproject.toml",
            "scripts/demo",
            "scripts/playground/",
            "apps/api/",
            "packages/core-api/",
            "packages/module-kit/",
            "tests/__init__.py",
            "tests/api/",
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
            ".editorconfig",
            "pnpm-",
            "scripts/serve_modules.py",
            "scripts/workspace.py",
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
            "scripts/demo",
            "scripts/playground/",
            "packages/core-api/bod_core/auth/templates/reset.html",
            "stylelint.config.mjs",
            "tests/tooling/css.test.mjs",
            "tests/web/",
            "tests/e2e/",
            *(f"modules/{name}/web/" for name in self.modules),
        )

    def packages(self, shared: bool) -> list[str]:
        # metadata kontroluji verzi jadra a wheels odvozuje vyjimky ze zavislosti API
        if shared or self.touches(
            "uv.lock",
            "packages/module-kit/",
            "pyproject.toml",
            "apps/api/pyproject.toml",
            "packages/core-api/pyproject.toml",
            "deploy/manager/__init__.py",
            "deploy/manager/images.py",
            "deploy/manager/platforms.py",
            "deploy/manager/files.py",
            "deploy/manager/artifacts.py",
            "deploy/manager/console.py",
            "deploy/__init__.py",
        ):
            return ["core-web", *self.modules]
        return [name for name in self.modules if self.touches(f"modules/{name}/")]

    def jobs(self, release: bool) -> dict[str, object]:
        tooling = self.tooling_changed()
        # spoustec a katalog cte kontrola API i webu, ne sestaveni balicku
        checks = self.touches(
            "scripts/checks.py",
            "scripts/quality/messages.json",
            "scripts/quality/reports.py",
        )
        removed = self.removed_module()
        # u izolovane zmeny nastroju nebo instalace nespoustime databazove sluzby
        api_tests = release or tooling or checks or removed or self.api_changed()
        deploy_tests = api_tests or self.touches("deploy/", "tests/deploy/")
        tooling_tests = api_tests or self.touches(
            "tests/tooling/",
            "scripts/commit_conventions.py",
            "deploy/manager/self_update.py",
            "deploy/manager/console.py",
            "deploy/manager/files.py",
            "deploy/__init__.py",
            "deploy/manager/__init__.py",
            "deploy/manager/images.py",
            "deploy/manager/platforms.py",
        )
        node = tooling or self.node_changed()
        # seznam agend urcuje sdilene balicky hostitele i ostatnich agend
        shared = (
            node
            or removed
            or self.web_shared_changed()
            or self.touches(*self.manifests)
        )
        packages = self.packages(shared)
        return {
            "api": api_tests or deploy_tests or tooling_tests,
            "api_tests": api_tests,
            "deploy_tests": deploy_tests,
            "tooling_tests": tooling_tests,
            "api_image": tooling or removed or self.api_image_changed(),
            "installer_check": release
            or tooling
            or self.touches(
                "deploy/", ".dockerignore", "packages/module-kit/", "scripts/checks.py"
            ),
            "docs": node or self.docs_changed(),
            "web": shared or checks or self.web_changed(),
            "release": release,
            "build_packages": bool(packages),
            "release_notes": bool(packages)
            or self.touches("scripts/release/modules.jq"),
            **build_matrices(packages, release),
        }


def build_matrices(packages: list[str], release: bool) -> dict[str, object]:
    runners = {"amd64": "ubuntu-24.04", "arm64": "ubuntu-24.04-arm"}
    architectures = ARCHITECTURES if release else ("amd64",)
    images = [{"arch": arch, "runner": runners[arch]} for arch in architectures]
    # stejne kombinace pro sestaveni spravce a overeni jeho offline exportu
    installers = [
        {
            "arch": arch,
            "runner": runners[arch],
            "libc": libc,
            "base": base,
            "binary": installer_name(arch, libc),
        }
        for arch in ARCHITECTURES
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
    changes = ChangeSet.from_git(None if release else os.environ.get("BOD_BASE"))
    if release or changes.touches("deploy/VERSION"):
        version = Path("deploy/VERSION").read_text().strip()
        try:
            version_number(version)
        except ValueError as error:
            raise SystemExit(str(error)) from None
        if release and os.environ.get("BOD_VERSION") != version:
            raise SystemExit("Značka vydání neodpovídá deploy/VERSION.")
    jobs = changes.jobs(release)
    if main_required():
        jobs.update(api=True, api_tests=True, web=True)
    # u samostatne zmeny textu nebo YAML nevyzadujeme sestaveni cele dokumentace
    jobs["style_only"] = not (jobs["web"] or jobs["docs"]) and (
        changes.files is None
        or any(
            path.endswith((".md", ".yaml", ".yml")) or path.startswith(".prettier")
            for path in changes.files
        )
    )
    write_outputs(jobs)


# pro kazdy vystup vyberu jsou povinne vsechny odpovidajici ulohy
CHECKS = {
    "api": ("api",),
    "api_tests": ("api", "api-part", "api-tests", "integration"),
    "deploy_tests": ("api",),
    "tooling_tests": ("api",),
    "web": ("web", "browser"),
    "docs": ("docs",),
}
VALIDATION = {"build_packages": "validate-packages", "api_image": "validate-image"}
STAGED = {"build-packages", "build-api-image"}


def gate() -> None:
    needs = json.loads(os.environ["BOD_NEEDS"])
    if not isinstance(needs, dict) or not all(
        isinstance(v, dict) for v in needs.values()
    ):
        raise SystemExit("Chybí výsledky kontrol CI.")
    results = {job: data.get("result") for job, data in needs.items()}
    if results.get("changes") != "success":
        raise SystemExit("Výběr kontrol CI nebyl úspěšný.")
    outputs = needs["changes"].get("outputs")
    flags = {*CHECKS, *VALIDATION, "release"}
    if not isinstance(outputs, dict) or any(
        outputs.get(key) not in ("true", "false") for key in flags
    ):
        raise SystemExit("Výběr kontrol CI je neúplný.")

    if main_required() and any(
        outputs[key] != "true" for key in ("api", "api_tests", "web")
    ):
        raise SystemExit("Pro main musí proběhnout API, web i E2E.")
    release = outputs["release"] == "true"
    if release and any(outputs[key] != "true" for key in flags):
        raise SystemExit("Pro vydání je nutný úplný výběr kontrol.")
    required = {
        job for key, jobs in CHECKS.items() if outputs[key] == "true" for job in jobs
    }
    if release:
        required.update(STAGED)
    else:
        required.update(
            job for key, job in VALIDATION.items() if outputs[key] == "true"
        )

    failed = {
        job for job, result in results.items() if result not in ("success", "skipped")
    }
    failed.update(job for job in required if results.get(job) != "success")
    if failed:
        raise SystemExit(
            "Neúspěšné nebo chybějící kontroly CI: " + ", ".join(sorted(failed))
        )


if __name__ == "__main__":
    commands = {"metadata": metadata, "scope": scope, "gate": gate}
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("command", choices=commands)
    commands[parser.parse_args().command]()
