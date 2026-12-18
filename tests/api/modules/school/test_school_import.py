from uuid import uuid4

import pytest

BASE = "/api/v1/school/imports"


def test_import_preview_confirm_and_results_are_private_and_idempotent(
    api, student, clients
):
    other_manager = clients("school_manager")
    payload = {
        "source": "school-system",
        "rows": [
            {
                "external_id": "student-1",
                "username": "import.student",
                "first_name": "Jan",
            }
        ],
        "parents": [
            {
                "external_id": "parent-1",
                "username": "import.parent",
                "first_name": "Eva",
            }
        ],
        "parent_links": [
            {
                "parent_external_id": "parent-1",
                "student_external_id": "student-1",
                "relationship": "parent",
                "access_from": "2026-01-01",
                "can_read": True,
                "can_request_excuse": True,
                "adult_consent": False,
                "grant_source": "Přihláška ke studiu",
            }
        ],
    }
    assert student.post(BASE + "/previews", json=payload).status_code == 403
    preview = api.post(BASE + "/previews", json=payload)
    assert preview.status_code == 201, preview.text
    plan = preview.json()
    assert plan["can_confirm"] is True
    assert plan["create_account_count"] == plan["create_parent_account_count"] == 1
    assert plan["total_parent_links"] == 1
    assert other_manager.get(f"{BASE}/{plan['id']}").status_code == 403
    command = {"command_id": str(uuid4()), "expected_revision": plan["revision"]}
    assert (
        other_manager.post(f"{BASE}/{plan['id']}/confirm", json=command).status_code
        == 403
    )
    confirmed = api.post(f"{BASE}/{plan['id']}/confirm", json=command)
    assert confirmed.status_code == 200, confirmed.text
    result = confirmed.json()
    assert result["status"] == "completed"
    assert result["rows"][0]["created_account"] is True
    assert result["parents"][0]["created_account"] is True
    assert result["parent_links"][0]["created_link"] is True
    assert result["parent_links"][0]["created_grant"] is True
    assert api.post(f"{BASE}/{plan['id']}/confirm", json=command).json() == result
    assert api.get(f"{BASE}/{plan['id']}").json()["status"] == "completed"
    for path, key in (
        ("result", "rows"),
        ("parent-result", "parents"),
        ("parent-link-result", "parent_links"),
    ):
        page = api.get(f"{BASE}/{plan['id']}/{path}", params={"offset": 0, "limit": 1})
        assert page.status_code == 200, page.text
        assert len(page.json()[key]) == 1
        assert other_manager.get(f"{BASE}/{plan['id']}/{path}").status_code == 403


def test_import_rejects_bad_rows_and_stale_preview_without_partial_writes(api):
    bad = api.post(
        BASE + "/previews",
        json={
            "source": "broken-source",
            "rows": [
                {"external_id": "same", "username": "one.student"},
                {"external_id": "same", "username": "two.student"},
                {"external_id": "third", "username": "bad username"},
            ],
        },
    )
    assert bad.status_code == 201, bad.text
    plan = bad.json()
    assert plan["can_confirm"] is False
    assert {issue["row"] for issue in plan["issues"]} == {1, 2}
    rejected = api.post(
        f"{BASE}/{plan['id']}/confirm",
        json={"command_id": str(uuid4()), "expected_revision": plan["revision"]},
    )
    assert rejected.status_code == 409
    assert rejected.json()["error"]["reason"] == "school_import_conflict"
    assert api.get(f"{BASE}/{plan['id']}/result").json()["rows"] == []

    valid = api.post(
        BASE + "/previews",
        json={
            "source": "other-source",
            "rows": [{"external_id": "1", "username": "new.student"}],
        },
    ).json()
    competing = api.post(
        BASE + "/previews",
        json={
            "source": "third-source",
            "rows": [{"external_id": "2", "username": "different.student"}],
        },
    ).json()
    committed = api.post(
        f"{BASE}/{competing['id']}/confirm",
        json={"command_id": str(uuid4()), "expected_revision": competing["revision"]},
    )
    assert committed.status_code == 200, committed.text
    assert (
        api.post(
            f"{BASE}/{valid['id']}/confirm",
            json={"command_id": str(uuid4()), "expected_revision": valid["revision"]},
        ).status_code
        == 409
    )
    assert api.get(f"{BASE}/{valid['id']}/result").json()["rows"] == []


@pytest.mark.parametrize(
    "content,columns",
    [
        ("id;id\n1;2\n", {"external_id": "id", "username": "id"}),
        ("id;name\n1;jan\n", {"external_id": "missing", "username": "name"}),
        ("id;name\n", {"external_id": "id", "username": "name"}),
    ],
)
def test_csv_import_rejects_invalid_structure(api, content, columns):
    response = api.post(
        BASE + "/csv-previews",
        json={"source": "csv-source", "content": content, "columns": columns},
    )
    assert response.status_code == 422


def test_csv_import_reports_ignored_columns_and_row_errors(api):
    response = api.post(
        BASE + "/csv-previews",
        json={
            "source": "csv-source",
            "content": (
                "id;login;note\n1;valid.student;ignore\n2;invalid login;ignore\n"
            ),
            "columns": {"external_id": "id", "username": "login"},
        },
    )
    assert response.status_code == 201, response.text
    result = response.json()
    assert result["ignored_source_columns"] == ["note"]
    assert result["total_rows"] == 2
    assert result["can_confirm"] is False
    assert [issue["row"] for issue in result["issues"]] == [1]
