#!/usr/bin/env python3
"""Shared checks; GitHub and local development call the same native tools."""

import argparse
import json
import os
import re
import shlex
import subprocess
import sys
import time
import xml.etree.ElementTree as ET
from collections.abc import Iterator
from concurrent.futures import ThreadPoolExecutor
from contextlib import contextmanager
from pathlib import Path
from tempfile import TemporaryDirectory
from typing import IO

if not __package__:
    sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from scripts.quality import reports as check_reports
from scripts.quality.coverage_policy import MAIN_MINIMUM, main_required

UV = ["uv", "run", "--locked", "--all-packages"]
PNPM = ["corepack", "pnpm"]


CATALOG = json.loads(
    (Path(__file__).parent / "quality/messages.json").read_text(encoding="utf-8")
)
MESSAGES: dict[str, str] = CATALOG["en" if os.getenv("BOD_LANG") == "en" else "cs"]


def report(action: str, status: str, elapsed_ms: int, detail: str) -> None:
    result = f"{MESSAGES[action]}  {MESSAGES[status]}  {elapsed_ms} ms"
    print(result, file=sys.stderr)
    if detail:
        print(f"  {detail}", file=sys.stderr)

    write_summary(f"- {result} {detail}".rstrip())


def write_summary(line: str) -> None:
    # do souhrnu nepatri argumenty prikazu ani text vystupu podprocesu
    summary = os.getenv("GITHUB_STEP_SUMMARY")
    if summary and os.getenv("GITHUB_ACTIONS") == "true":
        try:
            with Path(summary).open("a", encoding="utf-8") as output:
                output.write(line + "\n")
        except OSError:
            print(MESSAGES["summary"], file=sys.stderr)


# nativni prikaz pro mistni diagnostiku nema zalezet na vstupu z nastroje
STRUCTURED = {
    "python.format": (
        "Ruff",
        "scripts/run uv run --locked --all-packages ruff format --check .",
    ),
    "python.bandit": (
        "Bandit",
        "scripts/run uv run --locked --all-packages bandit -r apps/api/server "
        "packages/core-api packages/module-kit modules/*/api "
        "-c apps/api/pyproject.toml",
    ),
    "python.lint": ("Ruff", "scripts/run uv run --locked --all-packages ruff check ."),
    "api.types": ("mypy", "scripts/run uv run --locked --all-packages mypy"),
    "web.lint": ("Biome", "pnpm exec biome check --error-on-warnings ."),
    "web.types": ("TypeScript", "pnpm --filter @bod/web typecheck"),
    "client.types": ("TypeScript", "pnpm --filter @bod/api-client typecheck"),
}
MAX_DIAGNOSTICS = check_reports.MAX_DIAGNOSTICS
# Vyber sady, spusteni a napoveda pri chybe sdileji stejne argumenty.
PYTEST = (*UV, "python", "-m", "pytest")
SERVICES = ("TEST_POSTGRES_URL", "TEST_REDIS_URL")
SUITES: dict[str, tuple[str, ...]] = {
    "api": (*PYTEST, "-m", "not postgres and not redis"),
    **{
        name: (*UV, "python", "-m", "unittest", "discover", "-s", f"tests/{name}", "-v")
        for name in ("deploy", "tooling")
    },
    "web": (*PNPM, "--filter", "@bod/web", "run", "test"),
    "integration": (*PYTEST, "-m", "postgres or redis", "--no-cov"),
    # Kontrola PR musi fungovat i pred instalaci uv a zavislosti aplikace.
    "metadata": (
        sys.executable,
        "-m",
        "unittest",
        "-v",
        "tests.tooling.test_commit_conventions",
        "tests.tooling.test_ci",
        "tests.tooling.test_workspace_commands",
    ),
}
DEFAULT_SUITES = ("api", "deploy", "tooling", "web")


def suite_environment(action: str) -> dict[str, str]:
    env = os.environ.copy()
    # I neoznacene scenare pouziji PostgreSQL, pokud fixture najde jeho adresu.
    if action == "api.tests":
        for key in SERVICES:
            env.pop(key, None)
    return env


def retry_command(action: str, command: tuple[str, ...]) -> str:
    if command[0] == sys.executable:
        return shlex.join(("python3", *command[1:]))
    prefix = tuple(f"{key}=" for key in SERVICES) if action == "api.tests" else ()
    return shlex.join((*prefix, "scripts/run", *command))


def safe_text(value: str) -> str:
    text = " ".join(value.split())
    if not text.isprintable() or re.search(
        r"(?i)://|::|##\[|##vso\[|password|authorization|cookie|secret|"
        r"bearer\s|(?:token|api[_-]?key)\s*[:=]",
        text,
    ):
        return MESSAGES["hidden"]
    return text if len(text) <= 500 else text[:500] + " " + MESSAGES["shortened"]


def diagnostic(action: str, raw: bytes) -> str | None:
    if action == "python.format":
        # stabilni Ruff bez preview nepodporuje JSON pro formatovani
        prefix = b"Would reformat: "
        if not raw.startswith(prefix):
            return None
        name = raw[len(prefix) :].decode("utf-8", "replace").rstrip()
        return (
            format_diagnostic(name, 0, 0, "error", MESSAGES["needs_format"], None)
            if name
            else None
        )
    if action in ("web.types", "client.types"):
        parsed = check_reports.typescript(raw)
        return format_diagnostic(**parsed) if parsed else None
    try:
        item = json.loads(raw)
    except (ValueError, RecursionError):
        return None
    if not isinstance(item, dict):
        return None
    if action == "python.lint":
        location = item.get("location")
        if not isinstance(location, dict):
            return None
        filename = item.get("filename")
        row, column = location.get("row"), location.get("column")
    else:
        filename = item.get("file")
        row, column = item.get("line"), item.get("column")
        # mypy cisluje sloupce od nuly, Ruff od jedne
        if type(column) is int:
            column += 1
    return format_diagnostic(
        filename,
        row,
        column,
        item.get("severity"),
        item.get("message"),
        item.get("code"),
    )


def format_diagnostic(
    filename: object,
    row: object,
    column: object,
    severity: object,
    message: object,
    code: object,
) -> str | None:
    if (
        not isinstance(filename, str)
        or not isinstance(message, str)
        or not isinstance(severity, str)
        or severity not in ("error", "warning", "note")
        or type(row) is not int
        or type(column) is not int
        or (code is not None and not isinstance(code, str))
    ):
        return None

    path = Path(filename)
    if path.is_absolute():
        try:
            path = path.relative_to(Path.cwd())
        except ValueError:
            path = Path(path.name)
    source = safe_text(str(path))
    if row > 0:
        source += f":{row}"
        if column > 0:
            source += f":{column}"
    rule = f" {safe_text(code)}" if code else ""
    return f"{source}  {MESSAGES[severity]}{rule}  {safe_text(message)}"


def count_messages(stream: IO[bytes], action: str = "") -> int:
    count = 0
    for raw in check_reports.records(stream):
        if action == "web.lint" and raw:
            # souhrn Biome opakuje vysledek z reportu
            line = raw.decode("utf-8", "replace").strip()
            if re.fullmatch(
                r"check ━+|× Some (errors|warnings) were emitted "
                r"while running checks\.",
                line,
            ):
                continue
        count += 1
    return count


def run_structured(action: str, command: tuple[str, ...]) -> int:
    tool, retry = STRUCTURED[action]
    with TemporaryDirectory(prefix="bod-check-") as directory:
        path = Path(directory) / (
            "bandit.json" if action == "python.bandit" else "biome.xml"
        )
        if action == "python.bandit":
            command += ("--quiet", "--format", "json", "--output", str(path))
        if action == "web.lint":
            command += (
                "--reporter=checkstyle",
                f"--reporter-file={path}",
                "--max-diagnostics=none",
            )
        return collect_diagnostics(action, command, path, tool, retry)


def collect_diagnostics(
    action: str, command: tuple[str, ...], path: Path, tool: str, retry: str
) -> int:
    shown = omitted = unknown = 0
    warnings: dict[str, None] = {}
    # diagnostika uv nesmi prerusit zaznam JSON ani zablokovat plny proud
    with (
        ThreadPoolExecutor(max_workers=1) as pool,
        subprocess.Popen(
            command, stdout=subprocess.PIPE, stderr=subprocess.PIPE
        ) as process,
    ):
        assert process.stdout is not None and process.stderr is not None
        # Bandit uklada nalezy do souboru, varovani pise na stderr
        stream, other = process.stdout, process.stderr
        if action == "python.bandit":
            stream, other = other, stream
        notices = pool.submit(count_messages, other, action)
        for raw in check_reports.records(stream):
            if raw is None or shown >= MAX_DIAGNOSTICS:
                omitted += 1
                continue
            if action in ("web.types", "client.types") and raw.startswith(
                (b"> @bod/web@", b"> @bod/api-client@", b"> tsc --noEmit")
            ):
                continue
            if action == "python.bandit":
                notice = check_reports.bandit_notice(raw, MESSAGES)
                if notice is None:
                    unknown += 1
                elif len(warnings) < MAX_DIAGNOSTICS:
                    warnings.setdefault(
                        format_diagnostic(**notice) or MESSAGES["hidden"], None
                    )
                else:
                    omitted += 1
                continue
            line = diagnostic(action, raw)
            if line is None:
                unknown += 1
            else:
                print(f"  {line}", file=sys.stderr)
                shown += 1
        unknown += notices.result()
        code = process.wait()
    if action in ("web.lint", "python.bandit"):
        try:
            items = (
                check_reports.bandit(path, MESSAGES)
                if action == "python.bandit"
                else check_reports.biome(path)
            )
            for item in items:
                line = format_diagnostic(**item)
                if action == "python.bandit":
                    code = code or 1
                if line is None:
                    raise ValueError("Invalid diagnostic")
                elif shown < MAX_DIAGNOSTICS:
                    print(f"  {line}", file=sys.stderr)
                    shown += 1
                else:
                    omitted += 1
        except (ET.ParseError, OSError, ValueError, RecursionError):
            print(MESSAGES["invalid_diagnostics"].format(tool=tool), file=sys.stderr)
            code = code or 1
    for warning in warnings:
        if shown < MAX_DIAGNOSTICS:
            print(f"  {warning}", file=sys.stderr)
            shown += 1
        else:
            omitted += 1
    if unknown:
        print(MESSAGES["unknown"].format(tool=tool, count=unknown), file=sys.stderr)
    if omitted:
        print(MESSAGES["omitted"].format(count=omitted), file=sys.stderr)
    if unknown or omitted or shown or code > 0:
        print(MESSAGES["retry"].format(command=retry), file=sys.stderr)
    return code


def run_tests(action: str, command: tuple[str, ...]) -> int:
    retry = retry_command(action, command)
    results = check_reports.TestReport(MESSAGES, safe_text)
    unittest = action in ("metadata.tests", "tooling.tests", "deploy.tests")
    with TemporaryDirectory(prefix="bod-results-") as directory:
        path = Path(directory) / "results.xml"
        if action == "web.tests":
            command += ("--reporter=junit", f"--outputFile={path}")
        elif not unittest:
            command += (f"--junitxml={path}",)
        with (
            ThreadPoolExecutor(max_workers=1) as pool,
            subprocess.Popen(
                command,
                env=suite_environment(action),
                stdout=subprocess.PIPE,
                stderr=subprocess.PIPE,
            ) as process,
        ):
            assert process.stdout is not None and process.stderr is not None
            if unittest:
                notices = pool.submit(count_messages, process.stdout)
                results.unittest(process.stderr)
            else:
                notices = pool.submit(
                    results.web_notices if action == "web.tests" else count_messages,
                    process.stderr,
                )
                results.metrics_from(process.stdout)
            unknown = notices.result()
            code = process.wait()
        if not unittest:
            try:
                results.junit(path)
            except (ET.ParseError, OSError, ValueError):
                results.total = None
    for line in results.render():
        print(f"  {line}", file=sys.stderr)
    if os.getenv("GITHUB_ACTIONS") == "true" and results.total:
        write_summary(f"- {MESSAGES[action]}  " + " / ".join(results.summary()))
    if action == "web.tests" and not code:
        cache = Path(os.environ.get("BOD_CACHE_DIR", Path.home() / ".cache/bod"))
        if not check_reports.complete_web_coverage(
            Path.cwd(), cache / "coverage/web/coverage-summary.json"
        ):
            print(MESSAGES["incomplete_web_coverage"], file=sys.stderr)
            code = 1
    if results.failed:
        code = code or 1
    if not results.total:
        print(MESSAGES["invalid_report"], file=sys.stderr)
        code = code or 1
    elif action == "integration.tests" and results.skipped == results.total:
        print(MESSAGES["skipped_integration"], file=sys.stderr)
        code = code or 1
    if unknown:
        print(
            MESSAGES["unknown"].format(tool=MESSAGES[action], count=unknown),
            file=sys.stderr,
        )
    if results.omitted:
        print(MESSAGES["omitted"].format(count=results.omitted), file=sys.stderr)
    if code > 0 or unknown or results.omitted or results.warnings:
        print(MESSAGES["retry"].format(command=retry), file=sys.stderr)
    return code


class OperationError(ValueError):
    """lokalizovana chyba urcena pro zobrazeni obsluze."""


@contextmanager
def operation(action: str) -> Iterator[None]:
    print(MESSAGES[action], MESSAGES["started"], sep="  ", file=sys.stderr, flush=True)
    start = time.monotonic_ns()
    detail = ""
    status = "failed"
    code = 0
    try:
        yield
    except subprocess.CalledProcessError as error:
        if action.startswith("package."):
            tool = error.cmd[0]
            key = "registry_error" if tool == "oras" else "tool_failure"
            print(MESSAGES[key].format(tool=safe_text(tool)), file=sys.stderr)
        code = error.returncode
        if code < 0:
            detail = MESSAGES["signal"].format(number=-code)
            code = 128 - code
        else:
            detail = MESSAGES["exit"].format(code=code)
        if code in (130, 143):
            status = "cancelled"
    except OperationError as error:
        code = 1
        detail = safe_text(str(error))
    except FileNotFoundError as error:
        code = 127
        detail = MESSAGES["missing"].format(
            program=safe_text(Path(error.filename).name)
            if error.filename
            else MESSAGES[action]
        )
    except OSError as error:
        code = 126
        detail = MESSAGES["unavailable"].format(
            program=safe_text(Path(error.filename).name)
            if error.filename
            else MESSAGES[action]
        )
    except KeyboardInterrupt:
        code = 130
        status = "cancelled"
    else:
        status = "succeeded"
    report(action, status, (time.monotonic_ns() - start) // 1_000_000, detail)
    if code:
        raise SystemExit(code)


def run(action: str, *command: str) -> None:
    with operation(action):
        if action in STRUCTURED:
            code = run_structured(action, command)
        elif action.endswith(".tests"):
            code = run_tests(action, command)
        else:
            code = subprocess.run(command).returncode
        if code:
            raise subprocess.CalledProcessError(code, command)


def infra() -> None:
    """Check deployment inputs without starting a school or loading its secrets."""
    run("infra.shell", "sh", "-n", "deploy/install.sh")
    # Bez interpolace nektere verze Compose ctou dvojtecku v povinne
    # promenne jako oddelovac svazku. Predame jen fiktivni hodnoty.
    with operation("infra.compose"):
        subprocess.run(
            [
                "docker",
                "compose",
                "--env-file",
                os.devnull,
                "-f",
                "deploy/compose.yml",
                "config",
                "--no-env-resolution",
                "--quiet",
            ],
            check=True,
            env={
                "PATH": os.getenv("PATH", os.defpath),
                "HOME": str(Path.home()),
                "BOD_PROJECT": "bod-check",
                "BOD_RUNTIME": "/tmp/bod-check/runtime",
                "SITE_ADDRESS": "school.invalid",
                "POSTGRES_USER": "example",
                "POSTGRES_DB": "example",
                "POSTGRES_PASSWORD": "unused",
                "DOCKER_DATABASE_URL": "postgresql://example@db:5432/example",
                "ALLOWED_ORIGINS": "https://school.invalid",
                "CREDENTIAL_ENCRYPTION_KEY": "unused",
                **{
                    f"{service.upper()}_IMAGE": f"registry.invalid/{service}:check"
                    for service in ("api", "caddy", "postgres", "redis", "clamav")
                },
            },
        )
    run(
        "infra.installer",
        "docker",
        "buildx",
        "build",
        "--check",
        "--target",
        "artifact",
        "-f",
        "deploy/Dockerfile",
        ".",
    )


def lint(api: bool, web: bool) -> None:
    run("style.config", sys.executable, "scripts/lint/config.py")
    run("style.repository", sys.executable, "scripts/lint/repository.py")
    if api:
        run("python.lint", *UV, "ruff", "check", "--output-format", "json-lines", ".")
        run("python.format", *UV, "ruff", "format", "--check", "--quiet", ".")
        run(
            "python.bandit",
            *UV,
            "bandit",
            "-r",
            "apps/api/server",
            "packages/core-api",
            "packages/module-kit",
            *sorted(map(str, Path("modules").glob("*/api"))),
            "-c",
            "apps/api/pyproject.toml",
        )
    if web:
        run("web.lint", *PNPM, "exec", "biome", "check", "--error-on-warnings", ".")
        run("style.css", *PNPM, "--silent", "lint:css")
        run("style.layout", *PNPM, "--silent", "lint:layout")
        run("style.docs", *PNPM, "--silent", "lint:docs")


def typecheck(api: bool, web: bool) -> None:
    if api:
        run("api.types", *UV, "mypy", "-O", "json")
    if web:
        run(
            "web.types",
            *PNPM,
            "--filter",
            "@bod/web",
            "typecheck",
            "--pretty",
            "false",
        )
        run(
            "client.types",
            *PNPM,
            "--filter",
            "@bod/api-client",
            "typecheck",
            "--pretty",
            "false",
        )


def selected_suites(api: bool, web: bool, suite: str | None) -> tuple[str, ...]:
    enabled = tuple(
        name
        for name in (DEFAULT_SUITES if suite is None else (suite,))
        if (web if name == "web" else api)
    )
    if not enabled:
        raise ValueError(MESSAGES["disabled_suite"])
    if suite == "integration":
        for key in SERVICES:
            if not os.getenv(key, "").strip():
                raise ValueError(MESSAGES["required_service"].format(name=key))
    return enabled


def unit(api: bool, web: bool, suite: str | None = None) -> None:
    for name in selected_suites(api, web, suite):
        command = SUITES[name]
        if main_required():
            if name == "web":
                command += (f"--coverage.thresholds.lines={MAIN_MINIMUM}",)
            elif name == "api" and "--api-part=" not in os.getenv("PYTEST_ADDOPTS", ""):
                # V CI se minimum počítá až po spojení obou částí.
                command += (f"--cov-fail-under={MAIN_MINIMUM}",)
        run(f"{name}.tests", *command)


def enabled_flag(name: str) -> bool:
    value = os.getenv(name, "true")
    if value not in ("true", "false"):
        raise ValueError(MESSAGES["invalid_flag"].format(name=name))
    return value == "true"


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("check", choices=("lint", "typecheck", "unit", "infra"))
    parser.add_argument(
        "--suite",
        choices=tuple(SUITES),
    )
    args = parser.parse_args()
    if args.suite and args.check != "unit":
        parser.error("--suite requires unit")
    if args.check == "infra":
        infra()
        sys.exit(0)
    try:
        api = enabled_flag("BOD_API")
        web = enabled_flag("BOD_WEB")
        if not (api or web):
            parser.error(MESSAGES["disabled_suite"])
        if args.check == "unit":
            unit(api, web, args.suite)
        else:
            {"lint": lint, "typecheck": typecheck}[args.check](api, web)
    except ValueError as error:
        parser.error(str(error))
