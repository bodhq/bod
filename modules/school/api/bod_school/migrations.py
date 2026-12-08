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


UPGRADES = (initialize, school_workflows, teacher_qualifications, parent_access)
