import io
import os
import subprocess
import sys
import unittest
from contextlib import redirect_stdout

from deploy.manager.service_logs import MAX_LINE, event, records, stream_logs


class ServiceLogs(unittest.TestCase):
    def test_structured_record_excludes_headers_and_query(self):
        raw = (
            '2026-12-24T11:00:00Z {"level":"error","msg":"GET /path?key=private",'
            '"request":{"headers":{"Authorization":"private"}}}'
        )
        self.assertEqual(
            event("caddy", raw, ()), "2026-12-24T11:00:00Z  Web  Chyba  GET /path?…"
        )

    def test_sensitive_data_and_control_sequences(self):
        for value in [
            "Authorization: Bearer private",
            "Set-Cookie: private",
            "token=private",
            "private@example.org",
            '{"message":"private","level":"warn"}',
            '{"broken":"private"',
        ]:
            line = event("api", "\x1b[31m" + value, ["private"])
            self.assertNotIn("private", line)
            self.assertNotIn("\x1b", line)

    def test_discards_entire_oversize_record_and_recovers(self):
        data = b"x" * (MAX_LINE * 3) + b"hidden\nOK\n"
        self.assertEqual(
            list(records(io.BytesIO(data))),
            ["Příliš dlouhý záznam byl vynechán.", "OK"],
        )

    def test_stream_keeps_error_status(self):
        command = [sys.executable, "-c", "print('warn disk');exit(7)"]
        with (
            redirect_stdout(io.StringIO()) as out,
            self.assertRaises(subprocess.CalledProcessError) as raised,
        ):
            stream_logs(command, "db", dict(os.environ), 5)
        self.assertEqual(raised.exception.returncode, 7)
        self.assertEqual(out.getvalue(), "Databáze  Varování  disk\n")
