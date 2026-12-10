from sqlalchemy import text
from sqlalchemy.engine import Connection
from sqlmodel import SQLModel


def incident_records(connection: Connection) -> None:
    SQLModel.metadata.tables["incident_records"].create(connection, checkfirst=True)


def incident_assessment(connection: Connection) -> None:
    connection.execute(
        text(
            "ALTER TABLE incident_records ADD COLUMN IF NOT EXISTS "
            "assessment_reason text"
        )
    )
    connection.execute(
        text(
            "ALTER TABLE incident_records ADD COLUMN IF NOT EXISTS "
            "assessed_by uuid REFERENCES users(id)"
        )
    )
    connection.execute(
        text(
            "ALTER TABLE incident_records ADD COLUMN IF NOT EXISTS "
            "assessed_at timestamptz"
        )
    )


UPGRADES = (incident_records, incident_assessment)
