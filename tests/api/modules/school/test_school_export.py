import json
import sqlite3
from contextlib import closing
from datetime import timedelta
from hashlib import sha256

import pytest
from bod_core.media.models import MediaFile
from bod_core.users.models import utcnow
from server.scripts.compare_school_exports import compare
from server.scripts.export_school import export_school
from sqlmodel import Session

from tests.api.factories.registry import command
from tests.api.factories.timetable import publish, setup_plan


@pytest.mark.postgres
@pytest.mark.parametrize("engine", ["fresh"], indirect=True)
def test_portable_school_extract(engine, registry, api, student, teacher, tmp_path):
    data = setup_plan(api, teacher, student)
    publish(api, data)
    clerk = registry["clerk"]
    scope = dict(
        student_id=registry["student"]["id"],
        institution_id=registry["institution"]["id"],
    )
    url = "/api/v1/registry/study-events"
    old = clerk.get(url, params=scope).json()[0]
    corrected = clerk.post(
        url,
        json=command(
            **scope,
            event_type="started",
            effective_on="2026-09-02",
            field_code="7941K401",
            form_code="10",
            correction_reason="Datum",
            corrects_event_id=old["id"],
            expected_corrected_revision=old["revision"],
        ),
    )
    assert corrected.status_code == 201
    checksum = sha256(b"example").hexdigest()
    with Session(engine) as db:
        db.add(
            MediaFile(
                uploaded_by=teacher.actor_id,
                storage_key="private-key",
                filename="fixture.txt",
                content_type="text/plain",
                size_bytes=7,
                sha256=checksum,
                expires_at=utcnow() + timedelta(days=1),
            )
        )
        db.commit()

    target = tmp_path / "school.sqlite3"
    with Session(engine) as db:
        export_school(db, target)
    assert target.stat().st_mode & 0o077 == 0
    with Session(engine) as db, pytest.raises(FileExistsError):
        export_school(db, target)
    with closing(sqlite3.connect(target.as_uri() + "?mode=ro", uri=True)) as copy:
        assert copy.execute("PRAGMA integrity_check").fetchone() == ("ok",)
        manifest = json.loads(
            copy.execute("SELECT document FROM manifest").fetchone()[0]
        )
        assert manifest["format"] == "bod-school-1"
        assert manifest["schema_revisions"]["school"] > 0
        assert manifest["tables"]["registry_study_events"]["rows"] == 2
        assert "identity_tokens" in manifest["excluded_tables"]
        assert manifest["attachments"] == "metadata_and_links_only"
        assert copy.execute("SELECT sha256 FROM media_files").fetchall() == [
            (checksum,)
        ]
        assert copy.execute(
            "SELECT new.id, old.id, new.source_reference "
            "FROM registry_study_events new "
            "JOIN registry_study_events old ON old.id = new.corrects_event_id"
        ).fetchall() == [(corrected.json()["id"], old["id"], old["source_reference"])]
        assert copy.execute(
            "SELECT DISTINCT a.teacher_id, e.student_id FROM teaching_assignments a "
            "JOIN teaching_groups g ON a.group_id = g.id "
            "JOIN class_enrollments e ON g.source_class_id = e.class_id "
            "JOIN timetable_versions v ON v.teaching_plan_id = a.teaching_plan_id "
            "WHERE v.status = 'published'"
        ).fetchall() == [(str(teacher.actor_id), str(student.actor_id))]
        assert copy.execute(
            "SELECT count(*) FROM user_roles r JOIN role_permissions p "
            "ON r.role_code=p.role_code "
            "WHERE r.user_id=? AND p.permission_code='registry.manage'",
            (str(clerk.actor_id),),
        ).fetchone() == (1,)
        for table in ("users", "media_files"):
            fields = {
                row[1]
                for row in copy.execute("SELECT * FROM pragma_table_info(?)", (table,))
            }
            assert not {"hashed_password", "storage_key"} & fields


@pytest.mark.postgres
@pytest.mark.parametrize("engine", ["fresh"], indirect=True)
def test_attachment_content_is_verified_and_published_atomically(
    engine, teacher, tmp_path
):
    from uuid import uuid4

    from bod_core.config import settings
    from bod_core.media.models import MediaLink
    from bod_core.media.storage import MediaStorage

    storage = MediaStorage(settings.media_root)
    content = b"example"
    key = storage.write(content)
    with Session(engine) as db:
        for linked in (True, False):
            file = MediaFile(
                uploaded_by=teacher.actor_id,
                storage_key=key if linked else storage.write(b"private"),
                filename="sample.txt" if linked else "private-diagnostic-name.txt",
                content_type="text/plain",
                size_bytes=len(content),
                sha256=sha256(content).hexdigest(),
                expires_at=utcnow() + timedelta(days=1),
            )
            db.add(file)
            db.flush()
            if linked:
                linked_id = str(file.id)
                for _ in range(2):
                    db.add(
                        MediaLink(
                            file_id=file.id,
                            source_type="message",
                            source_id=uuid4(),
                            created_by=teacher.actor_id,
                        )
                    )
        db.commit()

    target = tmp_path / "with-attachments.sqlite3"
    with Session(engine) as db:
        export_school(db, target, include_attachments=True)
    with closing(sqlite3.connect(target.as_uri() + "?mode=ro", uri=True)) as copy:
        manifest = json.loads(
            copy.execute("SELECT document FROM manifest").fetchone()[0]
        )
        assert manifest["attachments"] == "linked_files"
        assert manifest["tables"]["attachment_contents"]["rows"] == 1
        assert copy.execute(
            "SELECT file_id, content FROM attachment_contents"
        ).fetchall() == [(linked_id, content)]
        assert copy.execute(
            "SELECT count(*) FROM media_links WHERE file_id=?", (linked_id,)
        ).fetchone() == (2,)

        assert copy.execute(
            "SELECT filename FROM media_files WHERE id=?", (linked_id,)
        ).fetchone() == ("sample.txt",)
    assert b"private-diagnostic-name" not in target.read_bytes()

    other = tmp_path / "other.sqlite3"
    with Session(engine) as db:
        export_school(db, other, include_attachments=True)
    assert compare(target, other)["matches"]
    with pytest.raises(ValueError):
        compare(target, target)
    with closing(sqlite3.connect(other)) as copy:
        copy.execute("UPDATE attachment_contents SET content=?", (b"changed",))
        copy.execute("UPDATE users SET username=?", ("private-change",))
        copy.commit()
    report = compare(target, other)
    assert not report["matches"] and report["manifest_matches"]
    assert report["changed_tables"] == ["attachment_contents", "users"]
    assert "private-change" not in json.dumps(report)
    with closing(sqlite3.connect(other)) as copy:
        copy.execute("DROP TABLE attachment_contents")
    with pytest.raises(ValueError, match="Incomplete"):
        compare(target, other)

    failed = tmp_path / "failed.sqlite3"
    path = storage.path(key)
    path.write_bytes(b"changed")
    with Session(engine) as db, pytest.raises(ValueError, match="Obsah"):
        export_school(db, failed, include_attachments=True)
    assert not failed.exists()
    path.unlink()
    with Session(engine) as db, pytest.raises(FileNotFoundError):
        export_school(db, failed, include_attachments=True)
    assert not failed.exists()
    path.symlink_to(target)
    with Session(engine) as db, pytest.raises(OSError):
        export_school(db, failed, include_attachments=True)
    assert not failed.exists()


@pytest.mark.postgres
@pytest.mark.parametrize("engine", ["fresh"], indirect=True)
def test_export_preserves_active_and_reverted_calendar_provenance(
    engine, api, teacher, student, tmp_path
):
    data = setup_plan(api, teacher, student)
    plan = data["plan"]["id"]
    url = f"/api/v1/timetable/teaching-plans/{plan}/calendar-batches"
    version = api.get(url + "/proposals").json()["version"]
    selection = dict(
        proposals=dict(ids=["spring"], region="Praha 1", version=version),
        selected_days=["2027-02-22"],
    )

    def apply():
        preview = api.post(url + "/preview", json=selection).json()
        response = api.post(
            url, json=selection | command(expected_revision=preview["revision"])
        )
        assert response.status_code == 200, response.text
        return response.json()["batch_id"]

    first = apply()
    undo = f"{url}/{first}/undo"
    check = api.post(undo + "-preview").json()
    assert (
        api.post(
            undo,
            json=command(teaching_plan_id=plan, expected_revision=check["revision"]),
        ).status_code
        == 200
    )
    second = apply()
    target = tmp_path / "calendar.sqlite3"
    with Session(engine) as db:
        export_school(db, target)
    with closing(sqlite3.connect(target.as_uri() + "?mode=ro", uri=True)) as copy:
        manifest = json.loads(
            copy.execute("SELECT document FROM manifest").fetchone()[0]
        )
        assert "timetable_commands" in manifest["excluded_tables"]
        history = manifest["tables"]["calendar_batch_history"]
        assert history["rows"] == 3
        assert not {"request_hash", "command_id", "response"} & set(history["fields"])
        assert set(
            copy.execute("SELECT batch_id, operation FROM calendar_batch_history")
        ) == {
            (first, "applied"),
            (first, "reverted"),
            (second, "applied"),
        }
        assert copy.execute(
            "SELECT h.batch_id, h.actor_id, h.kind, h.region, "
            "h.proposal_id, h.version, h.from_catalog "
            "FROM teaching_plan_calendar_days d JOIN calendar_batch_history h "
            "ON h.batch_id=d.calendar_batch_id "
            "AND h.teaching_plan_id=d.teaching_plan_id "
            "AND h.calendar_date=d.calendar_date"
        ).fetchall() == [
            (
                second,
                str(api.actor_id),
                "vacation",
                "Praha 1",
                "spring",
                version,
                "true",
            )
        ]


@pytest.mark.postgres
@pytest.mark.parametrize("engine", ["fresh"], indirect=True)
def test_rollover_export_keeps_signed_attendance_in_source_year(
    api, teacher, student, engine, tmp_path
):
    from tests.api.factories.classbook import mark
    from tests.api.modules.school.test_rollover_destinations import (
        confirm,
        next_year,
        request_for,
    )
    from tests.api.support.http import post

    data = setup_plan(api, teacher, student)
    publish(api, data)
    occurrence = post(
        api,
        "timetable/lesson-occurrences",
        dict(timetable_entry_id=data["entries"][0]["id"], scheduled_date="2026-09-01"),
    )
    lesson = post(
        teacher,
        "classbook/lessons",
        dict(
            lesson_occurrence_id=occurrence["id"],
            group_id=data["group"]["id"],
            subject_id=data["subject"]["id"],
            actual_teacher_id=str(teacher.actor_id),
            starts_at="2026-09-01T08:00:00+02:00",
            ends_at="2026-09-01T08:45:00+02:00",
            topic="Test",
            note="private-note-sentinel",
        ),
    )
    assert (
        mark(teacher, lesson, student, status="late", late_minutes=7).status_code == 200
    )
    assert (
        teacher.post(
            "/api/v1/classbook/classbook-entries/" + lesson["id"] + "/sign"
        ).status_code
        == 200
    )
    before = api.get("/api/v1/classbook/attendance-records").json()
    target = next_year(api)
    request = request_for(
        data, target, copy_groups=True, copy_teaching_assignments=True
    )
    plan = post(api, "school/year-rollovers/previews", request)
    assert plan["can_confirm"], plan["blocking_issues"]
    assert confirm(api, plan)["student_count"] == 1
    assert api.get("/api/v1/classbook/attendance-records").json() == before
    path = tmp_path / "after.sqlite3"
    with Session(engine) as db:
        export_school(db, path)
    assert b"private-note-sentinel" not in path.read_bytes()
    with closing(sqlite3.connect(path.as_uri() + "?mode=ro", uri=True)) as copy:
        assert copy.execute("""
            SELECT g.school_year_id, e.status,e.signed_by,a.student_id,a.late_minutes
            FROM attendance_records a
            JOIN classbook_entries e ON e.id=a.classbook_entry_id
            JOIN teaching_groups g ON e.group_id=g.id
            JOIN lesson_occurrences o ON o.id=e.lesson_occurrence_id
        """).fetchall() == [
            (
                data["year"]["id"],
                "signed",
                str(teacher.actor_id),
                str(student.actor_id),
                "7",
            )
        ]
        assert copy.execute(
            """
            SELECT c.school_year_id FROM class_enrollments e
            JOIN classes c ON c.id=e.class_id
            WHERE e.student_id=? ORDER BY e.valid_from
        """,
            (str(student.actor_id),),
        ).fetchall() == [(data["year"]["id"],), (target["id"],)]
        manifest = json.loads(
            copy.execute("SELECT document FROM manifest").fetchone()[0]
        )
        for table, meta in manifest["tables"].items():
            assert (
                copy.execute(f'SELECT count(*) FROM "{table}"').fetchone()[0]
                == meta["rows"]
            )
            for field, reference in meta["references"].items():
                parent, column = reference.split(".")
                if parent not in manifest["tables"]:
                    continue
                assert not copy.execute(
                    f'SELECT 1 FROM "{table}" a LEFT JOIN "{parent}" b '
                    f'ON a."{field}"=b."{column}" WHERE a."{field}" IS NOT NULL '
                    f'AND b."{column}" IS NULL LIMIT 1'
                ).fetchone(), (table, field)


@pytest.mark.postgres
@pytest.mark.parametrize("engine", ["fresh"], indirect=True)
def test_export_preserves_reverted_calendar_links_without_private_snapshots(
    api, teacher, student, engine, tmp_path, monkeypatch
):
    from datetime import UTC, datetime

    from bod_timetable import calendar_event_impact
    from bod_timetable.routes import calendar_event_impact as routes
    from bod_timetable.routes import extra_lessons

    from tests.api.support.http import post

    for module in (calendar_event_impact, routes, extra_lessons):
        monkeypatch.setattr(module, "utcnow", lambda: datetime(2026, 8, 1, tzinfo=UTC))
    data = setup_plan(api, teacher, student)
    publish(api, data)
    cycle = f"/api/v1/timetable/teaching-plans/{data['plan']['id']}/cycle"
    private = "private-calendar-sentinel"
    extra = post(
        api,
        "timetable/extra-lesson-requests",
        command(
            expected_revision=api.get(cycle).json()["revision"],
            group_id=data["group"]["id"],
            subject_id=data["subject"]["id"],
            teacher_id=str(teacher.actor_id),
            starts_at="2026-09-01T12:00:00+02:00",
            ends_at="2026-09-01T12:45:00+02:00",
            note=private,
        ),
    )
    identity = extra["request"]["id"]
    published = api.post(
        f"/api/v1/timetable/extra-lesson-requests/{identity}/decision",
        json=command(
            expected_revision=extra["revision"], decision="publish", note=private
        ),
    )
    assert published.status_code == 200, published.text
    event = post(
        api,
        "school-calendar/events",
        command(
            title=private,
            starts_at="2026-09-01T07:00:00+02:00",
            ends_at="2026-09-01T13:00:00+02:00",
            target_group_ids=[data["group"]["id"]],
        ),
    )
    base = f"timetable/calendar-events/{event['id']}/teaching-impact"
    preview = api.get("/api/v1/" + base).json()
    lesson = preview["lessons"][0]
    selection = {
        "expected_impact_revision": preview["impact_revision"],
        "lessons": [
            {key: lesson[key] for key in ("timetable_entry_id", "scheduled_date")}
        ],
        "extra_lesson_ids": [identity],
        "reason": private,
    }
    checked = api.post("/api/v1/" + base + "/preview", json=selection)
    assert checked.status_code == 200, checked.text
    applied = post(
        api,
        base + "/apply",
        command(
            **selection,
            expected_selection_revision=checked.json()["selection_revision"],
        ),
    )
    undo = api.post(
        f"/api/v1/{base}/{applied['id']}/revert", json=command(reason=private)
    )
    assert undo.status_code == 200, undo.text
    target = tmp_path / "calendar.sqlite3"
    with Session(engine) as db:
        export_school(db, target)
    assert private.encode() not in target.read_bytes()
    with closing(sqlite3.connect(target.as_uri() + "?mode=ro", uri=True)) as copy:
        rows = copy.execute("""
            SELECT i.status, e.id, o.timetable_entry_id, x.id
            FROM calendar_impact_lessons l
            JOIN timetable_calendar_impacts i ON i.id=l.impact_id
            JOIN school_events e ON i.event_id=e.id
            LEFT JOIN lesson_occurrences o ON o.id=l.lesson_occurrence_id
            LEFT JOIN timetable_extra_lessons x ON x.id=l.extra_lesson_id
        """).fetchall()
        assert set(rows) == {
            ("reverted", event["id"], lesson["timetable_entry_id"], None),
            ("reverted", event["id"], None, identity),
        }
        assert copy.execute(
            "SELECT decision FROM timetable_extra_lesson_decisions "
            "WHERE extra_lesson_id=? ORDER BY decision",
            (identity,),
        ).fetchall() == [("cancel",), ("publish",), ("publish",)]
