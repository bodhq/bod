"""The offline export contains artifacts and images, never school config."""

import json
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from deploy.manager.release import Release


class Bundle(unittest.TestCase):
    def test_runtime_images_and_secret_exclusion(self):
        with tempfile.TemporaryDirectory() as temporary:
            root = Path(temporary)
            lock = root / "release.json"
            lock.write_text(
                json.dumps(
                    {
                        "format": 1,
                        "core": {
                            "version": "0.1.1",
                            "api": "registry.example/api@sha256:" + "a" * 64,
                            "web": "registry.example/web@sha256:" + "b" * 64,
                        },
                        "modules": {},
                    }
                )
            )
            (root / "config.env").write_text("POSTGRES_PASSWORD=school-secret")
            target = root / "export"
            commands = []

            def run(args, **kwargs):
                commands.append(args)
                if args[:3] == ["docker", "image", "inspect"]:
                    return type("Result", (), {"stdout": "sha256:" + "c" * 64})()
                if args[:3] == ["docker", "image", "save"]:
                    Path(args[args.index("--output") + 1]).write_text("images")
                return None

            with (
                patch("deploy.manager.release.subprocess.run", side_effect=run),
                patch("deploy.manager.release.Artifacts.export") as export,
            ):
                Release(lock).export(target, [], root / "cache")
            export.assert_called_once()
            self.assertFalse((target / "config.env").exists())
            images = json.loads((target / "images.json").read_text())
            self.assertTrue(
                any("clamav/clamav-debian" in item["reference"] for item in images)
            )
            self.assertEqual(len(images), 5)
            self.assertEqual(
                json.loads((target / "release.json").read_text())["modules"], {}
            )
            self.assertTrue((target / "images.tar").is_file())
            self.assertFalse(
                any("school-secret" in str(command) for command in commands)
            )


if __name__ == "__main__":
    unittest.main()
