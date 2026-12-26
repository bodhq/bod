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
