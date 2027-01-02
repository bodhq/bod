from datetime import UTC, datetime, timedelta
from uuid import uuid4

import pytest
from server.scripts.check_diagnostics import Evidence, verify


@pytest.fixture
def sample(tmp_path):
    now = datetime.now(UTC)
    evidence = Evidence(
        marker="probe-" + uuid4().hex, ids={"500": uuid4().hex, "503": uuid4().hex}
    )
    logs = {name: tmp_path / name for name in ("api", "database", "collector")}
    logs["database"].write_text("ready\n")
    for layer in ("api", "collector"):
        logs[layer].write_text(
            "".join(
                f"{now.isoformat()} service=api operation=diagnostics_probe "
                f"status={status} request_id={identity}\n"
                for status, identity in evidence.ids.items()
            )
        )

    def check(at=now):
        return verify(evidence, **logs, now=at, max_age=timedelta(hours=1))

    assert check() == []
    return check, logs, evidence, now


@pytest.mark.parametrize("layer", ["api", "collector", "database"])
def test_probe_rejects_leaks_without_copying_values(sample, layer):
    check, logs, evidence, _ = sample
    with logs[layer].open("a") as out:
        out.write(evidence.marker + "-sql")
    assert check() == [layer + "_leak"]
    logs[layer].write_text("")
    assert layer + "_empty" in check()


def test_probe_checks_collection_and_age(sample):
    check, logs, evidence, now = sample
    assert check(now + timedelta(hours=1)) == ["api_age", "collector_age"]
    source = logs["api"].read_text()
    logs["collector"].write_text(source.splitlines()[0])
    assert "collector_missing" in check()
    logs["collector"].write_text(source.replace("status=500", "status=503"))
    assert "collector_mismatch" in check()
    logs["collector"].write_text(source.replace(evidence.ids["500"], uuid4().hex))
    assert "collector_missing" in check()
    logs["collector"] = logs["api"]
    assert check() == ["collector_same_file"]


def test_probe_rejects_unexpected_data_after_request_id(sample):
    check, logs, _, _ = sample
    collector = logs["collector"]
    collector.write_text(collector.read_text().replace("\n", " sql_params=extra\n", 1))
    assert "collector_invalid_record" in check()
