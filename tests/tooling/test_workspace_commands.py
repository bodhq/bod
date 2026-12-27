"""Každý veřejný příkaz workspace má popsaný účel a dopad."""

import io
import json
import os
import unittest
from contextlib import redirect_stderr, redirect_stdout
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest.mock import patch

from scripts import workspace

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


class WorkspaceCLI(unittest.TestCase):
    def test_help_script_always_selects_help_even_when_given_a_command(self):
        scripts = json.loads((ROOT / "package.json").read_text())["scripts"]
        self.assertEqual(scripts["help"].split()[-1], "help")
        with (
            patch("os.execvp") as execute,
            patch("subprocess.run") as run,
            redirect_stdout(io.StringIO()),
            self.assertRaises(SystemExit) as result,
        ):
            workspace.main(["help", "test", "e2e"])
        self.assertEqual(result.exception.code, 0)
        run.assert_not_called()
        execute.assert_not_called()

    def test_api_watches_runtime_sources_only(self):
        (command,) = workspace.plan("dev", "api")
        watched = {
            Path(command[i + 1])
            for i, arg in enumerate(command)
            if arg == "--reload-dir"
        }
        self.assertIn(ROOT / "apps/api/server", watched)
        self.assertIn(ROOT / "packages/core-api/bod_core", watched)
        self.assertTrue(set(ROOT.glob("modules/*/api")) <= watched)
        self.assertFalse(any((ROOT / "tests").is_relative_to(path) for path in watched))

    def test_plans_reference_existing_scripts(self):
        scripts = json.loads((ROOT / "package.json").read_text())["scripts"]
        for tasks in (workspace.DEV, workspace.BUILD, workspace.TEST, workspace.FORMAT):
            self.assertLessEqual(set(tasks.values()), set(scripts))
        for action in ("dev", "build", "check", "test", "format", "typecheck"):
            for step in workspace.plan(action, None):
                if step[:3] == workspace.PNPM:
                    self.assertIn(step[3], scripts)

    def test_targeted_suites_keep_client_generation_on_web(self):
        for suite in workspace.SUITES:
            steps = workspace.plan("test", suite)
            self.assertEqual(steps[-1], (*workspace.CHECKS, "unit", "--suite", suite))
            self.assertEqual(len(steps), 2 if suite == "web" else 1)
        self.assertEqual(workspace.plan("test", "web")[0][-1], "gen:client")

    def test_help_and_invalid_targets_do_not_start_services(self):
        for args, code in ((["help", "test"], 0), (["dev", "typo"], 2)):
            output = io.StringIO()
            with (
                patch("os.execvp") as execute,
                patch("subprocess.run") as run,
                redirect_stdout(output),
                redirect_stderr(output),
                self.assertRaises(SystemExit) as result,
            ):
                workspace.main(args)
            self.assertEqual(result.exception.code, code)
            self.assertIn("web", output.getvalue())
            execute.assert_not_called()
            run.assert_not_called()

    def test_first_failure_prevents_starting_the_next_step(self):
        with (
            patch("os.execvp") as execute,
            patch("subprocess.run") as run,
            self.assertRaises(SystemExit) as result,
        ):
            run.return_value.returncode = 17
            workspace.main(["check"])
        self.assertEqual(result.exception.code, 17)
        run.assert_called_once_with((*workspace.PNPM, "check:api"))
        execute.assert_not_called()

    def test_bodx_preserves_argv_and_selects_its_own_environment(self):
        args = ["check", "../my module", "--against", "../other instance"]
        with (
            TemporaryDirectory() as folder,
            patch.dict(
                os.environ,
                {
                    "BODX_PROJECT": folder,
                    "UV_PROJECT_ENVIRONMENT": "api",
                    "VIRTUAL_ENV": "api",
                },
                clear=True,
            ),
            patch("os.execvpe") as execute,
        ):
            with self.assertRaises(SystemExit):
                workspace.main(["bodx", *args])
            execute.assert_not_called()
            source = Path(folder).resolve()
            (source / "src/bodx").mkdir(parents=True)
            (source / "src/bodx/__main__.py").touch()
            (source / "uv.lock").touch()
            workspace.main(["bodx", *args])
            tool, argv, env = execute.call_args.args
            self.assertEqual(tool, "uv")
            self.assertEqual(
                argv, ["uv", "run", "--locked", "--project", str(source), "bodx", *args]
            )
            self.assertEqual(env["BODX_AGAINST"], str(ROOT))
            self.assertNotIn("UV_PROJECT_ENVIRONMENT", env)
            self.assertNotIn("VIRTUAL_ENV", env)

    def test_installed_bodx_does_not_need_a_checkout(self):
        with (
            patch.object(workspace, "project", return_value=None),
            patch("shutil.which", return_value="/bin/bodx"),
            patch("os.execvpe") as execute,
        ):
            workspace.main(["bodx"])
        self.assertEqual(execute.call_args.args[1], ["bodx", "--help"])
