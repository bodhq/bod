"""Compare existing API failure records with a collector export, read only."""

import argparse
import json
from datetime import datetime, timedelta
from pathlib import Path

from .check_diagnostics import failure_record


def _delivery(
    api: Path,
    collector: Path,
    as_of: datetime,
    max_age: timedelta,
) -> tuple[dict[str, int | bool], set[str]]:
    cutoff = as_of - max_age
    expected: dict[str, tuple[datetime, str, str]] = {}
    delivered: set[str] = set()
    expired = malformed = duplicates = mismatches = collected = 0

    for source in (api, collector):
        with source.open(encoding="utf-8") as stream:
            for line in stream:
                if "service=api" not in line:
                    continue
                match = failure_record(line)
                if not match:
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
    delivered_ok = bool(expected) and not any(
        (missing, expired, malformed, duplicates, mismatches)
    )
    result: dict[str, int | bool] = {
        "sample_matches": delivered_ok,
        "source_records": len(expected),
        "collector_records": collected,
        "matched": len(delivered),
        "missing": missing,
        "expired_in_collector": expired,
        "invalid_records": malformed,
        "duplicates": duplicates,
        "metadata_mismatches": mismatches,
    }

    return result, delivered


def compare(
    api: Path,
    collector: Path,
    *,
    as_of: datetime,
    max_age: timedelta,
    follow_up: list[Path] | None = None,
    follow_up_at: datetime | None = None,
    follow_up_api: Path | None = None,
) -> dict[str, int | bool]:
    """The collector can cover a longer period than the rotated source log."""
    if as_of.utcoffset() is None or max_age <= timedelta(0) or api.samefile(collector):
        raise ValueError("Invalid sources or observation window")
    if bool(follow_up) != (follow_up_at is not None):
        raise ValueError("Both follow-up time and exports are required")
    if follow_up_at is not None and (
        follow_up_at.utcoffset() is None or follow_up_at - as_of < max_age
    ):
        raise ValueError("The original sample has not fully expired")
    sources = [api, collector, *(follow_up or [])]
    if follow_up_api is not None:
        if not follow_up:
            raise ValueError("A later API sample needs matching collector copies")
        sources.append(follow_up_api)
    for index, source in enumerate(sources[2:], start=2):
        if any(source.samefile(previous) for previous in sources[:index]):
            raise ValueError("Repeated export")
    result, delivered = _delivery(api, collector, as_of, max_age)
    if follow_up and follow_up_at is not None:
        retained = expired_later = invalid_later = empty_sources = 0
        for source in follow_up:
            recent = 0
            with source.open(encoding="utf-8") as stream:
                for line in stream:
                    if "service=api" not in line:
                        continue
                    match = failure_record(line)
                    if not match or match["operation"] == "diagnostics_probe":
                        invalid_later += 1
                        continue
                    instant = datetime.fromisoformat(match["time"])
                    if match["id"] in delivered:
                        retained += 1
                    if instant > follow_up_at:
                        invalid_later += 1
                    elif instant <= follow_up_at - max_age:
                        expired_later += 1
                    else:
                        recent += 1
            if not recent:
                empty_sources += 1
        result.update(
            follow_up_sources=len(follow_up),
            retained_sample_records=retained,
            expired_at_follow_up=expired_later,
            invalid_at_follow_up=invalid_later,
            sources_without_recent_records=empty_sources,
            retention_sample_passed=bool(result["sample_matches"])
            and not any((retained, expired_later, invalid_later, empty_sources)),
        )
        if follow_up_api is not None:
            # Fresh but unrelated traffic does not establish that the same
            # installation still delivers to each of the supplied copies.
            mismatched = 0
            for source in follow_up:
                later, _ = _delivery(follow_up_api, source, follow_up_at, max_age)
                if not later["sample_matches"]:
                    mismatched += 1
            result["sources_without_matching_api_sample"] = mismatched
            if mismatched:
                result["retention_sample_passed"] = False
    return result


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--api", type=Path, required=True)
    parser.add_argument("--collector", type=Path, required=True)
    parser.add_argument(
        "--as-of", required=True, help="Export timestamp with UTC offset"
    )
    parser.add_argument("--max-age-hours", type=int, required=True)
    parser.add_argument(
        "--follow-up",
        type=Path,
        action="append",
        help="Later collector export, repeat for each copy",
    )
    parser.add_argument(
        "--follow-up-at", help="Common follow-up timestamp with UTC offset"
    )
    parser.add_argument(
        "--follow-up-api",
        type=Path,
        help="Verify a fresh API sample in every later collector export",
    )
    args = parser.parse_args()
    try:
        report = compare(
            args.api,
            args.collector,
            as_of=datetime.fromisoformat(args.as_of),
            max_age=timedelta(hours=args.max_age_hours),
            follow_up=args.follow_up,
            follow_up_api=args.follow_up_api,
            follow_up_at=datetime.fromisoformat(args.follow_up_at)
            if args.follow_up_at is not None
            else None,
        )
    except (OSError, ValueError, OverflowError):
        print(json.dumps({"sample_matches": False, "error": "invalid_input"}))
        return 2
    print(json.dumps(report))
    return 0 if report.get("retention_sample_passed", report["sample_matches"]) else 1


if __name__ == "__main__":
    raise SystemExit(main())
