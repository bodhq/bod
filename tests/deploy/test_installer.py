"""Verify the shell installer against local artifacts, without Docker or network."""

import hashlib
import os
import subprocess
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from deploy.manager import self_update
from deploy.manager.platforms import installer_name

INSTALLER = Path(__file__).resolve().parents[2] / "deploy/install.sh"


class InstallerTests(unittest.TestCase):
    def setUp(self):
        directory = tempfile.TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        self.root = Path(directory.name)
        self.target = self.root / "school bin" / "bod"
        self.target.parent.mkdir()
        self.target.write_text("original")
        self.loader = self.root / "ld-musl-example.so.1"
        self.script = INSTALLER.read_text().replace("/lib/ld-musl-", "./ld-musl-")
        self.tool("docker", "exit 0")
        self.tool("uname", 'case "$1" in -s) echo Linux;; -m) echo "$MACHINE";; esac')
        self.tool("curl", 'cat "./${2##*/}"')
        self.env = {
            "PATH": f"{self.root}{os.pathsep}{os.environ['PATH']}",
            "BOD_BIN_DIR": str(self.target.parent),
            "MACHINE": "x86_64",
            "BOD_VERSION": "v1.2.3",
        }

    def tool(self, name, body):
        path = self.root / name
        path.write_text("#!/bin/sh\n" + body + "\n")
        path.chmod(0o755)

    def artifact(self, name, version="v1.2.3"):
        path = self.root / name
        path.write_text(f'#!/bin/sh\necho "bod {version}"\n')
        digest = hashlib.sha256(path.read_bytes()).hexdigest()
        (self.root / (name + ".sha256")).write_text(f"{digest}  {name}\n")
        return path

    def install(self):
        result = subprocess.run(
            ["sh", "-s"],
            cwd=self.root,
            env=self.env,
            input=self.script,
            capture_output=True,
            text=True,
            timeout=10,
        )
        self.assertEqual(list(self.target.parent.glob(".bod-install.*")), [])
        return result

    def test_platform_names_agree_with_the_updater_and_build(self):
        for machine, arch in [("x86_64", "amd64"), ("aarch64", "arm64")]:
            for libc in ("gnu", "musl"):
                with self.subTest(machine=machine, libc=libc):
                    self.env["MACHINE"] = machine
                    self.loader.unlink(missing_ok=True)
                    if libc == "musl":
                        self.loader.touch()
                    name = installer_name(arch, libc)
                    binary = self.artifact(name)
                    with (
                        patch.object(self_update.sys, "platform", "linux"),
                        patch("platform.machine", return_value=machine),
                        patch.object(Path, "glob", return_value=[self.loader]),
                    ):
                        self.assertEqual(self_update.manager_name(), name)
                    result = self.install()
                    self.assertEqual(result.returncode, 0, result.stderr)
                    self.assertIn(name, result.stderr)
                    self.assertIn("Instalace správce  Hotovo", result.stdout)
                    self.assertEqual(self.target.read_bytes(), binary.read_bytes())
                    binary.unlink()

    def test_bad_download_preserves_the_installed_manager(self):
        name = installer_name("amd64", "gnu")
        self.artifact(name).write_text("truncated")
        result = self.install()
        self.assertNotEqual(result.returncode, 0)
        self.assertIn("Instalace správce  Selhalo", result.stderr)
        self.assertIn("Kontrolní součet", result.stderr)
        self.assertEqual(self.target.read_text(), "original")

    def test_wrong_version_preserves_the_installed_manager(self):
        self.artifact(installer_name("amd64", "gnu"), "v1.2.2")
        result = self.install()
        self.assertNotEqual(result.returncode, 0)
        self.assertIn("Verze staženého", result.stderr)
        self.assertEqual(self.target.read_text(), "original")
