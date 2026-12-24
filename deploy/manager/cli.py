"""vstup do spravce, vyber prikazu a spolecne hlaseni chyb."""

import contextlib
import os
import subprocess
import sys
import tarfile
import urllib.error
from argparse import Namespace
from pathlib import Path

from . import DEPLOY_ROOT, console, operations
from .arguments import parse_arguments
from .deployment import Deployment
from .files import read_env
from .installation import Installation, doctor
from .module_catalog import show_modules
from .self_update import refresh

VERSION = (DEPLOY_ROOT / "VERSION").read_text().strip()


def main(argv: list[str] | None = None) -> int:
    os.umask(0o077)
    if getattr(sys, "frozen", False):
        prepare_environment()
    args = parse_arguments(argv, VERSION)
    school = Installation(args.root)
    with console.Console(
        school.root, args.command, verbose=args.verbose, json_mode=args.json
    ) as output:
        code = execute(args, school, output)
        output.finish(code)
        return code


def prepare_environment() -> None:
    # pouzijeme certifikaty skolniho serveru i pro pribaleneho klienta
    if not os.environ.get("SSL_CERT_FILE"):
        for certificates in (
            "/etc/ssl/certs/ca-certificates.crt",
            "/etc/pki/tls/certs/ca-bundle.crt",
            "/etc/ssl/ca-bundle.pem",
            "/etc/ssl/cert.pem",
        ):
            if Path(certificates).is_file():
                os.environ["SSL_CERT_FILE"] = certificates
                break
    # docker musi nacist knihovny hostitele, ne knihovny PyInstalleru
    if "LD_LIBRARY_PATH_ORIG" in os.environ:
        os.environ["LD_LIBRARY_PATH"] = os.environ["LD_LIBRARY_PATH_ORIG"]
    else:
        os.environ.pop("LD_LIBRARY_PATH", None)


def execute(args: Namespace, school: Installation, output: console.Console) -> int:
    try:
        check_installation(args.command, school)
        if args.command == "update":
            result = update_manager(args, school)
            if result is not None:
                # novy proces uz vypsal vysledek, druhy JSON by rozbil automatizaci
                output.delegated = True
                return result
        output.start()
        run_command(args, school)
        return 0
    except KeyboardInterrupt:
        output.fail(
            "Operace byla přerušena.",
            code="interrupted",
            recovery=recovery_hint(school),
        )
        return 130
    except EOFError:
        output.fail(
            "Chybí interaktivní odpověď. Použij úplné volby a --yes.",
            code="input_required",
        )
    except ValueError as error:
        output.fail(str(error), code="invalid_request", recovery=recovery_hint(school))
    except (subprocess.CalledProcessError, subprocess.TimeoutExpired) as error:
        output.fail(
            console.tool_failure(error),
            code="operation_failed",
            recovery=recovery_hint(school),
        )
    except (
        OSError,
        KeyError,
        tarfile.TarError,
        urllib.error.URLError,
    ):
        output.fail(
            "Operaci se nepodařilo dokončit.",
            code="operation_failed",
            recovery=recovery_hint(school),
        )
    return 1


def check_installation(command: str, school: Installation) -> None:
    if command == "update" and not school.config.is_file():
        raise ValueError("Nejprve spusť bod install.")
    if command in {"doctor", "verify", "status", "logs"}:
        return
    if school.images.exists() and "BOD_RUNTIME" not in read_env(school.images):
        raise ValueError(
            "Tato instalace používá původní distribuční kontrakt. "
            "Nejprve uchovej její zálohu. Automatický převod není podporovaný."
        )


def update_manager(args: Namespace, school: Installation) -> int | None:
    # offline vydani a rucne vybrany katalog nesmeji sahat na GitHub
    if (
        not getattr(sys, "frozen", False)
        or args.bundle
        or args.release
        or args.use_installed_release
    ):
        return None
    return refresh(
        school.root,
        args.modules,
        current_version=VERSION,
        verbose=args.verbose,
        json_mode=args.json,
    )


def run_command(args: Namespace, school: Installation) -> None:
    match args.command:
        case "doctor":
            with console.step("environment", "Ověření prostředí"):
                doctor(school.root)
        case "verify":
            operations.verify_backup(args.source, args.max_age_hours)
        case "export":
            deployment = Deployment.open(school, catalog=args.release)
            deployment.export(args.destination, args.modules)
        case "install":
            if args.json and (not args.yes or not args.domain or args.modules is None):
                raise ValueError(
                    "Instalace s --json vyžaduje --yes, --domain a --modules."
                )
            deployment = Deployment.open(
                school, catalog=args.release, bundle=args.bundle
            )
            deployment.install(
                args.modules, domain=args.domain, proxy=args.proxy, yes=args.yes
            )
        case "update":
            deployment = Deployment.open(
                school, catalog=args.release, bundle=args.bundle
            )
            deployment.update(args.modules)
        case "modules":
            run_module_command(args, school)
        case _:
            operations.maintain(school, args)


def run_module_command(args: Namespace, school: Installation) -> None:
    if args.module_action in {"list", "info"}:
        show_modules(Deployment.for_modules(school), getattr(args, "name", None))
        return
    if not school.config.is_file():
        raise ValueError("Nejprve spusť bod install.")
    if args.module_action == "add":
        Deployment.for_modules(school, args.bundle).add_modules(args.names)
    elif args.module_action == "remove":
        with school.lock():
            operations.remove_modules(school, args)


def recovery_hint(school: Installation) -> str:
    with contextlib.suppress(OSError):
        if recovery := school.recovery_command():
            return recovery
    return console.recovery(
        school.root, "status" if school.config.is_file() else "doctor"
    )
