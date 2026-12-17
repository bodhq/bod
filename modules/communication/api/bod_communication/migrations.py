from collections.abc import Callable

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


UPGRADES: tuple[Callable[[Connection], None], ...] = (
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


def ordered_change_cursor(connection: Connection) -> None:
    connection.execute(
        text("""
        CREATE OR REPLACE FUNCTION bod_order_communication_change()
        RETURNS trigger LANGUAGE plpgsql AS $$
        BEGIN
            PERFORM pg_advisory_xact_lock(7463812051);
            NEW.sequence := nextval(pg_get_serial_sequence(
                format('%I.%I', TG_TABLE_SCHEMA, TG_TABLE_NAME), 'sequence'
            )::regclass);
            RETURN NEW;
        END
        $$
    """)
    )
    connection.execute(
        text(
            "DROP TRIGGER IF EXISTS bod_order_communication_change "
            "ON communication_changes"
        )
    )
    connection.execute(
        text("""
        CREATE TRIGGER bod_order_communication_change
        BEFORE INSERT ON communication_changes
        FOR EACH ROW EXECUTE FUNCTION bod_order_communication_change()
    """)
    )


UPGRADES = UPGRADES + (ordered_change_cursor,)


def channel_modes(connection: Connection) -> None:
    connection.execute(
        text(
            "ALTER TABLE communication_channels ADD COLUMN IF NOT EXISTS "
            "mode varchar(20) NOT NULL DEFAULT 'discussion'"
        )
    )


UPGRADES = UPGRADES + (channel_modes,)


def team_identity(connection: Connection) -> None:
    connection.execute(
        text(
            "ALTER TABLE communication_teams ADD COLUMN IF NOT EXISTS "
            "description varchar(500), ADD COLUMN IF NOT EXISTS avatar_key varchar(64)"
        )
    )
    connection.execute(
        text(
            "ALTER TABLE communication_channels ADD COLUMN IF NOT EXISTS "
            "description varchar(500)"
        )
    )


UPGRADES = UPGRADES + (team_identity,)


def ordered_attachments(connection: Connection) -> None:
    connection.execute(
        text(
            "ALTER TABLE messages ADD COLUMN IF NOT EXISTS attachment_items "
            "jsonb NOT NULL DEFAULT '[]'::jsonb"
        )
    )


UPGRADES = UPGRADES + (ordered_attachments,)


def thread_preferences(connection: Connection) -> None:
    connection.execute(
        text(
            "ALTER TABLE conversation_reads ADD COLUMN IF NOT EXISTS "
            "reply_through_sequence integer, ADD COLUMN IF NOT EXISTS "
            "muted boolean NOT NULL DEFAULT false"
        )
    )
    SQLModel.metadata.tables["communication_thread_preferences"].create(
        connection, checkfirst=True
    )


UPGRADES = UPGRADES + (thread_preferences,)


def membership_history(connection: Connection) -> None:
    connection.execute(
        text(
            "ALTER TABLE conversation_members ADD COLUMN IF NOT EXISTS "
            "hidden_through bigint NOT NULL DEFAULT 0"
        )
    )


UPGRADES += (membership_history,)


def channel_lifecycle(connection: Connection) -> None:
    connection.execute(
        text(
            "ALTER TABLE communication_channels ADD COLUMN IF NOT EXISTS "
            "archived_at timestamptz, ADD COLUMN IF NOT EXISTS "
            "position integer NOT NULL DEFAULT 0"
        )
    )


UPGRADES += (channel_lifecycle,)


def ownership_revision(connection: Connection) -> None:
    connection.execute(
        text(
            "ALTER TABLE communication_teams ADD COLUMN IF NOT EXISTS "
            "ownership_version integer NOT NULL DEFAULT 0"
        )
    )


UPGRADES += (ownership_revision,)


def inherited_permissions(connection: Connection) -> None:
    connection.execute(
        text(
            "ALTER TABLE communication_channels ADD COLUMN IF NOT EXISTS "
            "inherited_rules jsonb NOT NULL DEFAULT '[]'::jsonb"
        )
    )
    connection.execute(
        text(
            "ALTER TABLE communication_channel_permissions ADD COLUMN IF NOT EXISTS "
            "origin varchar(16) NOT NULL DEFAULT 'explicit'"
        )
    )


UPGRADES += (inherited_permissions,)


def post_receipts(connection: Connection) -> None:
    connection.execute(
        text(
            "ALTER TABLE communication_system_posts ADD COLUMN IF NOT EXISTS "
            "acknowledgement jsonb NOT NULL DEFAULT '{}'::jsonb"
        )
    )


UPGRADES += (post_receipts,)


def independent_pinning(connection: Connection) -> None:
    from sqlalchemy import inspect

    table = "communication_channel_permissions"
    if "can_pin" not in {c["name"] for c in inspect(connection).get_columns(table)}:
        connection.execute(
            text(
                "ALTER TABLE communication_channel_permissions "
                "ADD COLUMN can_pin boolean NOT NULL DEFAULT false"
            )
        )
        connection.execute(
            text(
                "UPDATE communication_channel_permissions SET can_pin = true "
                "WHERE can_moderate AND can_read"
            )
        )


UPGRADES += (independent_pinning,)
