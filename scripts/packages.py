#!/usr/bin/env python3
"""Build and publish standard wheels/static assets as OCI artifacts."""

import argparse
import gzip
import hashlib
import json
import os
import re
import shutil
import subprocess
import tarfile
import tomllib
from pathlib import Path
from typing import Any

from deploy.manager.artifacts import DIGEST
from deploy.manager.files import checksum
from deploy.manager.images import INSTALLER_IMAGES, SERVICE_IMAGES
from deploy.manager.platforms import ARCHITECTURES, host_architecture, installer_name
from scripts import build as builder
from scripts.checks import MESSAGES, OperationError, operation
from scripts.release.wheels import bundle

ROOT = Path(__file__).resolve().parents[1]


def checked_record(value: object) -> dict[str, Any]:
    if not isinstance(value, dict):
        raise OperationError(MESSAGES["invalid_result"])
    return value


def descriptors(value: object) -> list[dict[str, Any]]:
    if not isinstance(value, list) or not value:
        raise OperationError(MESSAGES["invalid_result"])
    return [checked_record(item) for item in value]


def read_record(path: Path) -> dict[str, Any]:
    return checked_record(json.loads(path.read_text()))


def has_frontend(name: str) -> bool:
    if name == "core-web":
        return True
    manifest = read_record(ROOT / "modules" / name / "module.json")
    enabled = checked_record(manifest.get("web", {})).get("enabled", True)
    if not isinstance(enabled, bool):
        raise OperationError(MESSAGES["invalid_result"])
    return enabled


def checked_digest(value: object) -> str:
    if not isinstance(value, str) or not DIGEST.fullmatch(value):
        raise OperationError(MESSAGES["no_digest"])
    return value


def resolve(reference: str) -> str:
    return checked_digest(builder.capture("oras", "resolve", reference).strip())


def version(data: dict[str, Any]) -> str:
    value = checked_record(data["project"])["version"]
    if not isinstance(value, str) or not value:
        raise OperationError(MESSAGES["invalid_result"])
    return value


def metadata(name: str) -> str:
    if name == "core-web":
        data = tomllib.loads((ROOT / "packages/core-api/pyproject.toml").read_text())
        core_web = read_record(ROOT / "packages/core-web/package.json")
        host = read_record(ROOT / "apps/web/package.json")
        api = tomllib.loads((ROOT / "apps/api/pyproject.toml").read_text())
        if (
            core_web["version"] != version(data)
            or host["version"] != core_web["version"]
            or version(api) != core_web["version"]
        ):
            raise OperationError(MESSAGES["core_version"])
        return version(data)
    data = tomllib.loads((ROOT / "modules" / name / "api/pyproject.toml").read_text())
    if not has_frontend(name):
        return version(data)
    web = read_record(ROOT / "modules" / name / "web/package.json")
    if web["version"] != version(data):
        raise OperationError(MESSAGES["module_version"].format(name=name))
    return version(data)


def preview() -> None:
    """Vstup pro kontrolu poznamek k vydani bez pristupu k registru."""
    metadata("core-web")
    modules = {}
    for path in sorted((ROOT / "modules").glob("*/module.json")):
        name = path.parent.name
        modules[name] = {**read_record(path), "version": metadata(name)}
    print(json.dumps({"format": 1, "modules": modules}))


def normalize_archive(member: tarfile.TarInfo) -> tarfile.TarInfo:
    member.uid = member.gid = member.mtime = 0
    member.uname = member.gname = ""
    member.mode = 0o755 if member.isdir() else 0o644
    return member


def build(name: str, architecture: str) -> None:
    metadata(name)
    target = ROOT / "dist/packages" / name / architecture
    if target.exists():
        shutil.rmtree(target)
    target.mkdir(parents=True)
    env = dict(os.environ, SOURCE_DATE_EPOCH="0", BOD_SBOM="1")
    if name != "core-web":
        env["BOD_MODULE"] = name
        builder.command(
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
        builder.command(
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
    builder.web(env)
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


def package_checksums(name: str, architecture: str, *, check: bool) -> None:
    dist = ROOT / "dist"
    target = dist / "packages" / name / architecture
    inventory = dist / "sbom" / name / architecture
    record = dist / "staged.sha256"
    error = MESSAGES["invalid_stage"].format(name=name)
    required = {target / "LICENSE"}
    if name != "core-web":
        required.update((target / "module.json", inventory / "api.spdx.json"))
        if not any(target.glob("*.whl")):
            raise OperationError(error)
    if has_frontend(name):
        required.update((target / "web.tar.gz", inventory / "web.cdx.json"))
    # adresar site-packages slouzi jen k vytvoreni soupisu, neprenasi se
    files = sorted(target.glob("*")) + sorted(inventory.glob("*.json"))
    if not required.issubset(files) or any(
        not path.is_file() or path.is_symlink() or path.name.startswith(".")
        for path in files
    ):
        raise OperationError(error)
    content = "".join(
        f"{checksum(path)}  {path.relative_to(dist).as_posix()}\n" for path in files
    ).encode()
    if not check:
        record.write_bytes(content)
    elif not record.is_file() or record.read_bytes() != content:
        raise OperationError(error)


def fetch_manifest(reference: str) -> dict[str, Any] | None:
    result = subprocess.run(
        ["oras", "manifest", "fetch", reference], capture_output=True, text=True
    )
    if result.returncode:
        # chyba spojeni ani prihlaseni neni souhlas s prepsanim existujici verze
        if result.returncode == 1 and re.search(
            r"manifest unknown|\b404 not found\b|: not found\s*$", result.stderr, re.I
        ):
            return None
        result.check_returncode()
    return checked_record(json.loads(result.stdout))


def publish_image(registry: str, architecture: str) -> None:
    version = (ROOT / "deploy/VERSION").read_text().strip()
    reference = f"{registry}/api:{version}-{architecture}"
    dist = ROOT / "dist"
    digest = checked_digest((dist / "api.digest").read_text().strip())
    if fetch_manifest(reference) is None:
        builder.capture(
            "oras", "cp", "--from-oci-layout", f"{dist / 'api.tar'}@{digest}", reference
        )
    if resolve(reference) != digest:
        raise OperationError(MESSAGES["changed_package"].format(name=reference))
    # katalog prevezme overeny otisk, ne aktualni hodnotu promenlive znacky
    (dist / f"api-{architecture}.digest").write_text(digest + "\n")


def image_members(reference: str, digest: str) -> list[str]:
    manifest = fetch_manifest(f"{reference}@{digest}")
    if not manifest:
        raise OperationError(MESSAGES["invalid_result"])
    if "manifests" not in manifest:
        return [digest]
    members = descriptors(manifest["manifests"])
    return [checked_digest(member.get("digest")) for member in members]


def publish_api_index(registry: str) -> str:
    version = (ROOT / "deploy/VERSION").read_text().strip()
    repository = f"{registry}/api"
    reference = f"{repository}:{version}"
    sources = []
    expected = []
    for arch in ARCHITECTURES:
        path = ROOT / "dist/metadata" / f"api-{arch}.digest"
        digest = checked_digest(path.read_text().strip())
        source = f"{repository}@{digest}"
        if source in sources:
            raise OperationError(MESSAGES["invalid_result"])
        sources.append(source)
        # buildx do indexu zahrnuje i doklady puvodu a soupisy zavislosti
        expected.extend(image_members(repository, digest))
    if fetch_manifest(reference) is None:
        builder.capture(
            "docker", "buildx", "imagetools", "create", "--tag", reference, *sources
        )
    digest = resolve(reference)
    if sorted(image_members(repository, digest)) != sorted(expected):
        raise OperationError(MESSAGES["changed_package"].format(name=reference))
    return f"{repository}@{digest}"


def publish(name: str, registry: str, architecture: str) -> None:
    target = ROOT / "dist/packages" / name / architecture
    reference = f"{registry}/web:{name}-{metadata(name)}" + (
        f"-{architecture}" if name != "core-web" else ""
    )
    revision = builder.capture("git", "rev-parse", "HEAD").strip()
    manifest = fetch_manifest(reference)
    if manifest is not None:
        expected = {}
        for path in sorted(target.iterdir()):
            with path.open("rb") as source:
                expected[path.name] = (
                    "sha256:" + hashlib.file_digest(source, "sha256").hexdigest()
                )
        published = {}
        for layer in descriptors(manifest.get("layers")):
            title = checked_record(layer.get("annotations")).get(
                "org.opencontainers.image.title"
            )
            if not isinstance(title, str) or not title or title in published:
                raise OperationError(MESSAGES["invalid_result"])
            published[title] = checked_digest(layer.get("digest"))
        if published != expected:
            raise OperationError(MESSAGES["changed_package"].format(name=name))
        digest = resolve(reference)
    else:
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


def push(
    name: str, target: Path, reference: str, revision: str, architecture: str
) -> str:
    files = [
        f"{path.name}:application/octet-stream" for path in sorted(target.iterdir())
    ]
    result = builder.capture(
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
    )
    descriptor = checked_record(json.loads(result))
    if "digest" not in descriptor and isinstance(descriptor.get("descriptor"), dict):
        descriptor = descriptor["descriptor"]
    return checked_digest(descriptor.get("digest"))


def artifact_digest(item: dict[str, Any], registry: str) -> str:
    artifact = item.get("artifact")
    if not isinstance(artifact, str) or not artifact.startswith(f"{registry}/web@"):
        raise OperationError(MESSAGES["invalid_result"])
    return checked_digest(artifact.partition("@")[2])


def combine(name: str, registry: str) -> dict[str, str]:
    """Publish the standard OCI index after both native wheelhouses are ready."""
    folder = ROOT / "dist/metadata"
    variants = [read_record(folder / f"{name}-{arch}.json") for arch in ARCHITECTURES]
    if any(item["version"] != metadata(name) for item in variants):
        raise OperationError(MESSAGES["module_version"].format(name=name))
    reference = f"{registry}/web:{name}-{metadata(name)}"
    digests = [artifact_digest(item, registry) for item in variants]
    manifest = fetch_manifest(reference)
    if manifest is not None:
        actual = [
            checked_digest(item.get("digest"))
            for item in descriptors(manifest.get("manifests"))
        ]
        if sorted(actual) != sorted(digests):
            raise OperationError(MESSAGES["changed_package"].format(name=name))
    else:
        builder.capture(
            "oras",
            "manifest",
            "index",
            "create",
            reference,
            *sorted(digests),
            "--artifact-type",
            "application/vnd.bod.module.v1",
        )
    digest = resolve(reference)
    return {
        "artifact": reference.rsplit(":", 1)[0] + "@" + digest,
        "version": metadata(name),
    }


def catalog(api: str, registry: str) -> None:
    from bod_module_kit import discover

    from_path = ROOT / "dist/metadata"
    definitions = discover(ROOT / "modules")
    web = read_record(from_path / "core-web.json")
    artifact_digest(web, registry)
    if web.get("version") != metadata("core-web"):
        raise OperationError(MESSAGES["core_version"])
    for name in definitions:
        definitions[name].update(combine(name, registry))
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


def installer(architecture: str, libc: str) -> None:
    """Produce a standalone Linux manager with the bundled release catalog."""
    version = (ROOT / "deploy/VERSION").read_text().strip()
    builder.command(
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


def assemble(version: str) -> None:
    """overi celou sadu pred pripravenim souboru pro navrh vydani."""
    source = ROOT / "dist/installers"
    output = ROOT / "dist/verified-installers"
    script = ROOT / "deploy/install.sh"
    expected_version = (version + "\n").encode()
    if (ROOT / "deploy/VERSION").read_text().strip() != version:
        raise OperationError(MESSAGES["installer_version"])

    binaries: list[Path] = []
    for arch in ARCHITECTURES:
        for libc in INSTALLER_IMAGES:
            folder = source / f"installer-{arch}-{libc}"
            name = installer_name(arch, libc)
            binary = folder / name
            digest = folder / f"{name}.sha256"
            files = (binary, digest, folder / "install.sh", folder / "version.txt")
            if (
                any(path.is_symlink() or not path.is_file() for path in files)
                or (folder / "install.sh").read_bytes() != script.read_bytes()
                or (folder / "version.txt").read_bytes() != expected_version
                or digest.read_bytes() != f"{checksum(binary)}  {name}\n".encode()
            ):
                raise OperationError(MESSAGES["installer_invalid"].format(name=name))
            binaries.extend((binary, digest))

    # samostatny adresar zabrani pribaleni zbytku starsiho sestaveni
    if output.exists():
        raise OperationError(MESSAGES["installer_exists"])
    output.mkdir()
    for path in [script, *binaries]:
        shutil.copy(path, output)
    (output / "version.txt").write_bytes(expected_version)
    print(output)


def main() -> None:
    os.chdir(ROOT)
    parser = argparse.ArgumentParser(description=__doc__)
    commands = parser.add_subparsers(dest="action", required=True)
    names = [
        "core-web",
        *sorted(path.parent.name for path in (ROOT / "modules").glob("*/module.json")),
    ]
    commands.add_parser("preview")
    build_parser = commands.add_parser("build")
    publisher = commands.add_parser("publish")
    checksums = commands.add_parser("checksums")
    checksums.add_argument("--check", action="store_true")
    for package in (build_parser, publisher, checksums):
        package.add_argument("name", choices=names)
        package.add_argument("--arch", choices=(*ARCHITECTURES, "any"))
    publisher.add_argument("--registry", default="ghcr.io/bodhq/bod")
    image = commands.add_parser("publish-image")
    image.add_argument("--arch", choices=ARCHITECTURES, required=True)
    image.add_argument("--registry", default="ghcr.io/bodhq/bod")
    index = commands.add_parser("catalog")
    source = index.add_mutually_exclusive_group(required=True)
    source.add_argument("--api")
    source.add_argument("--staged-api", action="store_true")
    index.add_argument("--registry", default="ghcr.io/bodhq/bod")
    binary = commands.add_parser("installer")
    binary.add_argument("--arch", choices=ARCHITECTURES, required=True)
    binary.add_argument("--libc", choices=tuple(INSTALLER_IMAGES), default="gnu")
    assets = commands.add_parser("assemble")
    assets.add_argument("--version", required=True)
    args = parser.parse_args()
    if (
        args.action in {"build", "publish", "checksums"}
        and args.name != "core-web"
        and args.arch == "any"
    ):
        parser.error("Agendy vyžadují --arch amd64 nebo arm64.")
    with operation(f"package.{args.action}"):
        try:
            execute(args)
        except (
            json.JSONDecodeError,
            tomllib.TOMLDecodeError,
            UnicodeDecodeError,
            KeyError,
        ) as error:
            raise OperationError(MESSAGES["invalid_result"]) from error


def execute(args: argparse.Namespace) -> None:
    if args.action in {"build", "publish", "checksums"}:
        arch = "any" if args.name == "core-web" else args.arch or host_architecture()
        if args.action == "build":
            build(args.name, arch)
        elif args.action == "checksums":
            package_checksums(args.name, arch, check=args.check)
        else:
            publish(args.name, args.registry, arch)
    elif args.action == "preview":
        preview()
    elif args.action == "publish-image":
        publish_image(args.registry, args.arch)
    elif args.action == "catalog":
        api = publish_api_index(args.registry) if args.staged_api else args.api
        catalog(api, args.registry)
    elif args.action == "assemble":
        assemble(args.version)
    else:
        installer(args.arch, args.libc)


if __name__ == "__main__":
    main()
