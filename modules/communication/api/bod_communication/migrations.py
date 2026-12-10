from sqlalchemy import text
from sqlalchemy.engine import Connection
from sqlmodel import SQLModel


def message_reactions(connection: Connection) -> None:
    SQLModel.metadata.tables["message_reactions"].create(connection, checkfirst=True)


def message_threads(connection: Connection) -> None:
    for column in ("reply_to_id", "thread_root_id"):
        connection.execute(
            text(
                f"ALTER TABLE messages ADD COLUMN IF NOT EXISTS {column} "
                "uuid REFERENCES messages(id)"
            )
        )
        connection.execute(
            text(
                f"CREATE INDEX IF NOT EXISTS ix_messages_{column} "
                f"ON messages ({column})"
            )
        )


def message_editing(connection: Connection) -> None:
    for column in ("updated_at", "deleted_at"):
        connection.execute(
            text(f"ALTER TABLE messages ADD COLUMN IF NOT EXISTS {column} timestamptz")
        )
    SQLModel.metadata.tables["message_revisions"].create(connection, checkfirst=True)


def message_markers(connection: Connection) -> None:
    for table in ("message_pins", "message_bookmarks"):
        SQLModel.metadata.tables[table].create(connection, checkfirst=True)


def message_mentions(connection: Connection) -> None:
    connection.execute(
        text(
            "ALTER TABLE messages ADD COLUMN IF NOT EXISTS mention_user_ids "
            "jsonb NOT NULL DEFAULT '[]'::jsonb"
        )
    )
    connection.execute(
        text(
            "ALTER TABLE messages ADD COLUMN IF NOT EXISTS mention_all "
            "boolean NOT NULL DEFAULT false"
        )
    )
    connection.execute(
        text(
            "INSERT INTO permissions (code, description) VALUES "
            "('communication.mention_all', 'Zmínit všechny členy konverzace') "
            "ON CONFLICT (code) DO NOTHING"
        )
    )


def change_stream(connection: Connection) -> None:
    SQLModel.metadata.tables["communication_changes"].create(
        connection, checkfirst=True
    )


def teams_and_channels(connection: Connection) -> None:
    for table in (
        "communication_teams",
        "communication_team_members",
        "communication_channels",
    ):
        SQLModel.metadata.tables[table].create(connection, checkfirst=True)


def communication_system_posts(connection: Connection) -> None:
    SQLModel.metadata.tables["communication_system_posts"].create(
        connection, checkfirst=True
    )


def message_structured_content(connection: Connection) -> None:
    connection.execute(
        text(
            "ALTER TABLE messages ADD COLUMN IF NOT EXISTS content "
            "jsonb NOT NULL DEFAULT '[]'::jsonb"
        )
    )


def teaching_team_sync(connection: Connection) -> None:
    connection.execute(
        text(
            "ALTER TABLE communication_team_members ADD COLUMN IF NOT EXISTS "
            "membership_source varchar NOT NULL DEFAULT 'manual'"
        )
    )
    connection.execute(
        text(
            "ALTER TABLE communication_teams ADD COLUMN IF NOT EXISTS "
            "archived_by uuid REFERENCES users(id)"
        )
    )
    connection.execute(
        text(
            "ALTER TABLE communication_teams ADD COLUMN IF NOT EXISTS "
            "archived_at timestamptz"
        )
    )


def channel_permissions(connection: Connection) -> None:
    SQLModel.metadata.tables["communication_channel_permissions"].create(
        connection, checkfirst=True
    )


def school_record_references(connection: Connection) -> None:
    SQLModel.metadata.tables["communication_references"].create(
        connection, checkfirst=True
    )


UPGRADES = (
    message_reactions,
    message_threads,
    message_editing,
    message_markers,
    message_mentions,
    change_stream,
    teams_and_channels,
    communication_system_posts,
    message_structured_content,
    teaching_team_sync,
    channel_permissions,
    school_record_references,
)
