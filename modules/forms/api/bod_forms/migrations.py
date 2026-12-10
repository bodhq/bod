from sqlalchemy import text
from sqlalchemy.engine import Connection
from sqlmodel import SQLModel


def response_drafts(connection: Connection) -> None:
    SQLModel.metadata.tables["form_response_drafts"].create(connection, checkfirst=True)
    SQLModel.metadata.tables["form_context_links"].create(connection, checkfirst=True)


def response_changes(connection: Connection) -> None:
    for column in ("allow_response_edit", "allow_response_withdrawal"):
        connection.execute(
            text(
                f"ALTER TABLE form_versions ADD COLUMN IF NOT EXISTS {column} "
                "boolean NOT NULL DEFAULT false"
            )
        )
    connection.execute(
        text(
            "ALTER TABLE form_responses ADD COLUMN IF NOT EXISTS status "
            "varchar NOT NULL DEFAULT 'submitted'"
        )
    )
    SQLModel.metadata.tables["form_response_revisions"].create(
        connection, checkfirst=True
    )


UPGRADES = (response_drafts, response_changes)
