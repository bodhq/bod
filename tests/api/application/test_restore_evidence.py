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
