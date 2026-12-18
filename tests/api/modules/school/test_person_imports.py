from uuid import uuid4

from bod_core.users.models import User
from sqlalchemy import func, select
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


def test_resume_large_import(clerk):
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
    plan = clerk.post("/api/v1/accounts/issue-preview", json=selection).json()
    assert plan["confirmation_available"]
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
