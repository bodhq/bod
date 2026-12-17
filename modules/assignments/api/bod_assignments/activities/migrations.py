from sqlalchemy.engine import Connection
from sqlmodel import SQLModel


def activities(connection: Connection) -> None:
    for name in ("activity_versions", "activity_attempts"):
        SQLModel.metadata.tables[name].create(connection, checkfirst=True)
    SQLModel.metadata.tables["activity_context_links"].create(
        connection, checkfirst=True
    )


def live_activities(connection: Connection) -> None:
    for name in (
        "activity_live_sessions",
        "activity_live_participants",
        "activity_live_answers",
    ):
        SQLModel.metadata.tables[name].create(connection, checkfirst=True)


def activity_delivery_mode(connection: Connection) -> None:
    from sqlalchemy import text

    connection.execute(
        text(
            "ALTER TABLE activity_versions ADD COLUMN IF NOT EXISTS "
            "delivery_mode varchar NOT NULL DEFAULT 'self'"
        )
    )
    connection.execute(
        text(
            "DO $$ BEGIN IF NOT EXISTS (SELECT 1 FROM pg_constraint "
            "WHERE conname = 'activity_delivery_mode' "
            "AND conrelid = 'activity_versions'::regclass) THEN "
            "ALTER TABLE activity_versions ADD CONSTRAINT activity_delivery_mode "
            "CHECK (delivery_mode IN ('self', 'live')); END IF; END $$"
        )
    )


def activity_grade_proposals(connection: Connection) -> None:
    SQLModel.metadata.tables["activity_grade_proposals"].create(
        connection, checkfirst=True
    )


def activity_poll_mode(connection: Connection) -> None:
    from sqlalchemy import text

    connection.execute(
        text(
            "ALTER TABLE activity_versions ADD COLUMN IF NOT EXISTS "
            "kind varchar NOT NULL DEFAULT 'quiz'"
        )
    )
    connection.execute(
        text("ALTER TABLE activity_live_answers ALTER COLUMN correct DROP NOT NULL")
    )


def activity_live_started(connection: Connection) -> None:
    from sqlalchemy import text

    connection.execute(
        text(
            "ALTER TABLE activity_live_sessions DROP CONSTRAINT IF EXISTS "
            "activity_live_session_status"
        )
    )
    connection.execute(
        text(
            "ALTER TABLE activity_live_sessions ADD CONSTRAINT "
            "activity_live_session_status CHECK (status IN "
            "('lobby', 'started', 'open', 'closed', 'revealed', 'completed'))"
        )
    )


def activity_version_number_unique(connection: Connection) -> None:
    from sqlalchemy import text

    connection.execute(
        text(
            "DO $$ BEGIN IF NOT EXISTS (SELECT 1 FROM pg_constraint "
            "WHERE conname = 'activity_version_number_unique' "
            "AND conrelid = 'activity_versions'::regclass) THEN "
            "ALTER TABLE activity_versions ADD CONSTRAINT "
            "activity_version_number_unique UNIQUE (activity_id, number); "
            "END IF; END $$"
        )
    )


def activity_live_context(connection: Connection) -> None:
    from sqlalchemy import text

    connection.execute(
        text(
            "ALTER TABLE activity_live_sessions "
            "ADD COLUMN IF NOT EXISTS join_code varchar(16)"
        )
    )
    connection.execute(
        text(
            "ALTER TABLE activity_live_sessions "
            "ADD COLUMN IF NOT EXISTS lesson_occurrence_id uuid"
        )
    )
    connection.execute(
        text(
            "ALTER TABLE activity_live_sessions "
            "ADD COLUMN IF NOT EXISTS channel_id uuid"
        )
    )
    connection.execute(
        text(
            "CREATE UNIQUE INDEX IF NOT EXISTS uq_activity_live_join_code "
            "ON activity_live_sessions (join_code) WHERE join_code IS NOT NULL"
        )
    )


def activity_live_game_scoring(connection: Connection) -> None:
    from sqlalchemy import text

    for column in ("show_leaderboard", "score_speed"):
        connection.execute(
            text(
                f"ALTER TABLE activity_live_sessions ADD COLUMN IF NOT EXISTS {column} "
                "boolean NOT NULL DEFAULT false"
            )
        )
    connection.execute(
        text(
            "ALTER TABLE activity_live_sessions ADD COLUMN IF NOT EXISTS "
            "question_opened_at timestamptz"
        )
    )
    connection.execute(
        text(
            "ALTER TABLE activity_live_sessions ADD COLUMN IF NOT EXISTS "
            "last_revealed_index integer NOT NULL DEFAULT -1"
        )
    )
    connection.execute(
        text(
            "ALTER TABLE activity_live_answers ADD COLUMN IF NOT EXISTS "
            "game_points integer NOT NULL DEFAULT 0"
        )
    )


def activity_grade_conversion(connection: Connection) -> None:
    from sqlalchemy import text

    connection.execute(
        text(
            "ALTER TABLE activity_grade_proposals "
            "ADD COLUMN IF NOT EXISTS grade_id uuid"
        )
    )


def activity_archive(connection: Connection) -> None:
    from sqlalchemy import text

    connection.execute(
        text(
            "ALTER TABLE activity_versions "
            "ADD COLUMN IF NOT EXISTS archived_at timestamptz"
        )
    )
    connection.execute(
        text(
            "CREATE INDEX IF NOT EXISTS ix_activity_versions_author_catalog "
            "ON activity_versions (created_by, created_at DESC, id DESC)"
        )
    )


UPGRADES = (
    activities,
    live_activities,
    activity_delivery_mode,
    activity_grade_proposals,
    activity_poll_mode,
    activity_live_started,
    activity_version_number_unique,
    activity_live_context,
    activity_live_game_scoring,
    activity_grade_conversion,
    activity_archive,
)
