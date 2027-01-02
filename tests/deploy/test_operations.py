"""Regression tests for failures that could lose data or interrupt the school."""

import base64
import io
import json
import os
import shutil
import subprocess
import tarfile
import tempfile
import time
import unittest
from contextlib import redirect_stdout
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import patch

from deploy.manager import installation as bod
from deploy.manager.images import SERVICE_IMAGES
from deploy.manager.operations import lifecycle, maintain
from deploy.manager.scheduled_backup import Archive


class Operations(unittest.TestCase):
    def setUp(self):
        self.enterContext(redirect_stdout(io.StringIO()))
        self.directory = tempfile.TemporaryDirectory()
        self.addCleanup(self.directory.cleanup)
        self.root = Path(self.directory.name)
        self.disk = patch.object(
            bod.shutil, "disk_usage", return_value=SimpleNamespace(free=10 * 1024**3)
        )
        self.disk.start()
        self.addCleanup(self.disk.stop)
        self.school = bod.Installation(self.root)
        bod.write_env(
            self.school.config,
            {"BOD_PROJECT": "bod-original", "POSTGRES_PASSWORD": "secret"},
        )
        self.runtime = self.root / "runtime"
        self.runtime.mkdir()
        (self.runtime / ".complete").touch()
        (self.runtime / "modules.json").write_text(
            '{"core_version":"0.1.1","modules":{}}'
        )
        self.runtime.chmod(0o755)
        (self.runtime / "modules.json").chmod(0o644)
        data = {
            "format": 1,
            "core": {
                "version": "0.1.1",
                "api": "registry.example/api@sha256:" + "a" * 64,
                "web": "registry.example/web@sha256:" + "b" * 64,
            },
            "modules": {},
        }
        (self.root / "release.json").write_text(json.dumps(data))
        self.release = SimpleNamespace(
            service_images=dict(SERVICE_IMAGES), data=data, api_image="api:new"
        )
        bod.write_env(
            self.school.images,
            {"API_IMAGE": "api:old", "BOD_RUNTIME": str(self.runtime)},
        )

    def backup(self, member="file", kind=tarfile.REGTYPE):
        folder = self.root / "source"
        folder.mkdir()
        for name in ("config.env", "images.env", "release.json"):
            (folder / name).write_bytes((self.root / name).read_bytes())
        (folder / "database.dump").write_bytes(b"PGDMP")
        with tarfile.open(folder / "media.tar.gz", "w:gz") as archive:
            info = tarfile.TarInfo(member)
            info.type = kind
            info.size = 1 if kind == tarfile.REGTYPE else 0
            archive.addfile(info, io.BytesIO(b"x") if info.size else None)
        with tarfile.open(folder / "runtime.tar.gz", "w:gz") as archive:
            archive.add(self.runtime, arcname=".")
        (folder / ".complete").write_text(
            json.dumps(
                {
                    "format": 1,
                    "sha256": {
                        name: bod.checksum(folder / name) for name in bod.BACKUP
                    },
                }
            )
        )
        return folder

    def test_archive_maintenance_lock(self):
        with self.school.lock(), self.assertRaisesRegex(ValueError, "údržba"):
            maintain(self.school, SimpleNamespace(command="archive", keep=2))

    @unittest.skipUnless(shutil.which("restic"), "vyzaduje restic")
    def test_archive_restore_rotation_and_failure(self):
        folder = self.backup()
        key = self.root / "key"
        key.write_text("test-only")
        self.enterContext(
            patch.dict(
                os.environ,
                {
                    "RESTIC_REPOSITORY": str(self.root / "isolated"),
                    "RESTIC_PASSWORD_FILE": str(key),
                },
                clear=False,
            )
        )
        archive = Archive(self.school)
        archive.run("init")

        def copy(destination):
            shutil.copytree(folder, destination)
            bod.Backup(destination).seal(int(time.time()))

        with patch.object(self.school, "backup", side_effect=copy):
            for _ in range(3):
                archive.capture(2)
            archive.health(1)
            self.assertEqual(len(json.loads(archive.run("snapshots"))), 2)
            with (
                patch("time.time", return_value=time.time() + 3700),
                self.assertRaises(ValueError),
            ):
                archive.health(1)
            latest = archive.read()["verified"][0]
            key.unlink()
            with self.assertRaises(ValueError):
                archive.capture(2)
            self.assertEqual(archive.read()["status"], "failed")
            self.assertEqual(archive.read()["verified"][0], latest)
            key.write_text("test-only")
            with self.assertRaises(ValueError):
                archive.verify_copy(latest, self.root / "mismatch", b"bad")
            self.assertEqual(
                (self.root / "mismatch/database.dump").read_bytes(), b"PGDMP"
            )

    def test_environment_does_not_override_school_configuration(self):
        with (
            patch.dict(
                os.environ,
                {
                    "POSTGRES_PASSWORD": "other",
                    "COMPOSE_PROJECT_NAME": "unrelated-school",
                    "COOKIE_SECURE": "false",
                    "SESSION_IDLE_DAYS": "888",
                    "LOGIN_MAX_FAILURES": "999",
                    "SMTP_HOST": "other.invalid",
                    "OIDC_ISSUER": "other.invalid",
                    "PUSH_ENABLED": "true",
                    "REQUIRE_PRIVILEGED_MFA": "true",
                    "DOCKER_CONTEXT": "school",
                },
            ),
            patch.object(bod.subprocess, "run") as run,
        ):
            self.school.compose("ps")
        self.assertNotIn("POSTGRES_PASSWORD", run.call_args.kwargs["env"])
        env = run.call_args.kwargs["env"]
        for key in (
            "COOKIE_SECURE",
            "SESSION_IDLE_DAYS",
            "LOGIN_MAX_FAILURES",
            "SMTP_HOST",
            "OIDC_ISSUER",
            "PUSH_ENABLED",
            "REQUIRE_PRIVILEGED_MFA",
        ):
            self.assertNotIn(key, env)
        self.assertEqual(env["DOCKER_CONTEXT"], "school")
        command = run.call_args.args[0]
        self.assertEqual(command[command.index("-p") + 1], "bod-original")

    def test_invalid_login_limit_does_not_stop_existing_school(self):
        for value in ("", "00", "-1", "invalid"):
            with self.subTest(value=value):
                bod.write_env(self.school.config, {"LOGIN_MAX_FAILURES": value})
                with (
                    patch.object(self.school, "compose") as compose,
                    self.assertRaisesRegex(ValueError, "LOGIN_MAX_FAILURES"),
                ):
                    self.school.activate(self.release, self.runtime, updating=True)
                compose.assert_not_called()

    def test_restart_checks_limits_before_stopping(self):
        bod.write_env(self.school.config, {"SESSION_IDLE_DAYS": "invalid"})
        with (
            patch.object(self.school, "compose") as compose,
            self.assertRaisesRegex(ValueError, "SESSION_IDLE_DAYS"),
        ):
            lifecycle(self.school, "restart", [])
        compose.assert_not_called()

    def test_missing_scanner_fails_before_changing_school(self):
        self.release.service_images.pop("CLAMAV_IMAGE")
        with (
            patch.object(self.school, "ensure_identity_key") as key,
            patch.object(self.school, "compose") as compose,
            self.assertRaisesRegex(ValueError, "ClamAV"),
        ):
            self.school.activate(self.release, self.runtime, updating=True)
        key.assert_not_called()
        compose.assert_not_called()

    def test_concurrent_maintenance_is_rejected(self):
        with self.school.lock(), self.assertRaises(ValueError), self.school.lock():
            pass

    def test_failed_dump_resumes_only_previously_running_services(self):
        with (
            patch.object(self.school, "running", return_value=["api"]),
            patch.object(self.school, "compose") as call,
        ):
            call.side_effect = [None, subprocess.CalledProcessError(1, "docker"), None]
            with self.assertRaises(subprocess.CalledProcessError):
                self.school.backup(self.root / "backup", resume=False)
        self.assertEqual(call.call_args.args, ("start", "api"))
        self.assertFalse((self.root / "backup/.complete").exists())

    def test_age_check_uses_snapshot_time_and_preserves_legacy_restore(self):
        folder = self.backup()
        backup = bod.Backup(folder)
        self.assertTrue(backup.validate()[1])
        with self.assertRaisesRegex(ValueError, "čas pořízení"):
            backup.validate(max_age_hours=1)
        backup.seal(10000)
        with patch("deploy.manager.backup.time.time", return_value=13600):
            self.assertTrue(backup.validate(max_age_hours=1)[1])
        for now in (9999, 13601):
            with (
                self.subTest(now=now),
                patch("deploy.manager.backup.time.time", return_value=now),
                self.assertRaises(ValueError),
            ):
                backup.validate(max_age_hours=1)

    def test_incomplete_backup_never_touches_docker(self):
        folder = self.backup()
        (folder / ".complete").unlink()
        with (
            patch.object(self.school, "compose") as call,
            self.assertRaises(ValueError),
        ):
            self.school.restore(folder)
        call.assert_not_called()

    def test_unsafe_media_archives_never_touch_docker(self):
        for name, kind in [
            ("../escape", tarfile.REGTYPE),
            ("/absolute", tarfile.REGTYPE),
            ("link", tarfile.SYMTYPE),
            ("device", tarfile.CHRTYPE),
        ]:
            with self.subTest(name=name):
                folder = self.backup(name, kind)
                with (
                    patch.object(self.school, "compose") as call,
                    self.assertRaises(ValueError),
                ):
                    self.school.restore(folder)
                call.assert_not_called()
                import shutil

                shutil.rmtree(folder)

    def test_failed_candidate_start_preserves_configuration_and_original_volumes(self):
        folder = self.backup()
        before = self.school.config.read_bytes()
        calls = []

        def compose(*args, **kwargs):
            calls.append((args, kwargs))
            if args[:2] == ("up", "-d") and "--wait-timeout" in args:
                raise subprocess.CalledProcessError(1, "docker")

        with (
            patch.object(self.school, "compose", side_effect=compose),
            patch.object(self.school, "running", return_value=["api"]),
            self.assertRaises(subprocess.CalledProcessError),
        ):
            self.school.restore(folder)
        self.assertEqual(self.school.config.read_bytes(), before)
        self.assertEqual(calls[-1][0], ("start", "api"))
        self.assertTrue(
            all("down" not in args and "--volumes" not in args for args, _ in calls)
        )

    @staticmethod
    def snapshot_streams(*args, **kwargs):
        if args[0] == "exec":
            kwargs["stdout"].write(b"PGDMP")
        elif args[0] == "run":
            with tarfile.open(fileobj=kwargs["stdout"], mode="w:gz"):
                pass

    def test_empty_dump_does_not_seal_backup(self):
        folder = self.root / "backup"
        with (
            patch.object(self.school, "running", return_value=["caddy"]),
            patch.object(self.school, "compose") as compose,
            self.assertRaisesRegex(ValueError, "database.dump"),
        ):
            self.school.backup(folder)
        self.assertFalse((folder / ".complete").exists())
        compose.assert_called_with("start", "caddy")

    def test_marker_write_failure_resumes_before_any_image_change(self):
        with (
            patch.object(self.school, "running", return_value=["api"]),
            patch.object(
                self.school, "compose", side_effect=self.snapshot_streams
            ) as compose,
            patch.object(bod, "write_file", side_effect=OSError("disk full")) as write,
            self.assertRaises(OSError),
        ):
            self.school.activate(self.release, self.runtime, updating=True)
        self.assertEqual(write.call_args.args[0], self.school.pending_update)
        backup = Path(write.call_args.args[1].decode())
        self.assertTrue(self.school.validate_backup(backup)[1])
        self.assertIsNone(self.school.recovery_command())
        self.assertEqual(bod.read_env(self.school.images)["API_IMAGE"], "api:old")
        compose.assert_called_with("start", "api")

    def test_interrupt_after_switch_keeps_recovery_without_restart(self):
        with (
            patch.object(self.school, "running", return_value=["api"]),
            patch.object(
                self.school, "compose", side_effect=self.snapshot_streams
            ) as compose,
            patch.object(self.school, "start_services", side_effect=KeyboardInterrupt),
            self.assertRaises(KeyboardInterrupt),
        ):
            self.school.activate(self.release, self.runtime, updating=True)
        backup = Path(self.school.pending_update.read_text())
        self.assertTrue(self.school.validate_backup(backup)[1])
        self.assertEqual(bod.read_env(self.school.images)["API_IMAGE"], "api:new")
        self.assertNotIn("start", [call.args[0] for call in compose.call_args_list])

    def test_link_cannot_substitute_empty_legacy_marker(self):
        folder = self.backup()
        empty = self.root / "empty"
        empty.touch()
        (folder / ".complete").unlink()
        (folder / ".complete").symlink_to(empty)
        with (
            patch.object(self.school, "compose") as compose,
            self.assertRaises(ValueError),
        ):
            self.school.restore(folder)
        compose.assert_not_called()

    def test_legacy_marker_never_claims_verified_checksums(self):
        folder = self.backup()
        (folder / ".complete").write_bytes(b"")
        config, verified = self.school.validate_backup(folder)
        self.assertFalse(verified)
        self.assertEqual(config["BOD_PROJECT"], "bod-original")

    def test_failed_update_keeps_new_image_selection_and_backup(self):
        with (
            patch.object(self.school, "running", return_value=["api"]),
            patch.object(self.school, "compose", side_effect=self.snapshot_streams),
            patch.object(
                self.school,
                "start_services",
                side_effect=subprocess.CalledProcessError(1, "docker"),
            ),
            self.assertRaisesRegex(ValueError, "Aktualizace selhala"),
        ):
            self.school.activate(self.release, self.runtime, updating=True)
        backup = Path(self.school.pending_update.read_text())
        self.assertTrue(self.school.validate_backup(backup)[1])
        self.assertEqual(bod.read_env(self.school.images)["API_IMAGE"], "api:new")
        self.assertIn("restore", self.school.recovery_command())
        with (
            patch.object(self.school, "compose") as retry,
            self.assertRaisesRegex(ValueError, "Nedokončená aktualizace"),
        ):
            self.school.activate(self.release, self.runtime, updating=True)
        retry.assert_not_called()

    def test_update_refuses_an_incomplete_runtime(self):
        (self.runtime / ".complete").unlink()
        with (
            patch.object(self.school, "compose") as call,
            self.assertRaises(ValueError),
        ):
            self.school.activate(self.release, self.runtime, updating=True)
        call.assert_not_called()

    def test_old_offline_installation_is_not_overwritten(self):
        (self.root / "installation.json").write_text("{}")
        before = self.school.config.read_bytes()
        with (
            patch.object(self.school, "compose") as call,
            self.assertRaises(ValueError),
        ):
            self.school.install("school.example", False)
        call.assert_not_called()
        self.assertEqual(self.school.config.read_bytes(), before)

    def test_repeated_install_keeps_credentials_and_does_not_bootstrap_again(self):
        (self.root / ".initialized").touch()
        before = bod.read_env(self.school.config)
        with patch.object(self.school, "compose") as call:
            self.school.install("other.example", True)
            migrated = bod.read_env(self.school.config)
            key = migrated.pop("CREDENTIAL_ENCRYPTION_KEY")
            self.assertEqual(migrated, before)
            self.assertEqual(len(base64.urlsafe_b64decode(key)), 32)
            configured = self.school.config.read_bytes()
            self.school.install("other.example", True)
        self.assertEqual(self.school.config.read_bytes(), configured)
        self.assertFalse(
            any("bootstrap_admin" in str(args) for args in call.call_args_list)
        )

    def test_invalid_domain_does_not_write_configuration(self):
        self.school.config.unlink()
        with (
            patch.object(self.school, "compose") as call,
            self.assertRaises(ValueError),
        ):
            self.school.install("https://school.example/path", False)
        call.assert_not_called()
        self.assertFalse(self.school.config.exists())

    def test_configuration_failure_after_candidate_start_restores_previous_selection(
        self,
    ):
        folder = self.backup()
        previous = self.school.config.read_bytes()
        original = bod.write_env
        failed = False

        def write(path, values):
            nonlocal failed
            if path == self.school.config and not failed:
                failed = True
                raise OSError("disk full")
            return original(path, values)

        with (
            patch.object(self.school, "compose"),
            patch.object(self.school, "running", return_value=["api"]),
            patch.object(bod, "write_env", side_effect=write),
            self.assertRaises(OSError),
        ):
            self.school.restore(folder)
        self.assertEqual(self.school.config.read_bytes(), previous)
        self.assertEqual(bod.read_env(self.school.images)["API_IMAGE"], "api:old")

    def test_insufficient_space_is_rejected_before_installation(self):
        self.school.config.unlink()
        with (
            patch.object(
                bod.shutil, "disk_usage", return_value=SimpleNamespace(free=0)
            ),
            patch.object(self.school, "compose") as call,
            self.assertRaisesRegex(ValueError, "3 GiB"),
        ):
            self.school.install("school.example", False)
        call.assert_not_called()
        self.assertFalse(self.school.config.exists())

    def test_first_activation_creates_missing_configuration(self):
        school = bod.Installation(self.root / "empty")
        school.root.mkdir()
        with patch.object(school, "compose") as compose:
            school.activate(
                self.release,
                self.runtime,
                updating=False,
                domain="localhost",
                proxy=True,
                offline=True,
            )
        config = bod.read_env(school.config)
        self.assertTrue(config["CREDENTIAL_ENCRYPTION_KEY"])
        self.assertEqual(config["BOD_BIND"], "127.0.0.1")
        self.assertTrue((school.root / ".initialized").is_file())
        self.assertEqual(
            [call.args[0] for call in compose.call_args_list], ["up", "exec"]
        )

    def test_update_requires_existing_configuration_before_switch(self):
        self.school.config.unlink()
        with (
            patch.object(self.school, "compose") as compose,
            self.assertRaises(FileNotFoundError),
        ):
            self.school.activate(self.release, self.runtime, updating=True)
        compose.assert_not_called()
        self.assertEqual(bod.read_env(self.school.images)["API_IMAGE"], "api:old")

    def test_offline_install_starts_loaded_images_and_never_pulls(self):
        with patch.object(self.school, "compose") as compose:
            self.school.install("school.example", False, offline=True)
        calls = [call.args for call in compose.call_args_list]
        self.assertFalse(any(call[0] == "pull" for call in calls))
        self.assertIn(("--pull", "never"), [call[-2:] for call in calls])

    def test_missing_offline_archive_does_not_start_services(self):
        release = bod.Release(self.root / "release.json")
        with (
            patch.object(bod.subprocess, "run") as run,
            self.assertRaisesRegex(ValueError, "images.tar"),
        ):
            release.prepare(self.root, [], offline=self.root)
        run.assert_not_called()

    def test_offline_update_backs_up_before_switch_and_never_pulls(self):
        with (
            patch.object(
                bod.console, "run", return_value=SimpleNamespace(returncode=0)
            ) as inspect,
            patch.object(self.school, "running", return_value=["api"]),
            patch.object(
                self.school, "compose", side_effect=self.snapshot_streams
            ) as compose,
        ):
            self.school.activate(
                self.release, self.runtime, updating=True, offline=True
            )
        inspect.assert_called_once_with(
            ["docker", "image", "inspect", "api:old"], capture_output=True
        )
        calls = [call.args for call in compose.call_args_list]
        self.assertEqual([args[0] for args in calls], ["stop", "exec", "run", "up"])
        self.assertEqual(calls[0], ("stop", *bod.APP))
        self.assertEqual(calls[2][1:3], ("--pull", "never"))
        self.assertIsNone(self.school.recovery_command())
        update = calls[-1]
        self.assertEqual(update[0], "up")
        self.assertEqual(update[update.index("--pull") + 1], "never")
        self.assertEqual(bod.read_env(self.school.images)["API_IMAGE"], "api:new")

    def test_failed_candidate_preparation_never_stops_original_services(self):
        folder = self.backup()
        calls = []

        def compose(*args, **kwargs):
            calls.append((args, kwargs))
            if "pg_restore" in " ".join(args):
                raise subprocess.CalledProcessError(1, "docker")

        with (
            patch.object(self.school, "compose", side_effect=compose),
            self.assertRaises(subprocess.CalledProcessError),
        ):
            self.school.restore(folder)
        self.assertEqual(calls[-1][0], ("stop", "db", "redis"))
        self.assertTrue(
            all(kwargs.get("project") != "bod-original" for _, kwargs in calls)
        )

    def test_interrupted_switch_resumes_original_application(self):
        folder = self.backup()
        previous = self.school.config.read_bytes()
        calls = []

        def compose(*args, **kwargs):
            calls.append(args)
            if args[0] == "ps":
                return SimpleNamespace(
                    stdout="api running\nclamav running\ncaddy exited\ndb running\n"
                )
            if "--wait-timeout" in args:
                raise KeyboardInterrupt()

        with (
            patch.object(self.school, "compose", side_effect=compose),
            self.assertRaises(KeyboardInterrupt),
        ):
            self.school.restore(folder)
        self.assertEqual(self.school.config.read_bytes(), previous)
        self.assertIn(("stop", "api", "clamav"), calls)
        self.assertEqual(calls[-1], ("start", "api", "clamav"))
        self.assertFalse((self.root / ".initialized").exists())

    def test_successful_restore_stops_old_database_without_deleting_volumes(self):
        self.addCleanup(os.umask, os.umask(0o077))
        bod.write_env(
            self.school.images,
            {"API_IMAGE": "sha256:" + "a" * 64, "BOD_RUNTIME": str(self.runtime)},
        )
        folder = self.backup()
        (self.root / ".pending-update").write_text(str(folder))
        with (
            patch.object(
                bod.subprocess, "run", return_value=SimpleNamespace(returncode=1)
            ),
            patch.object(self.school, "compose") as call,
            patch.object(self.school, "running", return_value=["api"]),
        ):
            self.school.restore(folder)
        self.assertEqual(
            bod.read_env(self.school.images)["API_IMAGE"],
            self.release.data["core"]["api"],
        )
        self.assertFalse((self.root / ".pending-update").exists())
        restored = Path(bod.read_env(self.school.images)["BOD_RUNTIME"])
        self.assertEqual(restored.stat().st_mode & 0o005, 0o005)
        self.assertEqual((restored / "modules.json").stat().st_mode & 0o004, 0o004)
        self.assertNotEqual(
            bod.read_env(self.school.config)["BOD_PROJECT"], "bod-original"
        )
        self.assertEqual(call.call_args.args, ("stop", "db", "redis"))
        self.assertEqual(call.call_args.kwargs["project"], "bod-original")
        self.assertTrue(
            all(
                "down" not in args.args and "--volumes" not in args.args
                for args in call.call_args_list
            )
        )


if __name__ == "__main__":
    unittest.main()
