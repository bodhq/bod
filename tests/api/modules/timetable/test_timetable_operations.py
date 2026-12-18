from uuid import uuid4

from tests.api.factories.timetable import setup_plan


def test_timetable_preview_apply_and_undo_preserve_operation_history(
    api, teacher, student, clients
):
    data = setup_plan(api, teacher, student)
    outsider = clients("school_manager")
    version_id = data["version"]["id"]
    base = f"/api/v1/timetable/timetable-versions/{version_id}"
    original = data["entries"][0]
    revision = api.get(base + "/overview").json()["revision"]
    payload = {
        "expected_revision": revision,
        "replacements": [
            {
                "teaching_assignment_id": data["assignment"]["id"],
                "cycle_week_id": data["weeks"][0]["id"],
                "terms": [
                    {
                        "entry_id": original["id"],
                        "day_of_week": 3,
                        "time_slot_id": data["slot"]["id"],
                    }
                ],
            }
        ],
        "include_metrics": True,
    }
    assert student.post(base + "/change-previews", json=payload).status_code == 403
    preview = api.post(base + "/change-previews", json=payload)
    assert preview.status_code == 200, preview.text
    body = preview.json()
    assert body["can_apply"] is True
    assert body["before"][0]["day_of_week"] == 2
    assert body["after"][0]["day_of_week"] == 3
    assert str(teacher.actor_id) in body["affected_teacher_ids"]
    assert (
        api.get(f"/api/v1/timetable/timetable-entries/{original['id']}").json()[
            "day_of_week"
        ]
        == 2
    )
    command = {"command_id": str(uuid4()), "expected_revision": body["revision"]}
    apply_url = f"/api/v1/timetable/change-previews/{body['id']}/apply"
    assert outsider.post(apply_url, json=command).status_code == 403
    applied = api.post(apply_url, json=command)
    assert applied.status_code == 200, applied.text
    assert applied.json()["operation_id"] == body["id"]
    assert api.post(apply_url, json=command).json() == applied.json()
    assert (
        api.get(f"/api/v1/timetable/timetable-entries/{original['id']}").json()[
            "day_of_week"
        ]
        == 3
    )
    operations = api.get(base + "/operations").json()
    assert operations[0]["status"] == "applied"
    assert operations[0]["summary"]["changed_entries"] == 1
    undo = api.post(
        f"/api/v1/timetable/operations/{body['id']}/undo",
        json={
            "command_id": str(uuid4()),
            "expected_revision": applied.json()["revision"],
        },
    )
    assert undo.status_code == 200, undo.text
    assert (
        api.get(f"/api/v1/timetable/timetable-entries/{original['id']}").json()[
            "day_of_week"
        ]
        == 2
    )
    assert api.get(base + "/operations").json()[0]["status"] == "undone"
