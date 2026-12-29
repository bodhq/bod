"""Compare existing API failure records with a collector export, read only."""

import argparse
import json
from datetime import datetime, timedelta
from pathlib import Path

from .check_diagnostics import RECORD


def compare(
    api: Path, collector: Path, *, as_of: datetime, max_age: timedelta
) -> dict[str, int | bool]:
    """The collector can cover a longer period than the rotated source log."""
    if as_of.utcoffset() is None or max_age <= timedelta(0) or api.samefile(collector):
        raise ValueError("Invalid sources or observation window")
    cutoff = as_of - max_age
    expected: dict[str, tuple[datetime, str, str]] = {}
    delivered: set[str] = set()
    expired = malformed = duplicates = mismatches = collected = 0

    for source in (api, collector):
        with source.open(encoding="utf-8") as stream:
            for line in stream:
                if "service=api" not in line:
                    continue
                match = RECORD.search(line)
                if not match or line.count("service=api") != 1:
                    malformed += 1
                    continue
                instant = datetime.fromisoformat(match["time"])
                if instant > as_of or match["operation"] == "diagnostics_probe":
                    malformed += 1
                    continue
                if instant <= cutoff:
                    if source == collector:
                        expired += 1
                    continue
                key = match["id"]
                record = (instant, match["operation"], match["status"])
                if source == api:
                    if key in expected:
                        duplicates += 1
                    expected[key] = record
                else:
                    collected += 1
                    if key not in expected:
                        continue
                    if record != expected[key]:
                        mismatches += 1
                    elif key in delivered:
                        duplicates += 1
                    else:
                        delivered.add(key)

    missing = len(expected) - len(delivered)
    return {
        "sample_matches": bool(expected)
        and not any((missing, expired, malformed, duplicates, mismatches)),
        "source_records": len(expected),
        "collector_records": collected,
        "matched": len(delivered),
        "missing": missing,
        "expired_in_collector": expired,
        "invalid_records": malformed,
        "duplicates": duplicates,
        "metadata_mismatches": mismatches,
    }


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--api", type=Path, required=True)
    parser.add_argument("--collector", type=Path, required=True)
    parser.add_argument(
        "--as-of", required=True, help="Export timestamp with UTC offset"
    )
    parser.add_argument("--max-age-hours", type=int, required=True)
    args = parser.parse_args()
    try:
        report = compare(
            args.api,
            args.collector,
            as_of=datetime.fromisoformat(args.as_of),
            max_age=timedelta(hours=args.max_age_hours),
        )
    except (OSError, ValueError, OverflowError):
        print(json.dumps({"sample_matches": False, "error": "invalid_input"}))
        return 2
    print(json.dumps(report))
    return 0 if report["sample_matches"] else 1


if __name__ == "__main__":
    raise SystemExit(main())
