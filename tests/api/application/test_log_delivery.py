import json
import sys
from datetime import UTC, datetime, timedelta
from uuid import uuid4

import pytest
from server.scripts.check_log_delivery import compare, main

NOW = datetime(2026, 12, 29, tzinfo=UTC)
AGE = timedelta(hours=24)


def record(when, operation="summary"):
    return (
        f"{when.isoformat()} service=api operation={operation} "
        f"status=500 request_id={uuid4().hex}\n"
    )


@pytest.fixture
def logs(tmp_path):
    api = tmp_path / "api.log"
    collector = tmp_path / "collector.log"
    line = record(NOW - timedelta(hours=1))
    api.write_text(line)
    collector.write_text("collector | " + line)
    return api, collector


def test_collector_can_have_more_history_but_old_records_fail(logs):
    api, collector = logs
    collector.write_text(
        record(NOW - AGE + timedelta(seconds=1)) + collector.read_text()
    )
    report = compare(*logs, as_of=NOW, max_age=AGE)
    assert report["sample_matches"]
    assert report["matched"] == 1 and report["collector_records"] == 2
    collector.write_text(record(NOW - AGE) + collector.read_text())
    report = compare(*logs, as_of=NOW, max_age=AGE)
    assert not report["sample_matches"] and report["expired_in_collector"] == 1
    with pytest.raises(ValueError):
        compare(api, api, as_of=NOW, max_age=AGE)
    with pytest.raises(ValueError):
        compare(*logs, as_of=NOW.replace(tzinfo=None), max_age=AGE)


@pytest.mark.parametrize("case", ["empty", "probe", "future", "malformed", "duplicate"])
def test_insufficient_evidence_cannot_pass(logs, case):
    line = logs[0].read_text()
    value = {
        "empty": "",
        "probe": record(NOW, "diagnostics_probe"),
        "future": record(NOW + timedelta(seconds=1)),
        "malformed": line + "service=api operation=broken",
        "duplicate": line * 2,
    }[case]
    for path in logs:
        path.write_text(value)
    assert not compare(*logs, as_of=NOW, max_age=AGE)["sample_matches"]


def test_cli_exposes_counts_only(logs, monkeypatch, capsys):
    api, collector = logs
    monkeypatch.setattr(
        sys,
        "argv",
        [
            "check_log_delivery",
            "--api",
            str(api),
            "--collector",
            str(collector),
            "--as-of",
            NOW.isoformat(),
            "--max-age-hours",
            "24",
        ],
    )
    assert main() == 0
    assert json.loads(capsys.readouterr().out)["matched"] == 1
    collector.write_text(api.read_text().replace("summary", "private-value"))
    assert main() == 1
    output = capsys.readouterr().out
    assert "private-value" not in output and "request_id" not in output
    assert json.loads(output)["metadata_mismatches"] == 1
    collector.write_text("")
    assert main() == 1
    assert json.loads(capsys.readouterr().out)["missing"] == 1


@pytest.mark.parametrize("suffix", ["-2", " sql_params=synthetic_school_data"])
def test_delivery_rejects_modified_request_id_or_extra_payload(logs, suffix):
    api, collector = logs
    collector.write_text(api.read_text().rstrip() + suffix + "\n")
    report = compare(*logs, as_of=NOW, max_age=AGE)
    assert not report["sample_matches"]
    assert report["invalid_records"] == 1
    assert "synthetic_school_data" not in json.dumps(report)


def test_matching_success_responses_do_not_prove_error_delivery(logs):
    for path in logs:
        path.write_text(path.read_text().replace("status=500", "status=200"))
    report = compare(*logs, as_of=NOW, max_age=AGE)
    assert not report["sample_matches"]
    assert report["invalid_records"] == 2


def test_docker_json_file_checks_whole_log_message(logs):
    api, collector = logs
    line = api.read_text().replace("status=500", "status=503")
    api.write_text(line)
    entry = {"log": line, "stream": "stderr", "time": NOW.isoformat()}
    collector.write_text(json.dumps(entry) + "\n")
    assert compare(*logs, as_of=NOW, max_age=AGE)["sample_matches"]
    entry["log"] = line.rstrip() + " private=synthetic\n"
    collector.write_text(json.dumps(entry) + "\n")
    assert not compare(*logs, as_of=NOW, max_age=AGE)["sample_matches"]


def test_follow_up_checks_every_copy_and_rejects_retimestamped_ids(
    logs, tmp_path, monkeypatch, capsys
):
    api, collector = logs
    later = tmp_path / "later"
    backup = tmp_path / "backup"
    current = record(NOW + AGE)
    later.write_text(current)
    backup.write_text(current)
    monkeypatch.setattr(
        sys,
        "argv",
        [
            "check_log_delivery",
            "--api",
            str(api),
            "--collector",
            str(collector),
            "--as-of",
            NOW.isoformat(),
            "--max-age-hours",
            "24",
            "--follow-up",
            str(later),
            "--follow-up",
            str(backup),
            "--follow-up-at",
            (NOW + AGE).isoformat(),
        ],
    )
    assert main() == 0
    assert json.loads(capsys.readouterr().out)["retention_sample_passed"]
    backup.write_text(
        current
        + api.read_text().replace(
            (NOW - timedelta(hours=1)).isoformat(), (NOW + AGE).isoformat()
        )
    )
    assert main() == 1
    output = capsys.readouterr().out
    assert "request_id" not in output
    report = json.loads(output)
    assert report["sample_matches"] and not report["retention_sample_passed"]
    assert report["retained_sample_records"] == 1
    for invalid in (
        "",
        current + record(NOW),
        current + record(NOW + AGE + AGE),
        current + "service=api broken",
    ):
        backup.write_text(invalid)
        assert main() == 1
        assert not json.loads(capsys.readouterr().out)["retention_sample_passed"]


def test_follow_up_needs_independent_files_and_full_age(logs, tmp_path):
    later = tmp_path / "later"
    later.write_text(record(NOW + AGE))
    for files, when in [
        ([later], None),
        (None, NOW + AGE),
        ([later], NOW),
        ([later, later], NOW + AGE),
        ([logs[0]], NOW + AGE),
    ]:
        with pytest.raises(ValueError):
            compare(*logs, as_of=NOW, max_age=AGE, follow_up=files, follow_up_at=when)


def test_follow_up_can_prove_the_same_school_is_still_delivering(logs, tmp_path):
    api = tmp_path / "later-api"
    copies = [tmp_path / "primary", tmp_path / "replica"]
    fresh = record(NOW + AGE)
    api.write_text(fresh)
    for copy in copies:
        copy.write_text(fresh)
    options = dict(
        as_of=NOW,
        max_age=AGE,
        follow_up_at=NOW + AGE,
        follow_up=copies,
        follow_up_api=api,
    )
    assert compare(*logs, **options)["retention_sample_passed"]
    for unrelated in (
        record(NOW + AGE),
        fresh.replace("status=500", "status=503"),
        fresh + fresh,
    ):
        copies[1].write_text(unrelated)
        result = compare(*logs, **options)
        assert not result["retention_sample_passed"]
        assert result["sources_without_matching_api_sample"] == 1
        assert result["sources_without_recent_records"] == 0
        assert "request_id" not in json.dumps(result)
    with pytest.raises(ValueError):
        compare(*logs, **(options | {"follow_up_api": copies[0]}))
    with pytest.raises(ValueError):
        compare(*logs, as_of=NOW, max_age=AGE, follow_up_api=api)
