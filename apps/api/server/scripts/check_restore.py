import argparse
import hashlib
import json
from datetime import datetime
from pathlib import Path
from typing import Any

from bod_core.config import settings
from bod_core.database import engine
from bod_core.exceptions import AppException
from bod_core.media.storage import MediaStorage
from bod_core.migrations import module_upgrades
from bod_core.modules import definitions, installed
from bod_core.operations.service import digest
from bod_core.users.avatar_storage import LocalAvatarStorage
from bod_core.users.models import utcnow
from pydantic import AwareDatetime, BaseModel, ConfigDict, Field
from sqlalchemy import func, inspect, select, text
from sqlalchemy.exc import SQLAlchemyError
from sqlmodel import Session, SQLModel

from server.audit_receipts import verify_register

# ke kazde vazbe zahrneme i primarni klic, do vystupu jde jen souhrn za tabulku
LINKS = {
    "audit_events": (
        "actor_user_id actor_role_code operation event_code entity_type "
        "entity_id before_data after_data created_at"
    ),
    "data_policies": (
        "purpose lawful_basis source recipients retention_days retention_rule "
        "reviewed_by reviewed_at"
    ),
    "persons": "redirected_to_id is_active",
    "users": (
        "person_id is_active activation_pending must_change_password "
        "avatar_kind avatar_url avatar_style_version"
    ),
    "user_roles": "",
    "role_permissions": "",
    "school_person_roles": "",
    "role_school_scopes": "school_role_code",
    "school_import_identities": "person_id user_id",
    "registry_students": "person_id linked_user_id",
    "class_enrollments": "student_id class_id valid_from valid_to",
    "teaching_group_memberships": "student_id group_id valid_from valid_to",
    "parent_students": "",
    "student_access_contexts": "adulthood_on",
    "parent_access_grants": (
        "parent_id student_id school_year_id access_from access_until record_from "
        "record_to can_read can_request_excuse adult_consent relationship revoked_at"
    ),
    "timetable_read_grants": (
        "user_id group_id valid_from valid_to starts_at ends_at revoked_at"
    ),
    "classbook_teacher_delegations": (
        "class_id delegate_id starts_at ends_at can_decide can_view_reason revoked_at"
    ),
    "timetable_calendar_subscriptions": "owner_id student_id role_code revoked_at",
    "timetable_lesson_change_history": (
        "lesson_occurrence_id changed_at previous_teacher_id next_teacher_id "
        "previous_date previous_time_slot_id cancelled"
    ),
    "timetable_calendar_archives": "cutoff previous_end",
    "media_links": "file_id source_type source_id",
    "media_files": "uploaded_by size_bytes sha256",
}


def link_fingerprints(db: Session) -> dict[str, str]:
    result = {}
    # Include the entire history and encrypted report payload, not just row counts.
    links = dict(LINKS)
    links.update(dict.fromkeys(definitions.get("grading", {}).get("tables", ()), "*"))
    for name in SQLModel.metadata.tables:
        if name.startswith(("registry_", "calendar_", "timetable_")) or name in {
            "school_events",
            "school_event_series",
            "school_event_occurrences",
            "reservation_series",
            "resource_reservations",
            "attendance_records",
            "classbook_participants",
            "classbook_period_snapshots",
            "absence_excuse_items",
            "absence_excuse_requests",
            "assignment_submissions",
            "assignment_attempts",
            "assignment_versions",
            "submission_revisions",
            "school_assignments",
            "retired_class_enrollments",
            "retired_group_memberships",
            "school_workplaces",
            "school_employments",
            "lesson_changes",
            "lesson_occurrences",
            "timetable_versions",
            "classbook_entries",
            "class_enrollments",
            "teaching_plan_calendar_days",
            "teaching_group_memberships",
            "media_files",
            "media_links",
            "messages",
        }:
            links[name] = "*"
    for name, fields in links.items():
        table = SQLModel.metadata.tables.get(name)
        if table is None:
            continue
        keys = list(table.primary_key.columns)
        query = (
            select(table)
            if fields == "*"
            else select(*keys, *(table.c[key] for key in fields.split()))
        ).order_by(*keys)
        summary = hashlib.sha256()
        for row in db.execute(query.execution_options(yield_per=500)):
            summary.update(digest(tuple(row)).encode("ascii"))
        result[name] = summary.hexdigest()
    return result


def file_hash(path: Path) -> str:
    if path.is_symlink() or not path.is_file() or path.stat().st_size == 0:
        raise OSError
    with path.open("rb") as stream:
        return hashlib.file_digest(stream, "sha256").hexdigest()


def media_status(db: Session) -> dict[str, Any]:
    storage = MediaStorage(settings.media_root)
    avatars = LocalAvatarStorage(settings.media_root)
    files = SQLModel.metadata.tables["media_files"].c
    users = SQLModel.metadata.tables["users"].c
    unavailable = damaged = missing_photos = 0
    photos = hashlib.sha256()
    attachments = select(files.storage_key, files.size_bytes, files.sha256)
    for row in db.execute(attachments.execution_options(yield_per=500)):
        try:
            path = storage.path(row.storage_key)
            if path.stat().st_size != row.size_bytes or file_hash(path) != row.sha256:
                damaged += 1
        except (AppException, OSError):
            unavailable += 1

    # generovane obrazky mohou vzniknout az pri prvnim cteni
    uploaded = (
        select(users.id, users.avatar_url)
        .where(users.avatar_kind == "uploaded")
        .order_by(users.id)
    )
    for row in db.execute(uploaded.execution_options(yield_per=500)):
        try:
            key = avatars.key_from_url(row.id, row.avatar_url or "")
            checksum = file_hash(avatars.path(key))
            photos.update(digest([row.id, checksum]).encode("ascii"))
        except (AppException, OSError):
            missing_photos += 1
    return {
        "unavailable_attachments": unavailable,
        "damaged_attachments": damaged,
        "unavailable_uploaded_avatars": missing_photos,
        "uploaded_avatars_sha256": photos.hexdigest(),
    }


def inventory(db: Session) -> dict[str, Any]:
    db.execute(text("SET TRANSACTION ISOLATION LEVEL REPEATABLE READ, READ ONLY"))
    return snapshot(db)


def snapshot(db: Session) -> dict[str, Any]:
    db.execute(text("SET LOCAL TIME ZONE 'UTC'"))
    tables = SQLModel.metadata.tables
    missing = (set(tables) | {"bod_modules"}) - set(
        inspect(db.connection()).get_table_names()
    )
    if missing:
        return {"ok": False, "missing_tables": sorted(missing)}
    revisions = dict(
        db.execute(text("SELECT module, revision FROM bod_modules")).tuples().all()
    )
    expected = {name: 1 + len(module_upgrades(name)) for name in ("core", *installed)}
    if any(revisions.get(name) != number for name, number in expected.items()):
        return {"ok": False, "expected": expected, "revisions": revisions}
    counts = {
        name: db.scalar(select(func.count()).select_from(table))
        for name, table in tables.items()
    }
    last_event = db.scalar(select(func.max(tables["audit_events"].c.created_at)))
    media = media_status(db)
    return {
        "ok": not any(
            media[key]
            for key in (
                "unavailable_attachments",
                "damaged_attachments",
                "unavailable_uploaded_avatars",
            )
        ),
        "inventory": {
            "format": 2,
            "core_version": settings.version,
            "active_modules": sorted(installed),
            "revisions": revisions,
            "counts": counts,
            "last_audit_at": last_event.isoformat() if last_event else None,
            "links": link_fingerprints(db),
            "media": media,
        },
    }


class RecoveryDrill(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)
    recovery_point_at: AwareDatetime
    incident_at: AwareDatetime
    rpo_seconds: int | None = Field(default=None, ge=0)
    rto_seconds: int | None = Field(default=None, ge=0)


def assess_recovery(
    drill: RecoveryDrill,
    baseline: dict[str, Any],
    started: datetime,
    finished: datetime,
) -> dict[str, Any]:
    # The source was frozen before its inventory and remained offline through
    # the backup. Never infer the restore point from the last audit event.
    captured = datetime.fromisoformat(baseline["finished_at"])
    if not (
        captured <= drill.recovery_point_at <= drill.incident_at <= started <= finished
    ):
        raise ValueError("Časy zkoušky na sebe nenavazují.")
    age = (drill.incident_at - drill.recovery_point_at).total_seconds()
    elapsed = (finished - drill.incident_at).total_seconds()
    return {
        **drill.model_dump(mode="json"),
        "recovery_point_age_seconds": age,
        "seconds_to_verified_inventory": elapsed,
        "within_rpo": age <= drill.rpo_seconds
        if drill.rpo_seconds is not None
        else None,
        "inventory_within_rto": (
            elapsed <= drill.rto_seconds if drill.rto_seconds is not None else None
        ),
        "service_availability_verified": False,
    }


def main() -> None:
    parser = argparse.ArgumentParser(
        description="Porovná databázi a soubory v odstavené instalaci bez zápisu."
    )
    parser.add_argument("--compare", type=Path, help="Původní výstup ve formátu JSON.")
    parser.add_argument(
        "--required-receipts",
        type=Path,
        help="Nezávislý registr otisků dokončených údržeb auditu (pole JSON).",
    )
    parser.add_argument(
        "--recovery-drill",
        type=Path,
        help="Časy zkoušky obnovy a volitelné cíle RPO a RTO v JSON.",
    )
    args = parser.parse_args()
    drill = None
    if args.recovery_drill:
        if not args.compare:
            parser.error("Zkouška obnovy vyžaduje původní protokol --compare.")
        try:
            drill = RecoveryDrill.model_validate_json(args.recovery_drill.read_bytes())
        except (OSError, ValueError):
            parser.error("Neplatné podklady pro zkoušku obnovy.")
    started = utcnow()
    try:
        with Session(engine) as db:
            report = inventory(db)
            if "inventory" in report:
                try:
                    verify_register(
                        db, settings.audit_receipts_file or args.required_receipts
                    )
                    if settings.audit_receipts_file and args.required_receipts:
                        verify_register(db, args.required_receipts)
                except ValueError:
                    report.update(ok=False, reason="audit_maintenance_missing")
    except (SQLAlchemyError, OSError, ValueError):
        report = {"ok": False, "reason": "database_check_failed"}
    if args.compare and "inventory" in report:
        try:
            baseline = json.loads(args.compare.read_text(encoding="utf-8"))
            if (
                not isinstance(baseline, dict)
                or baseline.get("ok") is not True
                or not isinstance(baseline.get("inventory"), dict)
                or baseline["inventory"].get("format") != 2
            ):
                raise ValueError
        except (OSError, ValueError):
            parser.error(
                "Je potřeba úspěšný protokol ve formátu 2. "
                "Zkontrolujte zdroj a kopii stejnou verzí nástroje."
            )
        before = baseline["inventory"]
        current = report["inventory"]
        missing = object()
        changed = sorted(
            name
            for name in current.keys() | before.keys()
            if before.get(name, missing) != current.get(name, missing)
        )
        report["changed_sections"] = changed
        for section in ("counts", "links"):
            previous = before.get(section)
            if isinstance(previous, dict):
                report[f"changed_{section}"] = sorted(
                    name
                    for name in current[section].keys() | previous.keys()
                    if previous.get(name) != current[section].get(name)
                )
        report["ok"] = report["ok"] and not changed
        if drill and report["ok"]:
            try:
                metrics = assess_recovery(drill, baseline, started, utcnow())
            except (KeyError, TypeError, ValueError):
                parser.error("Zkontrolujte pořadí časů a časová pásma zkoušky.")
            report["recovery_drill"] = metrics
            if (
                metrics["within_rpo"] is False
                or metrics["inventory_within_rto"] is False
            ):
                report.update(ok=False, reason="recovery_target_exceeded")
    report["started_at"] = started.isoformat()
    report["finished_at"] = utcnow().isoformat()
    print(json.dumps(report, ensure_ascii=False, sort_keys=True, indent=2))
    raise SystemExit(0 if report["ok"] else 1)


if __name__ == "__main__":
    main()
