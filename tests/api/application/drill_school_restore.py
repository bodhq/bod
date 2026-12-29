"""Explicit synthetic two-school rehearsal. Requires local Docker and Restic.

Run with pytest -s. No connection to the configured application database.
"""

import json
import os
import secrets
import sqlite3
import subprocess
from contextlib import closing, contextmanager
from datetime import timedelta
from hashlib import sha256
from pathlib import Path
from tempfile import TemporaryDirectory
from time import monotonic, sleep
from uuid import uuid4

import pyotp
import pytest
from bod_core import database
from bod_core.audit.models import AuditEvent
from bod_core.config import settings
from bod_core.media.models import MediaFile, MediaLink
from bod_core.media.storage import MediaStorage
from bod_core.migrations import migrate
from bod_core.privacy.models import DataPolicy
from bod_core.users.models import utcnow
from cryptography.fernet import Fernet
from fastapi.testclient import TestClient
from pydantic import SecretStr
from server import main
from server.audit_receipts import verify_register
from server.scripts.audit_maintenance import Approval, batch, inventory
from server.scripts.check_restore import inventory as recovery_inventory
from server.scripts.compare_school_exports import compare
from server.scripts.export_school import export_school
from server.scripts.maintain_records import audit_retention_preview
from sqlalchemy import URL
from sqlmodel import Session, create_engine

from tests.api.core.test_privileged_access import (
    AUTH,
    PASSWORD,
    assert_restricted,
    restrict,
)
from tests.api.factories.accounts import login
from tests.api.factories.registry import command, preview_and_import, register
from tests.api.factories.timetable import publish, setup_plan
from tests.api.modules.school.test_person_imports import family_records
from tests.api.modules.school.test_rollover_destinations import (
    next_year,
    request_for,
)
from tests.api.support.http import HEADERS, post


@contextmanager
def postgres():
    password = secrets.token_urlsafe(24)
    name = subprocess.check_output(
        [
            "docker",
            "run",
            "--rm",
            "-d",
            "-p",
            "127.0.0.1::5432",
            "--tmpfs",
            "/var/lib/postgresql/data:rw",
            "-e",
            "POSTGRES_PASSWORD",
            "postgres:16-alpine",
        ],
        env={**os.environ, "POSTGRES_PASSWORD": password},
        text=True,
    ).strip()
    try:
        port = int(
            subprocess.check_output(["docker", "port", name, "5432/tcp"], text=True)
            .strip()
            .split(":")[-1]
        )
        for _ in range(60):
            if (
                subprocess.run(
                    [
                        "docker",
                        "exec",
                        name,
                        "pg_isready",
                        "-h",
                        "127.0.0.1",
                        "-U",
                        "postgres",
                    ],
                    stdout=subprocess.DEVNULL,
                ).returncode
                == 0
            ):
                break
            sleep(1)
        else:
            pytest.fail("Disposable PostgreSQL did not start")
        db = create_engine(
            URL.create(
                "postgresql+psycopg",
                username="postgres",
                password=password,
                host="127.0.0.1",
                port=port,
                database="postgres",
            )
        )
        try:
            yield db, name
        finally:
            db.dispose()
    finally:
        subprocess.run(["docker", "stop", name], check=True, stdout=subprocess.DEVNULL)


def bind(monkeypatch, engine):
    for module in (database, main):
        monkeypatch.setattr(module, "engine", engine)


@pytest.fixture
def source():
    with postgres() as instance:
        yield instance


@pytest.fixture
def engine(source, monkeypatch, isolated_limiter):
    current, _ = source
    migrate(current)
    bind(monkeypatch, current)
    monkeypatch.setattr(main, "init_db", lambda: None)
    monkeypatch.setattr(settings, "cookie_secure", False)
    monkeypatch.setattr(settings, "smtp_host", None)
    monkeypatch.setattr(settings, "require_privileged_mfa", False)
    monkeypatch.setattr(
        settings, "credential_encryption_key", SecretStr(Fernet.generate_key().decode())
    )
    return current


def retention(engine, operator, reviewer, register):
    now = utcnow()
    with Session(engine) as db:
        db.add(
            DataPolicy(
                dataset="core.audit",
                purpose="fixture",
                lawful_basis="fixture",
                source="fixture",
                recipients=["admin"],
                retention_rule="fixture",
                retention_days=90,
                reviewed_by=operator,
            )
        )
        old, held = uuid4(), uuid4()
        for key in (old, held):
            db.add(
                AuditEvent(
                    id=key,
                    operation="updated",
                    event_code="user.updated",
                    entity_type="users",
                    created_at=now - timedelta(days=365),
                )
            )
        db.commit()
        approval = Approval(
            batch_id=uuid4(),
            database=engine.url.database,
            operator_id=operator,
            approver_id=reviewer,
            action="expire",
            as_of=now,
            policy_revision=audit_retention_preview(db, now)["policy_revision"],
            event_codes=["user.updated"],
            held_event_ids=[held],
            suspended=False,
        )
        with pytest.raises(ValueError, match="approval"):
            batch(db, approval.model_copy(update={"approver_id": operator}))
        proposal = batch(db, approval)
        register.write_text(json.dumps([proposal["planned_receipt_digest"]]))
        assert batch(db, approval, proposal["preview_revision"])["deleted"] == 1
        db.commit()
        verify_register(db, register)
        return old, held, inventory(db)


def prepare_roster(api, teacher, student, clients, variant):
    plan = setup_plan(api, teacher, student)
    publish(api, plan)
    organization = post(
        api,
        "registry/organizations",
        command(name="Testovací organizace", red_izo="987654321", founder="Test"),
    )
    institution = post(
        api,
        "registry/institutions",
        command(
            organization_id=organization["id"],
            name="Testovací škola",
            izo="123456789",
            kind="ss",
            activity_codes=["SS"],
        ),
    )
    identity = register(api, student)
    admission = dict(
        student_id=identity["id"],
        institution_id=institution["id"],
        event_type="started",
        field_code="7941K401",
        form_code="10",
        reason_code="A",
    )
    old = post(
        api,
        "registry/study-events",
        command(**admission, effective_on="2026-09-02", source_reference="fixture"),
    )
    post(
        api,
        "registry/study-events",
        command(
            **admission,
            effective_on="2026-09-01",
            corrects_event_id=old["id"],
            expected_corrected_revision=old["revision"],
            correction_reason="Datum",
        ),
    )
    preview_and_import(api, family_records())
    csv = dict(
        source="staff",
        record_type="person",
        delimiter="semicolon",
        columns={"external_id": "ID", "first_name": "Given", "last_name": "Family"},
        defaults={"role": "employee"},
    )
    header, line = (
        ("ID;Given;Family", "staff;Test;One")
        if variant == 1
        else ("Family;ID;Given", "Two;staff;Test")
    )

    def preview(value):
        return post(
            api,
            "school/imports/csv-previews",
            csv | dict(content=header + "\n" + value + "\n"),
        )

    bad = preview(line + "\n" + line)
    assert not bad["can_confirm"]
    path = "/api/v1/school/imports/" + bad["id"]
    assert (
        api.post(
            path + "/revoke", json=command(expected_revision=bad["revision"])
        ).status_code
        == 200
    )
    assert (
        api.post(
            path + "/confirm", json=command(expected_revision=bad["revision"])
        ).status_code
        == 409
    )
    people = []
    for _ in range(2):
        good = preview(line)
        saved = api.post(
            "/api/v1/school/imports/" + good["id"] + "/confirm",
            json=command(expected_revision=good["revision"]),
        )
        assert saved.status_code == 200
        people.append(saved.json()["records"][0]["person_id"])
    assert people[0] == people[1]
    target = next_year(api)
    newcomer = clients("student")
    first = post(api, "school/classes", dict(school_year_id=target["id"], name="1.C"))
    entry = post(
        api,
        "school/class-enrollments",
        dict(
            student_id=str(newcomer.actor_id),
            class_id=first["id"],
            valid_from="2027-09-01",
        ),
    )
    request = request_for(
        plan, target, copy_groups=True, copy_teaching_assignments=True
    )
    roll, competing = [
        post(api, "school/year-rollovers/previews", request) for _ in range(2)
    ]
    assert roll["id"] != competing["id"]
    path = "/api/v1/school/year-rollovers/"
    payload = command(expected_revision=roll["revision"])
    saved = api.post(path + roll["id"] + "/confirm", json=payload)
    assert saved.status_code == 200 and saved.json()["student_count"] == 1

    def verify_rollover():
        # Replay the winning command and retry the competing copy after recovery.
        assert (
            api.post(path + roll["id"] + "/confirm", json=payload).json()
            == saved.json()
        )
        blocked = api.post(
            path + competing["id"] + "/confirm",
            json=command(expected_revision=competing["revision"]),
        )
        assert blocked.status_code == 409
        assert blocked.json()["error"]["reason"] == "stale_rollover_preview"
        assert entry in api.get("/api/v1/school/class-enrollments").json()
        plans = api.get("/api/v1/timetable/teaching-plans").json()
        assert sum(row["school_year_id"] == target["id"] for row in plans) == 1

    verify_rollover()
    return plan["cls"]["id"], verify_rollover


def attach(engine, actor, identity, variant):
    content = f"school-{variant}".encode()
    file = MediaFile(
        uploaded_by=actor,
        storage_key=MediaStorage(settings.media_root).write(content),
        filename="fixture.txt",
        content_type="text/plain",
        size_bytes=len(content),
        sha256=sha256(content).hexdigest(),
        expires_at=utcnow() + timedelta(days=1),
    )
    with Session(engine) as db:
        db.add(file)
        db.flush()
        db.add(
            MediaLink(
                file_id=file.id,
                source_type="fixture",
                source_id=identity,
                created_by=actor,
            )
        )
        db.commit()


def portable(engine, path):
    with Session(engine) as db:
        export_school(db, path, include_attachments=True)
    with closing(sqlite3.connect(path.as_uri() + "?mode=ro", uri=True)) as copy:
        assert copy.execute("PRAGMA integrity_check").fetchone() == ("ok",)
        manifest = json.loads(
            copy.execute("SELECT document FROM manifest").fetchone()[0]
        )
        assert manifest["tables"]["attachment_contents"]["rows"] == 1
        return path


def archive(folder):
    # A new empty local repository with an independent, ephemeral key.
    env = {
        "PATH": os.environ["PATH"],
        "HOME": str(folder),
        "RESTIC_PASSWORD": secrets.token_urlsafe(32),
    }

    def run(*args):
        subprocess.run(
            ["restic", "--no-cache", "-r", str(folder / "repo"), *args],
            cwd=folder,
            env=env,
            check=True,
            stdout=subprocess.DEVNULL,
        )

    run("init")
    run("backup", "bundle")
    run("check", "--read-data")
    started = monotonic()
    run("restore", "latest", "--target", "recovery", "--verify")
    return started


@pytest.mark.parametrize("variant", [1, 2])
def test_restore(
    variant, source, engine, api, teacher, student, school_admin, clients, monkeypatch
):
    with TemporaryDirectory() as work, TestClient(main.app, headers=HEADERS) as other:
        root = Path(work)
        bundle = root / "bundle"
        bundle.mkdir()
        register = root / "receipts.json"
        monkeypatch.setattr(settings, "audit_receipts_file", register)
        monkeypatch.setattr(settings, "media_root", bundle / "media")
        key = root / "outside-backup.key"
        key.write_text(settings.credential_encryption_key.get_secret_value())
        reviewer = clients("admin", password=PASSWORD)
        enrollment = reviewer.post(AUTH + "mfa/enroll", json={"password": PASSWORD})
        assert enrollment.status_code == 200
        factor = pyotp.parse_uri(enrollment.json()["provisioning_uri"])
        role_path = f"/api/v1/accounts/{school_admin.actor_id}/roles"
        revision = school_admin.get(role_path).json()["revision"]
        choice = {"people": [{"person_id": str(uuid4()), "username": "demo-test"}]}
        assert login(other, "root", PASSWORD).status_code == 200
        removed = {
            "people.manage",
            "accounts.issue",
            "accounts.roles.assign",
            "profile.self.read",
            "profile.self.update",
        }
        expected = restrict(school_admin, removed)
        identity, verify_rollover = prepare_roster(
            api, teacher, student, clients, variant
        )
        attach(engine, teacher.actor_id, identity, variant)
        old, held, audit = retention(
            engine, school_admin.actor_id, reviewer.actor_id, register
        )
        before = portable(engine, root / "before.sqlite3")
        with Session(engine) as db:
            baseline = recovery_inventory(db)
            assert baseline["ok"]
        snapshot_started = monotonic()
        with (bundle / "backup.dump").open("wb") as target:
            subprocess.run(
                [
                    "docker",
                    "exec",
                    source[1],
                    "pg_dump",
                    "-Fc",
                    "-U",
                    "postgres",
                    "postgres",
                ],
                stdout=target,
                check=True,
            )
        engine.dispose()
        monkeypatch.setattr(settings, "credential_encryption_key", None)
        started = archive(root)
        recovered = root / "recovery" / "bundle"
        with postgres() as (target, name):
            with (recovered / "backup.dump").open("rb") as dump:
                subprocess.run(
                    [
                        "docker",
                        "exec",
                        "-i",
                        name,
                        "pg_restore",
                        "-U",
                        "postgres",
                        "--exit-on-error",
                        "-d",
                        "postgres",
                    ],
                    stdin=dump,
                    check=True,
                )
            monkeypatch.setattr(settings, "media_root", recovered / "media")
            monkeypatch.setattr(
                settings, "credential_encryption_key", SecretStr(key.read_text())
            )
            bind(monkeypatch, target)
            for _ in range(2):
                migrate(target)
            with Session(target) as db:
                restored = recovery_inventory(db)
                assert restored == baseline
                verify_register(db, register)
                assert inventory(db) == audit
                assert (
                    db.get(AuditEvent, old) is None
                    and db.get(AuditEvent, held) is not None
                )
            comparison = compare(before, portable(target, root / "after.sqlite3"))
            assert comparison["matches"], comparison
            seconds = round(monotonic() - started, 2)
            verify_rollover()
            for client in (school_admin, other):
                assert_restricted(client, expected, role_path, revision, choice)
            monkeypatch.setattr(settings, "require_privileged_mfa", True)
            assert school_admin.get(AUTH + "me").json()["mfa_setup_required"]
            setup = school_admin.post(AUTH + "mfa/enroll", json={"password": PASSWORD})
            assert setup.status_code == 200
            otp = pyotp.parse_uri(setup.json()["provisioning_uri"]).now()
            result = school_admin.post(
                AUTH + "mfa/confirm", json={"password": PASSWORD, "otp": otp}
            )
            assert result.status_code == 200
            for client in (school_admin, other):
                assert client.get(AUTH + "me").status_code == 401
            assert reviewer.get(AUTH + "me").status_code == 200
            assert (
                reviewer.post(
                    AUTH + "mfa/confirm",
                    json={"password": PASSWORD, "otp": factor.now()},
                ).status_code
                == 200
            )
            assert (
                school_admin.post(
                    AUTH + "login",
                    json=dict(
                        username="root",
                        password=PASSWORD,
                        recovery_code=result.json()["codes"][0],
                    ),
                ).status_code
                == 200
            )
            assert school_admin.get("/api/v1/people").status_code == 403
            print(
                json.dumps(
                    dict(
                        school=variant,
                        snapshot_age_seconds=round(started - snapshot_started, 2),
                        restore_and_compare_seconds=seconds,
                        verified_tables=len(restored["inventory"]["links"]),
                        export_tables=comparison["compared_tables"],
                        through_login_seconds=round(monotonic() - started, 2),
                    )
                ),
                flush=True,
            )
