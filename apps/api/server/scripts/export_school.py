"""Portable, allowlisted school records for an offline administrator.

Run against an isolated PostgreSQL copy. The SQLite file contains personal data
and must stay in the school's protected storage. It cannot restore an installation.
"""

import argparse
import json
import os
from pathlib import Path
from tempfile import TemporaryDirectory
from typing import Any

from bod_core.config import settings
from bod_core.database import engine
from bod_core.migrations import module_upgrades
from bod_core.modules import installed
from bod_core.users.models import utcnow
from fastapi.encoders import jsonable_encoder
from sqlalchemy import (
    Column,
    Connection,
    MetaData,
    Table,
    Text,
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
    query = select(*(source.c[field] for field in fields)).order_by(*source.primary_key)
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


def export_school(db: Session, destination: Path) -> None:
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
                manifest = {
                    "format": "bod-school-1",
                    "generated_at": utcnow().isoformat(),
                    "api_version": settings.version,
                    "schema_revisions": revisions,
                    "active_modules": sorted(installed),
                    "tables": tables,
                    "excluded_tables": sorted(available - included),
                    "attachments": "metadata_and_links_only",
                    "values": "UTF-8, ISO 8601 dates, JSON arrays/booleans, SQL NULL",
                    "exceptions": [
                        "Credentials, sessions and file contents omitted.",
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
    args = parser.parse_args()
    with Session(engine) as db:
        export_school(db, args.destination)


if __name__ == "__main__":
    main()
