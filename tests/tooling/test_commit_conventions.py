import os
import shutil
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from scripts import ci
from scripts import commit_conventions as conventions

ROOT = Path(__file__).resolve().parents[2]


class MessageTests(unittest.TestCase):
    def test_allowed_types_and_optional_scopes(self):
        for kind in conventions.TYPES.split("|"):
            for scope in ("", "(core-web)", "(timetable)"):
                with self.subTest(kind=kind, scope=scope):
                    conventions.validate_message(
                        f"{kind}{scope}: add explicit validation"
                    )

    def test_reject_invalid_headers(self):
        for message in (
            "wip",
            "tmp: change things",
            "merge: integrate work",
            "Feat: add validation",
            "feat(Web): add validation",
            "feat: Add validation",
            "feat: added validation",
            "fix: fixes validation",
            "fix: fix bug",
            "chore: update",
            "docs: document",
            "feat: add validation.",
            "feat: add validation ",
            "feat: " + "a" * 67,
            "feat: add validation\nMissing blank line",
            "feat: add validation\ninjected header",
        ):
            with self.subTest(message=message), self.assertRaises(ValueError):
                conventions.validate_message(message)

    def test_header_length_boundary(self):
        conventions.validate_message("feat: add " + "a" * 62)
        with self.assertRaises(ValueError):
            conventions.validate_message("feat: add " + "a" * 63)

    def test_breaking_marker_and_footer_must_agree(self):
        conventions.validate_message(
            "feat(api)!: require explicit school years\n\n"
            "BREAKING CHANGE: Send school_year_id on creation.\n\nFixes #123\n"
        )
        conventions.validate_message("fix(auth): retain destinations\n\nFixes #123\n")
        for message in (
            "feat!: require school years",
            "feat: require school years\n\nBREAKING CHANGE: Send school_year_id.",
            "feat!: require school years\n\nBREAKING CHANGE: ",
        ):
            with self.subTest(message=message), self.assertRaises(ValueError):
                conventions.validate_message(message)

    def test_pr_title_uses_same_header_rules(self):
        conventions.validate_header("feat!: require explicit school years")
        with self.assertRaises(ValueError):
            conventions.validate_header("anything: Add changes")

    def test_delete_push_does_not_read_history(self):
        with patch.object(conventions, "git") as git:
            conventions.pre_push(
                "origin", f"refs/heads/topic {'0' * 40} refs/heads/topic {'a' * 40}\n"
            )
            git.assert_not_called()

    def test_new_ref_requires_known_remote_history(self):
        with (
            patch.object(conventions, "git", side_effect=["a" * 40, ""]),
            self.assertRaisesRegex(ValueError, "fetch the named remote"),
        ):
            conventions.pre_push(
                "origin",
                f"refs/heads/topic {'a' * 40} refs/heads/topic {'0' * 40}\n",
            )


class MetadataTests(unittest.TestCase):
    def test_branch_names_and_breaking_pr_body(self):
        for branch in (
            "ci/commit-checks",
            "perf/solver-search",
            "main",
            "dependabot/npm/deps",
        ):
            with (
                self.subTest(branch=branch),
                patch.dict(
                    os.environ,
                    {
                        "BOD_BRANCH": branch,
                        "BOD_TITLE": "feat(api)!: require explicit school years",
                        "BOD_BODY": "BREAKING CHANGE: Send school_year_id on creation.",
                    },
                ),
            ):
                ci.metadata()
        for branch, title, body in (
            ("misc/new-rule", "ci: enforce commit conventions", ""),
            ("ci/new-rule", "wip: change things", ""),
            ("ci/new-rule", "feat!: require explicit school years", ""),
        ):
            with (
                self.subTest(branch=branch, title=title),
                patch.dict(
                    os.environ,
                    {"BOD_BRANCH": branch, "BOD_TITLE": title, "BOD_BODY": body},
                ),
                self.assertRaises(SystemExit),
            ):
                ci.metadata()


class HookTests(unittest.TestCase):
    def test_hooks_reject_before_commit_and_push(self):
        with tempfile.TemporaryDirectory() as folder:
            root = Path(folder)
            repo, remote = root / "work", root / "remote.git"
            repo.mkdir()
            env = {
                **os.environ,
                "GIT_CONFIG_GLOBAL": os.devnull,
                "GIT_CONFIG_NOSYSTEM": "1",
            }

            def git(*args):
                return subprocess.run(
                    ["git", *args],
                    cwd=repo,
                    env=env,
                    text=True,
                    capture_output=True,
                    check=False,
                )

            self.assertEqual(git("init", "-b", "main").returncode, 0)
            git("config", "user.name", "Convention review")
            git("config", "user.email", "conventions@example.invalid")
            self.assertEqual(
                git("commit", "--allow-empty", "-m", "legacy history").returncode, 0
            )
            self.assertEqual(git("init", "--bare", str(remote)).returncode, 0)
            git("remote", "add", "origin", str(remote))
            self.assertEqual(git("push", "origin", "main").returncode, 0)
            shutil.copytree(ROOT / ".githooks", repo / ".githooks")
            (repo / "scripts").mkdir()
            shutil.copy2(
                ROOT / "scripts/commit_conventions.py",
                repo / "scripts/commit_conventions.py",
            )
            git("config", "core.hooksPath", ".githooks")

            def check_range(base):
                return subprocess.run(
                    [
                        sys.executable,
                        "scripts/commit_conventions.py",
                        "range",
                        base,
                        "HEAD",
                    ],
                    cwd=repo,
                    env=env,
                    text=True,
                    capture_output=True,
                )

            before = git("rev-parse", "HEAD").stdout
            rejected = git("commit", "--allow-empty", "-m", "wip")
            self.assertNotEqual(rejected.returncode, 0)
            self.assertEqual(git("rev-parse", "HEAD").stdout, before)
            self.assertEqual(
                git(
                    "commit",
                    "--allow-empty",
                    "-m",
                    "fix(repo): reject invalid messages",
                ).returncode,
                0,
            )
            self.assertEqual(git("push", "origin", "main").returncode, 0)
            self.assertEqual(check_range(before.strip()).returncode, 0)
            accepted = git("rev-parse", "HEAD").stdout.strip()
            git("switch", "-c", "feat/new-branch")
            self.assertEqual(
                git(
                    "-c", "core.hooksPath=", "commit", "--allow-empty", "-m", "wip"
                ).returncode,
                0,
            )
            result = check_range(accepted)
            self.assertNotEqual(result.returncode, 0)
            self.assertIn("wip", result.stderr)
            rejected = git("push", "origin", "feat/new-branch")
            self.assertNotEqual(rejected.returncode, 0)
            self.assertIn("Commit convention", rejected.stderr)
            self.assertNotIn(
                "refs/heads/feat/new-branch", git("ls-remote", "origin").stdout
            )
            rejected = git("push", "origin", "HEAD:main")
            self.assertNotEqual(rejected.returncode, 0)
            self.assertIn(
                accepted, git("ls-remote", "origin", "refs/heads/main").stdout
            )


if __name__ == "__main__":
    unittest.main()
