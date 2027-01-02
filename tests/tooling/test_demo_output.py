import io
import unittest
from email.message import Message
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest.mock import patch
from urllib.error import HTTPError

from cryptography.fernet import Fernet

from scripts.playground.__main__ import demo_key
from scripts.playground.school import Api, DemoError


class DemoOutput(unittest.TestCase):
    def test_untrusted_http_error_does_not_expose_input_or_query(self):
        api = Api("http://localhost")
        for payload in (b'{"detail": "private"}', b"<html>private</html>"):
            error = HTTPError(api.base, 422, "private", Message(), io.BytesIO(payload))
            with (
                patch.object(api.opener, "open", side_effect=error),
                self.assertRaises(DemoError) as raised,
            ):
                api.call("POST", "school?token=private")
            self.assertIn("422", str(raised.exception))
            self.assertNotIn("private", str(raised.exception))


class DemoKey(unittest.TestCase):
    def test_isolated_key_survives_restart(self):
        with TemporaryDirectory() as first, TemporaryDirectory() as second:
            home = Path(first)
            key = demo_key(home)
            self.assertIsNotNone(key)
            self.assertEqual((home / "identity.key").stat().st_mode & 0o777, 0o600)
            self.assertNotEqual(key, demo_key(Path(second)))
            message = Fernet(key).encrypt(b"demo")
            (home / "ready").touch()
            self.assertEqual(Fernet(demo_key(home)).decrypt(message), b"demo")

    def test_existing_school_retains_external_settings(self):
        with TemporaryDirectory() as folder:
            home = Path(folder)
            (home / "admin.json").touch()
            self.assertIsNone(demo_key(home))
            self.assertFalse((home / "identity.key").exists())

    def test_damaged_or_exposed_key_is_not_replaced(self):
        with TemporaryDirectory() as folder:
            home = Path(folder)
            path = home / "identity.key"
            path.write_bytes(b"damaged")
            path.chmod(0o600)
            with self.assertRaises(DemoError):
                demo_key(home)
            self.assertEqual(path.read_bytes(), b"damaged")
            path.write_bytes(Fernet.generate_key())
            path.chmod(0o644)
            with self.assertRaises(DemoError):
                demo_key(home)
