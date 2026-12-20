import io
import json
import os
import unittest
from contextlib import redirect_stdout
from unittest.mock import patch

from scripts import ci


def select(*paths):
    output = io.StringIO()
    with (
        patch.dict(os.environ, {"BOD_BASE": "base"}, clear=True),
        patch(
            "scripts.ci.subprocess.check_output", return_value="\n".join(paths)
        ) as diff,
        redirect_stdout(output),
    ):
        ci.scope()
    args = diff.call_args.args[0]
    if "--no-renames" not in args:
        raise AssertionError("Moved files must report both paths")
    return {
        key: json.loads(value)
        for key, value in (
            line.split("=", 1) for line in output.getvalue().splitlines()
        )
    }


class ScopeTests(unittest.TestCase):
    def test_docs_only(self):
        scope = select("docs/content/development/setup.md")
        self.assertTrue(scope["docs"])
        for job in ("api", "web", "api_image", "build_packages", "release"):
            self.assertFalse(scope[job], job)

    def test_shared_styles_build_docs(self):
        scope = select("packages/core-web/src/ui/styles/buttons.css")
        self.assertTrue(scope["docs"] and scope["web"])

    def test_one_module(self):
        scope = select("modules/school/web/src/module.ts")
        self.assertTrue(scope["web"])
        self.assertFalse(scope["api_image"])
        self.assertEqual(
            [item["name"] for item in scope["packages"]["include"]], ["school"]
        )

    def test_module_metadata_affects_dependency_layer(self):
        scope = select("modules/school/api/pyproject.toml")
        self.assertTrue(scope["api_image"])
        self.assertTrue(scope["api"])

    def test_removed_module_checks_remaining_packages(self):
        scope = select("modules/missing/module.json")
        self.assertTrue(scope["api"] and scope["web"] and scope["api_image"])
        names = {item["name"] for item in scope["packages"]["include"]}
        self.assertIn("core-web", names)
        self.assertIn("school", names)
        self.assertNotIn("missing", names)
