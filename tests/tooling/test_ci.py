import io
import json
import os
import unittest
from contextlib import redirect_stdout
from pathlib import Path
from unittest.mock import patch

from scripts import checks, ci
from scripts.quality.runner import suite_environment


def select(*paths, target="develop"):
    output = io.StringIO()
    with (
        patch.dict(
            os.environ, {"BOD_BASE": "base", "BOD_COVERAGE_TARGET": target}, clear=True
        ),
        patch(
            "scripts.ci.subprocess.check_output",
            return_value="".join(path + "\0" for path in paths),
        ) as diff,
        redirect_stdout(output),
    ):
        ci.scope()
    args = diff.call_args.args[0]
    if "--no-renames" not in args or "-z" not in args:
        raise AssertionError("Moved files must report both paths")
    return {
        key: json.loads(value)
        for key, value in (
            line.split("=", 1) for line in output.getvalue().splitlines()
        )
    }


class ScopeTests(unittest.TestCase):
    def test_browser_runs_when_its_demo_changes(self):
        for path in (
            "scripts/demo",
            "scripts/playground/__main__.py",
            "scripts/playground/school.py",
        ):
            with self.subTest(path=path):
                scope = select(path)
                self.assertTrue(scope["web"])
                self.assertTrue(scope["tooling_tests"])

    def test_reset_email_runs_both_api_and_web_checks(self):
        scope = select("packages/core-api/bod_core/auth/templates/reset.html")
        self.assertTrue(scope["api"] and scope["web"])

    def test_main_checks_every_surface_even_for_docs(self):
        for target in ("main", "refs/heads/main", "refs/tags/v1.0.0"):
            with self.subTest(target=target):
                scope = select("docs/content/index.md", target=target)
                self.assertTrue(scope["api"] and scope["api_tests"] and scope["web"])
                self.assertFalse(scope["release"])

    def test_main_enforces_coverage_only_for_complete_unit_suites(self):
        for suite, extra, option in [
            ("web", "", "--coverage.thresholds.lines=80"),
            ("api", "", "--cov-fail-under=80"),
            ("api", "--api-part=even", None),
            ("integration", "", None),
        ]:
            with (
                self.subTest(suite=suite, extra=extra),
                patch.dict(
                    os.environ, BOD_COVERAGE_TARGET="main", PYTEST_ADDOPTS=extra
                ),
                patch.object(checks, "run") as run,
                patch.object(checks, "selected_suites", return_value=(suite,)),
            ):
                checks.unit(True, True, suite)
                command = run.call_args.args[1:]
                self.assertEqual(
                    command,
                    (*checks.SUITES[suite], option) if option else checks.SUITES[suite],
                )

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

    def test_isolated_python_suites_do_not_start_databases(self):
        for paths, expected in [
            (["tests/tooling/test_ci.py"], {"tooling"}),
            (["deploy/manager/compose.py"], {"deploy"}),
            (["deploy/manager/platforms.py"], {"deploy", "tooling"}),
            (
                ["tests/deploy/test_console.py", "tests/tooling/test_ci.py"],
                {"deploy", "tooling"},
            ),
            (["tests/tooling/a\ntests/api/žák.py"], {"tooling"}),
        ]:
            with self.subTest(paths=paths):
                scope = select(*paths)
                self.assertTrue(scope["api"])
                self.assertEqual(
                    {
                        key
                        for key in ("api", "deploy", "tooling")
                        if scope[f"{key}_tests"]
                    },
                    expected,
                )

    def test_shared_inputs_and_unavailable_base_keep_all_suites(self):
        for path in [
            "scripts/quality/messages.json",
            "uv.lock",
            "tests/api/conftest.py",
            "modules/removed/module.json",
        ]:
            with self.subTest(path=path):
                self.assert_all_suites(select(path))
        with patch(
            "scripts.ci.subprocess.check_output",
            side_effect=UnicodeDecodeError("utf8", b"\xff", 0, 1, "bad path"),
        ):
            self.assert_all_suites(ci.ChangeSet.from_git("base").jobs(False))
        self.assert_all_suites(ci.ChangeSet.from_git(None).jobs(True))

    def assert_all_suites(self, scope):
        for key in ("api", "api_tests", "deploy_tests", "tooling_tests"):
            self.assertTrue(scope[key], key)

    def test_core_version_inputs_validate_all_packages(self):
        modules = set(ci.ChangeSet.from_git(None).modules)
        for path in [
            "apps/api/pyproject.toml",
            "packages/core-api/pyproject.toml",
            "apps/web/package.json",
            "packages/core-web/package.json",
            "packages/module-kit/pyproject.toml",
            "packages/api-client/package.json",
            "apps/api/schema/openapi.json",
            "pnpm-lock.yaml",
            "uv.lock",
            "scripts/packages.py",
            "scripts/release/artifacts.py",
            "scripts/quality/runner.py",
            "scripts/release/verify_image.py",
            "scripts/release/verify_registry.py",
            "scripts/release/wheels.py",
            "scripts/build.py",
            "deploy/manager/images.py",
            "deploy/manager/artifacts.py",
            "deploy/manager/platforms.py",
            "deploy/manager/files.py",
            "deploy/manager/console.py",
            "deploy/__init__.py",
            "deploy/manager/__init__.py",
            "LICENSE",
            ".github/actions/setup-env/action.yml",
            ".github/workflows/ci.yml",
        ]:
            with self.subTest(path=path):
                scope = select(path)
                self.assertEqual(
                    {row["name"] for row in scope["packages"]["include"]},
                    modules | {"core-web"},
                )
                self.assertTrue(scope["build_packages"] and scope["release_notes"])

    def test_each_module_version_selects_its_package(self):
        for name in ci.ChangeSet.from_git(None).modules:
            for path, job in [
                ("api/pyproject.toml", "api_tests"),
                ("web/package.json", "web"),
            ]:
                with self.subTest(name=name, path=path):
                    scope = select(f"modules/{name}/{path}")
                    self.assertTrue(scope[job])
                    self.assertEqual(
                        [row["name"] for row in scope["packages"]["include"]], [name]
                    )
                    self.assertEqual(scope["api_image"], job == "api_tests")

    def test_new_module_changes_the_federation_and_dependency_layer(self):
        scope = ci.ChangeSet(
            ("modules/new/module.json", "modules/new/api/pyproject.toml"),
            ("new", "school"),
        ).jobs(False)
        self.assert_all_suites(scope)
        self.assertTrue(scope["web"] and scope["api_image"])
        self.assertEqual(
            {row["name"] for row in scope["packages"]["include"]},
            {"core-web", "new", "school"},
        )

    def test_build_boundaries(self):
        for path, expected in [
            ("docs/assets/banner.svg", {"docs"}),
            ("apps/docs/package.json", {"docs"}),
            ("scripts/release/modules.jq", {"release_notes"}),
            ("deploy/VERSION", {"api", "deploy_tests", "installer_check"}),
            ("deploy/install.sh", {"api", "deploy_tests", "installer_check"}),
            (
                "deploy/compose.yml",
                {"api", "deploy_tests", "installer_check", "style_only"},
            ),
            ("README.md", {"style_only"}),
            (".prettierrc.json", {"style_only"}),
            ("deploy/Dockerfile", {"api", "deploy_tests", "installer_check"}),
            (".dockerignore", {"api_image", "installer_check"}),
            (
                "scripts/quality/messages.json",
                {"api", "api_tests", "deploy_tests", "tooling_tests", "web"},
            ),
        ]:
            with self.subTest(path=path):
                self.assertEqual(
                    {k for k, v in select(path).items() if v is True}, expected
                )

    def test_unsupported_version_and_mismatched_release_tag_stop_selection(self):
        with (
            patch("scripts.ci.Path.read_text", return_value="v1.0-beta"),
            self.assertRaisesRegex(SystemExit, "platnou verzi"),
        ):
            select("deploy/VERSION")
        with (
            patch.dict(
                os.environ, {"BOD_RELEASE": "true", "BOD_VERSION": "wrong"}, clear=True
            ),
            self.assertRaisesRegex(SystemExit, "neodpovídá"),
        ):
            ci.scope()

    def test_release_checks_every_target_even_with_a_diff_base(self):
        env = {
            "BOD_RELEASE": "true",
            "BOD_VERSION": Path("deploy/VERSION").read_text().strip(),
            "BOD_BASE": "ignored",
        }
        with (
            patch.dict(os.environ, env, clear=True),
            patch("scripts.ci.write_outputs") as output,
            patch("scripts.ci.subprocess.check_output") as diff,
        ):
            ci.scope()
        diff.assert_not_called()
        scope = output.call_args.args[0]
        self.assert_all_suites(scope)
        self.assertTrue(scope["installer_check"])
        for key in ("release", "api_image", "web", "docs", "build_packages"):
            self.assertTrue(scope[key], key)
        architectures = {"amd64", "arm64"}
        modules = {path.parent.name for path in Path("modules").glob("*/module.json")}
        expected = {(name, arch) for name in modules for arch in architectures}
        expected.add(("core-web", "any"))
        self.assertCountEqual(
            [(job["name"], job["arch"]) for job in scope["packages"]["include"]],
            expected,
        )
        images = scope["images"]["include"]
        installers = scope["installers"]["include"]
        self.assertCountEqual([job["arch"] for job in images], architectures)
        self.assertCountEqual(
            [(job["arch"], job["libc"]) for job in installers],
            [(arch, libc) for arch in architectures for libc in ("gnu", "musl")],
        )
        self.assertEqual(len({job["binary"] for job in installers}), 4)
        self.assertCountEqual(scope["deployments"]["include"], images + installers)


class SuiteSelectionTests(unittest.TestCase):
    def test_default_jobs_match_the_local_selection(self):
        python = checks.selected_suites(True, False, None)
        web = checks.selected_suites(False, True, None)
        self.assertEqual(python, ("api", "deploy", "tooling"))
        self.assertEqual(web, ("web",))
        self.assertEqual(checks.selected_suites(True, True, None), python + web)
        for api, browser, suite in [
            (False, False, None),
            (False, True, "api"),
            (True, False, "web"),
        ]:
            with self.subTest(suite=suite), self.assertRaises(ValueError):
                checks.selected_suites(api, browser, suite)

    def test_integration_requires_both_services_before_start(self):
        for key in ("TEST_POSTGRES_URL", "TEST_REDIS_URL"):
            with (
                self.subTest(key=key),
                patch.dict(
                    os.environ,
                    {
                        "TEST_POSTGRES_URL": "postgres",
                        "TEST_REDIS_URL": "redis",
                        key: " ",
                    },
                ),
                patch("scripts.checks.run") as run,
            ):
                with self.assertRaisesRegex(ValueError, key):
                    checks.unit(True, False, "integration")
                run.assert_not_called()

    def test_api_does_not_inherit_the_integration_database(self):
        services = {"TEST_POSTGRES_URL": "postgres", "TEST_REDIS_URL": "redis"}
        with (
            patch.dict(os.environ, services, clear=True),
            patch("scripts.checks.run") as run,
        ):
            checks.unit(True, False, "api")
            self.assertEqual(
                run.call_args.args[-2:], ("-m", "not postgres and not redis")
            )
            self.assertEqual(suite_environment("api.tests"), {})
            checks.unit(True, False, "integration")
            self.assertEqual(
                run.call_args.args[-3:], ("-m", "postgres or redis", "--no-cov")
            )
            self.assertEqual(suite_environment("integration.tests"), services)

    def test_invalid_switch_cannot_silently_disable_checks(self):
        with (
            patch.dict(os.environ, {"BOD_API": "treu"}),
            self.assertRaisesRegex(ValueError, "BOD_API"),
        ):
            checks.enabled_flag("BOD_API")
