import pytest
from bod_school.migrations import UPGRADES
from sqlalchemy import text


@pytest.mark.postgres
@pytest.mark.parametrize("revision", [25, 28])
def test_restore_reports(registry, engine, revision):
    with engine.begin() as conn:
        for name in (
            "registry_ministry_receipts",
            "registry_collection_snapshots",
            "registry_profile_confirmations",
            "registry_official_code_lists",
            "registry_reporting_records",
        ):
            conn.execute(text(f"DROP TABLE {name}"))
        for upgrade in UPGRADES[revision - 1 :]:
            upgrade(conn)
    response = registry["clerk"].get("/api/v1/registry/students")
    assert response.status_code == 200
    assert registry["student"]["id"] in {s["id"] for s in response.json()}
