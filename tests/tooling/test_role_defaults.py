"""Výchozí role napříč povolenými sestavami bez účtů a bez připojení k DB."""

import json
import unittest
from itertools import combinations
from pathlib import Path
from runpy import run_path
from unittest.mock import patch

from bod_core import modules
from bod_module_kit import select, validate

ROOT = Path(__file__).resolve().parents[2]


class RoleDefaults(unittest.TestCase):
    def test_role_grants_do_not_depend_on_module_order(self):
        manifests = {
            path.parent.name: json.loads(path.read_text())
            for path in sorted(ROOT.glob("modules/*/module.json"))
        }
        validate(manifests)
        # Závislosti vyřeší stejný nástroj jako při instalaci. Procházíme jen
        # kombinace poskytovatelů rolí, ne všechny podmnožiny celého katalogu.
        providers = [key for key, item in manifests.items() if item.get("roles")]
        for size in range(len(providers) + 1):
            for requested in combinations(providers, size):
                names = select(",".join(requested) or "none", manifests)
                with self.subTest(modules=names):
                    ordered = {name: manifests[name] for name in names}
                    self.assertEqual(
                        self.grants(ordered),
                        self.grants(dict(reversed(ordered.items()))),
                    )

    def grants(self, definitions):
        with patch.object(modules, "definitions", definitions):
            catalog = run_path(
                str(ROOT / "packages/core-api/bod_core/access/catalog.py")
            )
        privileged = catalog["ADMIN_PERMISSIONS"] | catalog["PERSON_PERMISSIONS"]
        for code, (_, rights) in catalog["DEFAULT_ROLES"].items():
            self.assertLessEqual(rights, catalog["PERMISSIONS"].keys())
            if code != "admin":
                self.assertFalse(rights & privileged, code)
        return catalog["DEFAULT_ROLES"], catalog["DEFAULT_ROLE_CONTEXTS"]
