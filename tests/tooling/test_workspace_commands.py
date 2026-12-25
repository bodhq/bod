"""Každý veřejný příkaz workspace má popsaný účel a dopad."""

import json
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]


class WorkspaceCommands(unittest.TestCase):
    def test_command_reference_covers_package_scripts(self):
        commands = json.loads((ROOT / "package.json").read_text())["scripts"]
        guide = (ROOT / "docs/content/development/setup.md").read_text()
        table = guide.split("## Přehled příkazů z kořene", 1)[1]
        documented = {
            name.strip().strip("`")
            for row in table.splitlines()
            if row.startswith("| `")
            for name in row.split("|")[1].split(",")
        }
        self.assertEqual(documented, set(commands))
