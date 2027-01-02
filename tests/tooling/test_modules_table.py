"""Kontrola generovani Markdown tabulky agend pro poznamky k vydani."""

import unittest

from scripts.quality.runner import OperationError
from scripts.release.artifacts import render_modules_markdown


class ModulesTableTests(unittest.TestCase):
    def test_renders_sorted_table_with_escaped_titles_and_default_web_flag(self):
        table = render_modules_markdown(
            {
                "format": 1,
                "modules": {
                    "timetable": {
                        "id": "timetable",
                        "title": "Rozvrh & Suplování",
                        "version": "0.2.2",
                    },
                    "audit": {
                        "id": "audit",
                        "title": "Kontrola|řádek\nnový",
                        "version": "0.2.2",
                        "web": {"enabled": False},
                    },
                },
            }
        )
        self.assertIn("| Kontrola řádek nový | `audit` | 0.2.2 | ne |", table)
        self.assertIn("| Rozvrh &amp; Suplování | `timetable` | 0.2.2 | ano |", table)
        self.assertLess(table.index("`audit`"), table.index("`timetable`"))

    def test_rejects_invalid_catalog_or_mismatched_module_id(self):
        with self.assertRaises(OperationError):
            render_modules_markdown({"format": 2, "modules": {}})
        with self.assertRaises(OperationError):
            render_modules_markdown(
                {
                    "format": 1,
                    "modules": {"school": {"id": "other", "title": "Škola"}},
                }
            )
        with self.assertRaises(OperationError):
            render_modules_markdown(
                {
                    "format": 1,
                    "modules": {
                        "school": {
                            "id": "school",
                            "title": "Škola",
                            "web": {"enabled": "yes"},
                        }
                    },
                }
            )
