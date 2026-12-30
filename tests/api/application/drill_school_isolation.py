"""K30. Concurrent local installations with identical IDs and separate storage."""

import json
import sqlite3
from concurrent.futures import ThreadPoolExecutor
from contextlib import closing
from datetime import timedelta
from hashlib import sha256
from pathlib import Path
from tempfile import TemporaryDirectory
from threading import Event
from uuid import uuid4

import pytest
from bod_core.auth.rate_limit import LoginAttemptLimiter, LoginRateLimitExceeded
from bod_core.config import settings
from bod_core.media.models import MediaFile, MediaLink
from bod_core.media.storage import MediaStorage
from bod_core.migrations import migrate
from bod_core.notifications import push
from bod_core.notifications.models import (
    Notification,
    NotificationEvent,
    PushDelivery,
    PushDevice,
)
from bod_core.security import DUMMY_PASSWORD_HASH
from bod_core.users.models import User, utcnow
from sqlmodel import Session

from tests.api.application.drill_school_restore import (
    portable,
    postgres,
    recover_after_loss,
    restore_database,
)
from tests.api.application.drill_school_restore import (
    source as source,
)
from tests.api.support.disposable_redis import redis_server


def seed(engine, media, owner, file_id, delivery, label):
    migrate(engine)
    body = label.encode()
    key = file_id.hex + ".bin"
    path = MediaStorage(media).path(key)
    path.parent.mkdir(parents=True)
    path.write_bytes(body)
    with Session(engine) as db:
        db.add(
            User(
                id=owner,
                username="fixture",
                display_name=label,
                hashed_password=DUMMY_PASSWORD_HASH,
            )
        )
        db.flush()
        db.add(
            MediaFile(
                id=file_id,
                uploaded_by=owner,
                storage_key=key,
                filename="fixture.txt",
                content_type="text/plain",
                size_bytes=len(body),
                sha256=sha256(body).hexdigest(),
                expires_at=utcnow() + timedelta(days=1),
            )
        )
        device = PushDevice(
            user_id=owner, endpoint_hash=sha256(body).hexdigest(), label=label
        )
        event = NotificationEvent(
            deduplication_key="fixture",
            event_type="fixture",
            source_type="fixture",
            source_id=str(file_id),
            parameters={},
            recipients=[str(owner)],
        )
        db.add_all([device, event])
        db.flush()
        db.add(
            MediaLink(
                file_id=file_id,
                source_type="fixture",
                source_id=owner,
                created_by=owner,
            )
        )
        notification = Notification(user_id=owner, event_id=event.id)
        db.add(notification)
        db.flush()
        db.add(
            PushDelivery(
                id=delivery, notification_id=notification.id, device_id=device.id
            )
        )
        db.commit()


def test_restore_one_while_other_remains_available(source, monkeypatch):
    owner, file_id, delivery = uuid4(), uuid4(), uuid4()
    # Claim only. No transport is configured or invoked.
    monkeypatch.setattr(
        push, "public_configuration", lambda: {"delivery_available": True}
    )
    monkeypatch.setattr(settings, "login_max_failures", 2)
    login = ("fixture", "192.0.2.1")
    installation = TemporaryDirectory()
    with (
        installation as live,
        TemporaryDirectory() as work,
        postgres() as (second, _),
        redis_server() as cache_a,
        redis_server() as cache_b,
    ):
        root = Path(work)
        first = source[0]
        media_a = Path(live) / "media"
        media_b = root / "second"
        seed(first, media_a, owner, file_id, delivery, "school-a")
        seed(second, media_b, owner, file_id, delivery, "school-b")
        limiter_a, limiter_b = map(LoginAttemptLimiter, (cache_a, cache_b))
        for _ in range(2):
            limiter_a.record_failed_attempt(*login)
        with pytest.raises(LoginRateLimitExceeded):
            limiter_a.assert_allowed(*login)
        limiter_b.assert_allowed(*login)

        def verify_export(engine, media, name, expected):
            with monkeypatch.context() as context:
                context.setattr(settings, "media_root", media)
                path = portable(engine, root / name)
            with closing(sqlite3.connect(path.as_uri() + "?mode=ro", uri=True)) as db:
                assert db.execute(
                    "SELECT file_id,content FROM attachment_contents"
                ).fetchall() == [(str(file_id), expected)]

        verify_export(first, media_a, "a.sqlite3", b"school-a")
        verify_export(second, media_b, "b.sqlite3", b"school-b")
        assert push.claim_next(second) == delivery
        stop = Event()

        def monitor():
            count = 0
            while not stop.is_set():
                with Session(second) as db:
                    assert db.get(User, owner).display_name == "school-b"
                    assert db.get(PushDelivery, delivery).status == "sending"
                    key = db.get(MediaFile, file_id).storage_key
                    assert MediaStorage(media_b).read(key) == b"school-b"
                limiter_b.assert_allowed(*login)
                count += 1
                stop.wait(0.25)
            return count

        with ThreadPoolExecutor(1) as pool:
            future = pool.submit(monitor)
            try:
                _, _, recovered = recover_after_loss(
                    root, source, installation, monkeypatch
                )
                with postgres() as (target, name):
                    restore_database(recovered, name)
                    migrate(target)
                    verify_export(
                        target, recovered / "media", "restored.sqlite3", b"school-a"
                    )
                    with Session(target) as db:
                        assert db.get(User, owner).display_name == "school-a"
                        assert db.get(PushDelivery, delivery).status == "pending"
                    assert push.claim_next(target) == delivery
            finally:
                stop.set()
            reads = future.result()
        assert reads >= 2
        with Session(second) as db:
            job = db.get(PushDelivery, delivery)
            assert job.status == "sending" and job.attempts == 1
        verify_export(second, media_b, "unchanged.sqlite3", b"school-b")
        print(json.dumps({"other_school_checks": reads, "exports": 4}))
