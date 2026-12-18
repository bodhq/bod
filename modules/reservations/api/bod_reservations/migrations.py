from sqlalchemy import text
from sqlalchemy.engine import Connection
from sqlmodel import SQLModel


def reservation_series(connection: Connection) -> None:
    SQLModel.metadata.tables["reservation_series"].create(connection, checkfirst=True)
    for name, kind in (("series_id", "uuid"), ("series_position", "integer")):
        connection.execute(
            text(
                "ALTER TABLE resource_reservations ADD COLUMN IF NOT EXISTS "
                f"{name} {kind}"
            )
        )
    connection.execute(
        text(
            "CREATE INDEX IF NOT EXISTS ix_resource_reservations_series_id "
            "ON resource_reservations (series_id)"
        )
    )
    connection.execute(
        text(
            "CREATE UNIQUE INDEX IF NOT EXISTS uq_reservation_series_position "
            "ON resource_reservations (series_id, series_position)"
        )
    )
    constraints = {
        "fk_reservation_series": (
            "FOREIGN KEY (series_id) REFERENCES reservation_series(id)"
        ),
        "reservation_series_identity": (
            "CHECK ((series_id IS NULL AND series_position IS NULL) OR "
            "(series_id IS NOT NULL AND series_position IS NOT NULL "
            "AND series_position >= 0))"
        ),
    }
    # oba fragmenty pochazeji vyhradne z pevneho slovniku teto migrace
    for name, definition in constraints.items():
        connection.execute(
            text(
                "DO $$ BEGIN IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE "  # nosec B608
                f"conname = '{name}' AND conrelid = 'resource_reservations'::regclass) "
                "THEN ALTER TABLE resource_reservations ADD CONSTRAINT "
                f"{name} {definition}; END IF; END $$"
            )
        )


def event_links(connection: Connection) -> None:
    connection.execute(
        text(
            "ALTER TABLE resource_reservations "
            "ADD COLUMN IF NOT EXISTS event_occurrence_id uuid"
        )
    )
    connection.execute(
        text(
            "CREATE INDEX IF NOT EXISTS "
            "ix_resource_reservations_event_occurrence_id "
            "ON resource_reservations(event_occurrence_id)"
        )
    )


UPGRADES = (reservation_series, event_links)
