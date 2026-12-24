"""Kontroly rozdělení testů a společného pokrytí bez spouštění školního API."""

import unittest
from pathlib import Path
from tempfile import TemporaryDirectory
from types import SimpleNamespace
from unittest.mock import Mock

from coverage import CoverageData

from tests.api.support.coverage_report import combined_percent
from tests.api.support.partition import pytest_collection_modifyitems


class ApiPartition(unittest.TestCase):
    def test_parts_are_disjoint_and_complete_for_odd_collection_sizes(self):
        names = ["case[b]", "z", "case[a]", "a", "m"]
        selected = []
        for part in ("even", "odd"):
            items = [SimpleNamespace(nodeid=name) for name in names]
            config = Mock()
            config.getoption.return_value = part
            pytest_collection_modifyitems(config, items)
            selected.extend(item.nodeid for item in items)
        self.assertCountEqual(selected, names)

    def test_combines_hit_lines_and_requires_both_reports(self):
        with TemporaryDirectory() as work:
            folder = Path(work).resolve()
            source = folder / "example.py"
            source.write_text("x = 1\ny = 2\nz = 3\n")
            for part, lines in (("even", [1, 2]), ("odd", [2, 3])):
                data = CoverageData(basename=str(folder / f"coverage.{part}"))
                data.add_lines({str(source): lines})
                data.write()
                data.close()
                if part == "even":
                    with self.assertRaisesRegex(ValueError, "odd"):
                        combined_percent(folder)
            self.assertEqual(combined_percent(folder), 100)
