import io
import unittest
from email.message import Message
from unittest.mock import patch
from urllib.error import HTTPError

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
