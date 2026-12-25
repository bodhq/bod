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
