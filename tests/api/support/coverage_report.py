"""Společné pokrytí po úspěchu obou částí testů API."""

import json
import os
import sys
import tomllib
from io import StringIO
from pathlib import Path
from tempfile import TemporaryDirectory

from coverage import Coverage, CoverageData

from scripts.quality.coverage_policy import MAIN_MINIMUM, main_required
from tests.api.support.partition import selection_id

ROOT = Path(__file__).resolve().parents[3]


def selection_count(folder: Path) -> int:
    cases: list[str] = []
    fingerprints = set()
    for part in ("even", "odd"):
        path = folder / f"selection.{part}.json"
        try:
            data = json.loads(path.read_text(encoding="utf-8"))
        except (OSError, ValueError) as error:
            raise ValueError(f"Nelze načíst výběr API {part}.") from error
        if (
            not isinstance(data, dict)
            or data.get("part") != part
            or not isinstance(data.get("cases"), list)
            or not data["cases"]
            or not all(
                isinstance(item, str) and len(item) == 64 for item in data["cases"]
            )
            or not isinstance(data.get("full"), str)
            or len(data["full"]) != 64
        ):
            raise ValueError(f"Neplatný výběr API {part}.")
        cases.extend(data["cases"])
        fingerprints.add(data["full"])
    if len(fingerprints) != 1:
        raise ValueError("Části API nevycházejí ze stejného výběru testů.")
    if len(cases) != len(set(cases)):
        raise ValueError("Některé případy API se spustily vícekrát.")
    if selection_id(cases) not in fingerprints:
        raise ValueError("Spuštěné případy API neodpovídají původnímu výběru.")
    return len(cases)


def api_sources(root: Path) -> set[str]:
    # Nezávisle na výběru coverage.py, aby zúžení konfigurace nezvýšilo výsledek.
    roots = [
        root / "apps/api/server",
        *root.glob("packages/*/bod_*"),
        *root.glob("modules/*/api"),
    ]
    return {
        str(path.resolve())
        for directory in roots
        for path in directory.rglob("*.py")
        if path.is_file()
    }


def combined_percent(folder: Path, *, root: Path = ROOT) -> float:
    expected = api_sources(root)
    with TemporaryDirectory() as work:
        result = Coverage(data_file=str(Path(work) / ".coverage"), config_file=False)
        for name in ("even", "odd"):
            path = folder / f"coverage.{name}"
            if not path.is_file():
                raise ValueError(f"Chybí měření API {name}.")
            data = CoverageData(basename=str(path))
            data.read()
            measured = data.measured_files()
            if not measured:
                raise ValueError(f"Prázdné měření API {name}.")
            if measured != expected:
                raise ValueError(
                    f"Nesouhlasí zdroje API {name}. "
                    f"Chybí {len(expected - measured)}, "
                    f"navíc {len(measured - expected)}."
                )
            result.get_data().update(data)
        return result.report(file=StringIO())


def require_coverage(percent: float) -> None:
    config = ROOT / "pyproject.toml"
    report = tomllib.loads(config.read_text())["tool"]["coverage"]["report"]
    minimum = report["fail_under"]
    if not 0 < minimum <= 100:
        raise ValueError("Chybí platná dolní hranice pokrytí API.")
    if main_required():
        minimum = max(minimum, MAIN_MINIMUM)
    if not percent >= minimum:
        raise ValueError(f"Pokrytí API {percent:.2f} % nedosáhlo minima {minimum} %.")


if __name__ == "__main__":
    folder = Path(sys.argv[1])
    try:
        count = selection_count(folder)
        percent = combined_percent(folder)
    except ValueError as error:
        raise SystemExit(str(error)) from None
    message = f"Testy API  {count} případů. Pokrytí API  {percent:.2f} %"
    print(message)
    if summary := os.environ.get("GITHUB_STEP_SUMMARY"):
        with Path(summary).open("a") as out:
            print(message, file=out)
    try:
        require_coverage(percent)
    except ValueError as error:
        raise SystemExit(str(error)) from None
