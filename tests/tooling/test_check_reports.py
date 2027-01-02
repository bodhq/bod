import io
import json
import os
import sys
import unittest
from contextlib import chdir, redirect_stderr, redirect_stdout
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest.mock import patch

from scripts.quality import reports as check_reports
from scripts.quality import runner as checks


class ReportTests(unittest.TestCase):
    def test_incomplete_web_coverage_fails_even_with_a_total(self):
        summary = Path("summary.json")
        root = Path.cwd()
        report = {"total": {"lines": {"total": 15, "covered": 12}}}
        for source in [
            "apps/web/src/main.ts",
            "packages/core-web/src/view.tsx",
            "modules/demo/web/src/index.ts",
        ]:
            path = root / source
            path.parent.mkdir(parents=True)
            path.touch()
            report[str(path)] = {"lines": {"total": 5, "covered": 4}}
        (root / "apps/web/src/env.d.ts").touch()
        summary.write_text(json.dumps(report))
        self.assertTrue(check_reports.complete_web_coverage(root, summary))
        for invalid in (
            {**report, str(path): {}},
            {**report, str(path): {"lines": {"total": 5, "covered": 6}}},
            {**report, "total": {"lines": {"total": 15, "covered": 15}}},
            {**report, "total": {"lines": {"total": 12, "covered": 12}}},
            {**report, "removed.ts": {"lines": {"total": 0, "covered": 0}}},
        ):
            with self.subTest(invalid=invalid):
                summary.write_text(json.dumps(invalid))
                self.assertFalse(check_reports.complete_web_coverage(root, summary))
        del report[str(path)]
        summary.write_text(json.dumps(report))
        self.assertFalse(check_reports.complete_web_coverage(root, summary))
        summary.unlink()
        self.assertFalse(check_reports.complete_web_coverage(root, summary))

    def setUp(self):
        folder = TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.enterContext(chdir(folder.name))
        self.output = io.StringIO()
        self.data = io.StringIO()
        self.enterContext(redirect_stderr(self.output))
        self.enterContext(redirect_stdout(self.data))
        self.enterContext(patch.object(checks, "MESSAGES", checks.CATALOG["cs"]))
        self.enterContext(
            patch.dict(
                os.environ,
                GITHUB_ACTIONS="false",
                PYTEST_ADDOPTS="",
                COVERAGE_FILE=str(Path.cwd() / ".coverage"),
            )
        )

    def test_biome_location_and_formatting(self):
        path = Path("example.xml")
        path.write_text(
            '<checkstyle><file name="example.ts">'
            '<error line="3" column="5" severity="warning" message="unused" '
            'source="lint/correctness/noUnusedVariables"/>'
            '<error line="0" column="0" severity="error" message="format" '
            'source="format"/></file></checkstyle>'
        )
        lines = [checks.format_diagnostic(**item) for item in check_reports.biome(path)]
        self.assertIn("example.ts:3:5  Varování", lines[0])
        self.assertIn("example.ts  Chyba format", lines[1])

    def test_typescript_location_and_configuration(self):
        self.assertEqual(
            checks.diagnostic("web.types", b"folder (a)/x.ts(2,7): error TS2322: bad"),
            "folder (a)/x.ts:2:7  Chyba TS2322  bad",
        )
        self.assertEqual(
            checks.diagnostic("client.types", b"error TS18003: missing inputs"),
            "TypeScript  Chyba TS18003  missing inputs",
        )

    def test_missing_and_invalid_report_cannot_pass(self):
        for script in (
            "pass",
            "import sys; open(sys.argv[-1].split('=',1)[1],'w').write('<bad/>')",
            "import sys; open(sys.argv[-1].split('=',1)[1],'w').write('<bad')",
        ):
            with self.subTest(script=script), self.assertRaises(SystemExit) as failure:
                checks.run("web.tests", sys.executable, "-c", script)
            self.assertEqual(failure.exception.code, 1)

    def test_incomplete_report_is_not_a_pass(self):
        path = Path("partial.xml")
        path.write_text('<testsuite tests="2"><testcase name="first"/></testsuite>')
        report = check_reports.TestReport(checks.MESSAGES, checks.safe_text)
        with self.assertRaises(ValueError):
            report.junit(path)

    def test_pytest_failure_skips_and_captured_text(self):
        Path("test_example.py").write_text(
            "import pytest\n"
            "def test_failed():\n    print('private-value')\n    assert False\n"
            "def test_skipped(): pytest.skip('private-value')\n"
            "def test_ok(): pass\n"
        )
        with self.assertRaises(SystemExit) as failure:
            checks.run(
                "api.tests",
                sys.executable,
                "-m",
                "pytest",
                "-q",
                "--cov=.",
                "--durations=2",
            )
        self.assertEqual(failure.exception.code, 1)
        text = self.output.getvalue()
        self.assertIn("Celkem 3, neúspěšných 1, přeskočených 1", text)
        self.assertIn("test_failed", text)
        self.assertIn("Pokrytí", text)
        self.assertNotIn("private-value", text)
        self.assertEqual(self.data.getvalue(), "")

    def test_passing_pytest_below_coverage_limit_still_fails(self):
        Path("example.py").write_text("value = 1\nif value == 0:\n    value = 2\n")
        Path("test_example.py").write_text(
            "import example\ndef test_example(): assert example.value == 1\n"
        )
        with self.assertRaises(SystemExit) as failure:
            checks.run(
                "api.tests",
                sys.executable,
                "-m",
                "pytest",
                "-q",
                "--cov=example",
                "--cov-fail-under=100",
            )
        self.assertEqual(failure.exception.code, 1)
        self.assertIn("Celkem 1, neúspěšných 0", self.output.getvalue())
        self.assertIn("nedosáhlo požadovaných 100 %", self.output.getvalue())

    def test_unittest_failure_and_skips(self):
        Path("test_example.py").write_text(
            "import unittest\nclass Example(unittest.TestCase):\n"
            "    def test_bad(self): self.fail('private-value')\n"
            "    def test_skipped(self): self.skipTest('private-value')\n"
        )
        with self.assertRaises(SystemExit):
            checks.run(
                "tooling.tests", sys.executable, "-m", "unittest", "discover", "-v"
            )
        text = self.output.getvalue()
        self.assertIn("Celkem 2, neúspěšných 1, přeskočených 1", text)
        self.assertIn("test_bad", text)
        self.assertNotIn("private-value", text)

    def test_web_coverage_failure_reports_the_metric_and_limit(self):
        report = check_reports.TestReport(checks.MESSAGES, checks.safe_text)
        count = report.web_notices(
            io.BytesIO(
                b"ERROR: Coverage for lines (19.44%) "
                b"does not meet global threshold (80%)\nprivate-value\n"
            )
        )
        self.assertEqual(count, 1)
        self.assertIn(
            "Řádky  Pokrytí 19.44 % nedosáhlo požadovaných 80 %.", list(report.render())
        )
        self.assertNotIn("private-value", str(list(report.render())))

    def test_vitest_junit_and_coverage(self):
        path = Path("web.xml")
        path.write_text(
            '<testsuites><testsuite><testcase classname="a.test.js" name="bad">'
            '<failure message="private">private</failure></testcase>'
            '<testcase name="skip"><skipped/></testcase></testsuite></testsuites>'
        )
        report = check_reports.TestReport(checks.MESSAGES, checks.safe_text)
        report.junit(path)
        report.metrics_from(
            io.BytesIO(b"Lines   : 86.45% (10/12)\nTOTAL  24  0  100%\n")
        )
        lines = list(report.render())
        self.assertIn("Celkem 2, neúspěšných 1, přeskočených 1", lines)
        self.assertIn("Řádky  86.45%", lines)
        self.assertIn("Pokrytí  100%", lines)
        self.assertNotIn("private", str(lines))

    def test_integration_cannot_pass_with_only_skips(self):
        Path("test_example.py").write_text(
            "import pytest\ndef test_unavailable(): pytest.skip('private-value')\n"
        )
        with self.assertRaises(SystemExit) as failure:
            checks.run("integration.tests", sys.executable, "-m", "pytest", "-q")
        self.assertEqual(failure.exception.code, 1)
        self.assertIn("Všechny integrační testy", self.output.getvalue())
        self.assertNotIn("private-value", self.output.getvalue())

    def test_summary_excludes_names_and_keeps_phase_totals(self):
        report = check_reports.TestReport(checks.MESSAGES, checks.safe_text)
        report.total = 3
        report.failure("private-case")
        report.metrics_from(
            io.BytesIO(
                "Workers 4 2.01 3.00\nWorkers 4 private 3.00\n"
                "Příprava 3.14 s\nProvedení 0.12 s\nÚklid 0.01 s\n"
                "0.12s call     private-test-name\nTOTAL  24  0  100%\n".encode()
            )
        )
        summary = list(report.summary())
        self.assertEqual(len(summary), 6)
        self.assertIn("Procesy  4 (2.01–3.00 s)", summary)
        self.assertIn("Příprava  3.14 s", summary)
        self.assertIn("Pokrytí  100%", summary)
        self.assertNotIn("private", str(summary))
        self.assertIn("private-test-name", str(list(report.render())))
