"""Check isolated API probe output without copying log contents to the report."""

import argparse
import json
import re
from datetime import UTC, datetime, timedelta
from pathlib import Path

from pydantic import BaseModel, Field, ValidationError


class Evidence(BaseModel):
    marker: str = Field(pattern=r"^probe-[0-9a-f]{32}$")
    ids: dict[str, str]


RECORD = re.compile(
    r"(?P<time>\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d+)?(?:Z|[+-]\d\d:\d\d)) "
    r"service=api operation=(?P<operation>\S+) status=(?P<status>500|503) "
    r"request_id=(?P<id>[0-9a-f]{32})[ \t]*\r?\n?\Z"
)


def failure_record(line: str) -> re.Match[str] | None:
    """Allow a collector prefix, but require the API message to end at its ID."""
    if line.count("service=api") != 1:
        return None
    if line.lstrip().startswith("{"):
        # Docker json-file wraps the original message in the log field.
        try:
            envelope = json.loads(line)
        except json.JSONDecodeError:
            return None
        if not isinstance(envelope, dict) or not isinstance(envelope.get("log"), str):
            return None
        line = envelope["log"]
    return RECORD.search(line)


def verify(
    evidence: Evidence,
    api: Path,
    database: Path,
    collector: Path,
    *,
    max_age: timedelta,
    now: datetime,
) -> list[str]:
    if (
        set(evidence.ids) != {"500", "503"}
        or len(set(evidence.ids.values())) != 2
        or any(
            not re.fullmatch("[0-9a-f]{32}", value) for value in evidence.ids.values()
        )
        or max_age <= timedelta(0)
    ):
        return ["invalid_evidence"]
    errors = set()
    observed: dict[str, dict[str, datetime]] = {}
    if api.samefile(collector):
        errors.add("collector_same_file")
    for layer, path in (("api", api), ("database", database), ("collector", collector)):
        found: dict[str, datetime] = {}
        observed[layer] = found
        nonempty = False
        with path.open(encoding="utf-8") as source:
            for line in source:
                nonempty |= bool(line.strip())
                if evidence.marker in line:
                    errors.add(layer + "_leak")
                if layer == "database":
                    continue
                match = failure_record(line)
                if not match:
                    if "service=api" in line:
                        errors.add(layer + "_invalid_record")
                    continue
                recorded = datetime.fromisoformat(match["time"])
                if not now - max_age < recorded <= now:
                    errors.add(layer + "_age")
                status = match["status"]
                if match["id"] in evidence.ids.values():
                    if (
                        match["operation"] != "diagnostics_probe"
                        or evidence.ids.get(status) != match["id"]
                    ):
                        errors.add(layer + "_mismatch")
                    if status in found:
                        errors.add(layer + "_duplicate")
                    found[status] = recorded
        if not nonempty:
            errors.add(layer + "_empty")
        if layer != "database" and found.keys() != evidence.ids.keys():
            errors.add(layer + "_missing")
    if observed["api"] != observed["collector"]:
        errors.add("collector_mismatch")
    return sorted(errors)


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    for name in ("evidence", "api", "database", "collector"):
        parser.add_argument("--" + name, type=Path, required=True)
    parser.add_argument("--max-age-hours", type=int, required=True)
    args = parser.parse_args()
    try:
        evidence = Evidence.model_validate_json(args.evidence.read_bytes())
        errors = verify(
            evidence,
            args.api,
            args.database,
            args.collector,
            max_age=timedelta(hours=args.max_age_hours),
            now=datetime.now(UTC),
        )
    except (OSError, ValueError, ValidationError, OverflowError):
        errors = ["invalid_input"]
    print(json.dumps({"ok": not errors, "errors": errors}))
    return int(bool(errors))


if __name__ == "__main__":
    raise SystemExit(main())
