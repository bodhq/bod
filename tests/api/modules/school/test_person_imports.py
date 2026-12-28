from contextvars import ContextVar
from uuid import uuid4

from bod_core.users.models import User
from sqlalchemy import event, func, select
from sqlmodel import Session, SQLModel

from tests.api.factories.registry import preview_and_import
from tests.api.support.http import post


def test_record_csv_import_is_replayable_without_accounts_or_matrix(clerk, engine):
    payload = {
        "source": "staff-csv",
        "record_type": "person",
        "delimiter": "semicolon",
        "content": "Ext;Jméno;Příjmení\nstaff;Eva;Žáková\n",
        "columns": {
            "external_id": "Ext",
            "first_name": "Jméno",
            "last_name": "Příjmení",
        },
        "defaults": {"role": "employee"},
    }
    identities = []
    for _ in range(2):
        preview = post(clerk, "school/imports/csv-previews", payload)
        assert preview["mode"] == "records"
        assert preview["can_confirm"] is True, preview
        response = clerk.post(
            "/api/v1/school/imports/" + preview["id"] + "/confirm",
            json={"command_id": str(uuid4()), "expected_revision": preview["revision"]},
        )
        assert response.status_code == 200, response.text
        identities.append(response.json()["records"][0]["person_id"])
    assert identities[0] == identities[1]
    with Session(engine) as db:
        assert (
            db.scalar(
                select(func.count()).select_from(
                    SQLModel.metadata.tables["registry_students"]
                )
            )
            == 0
        )
        assert db.scalar(select(func.count()).select_from(User)) == 1


def test_resume_large_import(clerk, engine):
    result, preview = preview_and_import(
        clerk,
        dict(
            mode="records",
            source="batch",
            records=[
                dict(
                    external_id=f"student-{i}",
                    role="student",
                    first_name="Jan",
                    last_name=f"Žák {i}",
                )
                for i in range(600)
            ],
        ),
    )
    path = "/api/v1/school/imports/" + preview["id"] + "/records-result"
    assert len(result["records"]) == 600
    selection = dict(
        people=[
            dict(
                person_id=row["person_id"],
                username=f"student-batch-{i}",
                role_codes=["student"],
                delivery_method="handoff",
            )
            for i, row in enumerate(result["records"][:500])
        ]
    )
    # Započteme jen dotazy v kontextu požadavku, bez SQL a parametrů v záznamu.
    batch = ContextVar("preview_size", default=None)
    counts = {1: 0, 100: 0, 500: 0}

    def count_selects(conn, cursor, statement, parameters, context, executemany):
        size = batch.get()
        if size and statement.lstrip().upper().startswith("SELECT"):
            counts[size] += 1

    event.listen(engine, "before_cursor_execute", count_selects)
    try:
        for size in counts:
            token = batch.set(size)
            try:
                plan = clerk.post(
                    "/api/v1/accounts/issue-preview",
                    json={"people": selection["people"][:size]},
                ).json()
            finally:
                batch.reset(token)
            assert plan["confirmation_available"]
            assert len(plan["rows"]) == size
    finally:
        event.remove(engine, "before_cursor_execute", count_selects)
    assert counts[1] > 0 and counts[1] == counts[100] == counts[500], counts
    issued = clerk.post(
        "/api/v1/accounts/issue",
        json=selection
        | dict(command_id=str(uuid4()), expected_revision=plan["revision"]),
    )
    assert issued.status_code == 200, issued.text[:300]
    pending = clerk.get(path, params={"unissued_only": True, "limit": 100}).json()
    assert pending["total_rows"] == 100
    assert (
        clerk.get("/api/v1/accounts/issued-batches?status=invited").json()[0][
            "invited_count"
        ]
        == 500
    )
    assert (
        clerk.get("/api/v1/accounts/issued-batches?status=already_issued").json() == []
    )


def test_data_only_import_contract(clerk):
    base = "/api/v1/school/imports"
    descriptor = clerk.get(base + "/profiles").json()[0]
    profile = descriptor["profile"]
    data = {
        name: profile[name] for name in ("contract_version", "revision", "profile_id")
    }
    data.update(
        approved_digest=descriptor["approval_digest"],
        content="external_id;first_name;last_name;role\ns1;Jan;Novák;student\ns2;Jan;Novák;student\np1;Eva;Nová;parent\n",
    )
    path = base + "/profile-previews"
    for change in ({"contract_version": 2}, {"approved_digest": "unknown"}):
        assert clerk.post(path, json=data | change).status_code == 422
    for kind in ("added", "skipped"):
        response = clerk.post(path, json=data)
        assert response.status_code == 201, response.text
        plan = response.json()
        assert plan["changes"][kind] == 3, plan
        confirm = clerk.post(
            base + "/" + plan["id"] + "/confirm",
            json={"command_id": str(uuid4()), "expected_revision": plan["revision"]},
        )
        assert confirm.status_code == 200, confirm.text
        assert len({r["person_id"] for r in confirm.json()["records"]}) == 3


def family_records():
    return dict(
        mode="records",
        source="family",
        records=[
            dict(external_id=key, role=role, first_name=name, last_name="Novák")
            for key, role, name in [
                ("s1", "student", "Jan"),
                ("s2", "student", "Petr"),
                ("p1", "parent", "Adam"),
                ("p2", "parent", "Jan"),
            ]
        ],
        parent_links=[
            dict(
                parent_external_id=parent,
                student_external_id=child,
                relationship="parent",
                access_from="2026-09-01",
                can_read=True,
                can_request_excuse=False,
                adult_consent=False,
                grant_source="fixture",
            )
            for parent in ("p1", "p2")
            for child in ("s1", "s2")
        ],
    )


def test_repeated_family_import_and_explicit_name_correction(
    clerk, engine, anonymous_client
):
    from tests.api.factories.registry import issue_and_activate

    request = family_records()
    first, plan = preview_and_import(clerk, request)
    assert plan["changes"]["added"] == 4
    ids = [row["person_id"] for row in first["records"]]
    grants = [row["grant_id"] for row in first["parent_links"]]
    assert len(set(ids)) == len(set(grants)) == 4
    assert all(
        link["created_link"] and link["created_grant"] for link in first["parent_links"]
    )
    repeat, plan = preview_and_import(clerk, request)
    assert plan["changes"]["skipped"] == 4
    assert [row["person_id"] for row in repeat["records"]] == ids
    assert not any(
        link["created_link"] or link["created_grant"] for link in repeat["parent_links"]
    )
    request["records"][1]["last_name"] = "Novák Svoboda"
    blocked = post(clerk, "school/imports/previews", request)
    assert not blocked["can_confirm"]
    issue = blocked["validation_issues"][0]
    assert issue["reason"] == "record_import_identity_update_required"
    assert issue["context"]["field"] == "records.1.update_identity"
    request["records"][1].update(update_identity=True, reason="Změna příjmení")
    denied = post(clerk, "school/imports/previews", request)
    assert not denied["can_confirm"]
    issue = denied["validation_issues"][0]
    assert issue["context"]["field"] == "records.1"
    assert issue["reason"] == "record_import_registry_permission_required"
    from bod_core.access.models import RolePermission

    with Session(engine) as db:
        db.add(
            RolePermission(role_code="record_clerk", permission_code="registry.manage")
        )
        db.commit()
    changed, plan = preview_and_import(clerk, request)
    assert plan["changes"] == dict(added=0, changed=1, skipped=3, unresolved=0)
    assert [row["grant_id"] for row in changed["parent_links"]] == grants
    assert [row["person_id"] for row in changed["records"]] == ids
    with Session(engine) as db:
        assert db.scalar(select(func.count()).select_from(User)) == 1
    issued = issue_and_activate(
        clerk, anonymous_client, ids[1], "family-second", ["student"]
    )
    assert issued["person_id"] == ids[1]
    final, plan = preview_and_import(clerk, request)
    assert plan["changes"]["skipped"] == 4
    assert [row["grant_id"] for row in final["parent_links"]] == grants
    with Session(engine) as db:
        assert db.scalar(select(func.count()).select_from(User)) == 2


def test_import_interruption_revocation_and_lost_response(clerk, engine, monkeypatch):
    from bod_core.access.models import RolePermission
    from bod_core.access.repository import AccessError
    from bod_core.domain.repository import DomainRepository
    from bod_school import parent_access

    def counts():
        with Session(engine) as db:
            repo = DomainRepository(db)
            return [
                len(repo.rows(name))
                for name in (
                    "school_import_identities",
                    "registry_students",
                    "parent_students",
                    "parent_access_grants",
                )
            ]

    preview = post(clerk, "school/imports/previews", family_records())
    assert preview["can_confirm"] and counts() == [0, 0, 0, 0]
    url = "/api/v1/school/imports/" + preview["id"]
    request = dict(command_id=str(uuid4()), expected_revision=preview["revision"])
    calls = 0

    def fail(repo, *args):
        nonlocal calls
        calls += 1
        assert len(repo.rows("school_import_identities")) == 4
        raise AccessError("conflict", "Test rollback")

    with monkeypatch.context() as patch:
        patch.setattr(parent_access, "validate_grant", fail)
        assert clerk.post(url + "/confirm", json=request).status_code == 409
    assert calls == 1 and counts() == [0, 0, 0, 0]
    role, permission = "record_clerk", "people.manage"
    with Session(engine) as db:
        db.delete(db.get(RolePermission, (role, permission)))
        db.commit()
    assert clerk.post(url + "/confirm", json=request).status_code == 403
    assert counts() == [0, 0, 0, 0]
    with Session(engine) as db:
        db.add(RolePermission(role_code=role, permission_code=permission))
        db.commit()
    result = clerk.post(url + "/confirm", json=request)
    assert result.status_code == 200, result.text
    assert counts() == [4, 2, 4, 4]
    assert clerk.post(url + "/confirm", json=request).json() == result.json()
    assert counts() == [4, 2, 4, 4]
    assert (
        clerk.get(url + "/records-result").json()["records"] == result.json()["records"]
    )


def test_family_preview_reports_all_conflicts_and_leaves_valid_rows_unwritten(
    clerk, engine
):
    request = family_records()
    preview_and_import(clerk, request)
    for index in (0, 2):
        request["records"][index]["last_name"] = "Oprava"
    request["records"].append(request["records"][1].copy())
    request["records"].append(dict(request["records"][1], external_id="new"))
    request["parent_links"].append(request["parent_links"][0].copy())
    request["parent_links"].append(request["parent_links"][2].copy())
    preview = post(clerk, "school/imports/previews", request)
    assert not preview["can_confirm"]
    assert [
        (issue["context"]["field"], issue["reason"])
        for issue in preview["validation_issues"]
    ] == [
        ("records.0.update_identity", "record_import_identity_update_required"),
        ("records.2.update_identity", "record_import_identity_update_required"),
        ("records.4.external_id", "record_import_duplicate"),
        ("parent_links.4", "record_import_duplicate_parent_link"),
        ("parent_links.5", "record_import_duplicate_parent_link"),
    ]
    assert preview["changes"] == dict(added=1, skipped=2, changed=0, unresolved=3)
    blocked = clerk.post(
        "/api/v1/school/imports/" + preview["id"] + "/confirm",
        json=dict(command_id=str(uuid4()), expected_revision=preview["revision"]),
    )
    assert blocked.status_code == 409
    assert blocked.json()["error"]["reason"] == "school_import_conflict"
    request["records"][4]["role"] = "invalid"
    mixed = post(clerk, "school/imports/previews", request)
    assert mixed["issues"][0]["row"] == 4
    assert len(mixed["validation_issues"]) == 4
    assert mixed["create_person_count"] == mixed["changes"]["added"] == 1
    with Session(engine) as db:
        identities = SQLModel.metadata.tables["school_import_identities"]
        assert set(
            db.scalars(
                select(identities.c.external_id).where(identities.c.source == "family")
            )
        ) == {"s1", "s2", "p1", "p2"}
