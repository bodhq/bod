"""vyvojove prikazy z korene bodu"""

import argparse
import os
import shutil
import subprocess
import sys
from pathlib import Path

from scripts.quality.runner import SUITES, UV

ROOT = Path(__file__).resolve().parents[1]
PNPM = ("pnpm", "--silent", "run")
CHECKS = ("scripts/run", "python3", "scripts/checks.py")
DEV = {
    "setup": "dev:setup",
    "db": "db:dev",
    "api": "api:dev",
    "web": "web:dev",
    "modules": "modules:dev",
    "docs": "docs:dev",
}
TEXLIVE_IMAGE = (
    "ghcr.io/xu-cheng/texlive-full:20260701"
    "@sha256:11383430b9a3e48c0b79339f34d8092f942f897d91ab3749d4899d06731fea7f"
)
BUILD = {
    "web": "build:web",
    "api": "build:api",
    "modules": "modules:build",
    "docs": "docs:build",
}
FORMAT = {name: f"format:{name}" for name in ("web", "python", "docs")}
TEST = {"e2e": "test:e2e", "load": "test:load", "deployment": "test:deployment"}


def project() -> Path | None:
    # nikdy nespoustet nahodny sousedni klon bez vyberu vyvojarem
    selected = os.getenv("BODX_PROJECT")
    if not selected and shutil.which("git"):
        config = subprocess.run(
            ["git", "config", "--local", "--get", "bod.bodxProject"],
            capture_output=True,
            text=True,
        )
        selected = config.stdout.strip() if not config.returncode else None
    if not selected:
        return None
    source = Path(selected).expanduser().resolve()
    if (
        not (source / "src/bodx/__main__.py").is_file()
        or not (source / "uv.lock").is_file()
    ):
        raise SystemExit(
            "Vybraný projekt bodx není platný. Ověř BODX_PROJECT a bod.bodxProject."
        )
    return source


def bodx(args: list[str]) -> None:
    source = project()
    command = ["bodx"]
    if source:
        command = ["uv", "run", "--locked", "--project", str(source), "bodx"]
    elif not shutil.which("bodx"):
        raise SystemExit(
            "Chybí bodx v PATH. Pro důvěryhodný klon nastav BODX_PROJECT "
            "nebo git config --local bod.bodxProject CESTA."
        )
    env = {**os.environ, "BODX_AGAINST": str(ROOT)}
    # uv musi pouzit vlastni prostredi bodx, nikoli prostredi serveru
    if source:
        env.pop("UV_PROJECT_ENVIRONMENT", None)
        env.pop("VIRTUAL_ENV", None)
    os.execvpe(command[0], [*command, *(args or ["--help"])], env)


def doctor() -> None:
    failed = False
    for tool in ("git", "node", "pnpm", "uv", "docker"):
        binary = shutil.which(tool)
        print(f"{tool:<14}{binary or 'Chybí v PATH'}")
        failed |= not binary
    for path, remedy in (
        (".env", "cp -n .env.example .env"),
        ("node_modules/.bin/concurrently", "pnpm install --frozen-lockfile"),
        ("packages/api-client/src/media-formats.gen.ts", "pnpm gen:client"),
    ):
        ready = (ROOT / path).is_file()
        print(f"{path:<14}  {'OK' if ready else remedy}")
        failed |= not ready
    if shutil.which("docker"):
        for args in (["compose", "version"], ["info"]):
            try:
                ok = (
                    subprocess.run(
                        ["docker", *args], capture_output=True, timeout=6
                    ).returncode
                    == 0
                )
            except subprocess.TimeoutExpired:
                ok = False
            print(f"Docker {args[0]:<8} {'OK' if ok else 'Nedostupné'}")
            failed |= not ok
    source = project()
    print("bodx          ", source or shutil.which("bodx") or "Volitelný, nenastaveno")
    if failed:
        raise SystemExit(1)


def api_server() -> tuple[str, ...]:
    # zmeny testu a vyvojovych nastroju nemaji restartovat bezici API
    sources = [
        ROOT / "apps/api/server",
        *sorted(ROOT.glob("packages/*/bod_*")),
        *sorted(ROOT.glob("modules/*/api")),
    ]
    watch = [
        arg
        for source in sources
        if source.is_dir()
        for arg in ("--reload-dir", str(source))
    ]
    return (
        "scripts/run",
        *UV,
        "python",
        "-m",
        "uvicorn",
        "server.main:app",
        "--reload",
        *watch,
        "--host",
        "0.0.0.0",
        "--port",
        "8000",
    )


def plan(action: str, target: str | None) -> list[tuple[str, ...]]:
    if target:
        if action == "dev" and target == "api":
            return [api_server()]
        if action == "test" and target in SUITES:
            generate = [(*PNPM, "gen:client")] if target == "web" else []
            return [*generate, (*CHECKS, "unit", "--suite", target)]
        commands = {"dev": DEV, "test": TEST, "build": BUILD, "format": FORMAT}
        return [(*PNPM, commands[action][target])]
    if action == "dev":
        federated = os.environ.get("BOD_FEDERATED") == "1"
        names = ("api", "web", "modules") if federated else ("api", "web")
        steps = [(*PNPM, "modules:build:dev")] if federated else []
        return [
            *steps,
            (
                "concurrently",
                "-k",
                "-n",
                ",".join(names),
                *(f"pnpm {DEV[name]}" for name in names),
            ),
        ]
    if action == "format":
        return [(*PNPM, name) for name in FORMAT.values()]
    client = (*PNPM, "gen:client")
    if action == "test":
        return [client, (*CHECKS, "unit")]
    if action == "typecheck":
        return [client, (*CHECKS, "typecheck")]
    if action in ("build", "check"):
        steps = [(*PNPM, "check:api"), client]
        if action == "check":
            steps.extend([(*PNPM, "lint"), (*CHECKS, "typecheck"), (*CHECKS, "unit")])
        return [*steps, (*PNPM, "build:web")]
    raise ValueError(action)


def demo(args: list[str]) -> None:
    os.chdir(ROOT)
    command = [
        str(ROOT / "scripts/run"),
        *UV,
        "python",
        "-m",
        "scripts.playground",
        *args,
    ]
    os.execvp(command[0], command)


def thesis() -> None:
    os.chdir(ROOT)
    (ROOT / "dist/docs").mkdir(parents=True, exist_ok=True)
    command = [
        "docker",
        "run",
        "--rm",
        "--platform",
        "linux/amd64",
        "--network",
        "none",
        "--user",
        f"{os.getuid()}:{os.getgid()}",
        "--entrypoint",
        "bash",
        "-v",
        f"{ROOT / 'docs'}:/work/docs:ro",
        "-v",
        f"{ROOT / 'scripts/latex'}:/work/scripts/latex:ro",
        "-v",
        f"{ROOT / 'dist/docs'}:/work/dist/docs",
        "-w",
        "/work",
        TEXLIVE_IMAGE,
        "scripts/latex",
    ]
    os.execvp(command[0], command)


def main(args: list[str]) -> None:
    if args[:1] == ["bodx"]:
        bodx(args[1:])
        return
    if args[:1] == ["demo"]:
        demo(args[1:])
        return
    if args[:1] == ["thesis"]:
        thesis()
        return
    if args[:2] == ["test", "--suite"] and len(args) == 3:
        args = ["test", args[2]]
    if len(args) == 2 and args[0] == "test" and args[1].startswith("--suite="):
        args = ["test", args[1].split("=", 1)[1]]
    if args[:2] == ["test", "e2e"] and len(args) > 2:
        os.execvp(PNPM[0], [*PNPM, TEST["e2e"], *args[2:]])
        return
    if args and args[0] == "help":
        args = [*args[1:], "--help"]
    parser = argparse.ArgumentParser(
        prog="pnpm", description="Vývoj bodu. Spusť pnpm a jméno příkazu."
    )
    commands = parser.add_subparsers(title="Příkazy", dest="action", metavar="PŘÍKAZ")
    for action, text, choices in (
        ("dev", "Spustit IS nebo jednu část", (*DEV, "doctor")),
        ("format", "Upravit rozestupy, importy a formát", tuple(FORMAT)),
        ("typecheck", "Obnovit klienta a ověřit typy", ()),
        ("test", "Spustit běžné testy nebo vybranou sadu", (*SUITES, *TEST)),
        ("build", "Ověřit schéma a sestavit web nebo vybranou část", tuple(BUILD)),
        ("check", "Ověřit schéma, lint, typy, testy a sestavení webu", ()),
    ):
        command = commands.add_parser(
            action, help=text, description=text, prog=f"pnpm {action}"
        )
        if choices:
            command.add_argument("target", nargs="?", choices=choices)
    parser.epilog = (
        "pnpm dev doctor    Prověřit prostředí bez spuštění služeb\n"
        "pnpm demo          Spustit místní ukázkovou školu\n"
        "pnpm lint          Kontrola pravidel bez zápisu\n"
        "pnpm bodx          Vývoj komunitních modulů\n"
        "pnpm run help test    Přehled testovacích sad"
    )
    parser.formatter_class = argparse.RawDescriptionHelpFormatter
    if not args:
        parser.print_help()
        return
    options = parser.parse_args(args)
    if options.action == "dev" and options.target == "doctor":
        doctor()
        return
    *before, last = plan(options.action, getattr(options, "target", None))
    for step in before:
        result = subprocess.run(step)
        if result.returncode:
            raise SystemExit(
                result.returncode if result.returncode > 0 else 128 - result.returncode
            )
    os.execvp(last[0], last)


if __name__ == "__main__":
    try:
        main(sys.argv[1:])
    except FileNotFoundError as error:
        raise SystemExit(
            f"Chybí nástroj {error.filename}. Spusť pnpm dev doctor."
        ) from None
    except KeyboardInterrupt:
        raise SystemExit(130) from None
