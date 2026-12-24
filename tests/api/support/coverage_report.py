"""Společné pokrytí po úspěchu obou částí testů API."""

import os
import sys
from io import StringIO
from pathlib import Path
from tempfile import TemporaryDirectory

from coverage import Coverage, CoverageData


def combined_percent(folder: Path) -> float:
    with TemporaryDirectory() as work:
        result = Coverage(data_file=str(Path(work) / ".coverage"))
        for name in ("even", "odd"):
            path = folder / f"coverage.{name}"
            if not path.is_file():
                raise ValueError(f"Chybí měření API {name}.")
            data = CoverageData(basename=str(path))
            data.read()
            if not data.measured_files():
                raise ValueError(f"Prázdné měření API {name}.")
            result.get_data().update(data)
        return result.report(file=StringIO())


if __name__ == "__main__":
    message = f"Pokrytí API  {combined_percent(Path(sys.argv[1])):.2f} %"
    print(message)
    if summary := os.environ.get("GITHUB_STEP_SUMMARY"):
        with Path(summary).open("a") as out:
            print(message, file=out)
