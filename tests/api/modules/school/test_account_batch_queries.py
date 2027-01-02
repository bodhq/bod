"""Measure request-local SQL counts without logging any SQL text or parameters."""

from contextvars import ContextVar
from os import getenv
from time import perf_counter
from uuid import uuid4

from bod_core.people.models import Person
from bod_core.users.models import User
from bod_school.models import SchoolImportIdentity, SchoolPersonRole
from sqlalchemy import event
from sqlmodel import Session, select


def test_issuance_selects_are_independent_of_batch_size(engine, clerk):
    sizes = (1, 100, 500) if getenv("BOD_MEASURE_ISSUANCE") == "1" else (1, 4)
    url = "/api/v1/accounts/issue"
    active = ContextVar("account_request", default=False)
    counts = []

    def count(conn, cursor, statement, parameters, context, executemany):
        if active.get() and statement.lstrip().upper().startswith("SELECT"):
            counts[-1] += 1

    def request(path, payload):
        counts.append(0)
        scope = active.set(True)
        started = perf_counter()
        try:
            response = clerk.post(path, json=payload)
        finally:
            active.reset(scope)
        assert response.status_code == 200, response.text[:150]
        print(
            f"size={len(payload['people'])} path={path} selects={counts[-1]} "
            f"seconds={perf_counter() - started:.3f}"
        )
        return response.json()

    event.listen(engine, "before_cursor_execute", count)
    try:
        for size in sizes:
            people = [Person(first_name="Test", last_name="Žák") for _ in range(size)]
            choices = [
                dict(
                    person_id=str(person.id),
                    username=f"test-{size}-{i}",
                    role_codes=["student"],
                    delivery_method="handoff",
                )
                for i, person in enumerate(people)
            ]
            with Session(engine) as db:
                db.add_all(people)
                db.flush()
                for item in people:
                    db.add(SchoolPersonRole(person_id=item.id, role="student"))
                    db.add(
                        SchoolImportIdentity(
                            source="batch", external_id=str(item.id), person_id=item.id
                        )
                    )
                db.commit()
            body = dict(people=choices)
            if size == 1:
                assert clerk.post(url + "-preview", json=body).status_code == 200
            preview = request(url + "-preview", body)
            assert preview["confirmation_available"]
            command = body | dict(
                expected_revision=preview["revision"], command_id=str(uuid4())
            )
            result = request(url, command)
            assert len({row["invitation_id"] for row in result["people"]}) == size
            assert clerk.post(url, json=command).json() == result
            with Session(engine) as db:
                linked = db.exec(
                    select(SchoolImportIdentity, User).join(
                        User, SchoolImportIdentity.user_id == User.id
                    )
                ).all()
                assert len(linked) == sum(s for s in sizes if s <= size)
                assert all(
                    item.person_id == user.person_id
                    and user.avatar_url
                    and user.activation_pending
                    and not user.is_active
                    for item, user in linked
                )
                assert len({user.hashed_password for _, user in linked}) == len(linked)
    finally:
        event.remove(engine, "before_cursor_execute", count)
    assert len(set(counts[::2])) == len(set(counts[1::2])) == 1
