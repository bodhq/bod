import io
import json
import os
import sys
import unittest
from contextlib import redirect_stderr, redirect_stdout
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest.mock import patch

from scripts.checks import infra
from scripts.quality import runner as checks


class CheckOutputTests(unittest.TestCase):
    def setUp(self):
        folder = TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.root = Path(folder.name)
        self.summary = self.root / "summary"
        self.stdout = io.StringIO()
        self.stderr = io.StringIO()
        self.enterContext(redirect_stdout(self.stdout))
        self.enterContext(redirect_stderr(self.stderr))
        self.enterContext(patch.object(checks, "MESSAGES", checks.CATALOG["cs"]))
        self.enterContext(
            patch.dict(
                os.environ,
                GITHUB_ACTIONS="true",
                GITHUB_STEP_SUMMARY=str(self.summary),
            )
        )

    def test_ruff_handles_real_diagnostic_without_fix_payload(self):
        source = self.root / "example.py"
        source.write_text("import sys\n")
        with self.assertRaises(SystemExit) as failure:
            checks.run(
                "python.lint",
                sys.executable,
                "-m",
                "ruff",
                "check",
                "--no-cache",
                "--isolated",
                "--output-format",
                "json-lines",
                str(source),
            )
        self.assertEqual(failure.exception.code, 1)
        self.assertEqual(self.stdout.getvalue(), "")
        self.assertIn("example.py:1:8  Chyba F401", self.stderr.getvalue())
        self.assertNotIn(str(self.root), self.stderr.getvalue())
        self.assertNotIn("edits", self.stderr.getvalue())
        self.assertNotIn("example.py", self.summary.read_text())
        self.assertIn("Selhalo", self.summary.read_text())

    def test_mypy_handles_real_error_and_note_with_one_based_columns(self):
        source = self.root / "example.py"
        source.write_text('n: int = "text"\nreveal_type(n)\n')
        with (
            patch.object(checks, "MESSAGES", checks.CATALOG["en"]),
            self.assertRaises(SystemExit) as failure,
        ):
            checks.run(
                "api.types",
                sys.executable,
                "-m",
                "mypy",
                "--cache-dir",
                str(self.root / "cache"),
                "-O",
                "json",
                str(source),
            )
        self.assertEqual(failure.exception.code, 1)
        self.assertIn("example.py:1:10  Error assignment", self.stderr.getvalue())
        self.assertIn("example.py:2:13  Note", self.stderr.getvalue())
        self.assertIn("Failed", self.summary.read_text())

    def test_unknown_and_long_records_preserve_exit_and_next_warning(self):
        checks_input = json.dumps(
            dict(file="item.py", line=4, column=0, severity="warning", message="abc")
        )
        with self.assertRaises(SystemExit) as failure:
            checks.run(
                "api.types",
                sys.executable,
                "-c",
                "import sys; print('private-value' * 10000); "
                "print('private-value'); print(sys.argv[1]); sys.exit(9)",
                checks_input,
            )
        self.assertEqual(failure.exception.code, 9)
        self.assertIn("item.py:4:1  Varování  abc", self.stderr.getvalue())
        self.assertIn("Nerozpoznaná hlášení: 1", self.stderr.getvalue())
        self.assertIn("limitu výpisu: 1", self.stderr.getvalue())
        self.assertIn("scripts/run", self.stderr.getvalue())
        self.assertNotIn("private-value", self.stderr.getvalue())
        self.assertNotIn("private-value", self.summary.read_text())

    def test_message_cannot_add_ci_commands_or_credentials(self):
        for message in ("first\n::warning::private", "Authorization: Bearer private"):
            with self.subTest(message=message):
                raw = json.dumps(
                    dict(
                        file="item.py",
                        line=1,
                        column=0,
                        severity="error",
                        message=message,
                    )
                ).encode()
                self.assertEqual(
                    checks.diagnostic("api.types", raw),
                    "item.py:1:1  Chyba  Obsah skryt",
                )

    def test_stderr_does_not_break_a_partial_record(self):
        checks.run(
            "api.types",
            sys.executable,
            "-c",
            "import sys; sys.stdout.write(sys.argv[1][:10]); sys.stdout.flush(); "
            "sys.stderr.write('private' * 20000); sys.stderr.flush(); "
            "print(sys.argv[1][10:])",
            json.dumps(
                dict(file="item.py", line=3, column=0, severity="note", message="ok")
            ),
        )
        self.assertIn("item.py:3:1  Poznámka", self.stderr.getvalue())
        self.assertIn("Nerozpoznaná hlášení: 1", self.stderr.getvalue())
        self.assertNotIn("private", self.stderr.getvalue())

    def test_limit_counts_omitted_diagnostics_and_keeps_success(self):
        with patch.object(checks, "MAX_DIAGNOSTICS", 1):
            checks.run(
                "api.types",
                sys.executable,
                "-c",
                "import sys; print(sys.argv[1]); print(sys.argv[1])",
                json.dumps(
                    dict(
                        file="item.py", line=2, column=0, severity="note", message="ok"
                    )
                ),
            )
        self.assertEqual(self.stderr.getvalue().count("item.py"), 1)
        self.assertIn("limitu výpisu: 1", self.stderr.getvalue())
        self.assertIn("Hotovo", self.summary.read_text())

    def test_compose_check_expands_volumes_without_school_settings(self):
        with (
            patch.dict(
                os.environ,
                BOD_RUNTIME="/private",
                OIDC_ISSUER="private",
                COMPOSE_FILE="private.yml",
            ),
            patch("scripts.checks.subprocess.run") as execute,
        ):
            execute.return_value.returncode = 0
            infra()
        (compose,) = [
            call
            for call in execute.call_args_list
            if call.args[0][:2] == ["docker", "compose"]
        ]
        command = compose.args[0]
        self.assertNotIn("--no-interpolate", command)
        self.assertEqual(command[command.index("--env-file") + 1], os.devnull)
        env = compose.kwargs["env"]
        self.assertTrue(Path(env["BOD_RUNTIME"]).is_absolute())
        self.assertNotEqual(env["BOD_RUNTIME"], "/private")
        self.assertNotIn("OIDC_ISSUER", env)
        self.assertNotIn("COMPOSE_FILE", env)
        self.assertTrue(compose.kwargs["check"])
