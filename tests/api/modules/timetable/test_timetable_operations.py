from concurrent.futures import ThreadPoolExecutor
from uuid import uuid4

import pytest
from sqlalchemy import text

from tests.api.factories.timetable import make_room, parallel_plan, setup_plan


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


@pytest.mark.postgres
@pytest.mark.parametrize("engine", ["fresh"], indirect=True)
def test_competing_room_changes_replay_and_revocation(
    api, clients, teacher, student, engine
):
    data = parallel_plan(api, teacher, student, clients)
    room = make_room(api, "R77")
    editors = [
        clients(f"planner_{i}", {"timetable.read", "timetable.edit"}) for i in range(2)
    ]
    base = "/api/v1/timetable"
    version = base + "/timetable-versions/" + data["version"]["id"]
    revision = api.get(version + "/overview").json()["revision"]
    commands = []
    for index, editor in enumerate(editors):
        replacements = []
        for position, assignment in enumerate(data["assignments"]):
            terms = [
                dict(
                    entry_id=entry["id"],
                    day_of_week=entry["day_of_week"],
                    time_slot_id=entry["time_slot_id"],
                    room_id=room["id"] if index == position else entry["room_id"],
                )
                for entry in data["parallel_entries"]
                if entry["teaching_assignment_id"] == assignment["id"]
            ]
            replacements.append(
                dict(
                    teaching_assignment_id=assignment["id"],
                    cycle_week_id=data["weeks"][0]["id"],
                    terms=terms,
                )
            )
        preview = editor.post(
            version + "/change-previews",
            json=dict(
                expected_revision=revision,
                include_metrics=False,
                replacements=replacements,
            ),
        )
        assert preview.status_code == 200 and preview.json()["can_apply"], preview.text
        commands.append(
            (
                base + "/change-previews/" + preview.json()["id"] + "/apply",
                dict(command_id=str(uuid4()), expected_revision=revision),
            )
        )

    def apply(index):
        url, body = commands[index]
        return editors[index].post(url, json=body)

    with ThreadPoolExecutor(max_workers=2) as pool:
        results = list(pool.map(apply, range(2)))
    codes = [response.status_code for response in results]
    assert sorted(codes) == [200, 409], [r.text for r in results]
    winner = codes.index(200)
    assert apply(winner).json() == results[winner].json()
    assert results[1 - winner].json()["error"]["reason"] == "stale_revision"
    current = api.get(version + "/overview").json()["revision"]
    assert current != revision
    with engine.begin() as conn:
        conn.execute(
            text(
                "DELETE FROM role_permissions WHERE role_code=:role "
                "AND permission_code='timetable.edit'"
            ),
            {"role": f"planner_{winner}"},
        )
    assert apply(winner).status_code == 403
    undo = base + "/operations/" + results[winner].json()["operation_id"] + "/undo"
    assert (
        editors[winner]
        .post(undo, json=dict(command_id=str(uuid4()), expected_revision=current))
        .status_code
        == 403
    )
    assert api.get(version + "/overview").json()["revision"] == current
    entries = api.get(base + "/timetable-entries").json()
    placed = [row for row in entries if row["room_id"] == room["id"]]
    assert len(placed) == 2
    assert {row["teaching_assignment_id"] for row in placed} == {
        data["assignments"][winner]["id"]
    }
    assert student.get(version + "/overview").status_code == 403
