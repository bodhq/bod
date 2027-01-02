"""Kontroly rozdělení testů a společného pokrytí bez spouštění školního API."""

import json
import os
import subprocess
import sys
import unittest
from pathlib import Path
from tempfile import TemporaryDirectory
from types import SimpleNamespace
from unittest.mock import Mock, patch

import pytest
from coverage import CoverageData

from tests.api.support.coverage_report import (
    combined_percent,
    require_coverage,
    selection_count,
)
from tests.api.support.partition import (
    Selection,
    fingerprint,
    pytest_collection_modifyitems,
    selection_id,
)


class ApiPartition(unittest.TestCase):
    def test_parts_are_disjoint_and_complete_for_odd_collection_sizes(self):
        names = ["case[b]", "z", "case[a]", "a", "m"]
        selected = []
        for part in ("even", "odd"):
            items = [SimpleNamespace(nodeid=name) for name in names]
            config = Mock()
            config.option.api_selection = None
            config.getoption.return_value = part
            pytest_collection_modifyitems(config, items)
            selected.extend(item.nodeid for item in items)
        self.assertCountEqual(selected, names)

    def test_combines_hit_lines_and_requires_both_reports(self):
        with TemporaryDirectory() as work:
            folder = Path(work).resolve()
            source = folder / "apps/api/server/example.py"
            source.parent.mkdir(parents=True)
            source.write_text("x = 1\ny = 2\nz = 3\n")
            for part, lines in (("even", [1, 2]), ("odd", [2, 3])):
                data = CoverageData(basename=str(folder / f"coverage.{part}"))
                data.add_lines({str(source): lines})
                data.write()
                data.close()
                if part == "even":
                    with self.assertRaisesRegex(ValueError, "odd"):
                        combined_percent(folder, root=folder)
            self.assertEqual(combined_percent(folder, root=folder), 100)

    def test_api_parts_require_all_sources_even_when_merged_result_looks_complete(self):
        with TemporaryDirectory() as work:
            folder = Path(work).resolve()
            shared = folder / "packages/demo/bod_demo/shared.py"
            module = folder / "modules/example/api/main.py"
            for source in (shared, module):
                source.parent.mkdir(parents=True)
                source.write_text("x = 1\n")
            (module.parent / "alias.py").symlink_to(shared)
            for part in ("even", "odd"):
                data = CoverageData(basename=str(folder / f"coverage.{part}"))
                data.add_lines({str(shared): [1]})
                if part == "even":
                    data.add_lines({str(module): [1]})
                data.write()
                data.close()
            with self.assertRaisesRegex(ValueError, "odd.*Chybí 1, navíc 0"):
                combined_percent(folder, root=folder)
            module.unlink()
            with self.assertRaisesRegex(ValueError, "even.*Chybí 0, navíc 1"):
                combined_percent(folder, root=folder)

    def test_main_threshold_is_applied_before_rounding(self):
        with patch.dict(os.environ, BOD_COVERAGE_TARGET="main"):
            require_coverage(80)
            with self.assertRaises(ValueError):
                require_coverage(79.9999)
        with patch.dict(os.environ, BOD_COVERAGE_TARGET="develop"):
            require_coverage(75)

    def test_rejects_undercovered_combined_api(self):
        require_coverage(100)
        for percent in (0, 49.99, 74.99, float("nan")):
            with (
                self.subTest(percent=percent),
                self.assertRaisesRegex(ValueError, "minima"),
            ):
                require_coverage(percent)

    def test_requires_exactly_one_run_of_each_selected_case(self):
        names = [fingerprint(name) for name in ["case[a]", "case[b]", "other"]]
        full = selection_id(names)
        with TemporaryDirectory() as work:
            folder = Path(work)

            def write(part, cases, original=full):
                (folder / f"selection.{part}.json").write_text(
                    json.dumps({"part": part, "full": original, "cases": cases})
                )

            write("even", names[::2])
            with self.assertRaisesRegex(ValueError, "odd"):
                selection_count(folder)
            write("odd", names[1::2])
            self.assertEqual(selection_count(folder), 3)
            write("odd", [names[0]])
            with self.assertRaisesRegex(ValueError, "vícekrát"):
                selection_count(folder)
            write("odd", [fingerprint("replacement")])
            with self.assertRaisesRegex(ValueError, "původnímu"):
                selection_count(folder)
            write("odd", names[1::2], selection_id(names[:2]))
            with self.assertRaisesRegex(ValueError, "stejného"):
                selection_count(folder)
            write("odd", names[1::2])
            write("even", [names[0]])
            with self.assertRaisesRegex(ValueError, "původnímu"):
                selection_count(folder)

    def test_rejects_missing_worker_proof_and_missing_teardown(self):
        session = SimpleNamespace(
            config=SimpleNamespace(option=SimpleNamespace(collectonly=False))
        )
        with TemporaryDirectory() as work:
            target = Path(work) / "selection.json"
            proof = selection_id([fingerprint("case")])
            for missing in ("worker", "teardown"):
                with self.subTest(missing=missing):
                    selection = Selection(target, "even")
                    selection.pytest_testnodedown(
                        SimpleNamespace(workeroutput={"api_selection": proof})
                    )
                    selection.pytest_runtest_logreport(
                        SimpleNamespace(when="setup", nodeid="case")
                    )
                    if missing == "worker":
                        selection.pytest_testnodedown(SimpleNamespace(workeroutput={}))
                        selection.pytest_runtest_logreport(
                            SimpleNamespace(when="teardown", nodeid="case")
                        )
                    with self.assertRaisesRegex(
                        pytest.UsageError, "Procesy" if missing == "worker" else "úklid"
                    ):
                        selection.pytest_sessionfinish(session, 0)
                    self.assertFalse(target.exists())

    def test_worker_reports_include_parametrized_and_skipped_cases(self):
        with TemporaryDirectory() as work:
            folder = Path(work)
            (folder / "test_sample.py").write_text(
                "import pytest\n"
                "@pytest.mark.parametrize('name', ['first', 'second'])\n"
                "def test_case(name): assert name\n"
                "@pytest.mark.skip\n"
                "def test_skipped(): pass\n"
            )
            for part in ("even", "odd"):
                target = folder / f"selection.{part}.json"
                subprocess.run(
                    [
                        sys.executable,
                        "-m",
                        "pytest",
                        "-q",
                        "-n",
                        "2",
                        "-p",
                        "tests.api.support.partition",
                        f"--api-part={part}",
                        f"--api-selection={target}",
                    ],
                    cwd=folder,
                    env=dict(
                        os.environ,
                        PYTHONPATH=str(Path(__file__).resolve().parents[2]),
                        PYTEST_ADDOPTS="",
                    ),
                    check=True,
                    timeout=60,
                    capture_output=True,
                )
                self.assertNotIn("test_sample", target.read_text())
            self.assertEqual(selection_count(folder), 3)
