"""Append-only owned upgrades after the original schema baseline."""

from sqlalchemy import Connection
from sqlmodel import SQLModel

from .schema import initialize


def school_workflows(connection: Connection) -> None:
    SQLModel.metadata.tables["school_import_identities"].create(
        connection, checkfirst=True
    )


def teacher_qualifications(connection: Connection) -> None:
    from sqlmodel import SQLModel

    SQLModel.metadata.tables["teacher_subject_qualifications"].create(
        connection, checkfirst=True
    )


def parent_access(connection: Connection) -> None:
    from datetime import date
    from uuid import NAMESPACE_URL, uuid5

    from sqlalchemy import select

    for name in ("student_access_contexts", "parent_access_grants"):
        SQLModel.metadata.tables[name].create(connection, checkfirst=True)
    grants = SQLModel.metadata.tables["parent_access_grants"]
    links = SQLModel.metadata.tables["parent_students"]
    for link in connection.execute(select(links)).mappings():
        identity = uuid5(
            NAMESPACE_URL, f"bod:legacy-parent:{link['parent_id']}:{link['student_id']}"
        )
        if connection.execute(
            select(grants.c.id).where(grants.c.id == identity)
        ).first():
            continue
        connection.execute(
            grants.insert().values(
                id=identity,
                parent_id=link["parent_id"],
                student_id=link["student_id"],
                relationship="unspecified",
                access_from=date.min,
                can_read=True,
                can_request_excuse=True,
                adult_consent=False,
                legacy=True,
                source="legacy_parent_students",
            )
        )


def qualification_intervals(connection: Connection) -> None:
    from bod_core.schema import exclusion
    from sqlalchemy import inspect, text

    primary = inspect(connection).get_pk_constraint("teacher_subject_qualifications")
    if set(primary["constrained_columns"]) != {
        "teacher_id",
        "subject_id",
        "valid_from",
    }:
        if not primary["name"]:
            raise RuntimeError("Primární klíč odbornosti nemá jméno.")
        name = connection.dialect.identifier_preparer.quote(primary["name"])
        connection.execute(
            text(f"ALTER TABLE teacher_subject_qualifications DROP CONSTRAINT {name}")
        )
        connection.execute(
            text(
                "ALTER TABLE teacher_subject_qualifications ADD PRIMARY KEY "
                "(teacher_id, subject_id, valid_from)"
            )
        )
    exclusion(
        connection,
        "teacher_subject_qualifications",
        "ex_teacher_qualification",
        "teacher_id WITH =, subject_id WITH =, "
        "daterange(valid_from, valid_to, '[)') WITH &&",
    )


UPGRADES = (
    initialize,
    school_workflows,
    teacher_qualifications,
    parent_access,
    qualification_intervals,
)
