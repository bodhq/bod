#!/usr/bin/env python3
"""Build and publish standard wheels/static assets as OCI artifacts."""

import argparse
import gzip
import hashlib
import json
import os
import shutil
import subprocess
import tarfile
import tomllib
from pathlib import Path

from deploy.manager.artifacts import linux_platform
from deploy.manager.images import INSTALLER_IMAGES, SERVICE_IMAGES
from scripts.wheels import bundle

ROOT = Path(__file__).resolve().parents[1]


def has_frontend(name):
    if name == "core-web":
        return True
    manifest = json.loads((ROOT / "modules" / name / "module.json").read_text())
    return manifest.get("web", {}).get("enabled", True)


def run(*args, **kwargs):
    return subprocess.run(args, check=True, **kwargs)


def metadata(name):
    if name == "core-web":
        data = tomllib.loads((ROOT / "packages/core-api/pyproject.toml").read_text())
        core_web = json.loads((ROOT / "packages/core-web/package.json").read_text())
        host = json.loads((ROOT / "apps/web/package.json").read_text())
        api = tomllib.loads((ROOT / "apps/api/pyproject.toml").read_text())
        if (
            core_web["version"] != data["project"]["version"]
            or host["version"] != core_web["version"]
            or api["project"]["version"] != core_web["version"]
        ):
            raise ValueError("API a frontend jádra mají různé verze.")
        return data["project"]["version"]
    data = tomllib.loads((ROOT / "modules" / name / "api/pyproject.toml").read_text())
    if not has_frontend(name):
        return data["project"]["version"]
    web = json.loads((ROOT / "modules" / name / "web/package.json").read_text())
    if web["version"] != data["project"]["version"]:
        raise ValueError(f"API a frontend modulu {name} mají různé verze.")
    return web["version"]


def normalize_archive(member):
    member.uid = member.gid = member.mtime = 0
    member.uname = member.gname = ""
    member.mode = 0o755 if member.isdir() else 0o644
    return member


def build(name, architecture):
    metadata(name)
    target = ROOT / "dist/packages" / name / architecture
    if target.exists():
        shutil.rmtree(target)
    target.mkdir(parents=True)
    env = dict(os.environ, SOURCE_DATE_EPOCH="0", BOD_SBOM="1")
    if name != "core-web":
        env["BOD_MODULE"] = name
        run(
            "uv",
            "build",
            "--package",
            f"bod-{name}",
            "--wheel",
            "--out-dir",
            str(target),
            env=env,
        )
        shutil.copyfile(ROOT / "modules" / name / "module.json", target / "module.json")
        bundle(name, target, architecture)
    else:
        env.pop("BOD_MODULE", None)
    (target / ".gitignore").unlink(missing_ok=True)
    shutil.copyfile(ROOT / "LICENSE", target / "LICENSE")
    inventory = ROOT / "dist/sbom" / name / architecture
    if inventory.exists():
        shutil.rmtree(inventory)
    inventory.mkdir(parents=True, exist_ok=True)
    if name != "core-web":
        run(
            "uv",
            "pip",
            "install",
            "--no-index",
            "--no-deps",
            "--python-version",
            "3.12",
            "--python-platform",
            ("x86_64" if architecture == "amd64" else "aarch64") + "-unknown-linux-gnu",
            "--target",
            str(inventory / "site-packages"),
            *(str(wheel) for wheel in sorted(target.glob("*.whl"))),
        )
    if not has_frontend(name):
        print(target)
        return
    run("corepack", "pnpm", "--filter", "@bod/web", "build", env=env)
    source = ROOT / (
        "apps/web/dist" if name == "core-web" else f"modules/{name}/web/dist"
    )
    shutil.copyfile(source / "sbom/web.cdx.json", inventory / "web.cdx.json")
    with (
        (target / "web.tar.gz").open("wb") as raw,
        gzip.GzipFile(fileobj=raw, mode="wb", filename="", mtime=0) as compressed,
        tarfile.open(fileobj=compressed, mode="w") as archive,
    ):
        for path in sorted(source.iterdir()):
            if path.name not in {"mf-stats.json", ".vite", "sbom"}:
                archive.add(path, arcname=path.name, filter=normalize_archive)
    print(target)


def publish(name, registry, architecture):
    target = ROOT / "dist/packages" / name / architecture
    reference = f"{registry}/web:{name}-{metadata(name)}" + (
        f"-{architecture}" if name != "core-web" else ""
    )
    revision = run(
        "git", "rev-parse", "HEAD", capture_output=True, text=True
    ).stdout.strip()
    existing = subprocess.run(
        ["oras", "manifest", "fetch", reference], capture_output=True, text=True
    )
    if existing.returncode == 0:
        manifest = json.loads(existing.stdout)
        expected = {}
        for path in sorted(target.iterdir()):
            with path.open("rb") as source:
                expected[path.name] = (
                    "sha256:" + hashlib.file_digest(source, "sha256").hexdigest()
                )
        published = {
            layer.get("annotations", {}).get("org.opencontainers.image.title"): layer[
                "digest"
            ]
            for layer in manifest.get("layers", [])
        }
        if published != expected:
            raise ValueError(f"Balíček {name} se změnil; před vydáním zvyš jeho verzi.")
        digest = run(
            "oras", "resolve", reference, capture_output=True, text=True
        ).stdout.strip()
    else:
        if not any(
            message in existing.stderr.lower()
            for message in ("not found", "manifest unknown", "404")
        ):
            raise ValueError("Nelze ověřit existující verzi balíčku v registry.")
        digest = push(name, target, reference, revision, architecture)
    output = ROOT / "dist/metadata"
    output.mkdir(parents=True, exist_ok=True)
    (
        output
        / (f"{name}.json" if name == "core-web" else f"{name}-{architecture}.json")
    ).write_text(
        json.dumps(
            {
                "artifact": reference.rsplit(":", 1)[0] + "@" + digest,
                "version": metadata(name),
            }
        )
        + "\n"
    )


def push(name, target, reference, revision, architecture):
    files = [
        f"{path.name}:application/octet-stream" for path in sorted(target.iterdir())
    ]
    result = run(
        "oras",
        "push",
        reference,
        "--artifact-type",
        "application/vnd.bod.core.web.v1"
        if name == "core-web"
        else "application/vnd.bod.module.v1",
        *(
            ["--artifact-platform", f"linux/{architecture}"]
            if name != "core-web"
            else []
        ),
        "--format",
        "json",
        "--annotation",
        f"org.opencontainers.image.revision={revision}",
        "--annotation",
        "org.opencontainers.image.source=https://github.com/bodhq/bod",
        "--annotation",
        f"org.opencontainers.image.version={metadata(name)}",
        *files,
        cwd=target,
        capture_output=True,
        text=True,
    )
    descriptor = json.loads(result.stdout)
    digest = descriptor.get("digest") or descriptor.get("descriptor", {}).get("digest")
    if not digest:
        raise ValueError("ORAS nevrátil digest publikovaného balíčku.")
    return digest


def combine(name, registry):
    """Publish the standard OCI index after both native wheelhouses are ready."""
    folder = ROOT / "dist/metadata"
    variants = [
        json.loads((folder / f"{name}-{arch}.json").read_text())
        for arch in ("amd64", "arm64")
    ]
    if any(item["version"] != metadata(name) for item in variants):
        raise ValueError(f"Varianty modulu {name} mají různé verze.")
    reference = f"{registry}/web:{name}-{metadata(name)}"
    digests = {item["artifact"].rpartition("@")[2] for item in variants}
    existing = subprocess.run(
        ["oras", "manifest", "fetch", reference], capture_output=True, text=True
    )
    if existing.returncode == 0:
        actual = {
            item["digest"] for item in json.loads(existing.stdout).get("manifests", [])
        }
        if actual != digests:
            raise ValueError(f"Index {name} se změnil; zvyš verzi modulu.")
    else:
        if not any(
            value in existing.stderr.lower()
            for value in ("not found", "manifest unknown", "404")
        ):
            raise ValueError("Nelze ověřit existující index modulu.")
        run(
            "oras",
            "manifest",
            "index",
            "create",
            reference,
            *sorted(digests),
            "--artifact-type",
            "application/vnd.bod.module.v1",
        )
    digest = run(
        "oras", "resolve", reference, capture_output=True, text=True
    ).stdout.strip()
    return {
        "artifact": reference.rsplit(":", 1)[0] + "@" + digest,
        "version": metadata(name),
    }


def catalog(api, registry):
    from bod_module_kit import discover

    from_path = ROOT / "dist/metadata"
    definitions = discover(ROOT / "modules")
    for name in definitions:
        definitions[name].update(combine(name, registry))
    web = json.loads((from_path / "core-web.json").read_text())
    data = {
        "format": 1,
        "core": {"version": web["version"], "api": api, "web": web["artifact"]},
        "modules": definitions,
        "services": SERVICE_IMAGES,
    }
    # The installer uses the same validation before any download or activation.
    output = ROOT / "dist/release.json"
    output.write_text(json.dumps(data, indent=2) + "\n")
    print(output)


def installer(architecture, libc):
    """Produce a standalone Linux manager with the bundled release catalog."""
    version = (ROOT / "deploy/VERSION").read_text().strip()
    run(
        "docker",
        "build",
        "--platform",
        f"linux/{architecture}",
        "--build-arg",
        f"BUILD_BASE={INSTALLER_IMAGES[libc]}",
        "--build-arg",
        f"BOD_LIBC={libc}",
        "--build-arg",
        f"BOD_VERSION={version}",
        "-f",
        "deploy/Dockerfile",
        "--target",
        "artifact",
        "--output",
        "type=local,dest=dist",
        ".",
    )


def main():
    os.chdir(ROOT)
    parser = argparse.ArgumentParser(description=__doc__)
    commands = parser.add_subparsers(dest="action", required=True)
    names = [
        "core-web",
        *sorted(path.parent.name for path in (ROOT / "modules").glob("*/module.json")),
    ]
    builder = commands.add_parser("build")
    builder.add_argument("name", choices=names)
    builder.add_argument(
        "--arch",
        choices=("amd64", "arm64", "any"),
        default=linux_platform().split("/")[1],
    )
    publisher = commands.add_parser("publish")
    publisher.add_argument("name", choices=names)
    publisher.add_argument("--registry", default="ghcr.io/bodhq/bod")
    publisher.add_argument(
        "--arch",
        choices=("amd64", "arm64", "any"),
        default=linux_platform().split("/")[1],
    )
    index = commands.add_parser("catalog")
    index.add_argument("--api", required=True)
    index.add_argument("--registry", default="ghcr.io/bodhq/bod")
    binary = commands.add_parser("installer")
    binary.add_argument("--arch", choices=("amd64", "arm64"), required=True)
    binary.add_argument("--libc", choices=("gnu", "musl"), default="gnu")
    args = parser.parse_args()
    if (
        args.action in {"build", "publish"}
        and args.name != "core-web"
        and args.arch == "any"
    ):
        parser.error("Agendy vyžadují --arch amd64 nebo arm64.")
    if args.action == "build":
        build(args.name, "any" if args.name == "core-web" else args.arch)
    elif args.action == "publish":
        publish(
            args.name, args.registry, "any" if args.name == "core-web" else args.arch
        )
    elif args.action == "catalog":
        catalog(args.api, args.registry)
    else:
        installer(args.arch, args.libc)


if __name__ == "__main__":
    main()
