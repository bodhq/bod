"""Portable, allowlisted school records for an offline administrator.

Run against an isolated PostgreSQL copy. The SQLite file contains personal data
and must stay in the school's protected storage. It cannot restore an installation.
"""

import argparse
import hashlib
import json
import os
import stat
from pathlib import Path
from tempfile import TemporaryDirectory
from typing import Any

from bod_core.config import settings
from bod_core.database import engine
from bod_core.media.formats import MAX_FILE_BYTES
from bod_core.media.storage import MediaStorage
from bod_core.migrations import module_upgrades
from bod_core.modules import installed
from bod_core.users.models import utcnow
from fastapi.encoders import jsonable_encoder
from sqlalchemy import (
    Column,
    ColumnElement,
    Connection,
    LargeBinary,
    MetaData,
    Table,
    Text,
    case,
    create_engine,
    inspect,
    select,
    text,
)
from sqlalchemy.engine import URL
from sqlmodel import Session, SQLModel

# Adding a column to the server must never silently widen this export.
FIELDS = {
    "persons": (
        "id record_code first_name last_name display_name is_active redirected_to_id"
    ),
    "users": "id person_id username is_active activation_pending",
    "roles": "code name",
    "permissions": "code description",
    "user_roles": "user_id role_code",
    "role_permissions": "role_code permission_code",
    "role_school_scopes": "role_code school_role_code",
    "school_person_roles": "person_id role",
    "school_import_identities": "source external_id person_id user_id",
    "school_years": "id name starts_on ends_on",
    "classes": "id school_year_id grade_level name class_teacher_id",
    "study_fields": "id code name is_active",
    "specializations": "id code name study_field_id is_active",
    "class_enrollments": (
        "id student_id registry_student_id class_id valid_from valid_to "
        "study_field_id specialization_id"
    ),
    "retired_class_enrollments": (
        "id enrollment_id student_id class_id effective_on retired_by retired_at"
    ),
    "retired_group_memberships": (
        "id membership_id student_id group_id effective_on retired_by retired_at"
    ),
    "parent_students": "parent_id student_id",
    "parent_access_grants": (
        "id parent_id student_id school_year_id relationship access_from access_until "
        "record_from record_to can_read can_request_excuse adult_consent revoked_at"
    ),
    "registry_students": "id person_id linked_user_id first_name last_name",
    "registry_organizations": "id name red_izo",
    "registry_institutions": "id organization_id name izo kind activity_codes",
    "registry_study_events": (
        "id student_id institution_id event_type effective_on reason_code field_code "
        "form_code source_reference corrects_event_id correction_reason recorded_by "
        "recorded_at"
    ),
    "teaching_groups": "id school_year_id name membership_mode source_class_id",
    "teaching_group_memberships": (
        "id group_id student_id registry_student_id valid_from valid_to origin"
    ),
    "subjects": "id code name",
    "rooms": "id code name capacity is_active",
    "teaching_plans": "id school_year_id name cycle_anchor_monday timezone frozen_at",
    "teaching_assignments": "id teaching_plan_id group_id subject_id teacher_id",
    "teaching_cycle_weeks": "id teaching_plan_id position code name",
    "teaching_cycle_steps": "id teaching_plan_id position cycle_week_id duration_weeks",
    "teaching_assignment_weeks": "teaching_assignment_id cycle_week_id periods",
    "teaching_blocks": "id cycle_week_id name",
    "teaching_block_members": "block_id teaching_assignment_id cycle_week_id",
    "teaching_plan_calendar_weeks": (
        "teaching_plan_id week_starts_on cycle_week_id is_override"
    ),
    "teaching_plan_calendar_days": (
        "teaching_plan_id calendar_date is_teaching_day reason calendar_batch_id"
    ),
    "time_grids": "id name",
    "time_slots": "id time_grid_id position start_time end_time",
    "timetable_versions": (
        "id teaching_plan_id time_grid_id name status based_on_version_id "
        "valid_from valid_to published_at is_fully_replaced"
    ),
    "timetable_entries": (
        "id timetable_version_id teaching_assignment_id cycle_week_id day_of_week "
        "time_slot_id room_id is_locked"
    ),
    "lesson_occurrences": "id timetable_entry_id scheduled_date",
    "lesson_changes": (
        "id lesson_occurrence_id change_type replacement_teacher_id room_changed "
        "replacement_room_id replacement_date replacement_time_slot_id"
    ),
    "school_events": (
        "id organizer_id starts_at ends_at all_day timezone status "
        "created_at updated_at"
    ),
    "school_event_series": (
        "id event_id starts_at ends_at timezone repeat_count status excluded_dates "
        "created_by created_at updated_at"
    ),
    "school_event_occurrences": (
        "id event_id series_id series_position is_exception starts_at ends_at status "
        "created_by created_at updated_at"
    ),
    "timetable_calendar_impacts": (
        "id event_id occurrence_id status created_by created_at reverted_by reverted_at"
    ),
    "timetable_extra_lesson_decisions": (
        "id extra_lesson_id actor_id decision created_at"
    ),
    "timetable_extra_lessons": (
        "id school_year_id group_id subject_id teacher_id room_id starts_at ends_at "
        "status created_by created_at decided_by decided_at"
    ),
    "classbook_entries": (
        "id lesson_occurrence_id extra_lesson_id group_id subject_id actual_teacher_id "
        "actual_room_id starts_at ends_at status signed_by signed_at "
        "created_at updated_at"
    ),
    "classbook_participants": "classbook_entry_id student_id",
    "attendance_records": (
        "id classbook_entry_id student_id status late_minutes missed_minutes "
        "is_excused recorded_by recorded_at updated_at"
    ),
    "media_files": "id filename content_type size_bytes sha256 expires_at",
    "media_links": "id file_id source_type source_id",
}


def value(item: Any) -> str | None:
    if item is None or isinstance(item, str):
        return item
    encoded = jsonable_encoder(item)
    return encoded if isinstance(encoded, str) else json.dumps(encoded, sort_keys=True)


def copy_table(db: Session, target: Connection, name: str) -> dict[str, Any]:
    source = SQLModel.metadata.tables[name]
    fields = FIELDS[name].split()
    keys = [column.name for column in source.primary_key]
    if not keys or not set(keys).issubset(fields):
        raise ValueError(f"V exportu chybí klíč tabulky {name}.")
    table = Table(
        name,
        MetaData(),
        *(Column(field, Text, primary_key=field in keys) for field in fields),
    )
    table.create(target)
    columns: dict[str, ColumnElement[Any]] = {
        field: source.c[field] for field in fields
    }
    if name == "media_files":
        links = SQLModel.metadata.tables["media_links"].c
        linked = select(links.file_id).where(links.file_id == source.c.id).exists()
        columns["filename"] = case((linked, source.c.filename)).label("filename")
    query = select(*columns.values()).order_by(*source.primary_key)
    count = 0
    for part in (
        db.execute(query.execution_options(yield_per=500)).mappings().partitions(500)
    ):
        rows = [{field: value(row[field]) for field in fields} for row in part]
        target.execute(table.insert(), rows)
        count += len(rows)
    return {
        "rows": count,
        "primary_key": keys,
        "fields": fields,
        "references": {
            key.parent.name: key.target_fullname
            for key in source.foreign_keys
            if key.parent.name in fields
        },
    }


def copy_impact_lessons(db: Session, target: Connection) -> dict[str, Any]:
    """Retain the affected records even when undo has deleted a lesson change."""
    impacts = SQLModel.metadata.tables["timetable_calendar_impacts"].c
    keys = ["impact_id", "position"]
    fields = [*keys, "lesson_occurrence_id", "extra_lesson_id"]
    table = Table(
        "calendar_impact_lessons",
        MetaData(),
        *(Column(field, Text, primary_key=field in keys) for field in fields),
    )
    table.create(target)
    count = 0
    references = {"lesson": "lesson_occurrence_id", "extra_lesson": "extra_lesson_id"}
    query = select(impacts.id, impacts.changes).order_by(impacts.id)
    for identity, changes in db.execute(query.execution_options(yield_per=100)):
        rows = []
        for position, change in enumerate(changes):
            row: dict[str, str | None] = dict.fromkeys(fields)
            row["impact_id"] = str(identity)
            row["position"] = str(position)
            row[references[change["kind"]]] = str(change["record_id"])
            rows.append(row)
        if rows:
            target.execute(table.insert(), rows)
            count += len(rows)
    return {
        "rows": count,
        "primary_key": keys,
        "fields": fields,
        "source_table": "timetable_calendar_impacts",
        "references": {
            "impact_id": "timetable_calendar_impacts.id",
            "lesson_occurrence_id": "lesson_occurrences.id",
            "extra_lesson_id": "timetable_extra_lessons.id",
        },
    }


def copy_calendar_history(db: Session, target: Connection) -> dict[str, Any]:
    """Project day provenance without exporting unrelated command payloads."""
    commands = SQLModel.metadata.tables["timetable_commands"].c
    operations = ["calendar.days_off", "calendar.days_off_undo"]
    query = (
        select(commands.actor_id, commands.response)
        .where(commands.operation.in_(operations))
        .order_by(commands.created_at, commands.actor_id, commands.command_id)
    )
    keys = ["batch_id", "operation", "calendar_date"]
    period_fields = [
        "kind",
        "source",
        "version",
        "proposal_id",
        "region",
        "reason",
        "starts_on",
        "ends_on",
    ]
    fields = [
        *keys,
        "teaching_plan_id",
        "actor_id",
        "recorded_at",
        "from_catalog",
        *period_fields,
    ]
    history = Table(
        "calendar_batch_history",
        MetaData(),
        *(Column(field, Text, primary_key=field in keys) for field in fields),
    )
    history.create(target)
    count = 0
    for actor, batch in db.execute(query.execution_options(yield_per=100)):
        rows = [
            {
                "batch_id": batch["batch_id"],
                "operation": batch["operation"],
                "teaching_plan_id": batch["teaching_plan_id"],
                "actor_id": str(actor),
                "recorded_at": batch["recorded_at"],
                "calendar_date": day["calendar_date"],
                "from_catalog": value(day.get("from_catalog", False)),
                **{field: day["period"].get(field) for field in period_fields},
            }
            for day in batch["days"]
        ]
        if rows:
            target.execute(history.insert(), rows)
            count += len(rows)
    return {
        "rows": count,
        "primary_key": keys,
        "fields": fields,
        "references": {"actor_id": "users.id", "teaching_plan_id": "teaching_plans.id"},
        "source_table": "timetable_commands",
        "source_operations": operations,
    }


def copy_attachments(db: Session, target: Connection) -> dict[str, Any]:
    """Only materialize linked files, once each, from the same offline snapshot."""
    files = SQLModel.metadata.tables["media_files"].c
    links = SQLModel.metadata.tables["media_links"].c
    query = (
        select(files.id, files.storage_key, files.size_bytes, files.sha256)
        .where(select(links.file_id).where(links.file_id == files.id).exists())
        .order_by(files.id)
    )
    table = Table(
        "attachment_contents",
        MetaData(),
        Column("file_id", Text, primary_key=True),
        Column("content", LargeBinary, nullable=False),
    )
    table.create(target)
    storage = MediaStorage(settings.media_root)
    count = 0
    for row in db.execute(query.execution_options(yield_per=100)):
        path = storage.path(row.storage_key)
        with os.fdopen(
            os.open(path, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK), "rb"
        ) as stream:
            info = os.fstat(stream.fileno())
            if (
                not stat.S_ISREG(info.st_mode)
                or info.st_size != row.size_bytes
                or not 0 < row.size_bytes <= MAX_FILE_BYTES
            ):
                raise ValueError("Příloha nemá očekávaný typ nebo velikost.")
            content = stream.read(row.size_bytes + 1)
        if (
            len(content) != row.size_bytes
            or hashlib.sha256(content).hexdigest() != row.sha256
        ):
            raise ValueError("Obsah přílohy neodpovídá evidenci.")
        target.execute(table.insert(), {"file_id": str(row.id), "content": content})
        count += 1
    return {
        "rows": count,
        "primary_key": ["file_id"],
        "fields": ["file_id", "content"],
        "references": {"file_id": "media_files.id"},
    }


def export_school(
    db: Session, destination: Path, *, include_attachments: bool = False
) -> None:
    db.execute(text("SET TRANSACTION ISOLATION LEVEL REPEATABLE READ, READ ONLY"))
    db.execute(text("SET LOCAL TIME ZONE 'UTC'"))
    revisions = dict(
        db.execute(text("SELECT module, revision FROM bod_modules")).tuples().all()
    )
    for module in ("core", *installed):
        if revisions.get(module) != 1 + len(module_upgrades(module)):
            raise ValueError("Před exportem ověřte migrace.")
    available = set(inspect(db.connection()).get_table_names())
    included = set(FIELDS) & SQLModel.metadata.tables.keys()
    if not included <= available:
        raise ValueError("Chybí očekávaná tabulka.")
    # Publish only a complete file and never overwrite an earlier handoff.
    with TemporaryDirectory(dir=destination.parent) as folder:
        path = Path(folder) / "school.sqlite3"
        path.touch(mode=0o600)
        output = create_engine(
            URL.create("sqlite", database=str(path)), hide_parameters=True
        )
        try:
            with output.begin() as target:
                tables = {
                    name: copy_table(db, target, name) for name in sorted(included)
                }
                if "teaching_plan_calendar_days" in included:
                    tables["calendar_batch_history"] = copy_calendar_history(db, target)
                if "timetable_calendar_impacts" in included:
                    tables["calendar_impact_lessons"] = copy_impact_lessons(db, target)
                    refs = tables["timetable_calendar_impacts"]["references"]
                    if "school_events" in included:
                        refs.update(
                            event_id="school_events.id",
                            occurrence_id="school_event_occurrences.id",
                        )
                if include_attachments:
                    tables["attachment_contents"] = copy_attachments(db, target)
                manifest = {
                    "format": "bod-school-1",
                    "generated_at": utcnow().isoformat(),
                    "api_version": settings.version,
                    "schema_revisions": revisions,
                    "active_modules": sorted(installed),
                    "tables": tables,
                    "excluded_tables": sorted(available - included),
                    "attachments": "linked_files"
                    if include_attachments
                    else "metadata_and_links_only",
                    "values": "UTF-8, ISO 8601 dates, JSON arrays/booleans, SQL NULL",
                    "exceptions": [
                        "Credentials and sessions omitted.",
                        "Event text, recipients, decision notes and raw change "
                        "snapshots omitted.",
                        "Unlinked file names omitted.",
                        "Classbook notes, topics, absence reasons and raw retirement "
                        "snapshots omitted.",
                        "Unlinked file contents omitted."
                        if include_attachments
                        else "File contents omitted.",
                        "Media links may reference modules outside this extract.",
                        "Role and grant records do not authorize a target.",
                    ],
                }
                target.execute(text("CREATE TABLE manifest (document TEXT NOT NULL)"))
                target.execute(
                    text("INSERT INTO manifest VALUES (:document)"),
                    {"document": json.dumps(manifest, sort_keys=True)},
                )
        finally:
            output.dispose()
        os.link(path, destination)


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("destination", type=Path)
    parser.add_argument(
        "--include-attachments",
        action="store_true",
        help="Přenést i ověřený obsah příloh s evidovanou vazbou.",
    )
    args = parser.parse_args()
    with Session(engine) as db:
        export_school(
            db, args.destination, include_attachments=args.include_attachments
        )


if __name__ == "__main__":
    main()
