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

ROOT = Path(__file__).resolve().parents[1]


def run(*args, **kwargs):
    return subprocess.run(args, check=True, **kwargs)


def metadata(name):
    if name == "core-web":
        data = tomllib.loads((ROOT / "packages/core-api/pyproject.toml").read_text())
        core_web = json.loads((ROOT / "packages/core-web/package.json").read_text())
        host = json.loads((ROOT / "apps/web/package.json").read_text())
        if (
            core_web["version"] != data["project"]["version"]
            or host["version"] != core_web["version"]
        ):
            raise ValueError("API a frontend jádra mají různé verze.")
        return data["project"]["version"]
    data = tomllib.loads((ROOT / "modules" / name / "api/pyproject.toml").read_text())
    web = json.loads((ROOT / "modules" / name / "web/package.json").read_text())
    if web["version"] != data["project"]["version"]:
        raise ValueError(f"API a frontend modulu {name} mají různé verze.")
    return web["version"]


def normalize_archive(member):
    member.uid = member.gid = member.mtime = 0
    member.uname = member.gname = ""
    member.mode = 0o755 if member.isdir() else 0o644
    return member


def build(name):
    target = ROOT / "dist/packages" / name
    if target.exists():
        shutil.rmtree(target)
    target.mkdir(parents=True)
    env = dict(os.environ, SOURCE_DATE_EPOCH="0")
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
    else:
        env.pop("BOD_MODULE", None)
    (target / ".gitignore").unlink(missing_ok=True)
    shutil.copyfile(ROOT / "LICENSE", target / "LICENSE")
    run("corepack", "pnpm", "--filter", "@bod/web", "build", env=env)
    source = ROOT / (
        "apps/web/dist" if name == "core-web" else f"modules/{name}/web/dist"
    )
    with (
        (target / "web.tar.gz").open("wb") as raw,
        gzip.GzipFile(fileobj=raw, mode="wb", filename="", mtime=0) as compressed,
        tarfile.open(fileobj=compressed, mode="w") as archive,
    ):
        for path in sorted(source.iterdir()):
            if path.name not in {"mf-stats.json", ".vite"}:
                archive.add(path, arcname=path.name, filter=normalize_archive)
    print(target)


def publish(name, registry):
    target = ROOT / "dist/packages" / name
    reference = f"{registry}/web:{name}-{metadata(name)}"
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
        digest = push(name, target, reference, revision)
    output = ROOT / "dist/metadata"
    output.mkdir(parents=True, exist_ok=True)
    (output / f"{name}.json").write_text(
        json.dumps(
            {
                "artifact": reference.rsplit(":", 1)[0] + "@" + digest,
                "version": metadata(name),
            }
        )
        + "\n"
    )


def push(name, target, reference, revision):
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


def catalog(api):
    from bod_module_kit import discover

    from_path = ROOT / "dist/metadata"
    definitions = discover(ROOT / "modules")
    for name in definitions:
        definitions[name].update(json.loads((from_path / f"{name}.json").read_text()))
    web = json.loads((from_path / "core-web.json").read_text())
    data = {
        "format": 1,
        "core": {"version": web["version"], "api": api, "web": web["artifact"]},
        "modules": definitions,
    }
    # The installer uses the same validation before any download or activation.
    output = ROOT / "dist/release.json"
    output.write_text(json.dumps(data, indent=2) + "\n")
    print(output)


def installer(architecture, libc):
    """Produce a standalone Linux manager with the bundled release catalog."""
    version = (ROOT / "deploy/VERSION").read_text().strip()
    base = "python:3.12-alpine3.22" if libc == "musl" else "rockylinux:8-minimal"
    run(
        "docker",
        "build",
        "--platform",
        f"linux/{architecture}",
        "--build-arg",
        f"BUILD_BASE={base}",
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
    target = ROOT / "dist"
    shutil.copyfile(ROOT / "deploy/install.sh", target / "install.sh")
    (target / "version.txt").write_text(version + "\n")
    suffix = "-musl" if libc == "musl" else ""
    binary = target / f"bod-linux-{architecture}{suffix}"
    with binary.open("rb") as source:
        digest = hashlib.file_digest(source, "sha256").hexdigest()
    binary.with_suffix(".sha256").write_text(f"{digest}  {binary.name}\n")


def main():
    os.chdir(ROOT)
    parser = argparse.ArgumentParser(description=__doc__)
    commands = parser.add_subparsers(dest="action", required=True)
    names = [
        "core-web",
        *sorted(path.parent.name for path in (ROOT / "modules").glob("*/module.json")),
    ]
    commands.add_parser("build").add_argument("name", choices=names)
    publisher = commands.add_parser("publish")
    publisher.add_argument("name", choices=names)
    publisher.add_argument("--registry", default="ghcr.io/bodhq/bod")
    commands.add_parser("catalog").add_argument("--api", required=True)
    binary = commands.add_parser("installer")
    binary.add_argument("--arch", choices=("amd64", "arm64"), required=True)
    binary.add_argument("--libc", choices=("gnu", "musl"), default="gnu")
    args = parser.parse_args()
    if args.action == "build":
        build(args.name)
    elif args.action == "publish":
        publish(args.name, args.registry)
    elif args.action == "catalog":
        catalog(args.api)
    else:
        installer(args.arch, args.libc)


if __name__ == "__main__":
    main()
