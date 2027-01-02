#!/usr/bin/env python3
"""Build and publish standard wheels/static assets as OCI artifacts."""

import argparse
import json
import os
import tomllib
from pathlib import Path

from deploy.manager.images import INSTALLER_IMAGES
from deploy.manager.platforms import ARCHITECTURES, host_architecture
from scripts.quality.runner import MESSAGES, OperationError, operation
from scripts.release.artifacts import (
    ROOT,
    assemble,
    build,
    catalog,
    installer,
    modules_table,
    package_checksums,
    preview,
    publish,
    publish_api_index,
    publish_image,
)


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
    table = commands.add_parser("modules-table")
    table.add_argument("source", nargs="?", type=Path)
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
    elif args.action == "modules-table":
        modules_table(args.source)
    else:
        installer(args.arch, args.libc)


if __name__ == "__main__":
    main()
