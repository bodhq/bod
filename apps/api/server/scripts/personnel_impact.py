"""Read-only, installation-wide planning figures for the first personnel import."""

import argparse
import json
from datetime import date
from typing import Any

from bod_core.database import engine
from sqlalchemy import select, text
from sqlalchemy.exc import SQLAlchemyError
from sqlmodel import Session, SQLModel


def impact(
    db: Session, as_of: date, minutes_per_review: int | None = None
) -> dict[str, Any]:
    if minutes_per_review is not None and minutes_per_review < 0:
        raise ValueError("Invalid review time")
    tables = SQLModel.metadata.tables
    people = tables["persons"].c
    roles = tables["school_person_roles"].c
    users = tables["users"].c
    jobs = tables["school_employments"]
    newer = jobs.alias("newer")
    staff = db.execute(
        select(people.id, users.id)
        .select_from(tables["persons"])
        .join(tables["school_person_roles"], roles.person_id == people.id)
        .outerjoin(tables["users"], users.person_id == people.id)
        .where(
            roles.role == "teacher", people.is_active, people.redirected_to_id.is_(None)
        )
    ).all()
    teachers = {person for person, _ in staff}
    current = db.execute(
        select(jobs.c.person_id, jobs.c.teaching_periods).where(
            jobs.c.valid_from <= as_of,
            jobs.c.valid_to.is_(None) | (jobs.c.valid_to > as_of),
            ~select(newer.c.id).where(newer.c.corrects_id == jobs.c.id).exists(),
        )
    ).all()
    covered = {person for person, _ in current} & teachers
    capacity = {person for person, hours in current if hours > 0} & teachers
    review = len(teachers - covered)
    return {
        "as_of": as_of.isoformat(),
        "active_teachers": len(teachers),
        "teachers_without_account": sum(account is None for _, account in staff),
        "teachers_with_current_employment": len(covered),
        "teachers_without_current_employment": review,
        "employed_teachers_without_teaching_periods": len(covered - capacity),
        "current_relationships": len(current),
        "minutes_per_review": minutes_per_review,
        "estimated_minutes_for_unmatched_teachers": None
        if minutes_per_review is None
        else review * minutes_per_review,
    }


def main() -> None:
    parser = argparse.ArgumentParser(
        description="Souhrn migrace personalistiky za celou instalaci."
    )
    parser.add_argument("--as-of", type=date.fromisoformat, required=True)
    parser.add_argument("--minutes-per-review", type=int)
    args = parser.parse_args()
    if args.minutes_per_review is not None and args.minutes_per_review < 0:
        parser.error("Doba kontroly nesmí být záporná.")
    try:
        with Session(engine) as db:
            db.execute(
                text("SET TRANSACTION ISOLATION LEVEL REPEATABLE READ, READ ONLY")
            )
            result = impact(db, args.as_of, args.minutes_per_review)
    except (KeyError, SQLAlchemyError):
        parser.exit(1, "Zkontrolujte připojení a migraci modulu Škola.\n")
    print(json.dumps(result, sort_keys=True))


if __name__ == "__main__":
    main()
