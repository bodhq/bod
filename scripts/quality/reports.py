"""prevod vysledku kontrol bez kopirovani vystupu testovanych aplikaci."""

import json
import re
import xml.etree.ElementTree as ET
from collections.abc import Callable, Iterator
from pathlib import Path
from typing import IO

MAX_RECORD_BYTES = 64 * 1024
MAX_DIAGNOSTICS = 100


def complete_web_coverage(root: Path, summary: Path) -> bool:
    """V8 může dokončit běh i při chybě transformace části zdrojů."""
    try:
        report = json.loads(summary.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return False
    if not isinstance(report, dict) or "total" not in report:
        return False
    roots = [
        root / "apps/web/src",
        root / "packages/core-web/src",
        *root.glob("modules/*/web/src"),
    ]
    expected = {
        str(path.resolve())
        for folder in roots
        for path in folder.rglob("*.ts*")
        if path.suffix in {".ts", ".tsx"} and not path.name.endswith(".d.ts")
    }
    if not expected or report.keys() != expected | {"total"}:
        return False
    # A stale entry or an empty file record can silently change the denominator.
    covered = total = 0
    for source in expected:
        entry = report[source]
        lines = entry.get("lines") if isinstance(entry, dict) else None
        if not isinstance(lines, dict):
            return False
        count, hit = lines.get("total"), lines.get("covered")
        if type(count) is not int or type(hit) is not int or not 0 <= hit <= count:
            return False
        total += count
        covered += hit
    aggregate = report["total"]
    lines = aggregate.get("lines") if isinstance(aggregate, dict) else None
    return (
        total > 0
        and isinstance(lines, dict)
        and lines.get("total") == total
        and lines.get("covered") == covered
    )


def records(stream: IO[bytes]) -> Iterator[bytes | None]:
    while raw := stream.readline(MAX_RECORD_BYTES):
        if len(raw) == MAX_RECORD_BYTES and not raw.endswith(b"\n"):
            while raw and not raw.endswith(b"\n"):
                raw = stream.readline(MAX_RECORD_BYTES)
            yield None
        elif raw.strip():
            yield raw


def typescript(raw: bytes) -> dict[str, object] | None:
    match = re.fullmatch(
        r"(?:(.+)\((\d+),(\d+)\): )?(error|warning) (TS\d+): (.+)",
        raw.decode("utf-8", "replace").strip(),
    )
    if not match:
        return None
    path, row, column, severity, code, message = match.groups()
    return dict(
        filename=path or "TypeScript",
        row=int(row or 0),
        column=int(column or 0),
        severity=severity,
        code=code,
        message=message,
    )


def bandit_notice(raw: bytes, messages: dict[str, str]) -> dict[str, object] | None:
    match = re.fullmatch(
        r"\[tester\]\s+WARNING\s+nosec encountered \((B[0-9]+)\), "
        r"but no failed test on file (.+):([0-9]{1,10})",
        raw.decode("utf-8", "replace").strip(),
    )
    if not match:
        return None
    rule, filename, row = match.groups()
    return dict(
        filename=filename,
        row=int(row),
        column=0,
        severity="warning",
        code=rule,
        message=messages["unused_nosec"],
    )


def bandit(path: Path, messages: dict[str, str]) -> Iterator[dict[str, object]]:
    # report obsahuje i zdrojovy kod, do konzole patri jen metadata nalezu
    with path.open(encoding="utf-8") as stream:
        report = json.load(stream)
    if not isinstance(report, dict) or not all(
        isinstance(report.get(key), list) for key in ("errors", "results")
    ):
        raise ValueError("Invalid Bandit report")
    for item in report["errors"]:
        if not isinstance(item, dict):
            raise ValueError("Invalid Bandit error")
        yield dict(
            filename=item.get("filename"),
            row=0,
            column=0,
            severity="error",
            code=None,
            message=messages["scan_skipped"],
        )
    for item in report["results"]:
        if not isinstance(item, dict):
            raise ValueError("Invalid Bandit result")
        offset = item.get("col_offset")
        level = item.get("issue_severity")
        confidence = item.get("issue_confidence")
        if (
            type(offset) is not int
            or not all(
                value in ("LOW", "MEDIUM", "HIGH", "UNDEFINED")
                for value in (level, confidence)
            )
            or not isinstance(item.get("test_id"), str)
            or not isinstance(item.get("issue_text"), str)
        ):
            raise ValueError("Incomplete Bandit result")
        yield dict(
            filename=item.get("filename"),
            row=item.get("line_number"),
            column=offset + 1,
            severity="error",
            code=item["test_id"],
            message=messages["risk"].format(level=level, confidence=confidence)
            + "  "
            + item["issue_text"],
        )


def biome(path: Path) -> Iterator[dict[str, object]]:
    filename = ""
    report = ET.iterparse(path, events=("start", "end"))
    if next(report)[1].tag != "checkstyle":
        raise ValueError("Invalid Checkstyle report")
    for event, node in report:
        if event == "start" and node.tag == "file":
            filename = node.get("name", "")
        if event == "end":
            if node.tag == "error":
                severity = node.get("severity")
                yield dict(
                    filename=filename,
                    row=int(node.get("line", "0")),
                    column=int(node.get("column", "0")),
                    severity="note" if severity == "info" else severity,
                    code=node.get("source"),
                    message=node.get("message"),
                )
            node.clear()


class TestReport:
    def __init__(self, messages: dict[str, str], clean: Callable[[str], str]):
        self.messages = messages
        self.clean = clean
        self.total: int | None = None
        self.failed = self.skipped = self.warnings = self.omitted = 0
        self.lines: list[str] = []
        self.metrics: list[str] = []
        self.totals: dict[str, str] = {}
        self.coverage_failure: str | None = None

    def failure(self, name: str) -> None:
        if len(self.lines) < MAX_DIAGNOSTICS:
            self.lines.append(self.clean(name))
        else:
            self.omitted += 1

    def junit(self, path: Path) -> None:
        total = 0
        report = ET.iterparse(path, events=("start", "end"))
        root = next(report)[1]
        if root.tag not in ("testsuite", "testsuites"):
            raise ValueError("Invalid JUnit report")
        for event, case in report:
            if event == "start":
                continue
            if case.tag == "testcase":
                total += 1
                if case.find("skipped") is not None:
                    self.skipped += 1
                elif case.find("failure") is not None or case.find("error") is not None:
                    self.failed += 1
                    self.failure(f"{case.get('classname', '')}  {case.get('name', '')}")
            elif case.tag == "testsuite" and "tests" in case.attrib:
                if int(case.attrib["tests"]) != len(case.findall("testcase")):
                    raise ValueError("Incomplete test suite")
            case.clear()
        self.total = total

    def unittest(self, stream: IO[bytes]) -> None:
        for raw in records(stream):
            if raw is None:
                self.omitted += 1
                continue
            line = raw.decode("utf-8", "replace").strip()
            if match := re.fullmatch(r"Ran (\d+) tests? in .+", line):
                self.total = int(match[1])
            elif match := re.match(r"(?:ERROR|FAIL|UNEXPECTED SUCCESS): (.+)", line):
                self.failure(match[1])
            elif re.match(r"^(OK|FAILED) \(", line):
                counts = dict(re.findall(r"([a-z ]+)=(\d+)", line.lower()))
                for key, value in counts.items():
                    if key.strip() == "skipped":
                        self.skipped = int(value)
                    elif key.strip() in ("failures", "errors", "unexpected successes"):
                        self.failed += int(value)
            elif "Warning:" in line:
                self.warnings += 1

    def web_notices(self, stream: IO[bytes]) -> int:
        unknown = 0
        for raw in records(stream):
            match = re.fullmatch(
                rb"ERROR: Coverage for (lines|functions|statements|branches) "
                rb"\(([\d.]+)%\) does not meet global threshold \(([\d.]+)%\)",
                (raw or b"").strip(),
            )
            if match:
                key = match[1].decode()
                message = self.messages["coverage_failed"].format(
                    actual=match[2].decode(), required=match[3].decode()
                )
                self.totals[key] = message
                self.metrics.append(f"{self.messages[key]}  {message}")
            else:
                unknown += 1
        return unknown

    def metrics_from(self, stream: IO[bytes]) -> None:
        for raw in records(stream):
            if raw is None:
                continue
            line = raw.decode("utf-8", "replace").strip()
            if match := re.search(
                r"Required test coverage of ([\d.]+)% not reached\. "
                r"Total coverage: ([\d.]+)%",
                line,
            ):
                self.coverage_failure = self.messages["coverage_failed"].format(
                    required=match[1], actual=match[2]
                )
            elif match := re.fullmatch(r"TOTAL(?:\s+\d+)+\s+(\d+(?:\.\d+)?%)", line):
                self.totals["coverage"] = match[1]
                self.metrics.append(f"{self.messages['coverage']}  {match[1]}")
            elif match := re.match(
                r"(Statements|Branches|Functions|Lines)\s*:\s*([\d.]+%)", line
            ):
                self.metrics.append(f"{self.messages[match[1].lower()]}  {match[2]}")
            elif match := re.fullmatch(
                r"Workers ([1-9]\d*) (\d+\.\d{2}) (\d+\.\d{2})", line
            ):
                value = f"{match[1]} ({match[2]}–{match[3]} s)"
                self.totals["workers"] = value
                self.metrics.append(f"{self.messages['workers']}  {value}")
            elif match := re.fullmatch(r"(Příprava|Provedení|Úklid) ([\d.]+) s", line):
                key = {"Příprava": "setup", "Provedení": "call", "Úklid": "teardown"}[
                    match[1]
                ]
                self.totals[key] = f"{match[2]} s"
                self.metrics.append(f"{self.messages[key]}  {match[2]} s")
            elif match := re.match(r"([\d.]+)s (setup|call|teardown) (.+)", line):
                name = self.clean(match[3].replace("::", " / "))
                self.metrics.append(f"{self.messages[match[2]]}  {match[1]} s  {name}")
            elif match := re.search(r"\b(\d+) warnings? in [\d.]+s", line):
                self.warnings = int(match[1])
            if len(self.metrics) > 20:
                self.metrics.pop()
                self.omitted += 1

    def counts(self) -> str:
        return self.messages["tests"].format(
            total=self.total, failed=self.failed, skipped=self.skipped
        )

    def summary(self) -> Iterator[str]:
        # Vystup do GitHubu obsahuje jen pocty a ciselne soucty, nikdy nazvy testu.
        if self.total is not None:
            yield self.counts()
            for key, value in self.totals.items():
                yield f"{self.messages[key]}  {value}"

    def render(self) -> Iterator[str]:
        if self.total is not None:
            yield self.counts()
        for name in self.lines:
            yield f"{self.messages['failed']}  {name}"
        if self.warnings:
            yield self.messages["warnings"].format(count=self.warnings)
        if self.coverage_failure:
            yield self.coverage_failure
        for metric in self.metrics:
            if self.coverage_failure and metric.startswith(
                self.messages["coverage"] + "  "
            ):
                continue
            yield metric
