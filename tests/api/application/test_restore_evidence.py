from datetime import timedelta
from hashlib import sha256

import pytest
from bod_core.audit.models import AuditEvent
from bod_core.config import settings
from bod_core.media.models import MediaFile
from bod_core.media.storage import MediaStorage
from bod_core.users.models import utcnow
from server.scripts.check_restore import inventory, snapshot
from sqlmodel import Session


@pytest.mark.postgres
@pytest.mark.parametrize("engine", ["fresh"], indirect=True)
def test_restore_detects_content_changes_at_equal_counts_and_sizes(engine, teacher):
    storage = MediaStorage(settings.media_root)
    data = b"example"
    key = storage.write(data)
    event = AuditEvent(
        operation="updated",
        event_code="sample",
        entity_type="lesson_changes",
        after_data={"version": 1},
    )
    with Session(engine) as db:
        db.add(
            MediaFile(
                uploaded_by=teacher.actor_id,
                storage_key=key,
                filename="sample.txt",
                content_type="text/plain",
                size_bytes=len(data),
                sha256=sha256(data).hexdigest(),
                expires_at=utcnow() + timedelta(days=1),
            )
        )
        db.add(event)
        event_id = event.id
        db.commit()

    with Session(engine) as db:
        original = inventory(db)
        assert original["ok"]
        baseline = original["inventory"]
        assert {"registry_study_events", "lesson_changes", "media_files"} <= baseline[
            "links"
        ].keys()

    with Session(engine) as db:
        row = db.get(AuditEvent, event_id)
        row.after_data = {"version": 2}
        db.add(row)
        db.flush()
        altered = snapshot(db)["inventory"]
        assert altered["counts"] == baseline["counts"]
        assert altered["links"]["audit_events"] != baseline["links"]["audit_events"]
        db.rollback()

    path = storage.path(key)
    path.write_bytes(b"x" * len(data))
    for missing in (False, True):
        if missing:
            path.unlink()
        with Session(engine) as db:
            report = inventory(db)
            assert not report["ok"]
            media = report["inventory"]["media"]
            assert media["damaged_attachments"] == int(not missing)
            assert media["unavailable_attachments"] == int(missing)


def test_recovery_drill_measures_age_and_inventory_without_assuming_school_targets():
    from server.scripts.check_restore import RecoveryDrill, assess_recovery

    point = utcnow()
    incident = point + timedelta(seconds=15)
    finish = incident + timedelta(seconds=30)
    baseline = {"finished_at": point.isoformat()}
    drill = RecoveryDrill(recovery_point_at=point, incident_at=incident)
    report = assess_recovery(drill, baseline, incident, finish)
    assert report["recovery_point_age_seconds"] == 15
    assert report["seconds_to_verified_inventory"] == 30
    assert report["within_rpo"] is report["inventory_within_rto"] is None
    assert not report["service_availability_verified"]
    limits = drill.model_copy(update={"rpo_seconds": 15, "rto_seconds": 30})
    report = assess_recovery(limits, baseline, incident, finish)
    assert report["within_rpo"] and report["inventory_within_rto"]
    delayed = limits.model_copy(update={"incident_at": incident + timedelta(seconds=1)})
    report = assess_recovery(delayed, baseline, finish, finish + timedelta(seconds=2))
    assert not report["within_rpo"] and not report["inventory_within_rto"]
    with pytest.raises(ValueError):
        assess_recovery(drill, baseline, point, finish)
    with pytest.raises(ValueError):
        assess_recovery(drill, {"finished_at": finish.isoformat()}, incident, finish)
    with pytest.raises(ValueError):
        RecoveryDrill(
            recovery_point_at=point.replace(tzinfo=None), incident_at=incident
        )
    with pytest.raises(ValueError):
        RecoveryDrill(recovery_point_at=point, incident_at=incident, rto_seconds=-1)


@pytest.mark.postgres
@pytest.mark.parametrize("engine", ["fresh"], indirect=True)
def test_restore_detects_edit_to_signed_attendance_at_same_counts(
    api, teacher, student, engine
):
    from sqlalchemy import text

    from tests.api.factories.classbook import make_lesson, mark

    _, entry = make_lesson(api, teacher, student)
    assert (
        mark(teacher, entry, student, status="late", late_minutes=5).status_code == 200
    )
    assert (
        teacher.post(
            "/api/v1/classbook/classbook-entries/" + entry["id"] + "/sign"
        ).status_code
        == 200
    )
    with Session(engine) as db:
        before = snapshot(db)["inventory"]
        assert {
            "attendance_records",
            "school_event_occurrences",
            "resource_reservations",
            "retired_class_enrollments",
        } <= before["links"].keys()
        db.execute(text("UPDATE attendance_records SET late_minutes=6"))
        after = snapshot(db)["inventory"]
        assert before["counts"] == after["counts"]
        assert (
            before["links"]["attendance_records"]
            != after["links"]["attendance_records"]
        )
        db.rollback()


@pytest.mark.postgres
@pytest.mark.parametrize("engine", ["fresh"], indirect=True)
def test_restore_detects_changed_grade_and_revision(api, teacher, student, engine):
    from datetime import date
    from uuid import UUID

    from bod_core.modules import definitions
    from bod_grading.models import GradeRevision, StudentGrade
    from sqlalchemy import text

    from tests.api.factories.timetable import publish, setup_plan

    data = setup_plan(api, teacher, student)
    publish(api, data)
    with Session(engine) as db:
        grade = StudentGrade(
            group_id=UUID(data["group"]["id"]),
            student_id=student.actor_id,
            subject_id=UUID(data["subject"]["id"]),
            period_from=date(2026, 9, 1),
            period_to=date(2027, 1, 31),
            graded_on=date(2026, 9, 1),
            scale=["1", "2"],
            value="1",
            status="published",
            created_by=teacher.actor_id,
        )
        db.add(grade)
        db.flush()
        db.add(
            GradeRevision(
                grade_id=grade.id,
                changed_by=teacher.actor_id,
                reason="test",
                data={"value": "1"},
            )
        )
        db.flush()
        before = snapshot(db)["inventory"]
        assert set(definitions["grading"]["tables"]) <= before["links"].keys()
        for name, stmt in [
            ("grade_revisions", """UPDATE grade_revisions SET data='{"value":"2"}'"""),
            ("student_grades", "UPDATE student_grades SET value='2'"),
        ]:
            with db.begin_nested() as sp:
                assert db.execute(text(stmt)).rowcount == 1
                after = snapshot(db)["inventory"]
                assert before["counts"] == after["counts"]
                assert before["links"][name] != after["links"][name]
                sp.rollback()


@pytest.mark.postgres
@pytest.mark.parametrize("engine", ["fresh"], indirect=True)
@pytest.mark.parametrize(
    ("table", "statement"),
    [
        ("classes", "UPDATE classes SET class_teacher_id = NULL"),
        ("classes", "UPDATE classes SET name = '1.B'"),
        ("school_years", "UPDATE school_years SET name = 'Jiný rok'"),
        ("school_years", "UPDATE school_years SET ends_on = ends_on + 1"),
    ],
    ids=["class-teacher", "class-name", "year-name", "year-end"],
)
def test_restore_comparison_rejects_school_edits_at_equal_counts(
    api, teacher, student, engine, tmp_path, monkeypatch, capsys, table, statement
):
    import json
    import sys

    from bod_core.modules import definitions
    from server.scripts import check_restore
    from sqlalchemy import text

    from tests.api.factories.timetable import publish, setup_plan

    publish(api, setup_plan(api, teacher, student))
    monkeypatch.setattr(check_restore, "engine", engine)

    def run(*args, expected):
        monkeypatch.setattr(sys, "argv", ["check_restore", *args])
        with pytest.raises(SystemExit) as result:
            check_restore.main()
        report = json.loads(capsys.readouterr().out)
        assert result.value.code == expected
        return report

    baseline = tmp_path / "source.json"
    source = run(expected=0)
    assert set(definitions["school"]["tables"]) <= source["inventory"]["links"].keys()
    baseline.write_text(json.dumps(source), encoding="utf-8")
    assert run("--compare", str(baseline), expected=0)["ok"]
    with engine.begin() as conn:
        assert conn.execute(text(statement)).rowcount == 1
    changed = run("--compare", str(baseline), expected=1)
    assert not changed["ok"]
    assert changed["changed_counts"] == []
    assert changed["changed_sections"] == ["links"]
    assert changed["changed_links"] == [table]


@pytest.mark.postgres
@pytest.mark.parametrize("engine", ["fresh"], indirect=True)
def test_restore_includes_every_installed_agenda_and_teacher_identity(
    engine, api, teacher, student
):
    from bod_core.modules import definitions
    from sqlalchemy import text

    from tests.api.factories.timetable import setup_plan

    setup_plan(api, teacher, student)
    with Session(engine) as db:
        before = snapshot(db)["inventory"]
        assert {
            name for definition in definitions.values() for name in definition["tables"]
        } <= before["links"].keys()
        db.execute(
            text("UPDATE persons SET last_name='Modified' WHERE id=:uid"),
            {"uid": teacher.actor_id},
        )
        db.execute(text("UPDATE teaching_assignment_weeks SET periods=periods+1"))
        db.execute(text("UPDATE time_slots SET end_time='08:46'"))
        after = snapshot(db)["inventory"]
        assert before["counts"] == after["counts"]
        changed = {
            key for key, old in before["links"].items() if old != after["links"][key]
        }
        assert changed == {"persons", "teaching_assignment_weeks", "time_slots"}
