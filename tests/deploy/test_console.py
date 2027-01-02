import io
import json
import os
import shlex
import subprocess
import sys
import unittest
from contextlib import redirect_stderr, redirect_stdout
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest.mock import patch

from deploy.manager import cli, console


class ConsoleTests(unittest.TestCase):
    def setUp(self):
        folder = TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.root = Path(folder.name)
        self.stdout = io.StringIO()
        self.stderr = io.StringIO()
        self.enterContext(redirect_stdout(self.stdout))
        self.enterContext(redirect_stderr(self.stderr))

    def test_header_values_are_hidden_without_a_known_secret(self):
        for header in (
            "Authorization: Bearer private",
            "authorization=Basic private",
            "Cookie: session=private; other=private",
            "Set-Cookie: id=private; Secure",
        ):
            safe = console.clean(header + "\nnext")
            self.assertNotIn("private", safe)
            self.assertTrue(safe.endswith("[redacted]\nnext"))

    def assert_private(self):
        self.assertNotIn("private-input", self.stdout.getvalue())
        self.assertNotIn("private-input", self.stderr.getvalue())
        for path in (self.root / "logs").glob("*.json"):
            self.assertNotIn("private-input", path.read_text())

    def invoke(self, action):
        with patch.object(cli, "run_command", side_effect=action), patch("os.umask"):
            return cli.main(["--root", str(self.root), "doctor", "--json", "--verbose"])

    def test_large_output_and_warning_do_not_enter_json_or_log(self):
        def action(*args):
            with console.step("environment", "Ověření prostředí"):
                console.run(
                    [
                        sys.executable,
                        "-c",
                        "import sys; sys.stdout.write('private-input' * 100000); "
                        "sys.stdout.flush(); "
                        "print('WARNING: private-input', file=sys.stderr)",
                    ],
                    check=True,
                    timeout=10,
                )

        self.assertEqual(self.invoke(action), 0)
        data = json.loads(self.stdout.getvalue())
        self.assertEqual(data["status"], "ok")
        self.assertEqual(data["steps"][0]["status"], "ok")
        self.assertIsInstance(data["steps"][0]["seconds"], float)
        self.assertTrue(Path(data["log"]).is_file())
        self.assertIn("varování (1)", self.stderr.getvalue())
        self.assertIn("Hotovo", self.stderr.getvalue())
        self.assert_private()

    def test_process_failure_keeps_code_and_warning_without_arguments(self):
        def action(*args):
            console.run(
                [
                    sys.executable,
                    "-c",
                    "import sys; print('WARNING: private-input'); sys.exit(7)",
                ],
                check=True,
            )

        self.assertEqual(self.invoke(action), 1)
        error = json.loads(self.stdout.getvalue())["error"]
        self.assertEqual(error["code"], "operation_failed")
        self.assertIn("kódem 7", error["message"])
        self.assertIn("varování (1)", self.stderr.getvalue())
        self.assert_private()

    def test_timeout_and_signal_only_report_known_tool_names(self):
        for error, expected in (
            (
                subprocess.TimeoutExpired(["docker", "compose", "private-input"], 4),
                "Docker Compose překročil časový limit 4 s",
            ),
            (
                subprocess.CalledProcessError(-15, ["/private-input/oras", "pull"]),
                "ORAS ukončil signál 15",
            ),
        ):
            with self.subTest(expected=expected):
                self.stdout.seek(0)
                self.stdout.truncate()
                self.assertEqual(self.invoke(error), 1)
                self.assertIn(
                    expected, json.loads(self.stdout.getvalue())["error"]["message"]
                )
                self.assert_private()

    def test_interrupt_preserves_machine_status(self):
        def action(*args):
            with console.step("environment", "Ověření prostředí"):
                raise KeyboardInterrupt

        self.assertEqual(self.invoke(action), 130)
        data = json.loads(self.stdout.getvalue())
        self.assertEqual(data["error"]["code"], "interrupted")
        self.assertEqual(data["steps"][0]["status"], "error")
        self.assertIn("Přerušeno", self.stderr.getvalue())

    def test_interrupt_with_pending_update_prints_quoted_restore_command(self):
        backup = self.root / "school backup"
        (self.root / ".pending-update").write_text(str(backup))

        def interrupt(*args):
            raise KeyboardInterrupt

        self.assertEqual(self.invoke(interrupt), 130)
        error = json.loads(self.stdout.getvalue())["error"]
        self.assertEqual(error["code"], "interrupted")
        self.assertEqual(
            shlex.split(error["recovery_command"]),
            ["bod", "--root", str(self.root.resolve()), "restore", str(backup)],
        )

    def test_plain_progress_stays_off_stdout_and_masks_known_values(self):
        for variable in ("CI", "NO_COLOR"):
            with (
                self.subTest(variable=variable),
                patch.dict(os.environ, {variable: "1"}, clear=True),
                patch.object(self.stderr, "isatty", return_value=True),
                console.Console(self.root, "doctor") as output,
            ):
                output.secrets.add("private-input")
                with output.step("environment", "Ověření private-input"):
                    pass
                output.finish(0)
                self.assertEqual(self.stdout.getvalue(), "")
                self.assertNotIn("\x1b", self.stderr.getvalue())
                self.assertRegex(self.stderr.getvalue(), r"Hotovo  \d+ ms")
                self.assert_private()

    def test_split_warning_and_unterminated_line(self):
        with console.Console(self.root, "doctor"):
            console.run(
                [
                    sys.executable,
                    "-c",
                    "import sys; "
                    "sys.stderr.write(' ' * 16380 + 'WARNING: private-input')",
                ],
                check=True,
                timeout=10,
            )
        self.assertIn("varování (1)", self.stderr.getvalue())
        self.assert_private()

    def test_backup_stream_and_explicit_capture_remain_unchanged(self):
        command = [
            sys.executable,
            "-c",
            "import sys; sys.stdout.buffer.write(b'private-input\\x00\\xff')",
        ]
        with console.Console(self.root, "backup", verbose=True):
            with (self.root / "backup").open("wb") as target:
                console.run(command, stdout=target, check=True)
            result = console.run(command, capture_output=True, check=True)
        self.assertEqual(result.stdout, b"private-input\x00\xff")
        self.assertEqual((self.root / "backup").read_bytes(), result.stdout)
        self.assert_private()

    def test_persist_only_operation_metadata(self):
        marker = "synthetic-school-content"
        with console.Console(self.root, "restore", json_mode=True) as output:
            with output.step("module:" + marker, marker):
                output.field("school", marker)
                output.notice(marker)
                output.outcome(marker)
            output.fail(marker, recovery="bod restore " + marker)
            output.finish(1)
        path = Path(output.log)
        self.assertNotIn(marker, path.read_text())
        record = json.loads(path.read_text())
        self.assertEqual(record["error"]["code"], "operation_failed")
        self.assertEqual(record["steps"][0]["id"], "module")
        self.assertEqual(record["status"], "error")
        self.assertEqual(record["command"], "restore")
        self.assertEqual(path.stat().st_mode & 0o777, 0o600)
        self.assertEqual(path.parent.stat().st_mode & 0o777, 0o700)

    def test_diagnostics_do_not_use_a_linked_directory(self):
        target = self.root / "other"
        target.mkdir(mode=0o755)
        previous = target.stat().st_mode
        (self.root / "logs").symlink_to(target, target_is_directory=True)
        with console.Console(self.root, "restore") as output:
            output.fail("Test")
            output.finish(1)
        self.assertIsNone(output.log)
        self.assertEqual(list(target.iterdir()), [])
        self.assertEqual(target.stat().st_mode, previous)

    def test_retention_only_counts_regular_operation_files(self):
        folder = self.root / "logs"
        folder.mkdir(mode=0o755)
        other = folder / "operation-notes.json"
        other.write_text("test")
        link = folder / "operation-20990101T000000000000Z.json"
        link.symlink_to(other)
        paths = []
        for _ in range(22):
            with console.Console(self.root, "backup") as output:
                output.fail("Test")
                output.finish(1)
                paths.append(Path(output.log))
        self.assertEqual([p.exists() for p in paths], [False] * 2 + [True] * 20)
        self.assertTrue(link.is_symlink())
        self.assertEqual(other.read_text(), "test")
        self.assertEqual(folder.stat().st_mode & 0o777, 0o700)
