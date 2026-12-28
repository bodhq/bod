import json
import sqlite3
from contextlib import closing
from datetime import timedelta
from hashlib import sha256

import pytest
from bod_core.media.models import MediaFile
from bod_core.users.models import utcnow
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
                filename="sample.txt",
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
