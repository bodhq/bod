"""regrese kontrol zdrojoveho stromu"""

import io
import unittest
from contextlib import chdir, redirect_stdout
from pathlib import Path
from tempfile import TemporaryDirectory

from scripts.lint.repository import findings, functions, scan


class RepositoryChecks(unittest.TestCase):
    def test_findings_in_docs_and_infra_never_print_values(self):
        with (
            TemporaryDirectory() as root,
            chdir(root),
            redirect_stdout(io.StringIO()) as output,
        ):
            Path("deploy.yml").write_text("https://" + "192." + "168.0.5:443\n")
            Path("guide.md").write_text("https://" + "name:secret@remote.org\n")
            Path("local").write_text("/Users/" + "sample/project\n")
            Path("key").write_text("-----" + "BEGIN PRIVATE KEY-----")
            Path("link").symlink_to("key")
            self.assertEqual(
                scan(["deploy.yml", "guide.md", "local", "key", "link"]), 4
            )
            for value in ("secret", "192.", "sample", "BEGIN"):
                self.assertNotIn(value, output.getvalue())

    def test_only_the_default_origin_is_allowed_in_settings(self):
        origin = 'allowed_origins: list[str] = ["http://localhost:3000"]'
        settings = "packages/core-api/bod_core/config.py"
        self.assertEqual(list(findings(settings, origin)), [])
        self.assertEqual(
            list(findings(settings, origin + '\nurl = "http://localhost:3000"')),
            [("runtime-localhost", 2)],
        )
        for name in (
            "apps/web/src/api.ts",
            "modules/demo/api/app.py",
            "packages/core-web/src/x.ts",
        ):
            self.assertEqual(list(findings(name, origin)), [("runtime-localhost", 1)])
            self.assertEqual(list(findings(name, "url = config.base_url")), [])

    def test_python_copies_ignore_comments_and_docstrings(self):
        body = "    count += 1\n" * 12
        source = (
            'def a():\n    """first"""\n' + body + "def b():\n    # another\n" + body
        )
        first, second = functions(source)
        self.assertEqual(first[0], second[0])
        self.assertNotEqual(first[1], second[1])
        self.assertEqual(list(functions("def small():\n    return 1")), [])
        with TemporaryDirectory() as root, chdir(root), redirect_stdout(io.StringIO()):
            Path("app.py").write_text(source)
            self.assertEqual(scan(["app.py"]), 1)
