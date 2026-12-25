"""Shared setup helpers for API tests."""

from uuid import uuid4

from bod_school.models import RoleSchoolScope
from sqlmodel import Session

from tests.api.support.http import post


def scoped_client(clients, engine, code, scope, permissions):
    actor = clients(code, permissions)
    with Session(engine) as db:
        db.add(RoleSchoolScope(role_code=code, school_role_code=scope))
        db.commit()
    return actor


def grant_read(api, parent, student, *, access_until=None, record_to=None):
    parent_id, student_id = str(parent.actor_id), str(student.actor_id)
    path = "school/parent-access-grants"
    revision = api.get(f"/api/v1/{path}/context/{parent_id}/{student_id}").json()[
        "revision"
    ]
    return post(
        api,
        path,
        dict(
            parent_id=parent_id,
            student_id=student_id,
            relationship="parent",
            access_from="2025-01-01",
            can_read=True,
            access_until=access_until,
            record_to=record_to,
            source="school",
            command_id=str(uuid4()),
            expected_revision=revision,
        ),
    )
