from collections.abc import Callable

from sqlalchemy.engine import Connection
from sqlmodel import SQLModel


def event_registration(connection: Connection) -> None:
    for name in ("event_registration_settings", "event_registrations"):
        SQLModel.metadata.tables[name].create(connection, checkfirst=True)


def event_occurrences(connection: Connection) -> None:
    SQLModel.metadata.tables["school_event_series"].create(connection, checkfirst=True)
    SQLModel.metadata.tables["school_event_occurrences"].create(
        connection, checkfirst=True
    )
    from sqlalchemy import text

    connection.execute(
        text(
            "ALTER TABLE school_event_series ADD COLUMN IF NOT EXISTS "
            "status varchar NOT NULL DEFAULT 'active'"
        )
    )
    connection.execute(
        text(
            "ALTER TABLE school_event_occurrences ADD COLUMN IF NOT EXISTS "
            "series_id uuid REFERENCES school_event_series(id)"
        )
    )
    connection.execute(
        text(
            "ALTER TABLE school_event_occurrences ADD COLUMN IF NOT EXISTS "
            "series_position integer"
        )
    )
    connection.execute(
        text(
            "ALTER TABLE school_event_occurrences ADD COLUMN IF NOT EXISTS "
            "is_exception boolean NOT NULL DEFAULT false"
        )
    )
    connection.execute(
        text(
            "CREATE UNIQUE INDEX IF NOT EXISTS uq_school_event_series_position "
            "ON school_event_occurrences (series_id, series_position) "
            "WHERE series_id IS NOT NULL"
        )
    )
    connection.execute(
        text(
            "ALTER TABLE school_event_occurrences DROP CONSTRAINT IF EXISTS "
            "calendar_occurrence_series_identity"
        )
    )
    connection.execute(
        text(
            "ALTER TABLE school_event_occurrences ADD CONSTRAINT "
            "calendar_occurrence_series_identity CHECK "
            "((series_id IS NULL AND series_position IS NULL) OR "
            "(series_id IS NOT NULL AND series_position IS NOT NULL "
            "AND series_position >= 0))"
        )
    )
    connection.execute(
        text(
            "DO $$ BEGIN IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE "
            "conname = 'calendar_series_status' AND "
            "conrelid = 'school_event_series'::regclass) THEN "
            "ALTER TABLE school_event_series ADD CONSTRAINT calendar_series_status "
            "CHECK (status IN ('active', 'cancelled')); END IF; END $$"
        )
    )


def event_registration_waiting(connection: Connection) -> None:
    from sqlalchemy import text

    connection.execute(
        text(
            "ALTER TABLE event_registrations DROP CONSTRAINT IF EXISTS "
            "event_registration_status"
        )
    )
    connection.execute(
        text(
            "ALTER TABLE event_registrations ADD CONSTRAINT event_registration_status "
            "CHECK (status IN ('registered', 'waiting', 'cancelled'))"
        )
    )


UPGRADES: tuple[Callable[[Connection], None], ...] = (
    event_registration,
    event_occurrences,
    event_registration_waiting,
)


def stable_person_references(connection: Connection) -> None:
    from bod_core.modules import definitions
    from bod_core.people.migrations import person_references

    person_references(connection, definitions["calendar"]["tables"])


UPGRADES = UPGRADES + (stable_person_references,)


def event_teaching_context(connection: Connection) -> None:
    from sqlalchemy import text

    connection.execute(
        text("ALTER TABLE school_events ADD COLUMN IF NOT EXISTS teaching jsonb")
    )


UPGRADES += (event_teaching_context,)
