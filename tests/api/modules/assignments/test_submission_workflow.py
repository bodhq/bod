from datetime import UTC, datetime, timedelta

import bod_core.media.router as media_router
import pytest
from bod_assignments import drafts, lifecycle, overview, submissions, work

from tests.api.application.test_media_permissions import upload
from tests.api.factories.grading import grade_data, publish
from tests.api.factories.registry import command
from tests.api.factories.timetable import setup_plan
from tests.api.support.http import post


# The student recipient filter uses PostgreSQL JSONB containment.
@pytest.mark.postgres
@pytest.mark.parametrize("engine", ["fresh"], indirect=True)
@pytest.mark.parametrize("resubmit", [False, True])
def test_return_draft_resubmission_grade_and_deadline(
    api, clients, monkeypatch, resubmit
):
    teacher = clients("teacher", {"assignments.write", "grading.write"})
    pupil = clients(
        "student",
        {
            "assignments.read",
            "assignments.submit",
            "media.upload",
            "profile.self.read",
            "grading.read",
        },
    )
    data = setup_plan(api, teacher, pupil)
    due = datetime(2027, 1, 5, 12, tzinfo=UTC)
    now = due - timedelta(hours=1)
    for module in (lifecycle, overview, work, drafts, submissions, media_router):
        monkeypatch.setattr(module, "utcnow", lambda: now)
    monkeypatch.setattr(lifecycle, "school_today", lambda _: now.date())
    task = post(
        teacher,
        "assignments",
        command(
            group_id=data["group"]["id"],
            subject_id=data["subject"]["id"],
            title="Práce",
            instructions="Vyřeš",
            due_at=due.isoformat(),
            allow_resubmission=resubmit,
        ),
    )
    base = "/api/v1/assignments"
    path = base + "/" + task["id"]
    assert (
        teacher.post(
            path + "/publish", json=command(expected_revision=task["revision"])
        ).status_code
        == 200
    )

    def check(state, allowed=True):
        result = pupil.get(base)
        assert result.status_code == 200
        (row,) = result.json()
        assert row["own_workflow_state"] == state and row["can_submit"] is allowed
        providers = pupil.get("/api/v1/notifications/work").json()["providers"]
        items = next(p["items"] for p in providers if p["provider"] == "assignments")
        if state == "submitted":
            assert items == []
        else:
            (item,) = items
            assert item["source_id"] == task["id"] and item["due_at"] == row["due_at"]
            assert item["state"] == state and item["action_available"] is allowed
        return row

    check("missing")
    assert (
        pupil.put(path + "/draft", json=command(text="První koncept")).status_code
        == 200
    )
    check("draft")
    submit = path + "/submissions"
    first = pupil.post(submit, json=command(text="První pokus")).json()
    check("submitted", resubmit)
    submission = base + "/submissions/" + first["id"]
    returned = teacher.post(
        submission + "/return",
        json=command(expected_revision=first["revision"], feedback="Doplň přílohu"),
    )
    assert returned.status_code == 200, returned.text
    check("returned")
    file = upload(pupil)
    assert file.status_code == 201, file.text
    files = [file.json()["id"]]
    payload = command(text="Druhý pokus", file_ids=files)
    saved = pupil.put(path + "/draft", json=payload)
    assert saved.status_code == 200, saved.text
    check("draft")
    now = due
    body = command(text="Druhý pokus", file_ids=files)
    sent = pupil.post(submit, json=body)
    assert sent.status_code == 201, sent.text
    second = sent.json()
    assert second["attempt"] == 2 and not second["late"]
    assert pupil.post(submit, json=body).json() == second
    assert pupil.get(path + "/draft").json() is None
    (own,) = check("submitted", resubmit)["own_submissions"]
    assert own["attempt_id"] == second["attempt_id"] and own["attachment_ids"] == files
    attempts = pupil.get(submission + "/attempts").json()
    assert {a["number"]: a["attachment_ids"] for a in attempts} == {1: [], 2: files}
    grade = post(
        teacher,
        "grading/grades",
        grade_data(data, pupil, assignment_attempt_id=second["attempt_id"]),
    )
    links = base + "/attempts/"

    def grades(row):
        return pupil.get(links + row["attempt_id"] + "/grades").json()["grade_ids"]

    assert grades(second) == []
    publish(teacher, grade)
    assert grades(first) == [] and grades(second) == [grade["id"]]
    reverse = pupil.get("/api/v1/grading/grades/" + grade["id"] + "/assignment-attempt")
    assert reverse.json()["attempt_id"] == second["attempt_id"]
    if resubmit:
        assert (
            pupil.put(path + "/draft", json=command(text="Další pokus")).status_code
            == 200
        )
        row = check("draft")
        changed = teacher.patch(
            path,
            json=command(
                expected_revision=row["revision"],
                title=row["title"],
                instructions=row["instructions"],
                due_at=row["due_at"],
                allow_late=False,
                allow_resubmission=False,
                reason="Uzavření dalších pokusů",
            ),
        )
        assert changed.status_code == 200, changed.text
        check("draft", False)
        assert pupil.post(submit, json=command(text="Další pokus")).status_code == 422
    now = due + timedelta(microseconds=1)
    check("draft" if resubmit else "submitted", False)
    for failure in (
        teacher.post(
            submission + "/return",
            json=command(expected_revision=second["revision"], feedback="Oprav"),
        ),
        pupil.post(submit, json=command(text="Pozdě")),
        pupil.put(path + "/draft", json=command(text="Pozdě")),
    ):
        assert failure.status_code == 422, failure.text
        assert failure.json()["error"]["reason"] == "assignment_deadline_passed"
    assert pupil.get(submission + "/attempts").json() == attempts
    assert pupil.post(submit, json=body).json() == second
