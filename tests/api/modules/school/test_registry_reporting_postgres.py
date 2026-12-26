from concurrent.futures import ThreadPoolExecutor
from uuid import uuid4

import pytest
from sqlalchemy import text

from tests.api.factories.reporting import (
    attributes,
    command,
    confirm,
    export,
    preview,
    record,
    snapshot,
)
from tests.api.support.http import post


@pytest.mark.postgres
def test_owned_upgrade_is_reentrant_and_sql_evidence_is_immutable(registry, engine):
    from bod_core.migrations import migrate
    from server.compat.migrations import upgrade_legacy

    row = record(registry)
    confirm(registry)
    frozen = snapshot(registry)
    migrate(engine, legacy_upgrade=upgrade_legacy)
    migrate(engine, legacy_upgrade=upgrade_legacy)
    with engine.connect() as connection:
        for table, identity in (
            ("registry_reporting_records", row["id"]),
            ("registry_collection_snapshots", frozen["id"]),
        ):
            with pytest.raises(Exception, match="immutable"):
                connection.execute(
                    text(f"DELETE FROM {table} WHERE id=:id"), {"id": identity}
                )
            connection.rollback()
    assert export(registry, frozen).status_code == 200


@pytest.mark.postgres
def test_concurrent_snapshots_reject_stale_source(registry):
    record(registry)
    confirm(registry)
    intent = command(expected_source_revision=preview(registry)["source_revision"])
    path = "/api/v1/registry/collections/" + registry["collection"]["id"] + "/snapshots"
    requests = [intent, intent | {"command_id": str(uuid4())}]
    with ThreadPoolExecutor(max_workers=2) as pool:
        responses = list(
            pool.map(lambda body: registry["clerk"].post(path, json=body), requests)
        )
    assert sorted(response.status_code for response in responses) == [201, 409]
    success = next(
        response.json() for response in responses if response.status_code == 201
    )
    retry_body = requests[
        next(
            index
            for index, response in enumerate(responses)
            if response.status_code == 201
        )
    ]
    assert registry["clerk"].post(path, json=retry_body).json() == success


@pytest.mark.postgres
def test_upgrade_preserves_legacy_collections_without_new_columns(registry, engine):
    from bod_school.migrations import ministry_receipts
    from bod_school.registry.migrations import registry_report_snapshots

    legacy = post(
        registry["clerk"],
        "registry/collections",
        command(
            institution_id=registry["institution"]["id"],
            collection_code="legacy",
            reference_date="2026-09-30",
        ),
    )
    with engine.begin() as connection:
        for name in (
            "registry_ministry_receipts",
            "registry_collection_snapshots",
            "registry_profile_confirmations",
            "registry_official_code_lists",
            "registry_reporting_records",
        ):
            connection.execute(text(f"DROP TABLE {name}"))
        for name in (
            "profile_id",
            "school_part",
            "contact_name",
            "contact_email",
            "contact_phone",
        ):
            connection.execute(
                text(f"ALTER TABLE registry_collection_preparations DROP COLUMN {name}")
            )
        registry_report_snapshots(connection)
        registry_report_snapshots(connection)
        ministry_receipts(connection)
        ministry_receipts(connection)
    rows = (
        registry["clerk"]
        .get(
            "/api/v1/registry/collections",
            params={"institution_id": registry["institution"]["id"]},
        )
        .json()
    )
    restored = next(row for row in rows if row["id"] == legacy["id"])
    assert restored["collection_code"] == "legacy"
    assert restored["revision"] == legacy["revision"]
    assert restored["export_available"] is False


@pytest.mark.postgres
def test_existing_institution_upgrade(registry, engine):
    from bod_school.migrations import registry_expert_assignments

    with engine.begin() as conn:
        conn.execute(text("DROP TABLE registry_expert_assignments"))
        registry_expert_assignments(conn)
        registry_expert_assignments(conn)
        assert (
            conn.scalar(text("select count(*) from registry_expert_assignments")) == 0
        )
        assert conn.scalar(text("select count(*) from registry_institutions")) > 0


@pytest.mark.postgres
def test_receipt_upgrade_and_two_files(registry, engine):
    from bod_school.migrations import receipt_corrections

    confirm(registry)
    original = record(registry)
    first = snapshot(registry)
    path = (
        "/api/v1/registry/collections/" + registry["collection"]["id"] + "/snapshots/"
    )
    payload = command(
        file_sha256=first["export_sha256"],
        reported_outcome="accepted",
        evidence_reference="ref",
    )
    clerk = registry["clerk"]
    receipt = clerk.post(path + first["id"] + "/receipts", json=payload)
    assert receipt.status_code == 201
    with engine.begin() as conn:
        conn.execute(
            text(
                "ALTER TABLE registry_ministry_receipts "
                "DROP COLUMN corrects_id,DROP COLUMN correction_reason"
            )
        )
        receipt_corrections(conn)
        receipt_corrections(conn)
    assert clerk.get(path + first["id"] + "/receipts").json() == [receipt.json()]
    record(
        registry,
        previous_id=original["id"],
        expected_previous_revision=original["revision"],
        correction_reason="Oprava třídy",
        attributes=attributes(TRIDA="4.B"),
    )
    second = snapshot(registry)
    assert second["export_sha256"] and second["export_sha256"] != first["export_sha256"]
    assert (
        clerk.post(
            path + second["id"] + "/receipts", json=payload | command()
        ).status_code
        == 422
    )


@pytest.mark.postgres
@pytest.mark.parametrize("engine", ["fresh"], indirect=True)
def test_upgrade_preserves_unbound_evidence_without_guessing(registry, engine):
    from datetime import UTC, datetime

    from bod_core.migrations import migrate
    from bod_school.migrations import UPGRADES

    from tests.api.factories.reporting import PROFILE

    clerk = registry["clerk"]
    record(registry)
    confirm(registry)
    saved = snapshot(registry)
    path = "registry/collections/" + registry["collection"]["id"]
    original = export(registry, saved).content
    result = post(
        clerk,
        path + "/external-test-results",
        command(
            collection_revision=registry["collection"]["revision"],
            file_sha256=saved["export_sha256"],
            reported_outcome="passed",
            tested_at=datetime.now(UTC).isoformat(),
            evidence_reference="test",
        ),
    )
    with engine.begin() as conn:
        conn.execute(
            text(
                "ALTER TABLE registry_external_test_results "
                "DROP COLUMN snapshot_revision, DROP COLUMN collection_revision"
            )
        )
        conn.execute(
            text(
                "ALTER TABLE registry_profile_confirmations "
                "DROP COLUMN supplementary_files"
            )
        )
        conn.execute(text("UPDATE bod_modules SET revision=33 WHERE module='school'"))
    migrate(engine)
    migrate(engine)
    with engine.begin() as conn:
        assert (
            conn.scalar(text("SELECT revision FROM bod_modules WHERE module='school'"))
            == len(UPGRADES) + 1
        )
    history = clerk.get("/api/v1/" + path + "/external-test-results").json()
    assert len(history) == 1 and history[0]["id"] == result["id"]
    assert history[0]["collection_revision"] is history[0]["snapshot_revision"] is None
    decisions = clerk.get(
        "/api/v1/" + PROFILE + "/confirmations",
        params=dict(institution_id=registry["institution"]["id"]),
    ).json()
    assert len(decisions) == 2 and all(
        r["supplementary_files"] is None for r in decisions
    )
    assert export(registry, saved).content == original
    blocked = preview(registry)
    assert not blocked["export_available"]
    assert "registry_supplementary_scope_required" in {
        i["code"] for i in blocked["issues"]
    }
    confirm(registry)
    assert preview(registry)["export_available"]
    read = clerk.get("/api/v1/" + path + "/snapshots/" + saved["id"]).json()
    assert read["reported_external_evidence_id"] == result["id"]
