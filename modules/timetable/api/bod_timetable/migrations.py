"""Append-only owned upgrades after the original schema baseline."""

from sqlalchemy import Connection, inspect, text
from sqlmodel import SQLModel

from .models import TimetableCommands
from .schema import initialize


def planning_contracts(connection: Connection) -> None:
    inspector = inspect(connection)
    for constraint in inspector.get_check_constraints("teaching_assignment_weeks"):
        if constraint["name"] == "assignment_weeks_periods_positive":
            connection.execute(
                text(
                    "ALTER TABLE teaching_assignment_weeks "
                    "DROP CONSTRAINT assignment_weeks_periods_positive"
                )
            )
    if not any(
        item["name"] == "assignment_weeks_periods_nonnegative"
        for item in inspect(connection).get_check_constraints(
            "teaching_assignment_weeks"
        )
    ):
        connection.execute(
            text(
                "ALTER TABLE teaching_assignment_weeks "
                "ADD CONSTRAINT assignment_weeks_periods_nonnegative "
                "CHECK (periods >= 0)"
            )
        )
    for unique in inspector.get_unique_constraints("timetable_preferences"):
        if set(unique["column_names"]) == {"timetable_version_id", "code"}:
            if unique["name"] is None:
                raise RuntimeError("Unikátnost preference nemá jméno constraintu.")
            name = connection.dialect.identifier_preparer.quote(unique["name"])
            connection.execute(
                text(f"ALTER TABLE timetable_preferences DROP CONSTRAINT {name}")
            )
    connection.execute(
        text(
            "CREATE INDEX IF NOT EXISTS ix_timetable_preferences_version_code "
            "ON timetable_preferences (timetable_version_id, code)"
        )
    )
    SQLModel.metadata.tables[TimetableCommands.__tablename__].create(
        connection, checkfirst=True
    )


def planning_workflows(connection: Connection) -> None:
    connection.execute(
        text(
            "ALTER TABLE teaching_plans ADD COLUMN IF NOT EXISTS timezone "
            "varchar(100) NOT NULL DEFAULT 'Europe/Prague'"
        )
    )
    for name in (
        "timetable_operations",
        "timetable_origins",
        "timetable_snapshots",
        "timetable_runs",
        "timetable_change_requests",
    ):
        SQLModel.metadata.tables[name].create(connection, checkfirst=True)


def finalize_planning_contracts(connection: Connection) -> None:
    planning_workflows(connection)


def generation_outcomes(connection: Connection) -> None:
    for definition in (
        "error_context jsonb",
        "termination_reason varchar(100)",
        "accepted_at timestamptz",
        "accepted_operation_id uuid REFERENCES timetable_operations(id)",
    ):
        connection.execute(
            text(f"ALTER TABLE timetable_runs ADD COLUMN IF NOT EXISTS {definition}")
        )
    connection.execute(
        text(
            "WITH accepted AS (SELECT entity_id, min(created_at) AS accepted_at "
            "FROM audit_events WHERE event_code='timetable.generation_accepted' "
            "AND entity_type='timetable_runs' GROUP BY entity_id) "
            "UPDATE timetable_runs SET accepted_at=accepted.accepted_at "
            "FROM accepted WHERE accepted.entity_id=timetable_runs.id::text "
            "AND timetable_runs.accepted_at IS NULL"
        )
    )


UPGRADES = (
    initialize,
    planning_contracts,
    planning_workflows,
    finalize_planning_contracts,
    generation_outcomes,
)
